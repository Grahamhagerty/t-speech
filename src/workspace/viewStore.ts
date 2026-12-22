import { create } from "zustand";
import { commands, type WindowView } from "@/bindings";
import { useProjects } from "./projectsStore";

export type Page = "home" | "notes" | "settings" | "project";
export type ProjectTab = "transcripts" | "notes";
export type PanelTab = "transcripts" | "notes" | "setup";
export type SettingsSection =
  | "dictation"
  | "audio"
  | "models"
  | "language"
  | "history"
  | "app"
  | "troubleshooting";

interface ViewStore {
  view: WindowView;
  page: Page;
  /** What the project page shows. */
  projectTab: ProjectTab;
  tab: PanelTab;
  section: SettingsSection;
  renaming: boolean;
  /** The panel is unlocked for moving and resizing. */
  arranging: boolean;
  setView: (view: WindowView) => void;
  openPage: (page: Page) => void;
  openProject: (id: number, tab?: ProjectTab) => void;
  openTab: (tab: PanelTab) => void;
  openSettings: (section: SettingsSection) => void;
  setRenaming: (renaming: boolean) => void;
  setArranging: (arranging: boolean) => Promise<void>;
}

export const useViewStore = create<ViewStore>()((set, get) => ({
  view: "panel",
  page: "home",
  projectTab: "transcripts",
  tab: "transcripts",
  section: "dictation",
  renaming: false,
  arranging: false,

  setView: (view) => {
    if (get().view === view) return;
    set({ view });
    void commands.setWindowView(view).then((result) => {
      if (result.status === "error") {
        console.error("Failed to change the window:", result.error);
      }
    });
  },
  openPage: (page) => {
    // These show every project, so none is being worked in any more. Settings
    // is only a detour.
    if (page === "home" || page === "notes") {
      void useProjects.getState().setActive(null);
    }
    set({ page });
    get().setView("full");
  },
  openProject: (id, projectTab = get().projectTab) => {
    void useProjects.getState().setActive(id);
    set({ projectTab });
    get().openPage("project");
  },
  openTab: (tab) => {
    set({ tab });
    get().setView("panel");
  },
  openSettings: (section) => {
    set({ section });
    get().openPage("settings");
  },
  setRenaming: (renaming) => set({ renaming }),
  setArranging: async (arranging) => {
    const result = await commands.setPanelArranging(arranging);
    if (result.status === "error") {
      console.error("Failed to unlock or lock the panel:", result.error);
    }
    set({ arranging });
  },
}));

/** Shows the transcripts wherever the user is, such as after dropping a file. */
export const showTranscripts = () => {
  const { view, page, openTab, openPage } = useViewStore.getState();
  // New ones are in the open project too, so stay there.
  if (view === "full" && page === "project") {
    useViewStore.setState({ projectTab: "transcripts" });
  } else if (view === "full") openPage("home");
  else openTab("transcripts");
};
