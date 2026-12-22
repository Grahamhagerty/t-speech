import React, { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Home, NotebookPen, PanelRight, Settings } from "lucide-react";
import Footer from "@/components/footer";
import SecureInputWarning from "@/components/SecureInputWarning";
import { FileDropOverlay } from "@/components/FileDropOverlay";
import { NoticePanel } from "@/components/notices/NoticePanel";
import { Brand, RenameDialog } from "./Brand";
import { initRecordingState } from "./dictation";
import { FlashToast } from "./flash";
import { HomePage } from "./HomePage";
import { NotesPage } from "./Notes";
import { useNotes } from "./notesStore";
import { ProjectDialog, ProjectNav, ProjectPage } from "./Projects";
import { useProjects } from "./projectsStore";
import { SettingsPage, type DebugActions } from "./SettingsPage";
import { SidePanel, Toolbar } from "./SidePanel";
import { useTranscripts } from "./transcriptsStore";
import { showTranscripts, useViewStore, type Page } from "./viewStore";

const PAGES: { id: Page; icon: typeof Home }[] = [
  { id: "home", icon: Home },
  { id: "notes", icon: NotebookPen },
  { id: "settings", icon: Settings },
];

const FullWindow: React.FC<DebugActions> = (debugActions) => {
  const { t } = useTranslation();
  const { page, openPage, setView } = useViewStore();
  const projectId = useProjects((s) => s.activeId);
  const project = useProjects((s) =>
    s.projects.find(({ id }) => id === s.activeId),
  );
  const mainRef = useRef<HTMLElement>(null);
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [page, projectId]);
  // A search on one page would hide things on the next.
  useEffect(() => {
    const { setQuery, setFilter } = useTranscripts.getState();
    setQuery("");
    setFilter("all");
  }, [page, projectId]);

  return (
    <div className="flex h-screen flex-col">
      <div className="flex min-h-0 flex-1">
        <nav
          aria-label={t("workspace.nav.label")}
          className="flex w-[184px] shrink-0 flex-col gap-0.5 border-e border-line bg-side px-2.5 py-4"
        >
          <Brand className="mb-3 w-full" />
          {PAGES.map(({ id, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-current={page === id ? "page" : undefined}
              onClick={() => openPage(id)}
              className="ws-nav h-10 px-2.5 text-start"
            >
              <Icon size={18} aria-hidden="true" />
              {t(`workspace.nav.${id}`)}
            </button>
          ))}
          <ProjectNav />
          <button
            type="button"
            onClick={() => setView("panel")}
            className="ws-nav mt-2 h-10 shrink-0 px-2.5 text-start"
          >
            <PanelRight size={18} aria-hidden="true" />
            {t("workspace.nav.panel")}
          </button>
        </nav>
        <main ref={mainRef} className="min-w-0 flex-1 overflow-y-auto">
          <SecureInputWarning />
          {(page === "home" || (page === "project" && !project)) && (
            <HomePage />
          )}
          {page === "project" && project && <ProjectPage project={project} />}
          {page === "notes" && <NotesPage />}
          {page === "settings" && <SettingsPage {...debugActions} />}
        </main>
      </div>
      <Footer onShowHistory={showTranscripts} />
    </div>
  );
};

/** The app after onboarding: the side panel, its toolbar, or the full window. */
export const Workspace: React.FC<DebugActions> = (debugActions) => {
  const view = useViewStore((s) => s.view);

  useEffect(() => {
    void useTranscripts.getState().initialize();
    void useNotes.getState().initialize();
    void useProjects.getState().initialize();
    initRecordingState();
  }, []);

  // The panel and toolbar are rounded, so the page behind them is see-through.
  useEffect(() => {
    const { dataset } = document.documentElement;
    if (view === "full") delete dataset.floating;
    else dataset.floating = view;
    // The panel has room for the pinned filter only.
    const { filter, setFilter } = useTranscripts.getState();
    if (view !== "full" && filter === "retry") setFilter("all");
    return () => {
      delete dataset.floating;
    };
  }, [view]);

  return (
    <>
      {view === "slim" ? (
        <Toolbar />
      ) : view === "panel" ? (
        <SidePanel />
      ) : (
        <FullWindow {...debugActions} />
      )}
      {/* The toolbar is too narrow for them. Notices wait until it's opened. */}
      {view !== "slim" && (
        <>
          <NoticePanel />
          <FlashToast />
          <RenameDialog />
          <ProjectDialog />
          <FileDropOverlay onDropped={showTranscripts} />
        </>
      )}
    </>
  );
};
