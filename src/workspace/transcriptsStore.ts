import { create } from "zustand";
import { commands, events, type HistoryEntry } from "@/bindings";
import i18n from "@/i18n";
import { notify } from "@/stores/noticeStore";
import { flash, UNDO_MS } from "./flash";

export type Filter = "all" | "pinned" | "retry";

interface TranscriptsStore {
  // Newest first.
  entries: HistoryEntry[];
  loading: boolean;
  initialized: boolean;
  query: string;
  filter: Filter;
  initialize: () => Promise<void>;
  reload: () => Promise<void>;
  setQuery: (query: string) => void;
  setFilter: (filter: Filter) => void;
  togglePinned: (id: number) => Promise<void>;
  setProject: (id: number, projectId: number | null) => void;
  remove: (entry: HistoryEntry) => void;
}

/** What was put into the app: the cleaned-up text when there is one. */
export const entryText = (entry: HistoryEntry) =>
  (entry.post_processed_text || entry.transcription_text).trim();

// Deleting is only carried out once Undo is gone, since the recording goes too.
const pendingDeletes = new Map<number, ReturnType<typeof setTimeout>>();

const insertSorted = (entries: HistoryEntry[], entry: HistoryEntry) =>
  [...entries.filter((e) => e.id !== entry.id), entry].sort(
    (a, b) => b.id - a.id,
  );

export const useTranscripts = create<TranscriptsStore>()((set, get) => ({
  entries: [],
  loading: true,
  initialized: false,
  query: "",
  filter: "all",

  initialize: async () => {
    if (get().initialized) return;
    set({ initialized: true });
    await events.historyUpdatePayload.listen(({ payload }) => {
      if (payload.action !== "added" && payload.action !== "updated") return;
      const { entry } = payload;
      if (pendingDeletes.has(entry.id)) return;
      set(({ entries }) => ({ entries: insertSorted(entries, entry) }));
    });
    await get().reload();
    set({ loading: false });
  },

  reload: async () => {
    // Entries that arrive while loading are newer than what was read.
    const known = new Set(get().entries.map((entry) => entry.id));
    const result = await commands.getHistoryEntries(null, null);
    if (result.status === "ok") {
      const loaded = result.data.entries.filter(
        (entry) => !pendingDeletes.has(entry.id),
      );
      set(({ entries }) => ({
        entries: entries
          .filter((entry) => !known.has(entry.id))
          .reduce(insertSorted, loaded),
      }));
    } else {
      console.error("Failed to load transcripts:", result.error);
      notify({ title: i18n.t("workspace.transcripts.loadFailed") });
    }
  },

  setQuery: (query) => set({ query }),
  setFilter: (filter) => set({ filter }),

  setProject: (id, project_id) =>
    set(({ entries }) => ({
      entries: entries.map((e) => (e.id === id ? { ...e, project_id } : e)),
    })),

  togglePinned: async (id) => {
    const flip = () =>
      set(({ entries }) => ({
        entries: entries.map((e) =>
          e.id === id ? { ...e, saved: !e.saved } : e,
        ),
      }));
    flip();
    const result = await commands.toggleHistoryEntrySaved(id);
    if (result.status === "error") {
      console.error("Failed to pin the transcript:", result.error);
      flip();
    }
  },

  remove: (entry) => {
    const restore = () =>
      set(({ entries }) => ({ entries: insertSorted(entries, entry) }));
    set(({ entries }) => ({
      entries: entries.filter((e) => e.id !== entry.id),
    }));
    pendingDeletes.set(
      entry.id,
      setTimeout(async () => {
        const result = await commands.deleteHistoryEntry(entry.id);
        pendingDeletes.delete(entry.id);
        if (result.status === "error") {
          console.error("Failed to delete the transcript:", result.error);
          restore();
          notify({ title: i18n.t("settings.history.deleteError") });
        }
      }, UNDO_MS),
    );
    flash(i18n.t("workspace.transcripts.deleted"), () => {
      clearTimeout(pendingDeletes.get(entry.id));
      pendingDeletes.delete(entry.id);
      restore();
    });
  },
}));
