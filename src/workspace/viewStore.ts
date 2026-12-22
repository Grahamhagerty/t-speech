import { create } from "zustand";
import { commands, type WindowView } from "@/bindings";

export type Page = "home" | "notes" | "settings";
export type PanelTab = "clips" | "notes" | "setup";
export type SettingsSection =
  | "dictation"
  | "audio"
  | "models"
  | "language"
  | "cleanup"
  | "history"
  | "app"
  | "troubleshooting";

interface ViewStore {
  view: WindowView;
  page: Page;
  tab: PanelTab;
  section: SettingsSection;
  renaming: boolean;
  /** The panel is unlocked for moving and resizing. */
  arranging: boolean;
  setView: (view: WindowView) => void;
  openPage: (page: Page) => void;
  openTab: (tab: PanelTab) => void;
  openSettings: (section: SettingsSection) => void;
  setRenaming: (renaming: boolean) => void;
  setArranging: (arranging: boolean) => Promise<void>;
}

export const useViewStore = create<ViewStore>()((set, get) => ({
  view: "panel",
  page: "home",
  tab: "clips",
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
    set({ page });
    get().setView("full");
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
  const { view, openTab, openPage } = useViewStore.getState();
  if (view === "full") openPage("home");
  else openTab("clips");
};
