import { create } from "zustand";
import { commands, type Note } from "@/bindings";
import i18n from "@/i18n";
import { notify } from "@/stores/noticeStore";
import { flash, UNDO_MS } from "./flash";
import { useProjects } from "./projectsStore";

const SAVE_DELAY_MS = 400;

interface NotesStore {
  notes: Note[];
  selectedId: number | null;
  initialized: boolean;
  initialize: () => Promise<void>;
  select: (id: number | null) => void;
  /**
   * Goes in the open project unless another is given. A blank note already
   * there is used instead of adding a second one.
   */
  create: (
    title?: string,
    body?: string,
    projectId?: number | null,
  ) => Promise<Note | null>;
  edit: (id: number, change: Partial<Pick<Note, "title" | "body">>) => void;
  setProject: (id: number, projectId: number | null) => void;
  releaseProject: (projectId: number) => void;
  remove: (note: Note) => void;
}

const failed = (what: string, error: string) => {
  console.error(`Failed to ${what} a note:`, error);
  notify({ title: i18n.t("workspace.notes.saveFailed"), key: "notes" });
};

const pendingSaves = new Map<number, ReturnType<typeof setTimeout>>();
const pendingDeletes = new Map<number, ReturnType<typeof setTimeout>>();

const save = async (id: number) => {
  clearTimeout(pendingSaves.get(id));
  pendingSaves.delete(id);
  const note = useNotes.getState().notes.find((n) => n.id === id);
  if (!note) return;
  const result = await commands.updateNote(id, note.title, note.body);
  if (result.status === "error") failed("save", result.error);
};

/** Writes every edit still waiting to be saved. */
export const flushNotes = () => {
  for (const id of [...pendingSaves.keys()]) void save(id);
};

export const useNotes = create<NotesStore>()((set, get) => ({
  notes: [],
  selectedId: null,
  initialized: false,

  initialize: async () => {
    if (get().initialized) return;
    set({ initialized: true });
    // Closing hides the window, and quitting can follow at once.
    document.addEventListener("visibilitychange", flushNotes);
    window.addEventListener("blur", flushNotes);
    const result = await commands.getNotes();
    if (result.status === "ok") {
      set({
        notes: result.data,
        selectedId: result.data[0]?.id ?? null,
      });
    } else {
      failed("load", result.error);
    }
  },

  select: (selectedId) => set({ selectedId }),

  create: async (
    title = "",
    body = "",
    projectId = useProjects.getState().activeId,
  ) => {
    const blank =
      !title.trim() && !body.trim()
        ? get().notes.find(
            (n) =>
              n.project_id === projectId && !n.title.trim() && !n.body.trim(),
          )
        : undefined;
    if (blank) {
      set({ selectedId: blank.id });
      return blank;
    }
    const result = await commands.createNote(title, body, projectId);
    if (result.status === "error") {
      failed("create", result.error);
      return null;
    }
    const note = result.data;
    set(({ notes }) => ({ notes: [note, ...notes], selectedId: note.id }));
    return note;
  },

  edit: (id, change) => {
    const updated_at = Math.floor(Date.now() / 1000);
    set(({ notes }) => ({
      notes: notes.map((n) =>
        n.id === id ? { ...n, ...change, updated_at } : n,
      ),
    }));
    clearTimeout(pendingSaves.get(id));
    pendingSaves.set(
      id,
      setTimeout(() => void save(id), SAVE_DELAY_MS),
    );
  },

  setProject: (id, project_id) =>
    set(({ notes }) => ({
      notes: notes.map((n) => (n.id === id ? { ...n, project_id } : n)),
    })),
  releaseProject: (projectId) =>
    set(({ notes }) => ({
      notes: notes.map((n) =>
        n.project_id === projectId ? { ...n, project_id: null } : n,
      ),
    })),

  remove: (note) => {
    void save(note.id);
    const index = get().notes.findIndex((n) => n.id === note.id);
    const notes = get().notes.filter((n) => n.id !== note.id);
    set({
      notes,
      selectedId: (notes[index] ?? notes[index - 1])?.id ?? null,
    });
    pendingDeletes.set(
      note.id,
      setTimeout(async () => {
        pendingDeletes.delete(note.id);
        const result = await commands.deleteNote(note.id);
        if (result.status === "error") failed("delete", result.error);
      }, UNDO_MS),
    );
    flash(i18n.t("workspace.notes.deleted"), () => {
      clearTimeout(pendingDeletes.get(note.id));
      pendingDeletes.delete(note.id);
      set(({ notes: current }) => ({
        notes: [...current.slice(0, index), note, ...current.slice(index)],
        selectedId: note.id,
      }));
    });
  },
}));

export const useSelectedNote = () =>
  useNotes((s) => s.notes.find((n) => n.id === s.selectedId));

export const noteTitle = (note: Note) =>
  note.title.trim() || i18n.t("workspace.notes.untitled");

/** Adds text as its own paragraph at the end of the open note, or a new one. */
export const addToOpenNote = async (text: string) => {
  const { notes, selectedId, create: createNote, edit } = useNotes.getState();
  const note = notes.find((n) => n.id === selectedId);
  if (!note) {
    const created = await createNote("", text);
    if (created) flash(i18n.t("workspace.notes.saved"));
    return;
  }
  const { body } = note;
  const gap = body.trim() ? (body.endsWith("\n") ? "\n" : "\n\n") : "";
  edit(note.id, { body: body + gap + text });
  flash(i18n.t("workspace.notes.added", { title: noteTitle(note) }), () =>
    edit(note.id, { body }),
  );
};

/**
 * Keeps a transcript as a new note titled with its first words, in the
 * transcript's project when it has one.
 */
export const saveAsNote = async (text: string, projectId: number | null) => {
  const title = text
    .split(/\s+/)
    .slice(0, 5)
    .join(" ")
    .replace(/[.,;:!?]+$/, "");
  const created = await useNotes
    .getState()
    .create(title, text, projectId ?? undefined);
  if (created) flash(i18n.t("workspace.notes.saved"));
};
