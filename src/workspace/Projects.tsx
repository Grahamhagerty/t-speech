import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Check,
  ChevronDown,
  Folder,
  FolderOpen,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { Dialog } from "@/components/ui";
import { TalkButton } from "./dictation";
import { NotesPage } from "./Notes";
import { useNotes } from "./notesStore";
import {
  useProjectName,
  useProjects,
  type ProjectInfo,
  type ProjectTarget,
} from "./projectsStore";
import { FileButton, TranscriptList, TranscriptTools } from "./Transcripts";
import { useTranscripts } from "./transcriptsStore";
import { useViewStore, type ProjectTab } from "./viewStore";

const MAX_NAME = 60;

const currentProject = (target: ProjectTarget, activeId: number | null) =>
  target.kind === "entry" || target.kind === "note"
    ? target.item.project_id
    : activeId;

/** Picks or creates a project for a transcript, a note, or new items. */
export const ProjectDialog: React.FC = () => {
  const { t } = useTranslation();
  const { target, setTarget, projects, activeId, assign, create } =
    useProjects();
  const openProject = useViewStore((s) => s.openProject);
  const [name, setName] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const creating = target?.kind === "new";

  useEffect(() => setName(""), [target]);

  if (!target) return null;
  const current = currentProject(target, activeId);
  // A project that was just deleted leaves its items looking unfiled.
  const selected = projects.some((p) => p.id === current) ? current : null;
  const choose = (id: number | null) => {
    setTarget(null);
    if (id !== selected) void assign(target, id);
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    const project = await create(name);
    if (!project) return;
    if (creating) {
      setTarget(null);
      openProject(project.id);
    } else {
      choose(project.id);
    }
  };

  const options: { id: number | null; name: string }[] = [
    {
      id: null,
      name: t(
        target.kind === "active"
          ? "workspace.projects.all"
          : "workspace.projects.none",
      ),
    },
    ...projects,
  ];

  return (
    <Dialog
      open
      onOpenChange={() => setTarget(null)}
      title={t(
        creating
          ? "workspace.projects.new"
          : target.kind === "active"
            ? "workspace.projects.title"
            : "workspace.projects.move",
      )}
      closeLabel={t("common.close")}
      initialFocusRef={creating || !projects.length ? inputRef : undefined}
    >
      <div className="space-y-3">
        {target.kind !== "note" && (
          <p className="text-sm text-ink-2">
            {t(
              target.kind === "active"
                ? "workspace.projects.pickHint"
                : "workspace.projects.keepHint",
            )}
          </p>
        )}
        {!creating && projects.length > 0 && (
          <div className="-mx-1 max-h-64 space-y-0.5 overflow-y-auto">
            {options.map((option) => (
              <button
                key={option.id ?? "none"}
                type="button"
                aria-pressed={option.id === selected}
                onClick={() => choose(option.id)}
                className="ws-nav h-10 w-full px-2.5 text-start"
              >
                {option.id === null ? (
                  <span className="w-4 shrink-0" />
                ) : (
                  <Folder size={16} aria-hidden="true" className="shrink-0" />
                )}
                <span className="min-w-0 flex-1 truncate">{option.name}</span>
                {option.id === selected && (
                  <Check size={16} aria-hidden="true" className="shrink-0" />
                )}
              </button>
            ))}
          </div>
        )}
        <form onSubmit={submit} className="flex gap-2">
          <input
            ref={inputRef}
            value={name}
            maxLength={MAX_NAME}
            placeholder={t("workspace.projects.name")}
            aria-label={t("workspace.projects.name")}
            onChange={(event) => setName(event.target.value)}
            className="ws-field min-w-0"
          />
          <button
            type="submit"
            className="ws-btn ws-btn-primary shrink-0"
            disabled={!name.trim()}
          >
            <Plus size={16} aria-hidden="true" />
            {t("workspace.projects.create")}
          </button>
        </form>
      </div>
    </Dialog>
  );
};

/** An item's project, which opens it. */
export const ProjectTag: React.FC<{ id: number | null }> = ({ id }) => {
  const name = useProjectName(id);
  const openProject = useViewStore((s) => s.openProject);
  if (id === null || name === undefined) return null;
  return (
    <button
      type="button"
      onClick={() => openProject(id, "transcripts")}
      className="flex min-w-0 cursor-pointer items-center gap-1.5 rounded-sm text-accent-ink hover:underline"
    >
      <Folder size={13} aria-hidden="true" className="shrink-0" />
      <span className="truncate">{name}</span>
    </button>
  );
};

/** The side panel's project: what it shows and where new items go. */
export const ProjectBar: React.FC = () => {
  const { t } = useTranslation();
  const { activeId, setActive, setTarget } = useProjects();
  const name = useProjectName(activeId);
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        aria-pressed={name !== undefined}
        title={t("workspace.projects.pickHint")}
        onClick={() => setTarget({ kind: "active" })}
        className="ws-nav h-8 min-w-0 flex-1 !gap-2 px-2 text-sm"
      >
        <Folder size={15} aria-hidden="true" className="shrink-0" />
        <span className="truncate">{name ?? t("workspace.projects.all")}</span>
        <ChevronDown size={14} aria-hidden="true" className="shrink-0" />
        {name !== undefined && (
          <span className="ms-auto shrink-0 text-small font-normal text-accent-ink">
            {t("workspace.projects.active")}
          </span>
        )}
      </button>
      {name !== undefined && (
        <button
          type="button"
          className="ws-icon"
          title={t("workspace.projects.all")}
          aria-label={t("workspace.projects.all")}
          onClick={() => void setActive(null)}
        >
          <X size={16} />
        </button>
      )}
    </div>
  );
};

/** The full window's list of projects, under its pages. */
export const ProjectNav: React.FC = () => {
  const { t } = useTranslation();
  const { projects, activeId, setTarget } = useProjects();
  const { page, openProject } = useViewStore();
  return (
    <section className="mt-5 flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between ps-2.5">
        <h2 className="text-small font-normal text-ink-3">
          {t("workspace.projects.title")}
        </h2>
        <button
          type="button"
          className="ws-icon"
          title={t("workspace.projects.new")}
          aria-label={t("workspace.projects.new")}
          onClick={() => setTarget({ kind: "new" })}
        >
          <Plus size={16} />
        </button>
      </div>
      <div className="-mx-1 min-h-0 flex-1 space-y-0.5 overflow-y-auto px-1 py-1">
        {projects.map((project) => {
          const open = page === "project" && project.id === activeId;
          const Icon = open ? FolderOpen : Folder;
          return (
            <button
              key={project.id}
              type="button"
              aria-current={open ? "page" : undefined}
              onClick={() => openProject(project.id)}
              className="ws-nav h-9 w-full px-2.5 text-start"
            >
              <Icon size={17} aria-hidden="true" className="shrink-0" />
              <span className="min-w-0 flex-1 truncate">{project.name}</span>
              {!open && project.id === activeId && (
                <span
                  role="img"
                  title={t("workspace.projects.active")}
                  aria-label={t("workspace.projects.active")}
                  className="size-1.5 shrink-0 rounded-full bg-logo-primary"
                />
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
};

const ProjectTitle: React.FC<{ project: ProjectInfo }> = ({ project }) => {
  const { t } = useTranslation();
  const rename = useProjects((s) => s.rename);
  const [name, setName] = useState(project.name);
  const save = () => {
    const next = name.trim();
    setName(next || project.name);
    if (next && next !== project.name) void rename(project.id, next);
  };
  return (
    <input
      value={name}
      maxLength={MAX_NAME}
      aria-label={t("workspace.projects.name")}
      onChange={(event) => setName(event.target.value)}
      onBlur={save}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
      }}
      className="ws-text -ms-2 min-w-0 flex-1 rounded-lg px-2 text-title font-semibold tracking-tight hover:bg-panel focus:bg-panel"
    />
  );
};

const TABS: ProjectTab[] = ["transcripts", "notes"];

/** The open project: its transcripts, or its notes to read and edit. */
export const ProjectPage: React.FC<{ project: ProjectInfo }> = ({
  project,
}) => {
  const { t } = useTranslation();
  const remove = useProjects((s) => s.remove);
  const tab = useViewStore((s) => s.projectTab);
  const inProject = (item: { project_id: number | null }) =>
    item.project_id === project.id;
  const counts = {
    transcripts: useTranscripts((s) => s.entries.filter(inProject).length),
    notes: useNotes((s) => s.notes.filter(inProject).length),
  };

  return (
    <div className="flex h-full flex-col">
      <header className="shrink-0 border-b border-line px-8 pb-2.5 pt-7">
        <div className="flex min-h-10 items-center gap-2.5">
          <ProjectTitle key={project.id} project={project} />
          <button
            type="button"
            className="ws-icon"
            title={t("workspace.projects.delete")}
            aria-label={t("workspace.projects.delete")}
            onClick={() => remove(project)}
          >
            <Trash2 size={16} />
          </button>
          {tab === "transcripts" && <FileButton />}
          {/* A note has its own, which talks into the note. */}
          {(tab === "transcripts" || counts.notes === 0) && <TalkButton />}
        </div>
        <p className="mb-4 mt-1.5 text-sm text-ink-3">
          {t("workspace.projects.pickHint")}
        </p>
        <nav aria-label={project.name} className="-ms-2.5 flex gap-1">
          {TABS.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={tab === id}
              onClick={() => useViewStore.setState({ projectTab: id })}
              className="ws-nav h-9 !gap-2 px-3"
            >
              {t(`workspace.tabs.${id}`)}
              <span className="text-small font-normal tabular-nums text-ink-3">
                {counts[id]}
              </span>
            </button>
          ))}
        </nav>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === "notes" ? (
          <NotesPage key={project.id} projectId={project.id} />
        ) : (
          <div className="mx-auto max-w-[920px] px-8 pb-12 pt-5">
            <TranscriptTools />
            <TranscriptList layout="full" projectId={project.id} />
          </div>
        )}
      </div>
    </div>
  );
};
