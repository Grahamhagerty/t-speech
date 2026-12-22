import { create } from "zustand";
import { commands, type HistoryEntry, type Note } from "@/bindings";
import i18n from "@/i18n";
import { notify } from "@/stores/noticeStore";
import { flash, UNDO_MS } from "./flash";
import { useNotes } from "./notesStore";
import { useTranscripts } from "./transcriptsStore";
import { useViewStore } from "./viewStore";

export interface ProjectInfo {
  id: number;
  name: string;
}

/** What the project dialog is choosing a project for. */
export type ProjectTarget =
  | { kind: "entry"; item: HistoryEntry }
  | { kind: "note"; item: Note }
  | { kind: "active" }
  | { kind: "new" };

interface ProjectsStore {
  projects: ProjectInfo[];
  /**
   * The open project: the one on the project page and in the side panel. New
   * transcripts and notes are filed in it.
   */
  activeId: number | null;
  /** Open in the dialog. */
  target: ProjectTarget | null;
  initialized: boolean;
  initialize: () => Promise<void>;
  setTarget: (target: ProjectTarget | null) => void;
  create: (name: string) => Promise<ProjectInfo | null>;
  rename: (id: number, name: string) => Promise<void>;
  setActive: (id: number | null) => Promise<void>;
  assign: (target: ProjectTarget, id: number | null) => Promise<void>;
  remove: (project: ProjectInfo) => void;
}

/** Keeps the full window on the same project as the side panel. */
const showInWindow = (activeId: number | null) => {
  const { page } = useViewStore.getState();
  if (activeId !== null) useViewStore.setState({ page: "project" });
  else if (page === "project") useViewStore.setState({ page: "home" });
};

const failed = (what: string, error: string) => {
  console.error(`Failed to ${what} a project:`, error);
  notify({ title: i18n.t("workspace.projects.failed") });
};

// Like other deletes, only carried out once Undo is gone.
const pendingDeletes = new Map<number, ReturnType<typeof setTimeout>>();

export const useProjects = create<ProjectsStore>()((set, get) => ({
  projects: [],
  activeId: null,
  target: null,
  initialized: false,

  initialize: async () => {
    if (get().initialized) return;
    set({ initialized: true });
    const result = await commands.getProjects();
    if (result.status === "error") {
      failed("load", result.error);
      return;
    }
    const activeId = result.data.find((project) => project.active)?.id ?? null;
    set({
      projects: result.data.map(({ id, name }) => ({ id, name })),
      activeId,
    });
    showInWindow(activeId);
  },

  setTarget: (target) => set({ target }),

  create: async (name) => {
    const result = await commands.createProject(name);
    if (result.status === "error") {
      failed("create", result.error);
      return null;
    }
    const project = { id: result.data.id, name: result.data.name };
    set(({ projects }) => ({ projects: [...projects, project] }));
    return project;
  },

  rename: async (id, name) => {
    const before = get().projects;
    set({ projects: before.map((p) => (p.id === id ? { id, name } : p)) });
    const result = await commands.renameProject(id, name);
    if (result.status === "error") {
      set({ projects: before });
      failed("rename", result.error);
    }
  },

  setActive: async (id) => {
    const before = get().activeId;
    if (id === before) return;
    set({ activeId: id });
    showInWindow(id);
    const result = await commands.setActiveProject(id);
    if (result.status === "error") {
      set({ activeId: before });
      showInWindow(before);
      failed("choose", result.error);
    }
  },

  assign: async (target, id) => {
    if (target.kind === "new") return;
    if (target.kind === "active") return get().setActive(id);
    const { kind, item } = target;
    const result =
      kind === "entry"
        ? await commands.setHistoryEntryProject(item.id, id)
        : await commands.setNoteProject(item.id, id);
    if (result.status === "error") {
      failed("file into", result.error);
      return;
    }
    const store = kind === "entry" ? useTranscripts : useNotes;
    store.getState().setProject(item.id, id);
    const name = get().projects.find((project) => project.id === id)?.name;
    flash(
      name
        ? i18n.t("workspace.projects.moved", { name })
        : i18n.t("workspace.projects.none"),
    );
  },

  remove: (project) => {
    const { projects: before, activeId } = get();
    const index = before.findIndex((p) => p.id === project.id);
    const wasActive = activeId === project.id;
    set({ projects: before.filter((p) => p.id !== project.id) });
    if (wasActive) void get().setActive(null);
    const restore = () =>
      set(({ projects }) => ({
        projects: [
          ...projects.slice(0, index),
          project,
          ...projects.slice(index),
        ],
      }));
    pendingDeletes.set(
      project.id,
      setTimeout(async () => {
        pendingDeletes.delete(project.id);
        const result = await commands.deleteProject(project.id);
        if (result.status === "error") {
          restore();
          failed("delete", result.error);
          return;
        }
        // Its contents were released, and may have been pinned.
        useNotes.getState().releaseProject(project.id);
        await useTranscripts.getState().reload();
      }, UNDO_MS),
    );
    flash(i18n.t("workspace.projects.deleted"), () => {
      clearTimeout(pendingDeletes.get(project.id));
      pendingDeletes.delete(project.id);
      restore();
      if (wasActive) void get().setActive(project.id);
    });
  },
}));

export const useProjectName = (id: number | null) =>
  useProjects((s) => s.projects.find((project) => project.id === id)?.name);
