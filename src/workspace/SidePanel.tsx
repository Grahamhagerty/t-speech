import React from "react";
import { useTranslation } from "react-i18next";
import {
  AudioLines,
  Maximize2,
  Move,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Settings,
  X,
} from "lucide-react";
import { commands } from "@/bindings";
import NoticeChip from "@/components/footer/NoticeChip";
import {
  MicrophoneSelector,
  ShortcutActivationSetting,
  ShortcutInput,
  ShowOverlay,
} from "@/components/settings";
import { useSettings } from "@/hooks/useSettings";
import { ArrangeCover } from "./Arrange";
import { Brand } from "./Brand";
import { TalkButton, TalkIcon, useDictationKeys } from "./dictation";
import { NotesTab } from "./Notes";
import { useSelectedNote } from "./notesStore";
import { ProjectBar } from "./Projects";
import { useProjectName, useProjects } from "./projectsStore";
import { PanelOnTopSetting, PanelSideSetting } from "./ShellSettings";
import { PanelTools, TranscriptList } from "./Transcripts";
import { useViewStore, type PanelTab } from "./viewStore";

const TABS: { id: PanelTab; icon: typeof Settings }[] = [
  { id: "transcripts", icon: AudioLines },
  { id: "notes", icon: NotebookPen },
];

const BUBBLE =
  "flex h-screen flex-col rounded-[inherit] border border-line-strong bg-side";

const useDockedLeft = () => {
  const { getSetting } = useSettings();
  return getSetting("panel_side") === "left";
};

const HeaderButton: React.FC<{
  label: string;
  onClick: () => void;
  pressed?: boolean;
  children: React.ReactNode;
}> = ({ label, onClick, pressed, children }) => (
  <button
    type="button"
    className="ws-icon"
    title={label}
    aria-label={label}
    aria-pressed={pressed}
    onClick={onClick}
  >
    {children}
  </button>
);

const Setup: React.FC = () => {
  const { t } = useTranslation();
  const openSettings = useViewStore((s) => s.openSettings);
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="ws-setup -mx-3 min-h-0 flex-1 divide-y divide-line overflow-y-auto">
        <ShortcutInput shortcutId="transcribe" grouped />
        <ShortcutActivationSetting grouped />
        <MicrophoneSelector grouped />
        <ShowOverlay grouped />
        <PanelSideSetting />
        <PanelOnTopSetting />
      </div>
      <button
        type="button"
        className="ws-btn"
        onClick={() => openSettings("dictation")}
      >
        {t("workspace.settings.all")}
      </button>
    </div>
  );
};

export const SidePanel: React.FC = () => {
  const { t } = useTranslation();
  const { tab, openTab, openPage, openProject, setView, setArranging } =
    useViewStore();
  const left = useDockedLeft();
  const activeId = useProjects((s) => s.activeId);
  // Null too when the active project is being deleted.
  const projectId = useProjectName(activeId) === undefined ? null : activeId;
  const note = useSelectedNote();
  const keys = useDictationKeys();
  const intoNote = tab === "notes" && note !== undefined;
  const Tuck = left ? PanelLeftClose : PanelRightClose;

  return (
    <aside className={BUBBLE}>
      <header className="ws-compact flex items-center px-2 pb-1 pt-2">
        <Brand className="me-auto !gap-2 !px-1.5 !text-[15px] [&_svg]:w-9" />
        <HeaderButton
          label={t("workspace.tabs.setup")}
          pressed={tab === "setup"}
          onClick={() => openTab(tab === "setup" ? "transcripts" : "setup")}
        >
          <Settings size={16} />
        </HeaderButton>
        <HeaderButton
          label={t("workspace.arrange.start")}
          onClick={() => void setArranging(true)}
        >
          <Move size={15} />
        </HeaderButton>
        <HeaderButton
          label={t("workspace.panel.full")}
          onClick={() => {
            const notes = tab === "notes";
            if (projectId === null) openPage(notes ? "notes" : "home");
            else openProject(projectId, notes ? "notes" : "transcripts");
          }}
        >
          <Maximize2 size={16} />
        </HeaderButton>
        <HeaderButton
          label={t("workspace.panel.tuck")}
          onClick={() => setView("slim")}
        >
          <Tuck size={17} />
        </HeaderButton>
        <HeaderButton
          label={t("workspace.panel.close")}
          onClick={() => void commands.closeMainWindow()}
        >
          <X size={17} />
        </HeaderButton>
      </header>
      <nav
        aria-label={t("workspace.panel.tabs")}
        className="flex gap-0.5 px-2.5 pb-2.5"
      >
        {TABS.map(({ id }) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => openTab(id)}
            className="ws-nav h-8 flex-1 justify-center text-sm"
          >
            {t(`workspace.tabs.${id}`)}
          </button>
        ))}
      </nav>
      <div className="flex min-h-0 flex-1 flex-col gap-2 px-3">
        {tab !== "setup" && <ProjectBar />}
        {tab === "transcripts" && (
          <>
            <PanelTools />
            <div className="-mx-2 min-h-0 flex-1 overflow-y-auto">
              <TranscriptList layout="panel" projectId={projectId} />
            </div>
          </>
        )}
        {tab === "notes" && <NotesTab projectId={projectId} />}
        {tab === "setup" && <Setup />}
      </div>
      <footer className="space-y-1.5 px-3 pb-3 pt-2">
        {tab !== "setup" && (
          <TalkButton
            intoNote={intoNote}
            title={
              keys &&
              t(intoNote ? "workspace.talk.intoNote" : "workspace.talk.hint", {
                keys,
              })
            }
          />
        )}
        <div className="flex justify-center text-small empty:hidden">
          <NoticeChip />
        </div>
      </footer>
      <ArrangeCover />
    </aside>
  );
};

/** The panel tucked down to a small toolbar. */
export const Toolbar: React.FC = () => {
  const { t } = useTranslation();
  const { openTab, setView, setArranging } = useViewStore();
  const left = useDockedLeft();
  const Open = left ? PanelLeftOpen : PanelRightOpen;
  return (
    <aside className={`${BUBBLE} items-center justify-between py-1.5`}>
      <HeaderButton
        label={t("workspace.panel.open")}
        onClick={() => setView("panel")}
      >
        <Open size={17} />
      </HeaderButton>
      <TalkIcon />
      {TABS.map(({ id, icon: Icon }) => (
        <HeaderButton
          key={id}
          label={t(`workspace.tabs.${id}`)}
          onClick={() => openTab(id)}
        >
          <Icon size={18} />
        </HeaderButton>
      ))}
      <HeaderButton
        label={t("workspace.arrange.start")}
        onClick={() => void setArranging(true)}
      >
        <Move size={15} />
      </HeaderButton>
      <ArrangeCover toolbar />
    </aside>
  );
};
