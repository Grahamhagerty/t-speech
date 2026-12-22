import React, { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { convertFileSrc } from "@tauri-apps/api/core";
import {
  Bookmark,
  Copy,
  FilePlus,
  Folder,
  NotebookPen,
  Play,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { commands, type HistoryEntry } from "@/bindings";
import { copyToClipboard } from "@/components/settings/history/clipboard";
import {
  pickAndTranscribeFiles,
  useFileReadsStore,
} from "@/components/settings/history/transcribeFiles";
import { AudioPlayer } from "@/components/ui/AudioPlayer";
import { notify } from "@/stores/noticeStore";
import {
  useTranscriptionJobsStore,
  type ActiveJobStatus,
} from "@/stores/transcriptionJobsStore";
import i18n from "@/i18n";
import { useAppearance } from "./appearance";
import { insertText } from "./dictation";
import { flash } from "./flash";
import { addToOpenNote, saveAsNote } from "./notesStore";
import { ProjectTag } from "./Projects";
import { useProjectName, useProjects } from "./projectsStore";
import { entryText, useTranscripts, type Filter } from "./transcriptsStore";

// Rows drawn at first and added each time the end comes into view.
const PAGE = 60;
const FILTERS: Filter[] = ["all", "pinned", "retry"];

export const copyText = async (text: string) => {
  if (await copyToClipboard(text)) flash(i18n.t("workspace.copied"));
  else notify({ title: i18n.t("settings.history.copyError") });
};

const dayStart = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

export const useDates = () => {
  const { t, i18n: current } = useTranslation();
  const locale = current.language;
  return {
    time: (seconds: number) =>
      new Date(seconds * 1000).toLocaleTimeString(locale, {
        hour: "numeric",
        minute: "2-digit",
      }),
    day: (seconds: number) => {
      const date = new Date(seconds * 1000);
      // Rounded: a day can be 23 or 25 hours long.
      const days = Math.round((dayStart(new Date()) - dayStart(date)) / 864e5);
      if (days === 0) return t("workspace.today");
      if (days === 1) return t("workspace.yesterday");
      return date.toLocaleDateString(locale, {
        weekday: days < 7 ? "long" : undefined,
        month: days < 7 ? undefined : "long",
        day: days < 7 ? undefined : "numeric",
      });
    },
  };
};

/** Where an entry's words went, or the file they came from. */
const useSource = (entry: HistoryEntry) => {
  const appName = useAppearance((s) => s.appName);
  if (entry.source_name) return entry.source_name;
  return entry.app_name === "~" ? appName : entry.app_name;
};

const useJobText = (job: ActiveJobStatus | undefined) => {
  const { t } = useTranslation();
  if (!job) return null;
  if (job.state === "queued") return t("settings.history.waiting");
  return job.percent > 0
    ? t("settings.history.transcribingPercent", { percent: job.percent })
    : t("settings.history.transcribing");
};

const IconButton: React.FC<{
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

const ProjectButton: React.FC<{ entry: HistoryEntry }> = ({ entry }) => {
  const { t } = useTranslation();
  const setTarget = useProjects((s) => s.setTarget);
  return (
    <IconButton
      label={t("workspace.projects.move")}
      onClick={() => setTarget({ kind: "entry", item: entry })}
    >
      <Folder size={16} />
    </IconButton>
  );
};

const useRecordingPlayer = (entry: HistoryEntry) => {
  const { t } = useTranslation();
  const [src, setSrc] = useState<string | null>(null);
  const toggle = async () => {
    if (src) {
      setSrc(null);
      return;
    }
    const result = await commands.getAudioFilePath(entry.file_name);
    if (result.status === "ok") setSrc(convertFileSrc(result.data, "asset"));
    else notify({ title: t("workspace.transcripts.noAudio") });
  };
  return {
    toggle,
    player: src ? (
      <AudioPlayer src={src} autoPlay className="mt-2 w-full" />
    ) : null,
  };
};

const EntryText: React.FC<{
  entry: HistoryEntry;
  job?: ActiveJobStatus;
  clamp: string;
}> = ({ entry, job, clamp }) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const jobText = useJobText(job);
  const text = entryText(entry);

  if (jobText) {
    return <p className="text-ink-3 motion-safe:animate-pulse">{jobText}</p>;
  }
  if (!text) {
    return (
      <p className="text-error">
        {entry.source_name
          ? t("workspace.transcripts.notTranscribed")
          : t("workspace.transcripts.empty")}
      </p>
    );
  }
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={() => setOpen(!open)}
      className={`w-full cursor-pointer whitespace-pre-wrap text-start [overflow-wrap:anywhere] ${open ? "" : clamp}`}
    >
      {text}
    </button>
  );
};

interface RowProps {
  entry: HistoryEntry;
  first: boolean;
  /** The list shows one project, so naming it on each row is noise. */
  inProject: boolean;
}

/** An entry in the side panel: text over one line of actions. */
const PanelRow: React.FC<RowProps> = ({ entry, first, inProject }) => {
  const { t } = useTranslation();
  const { time, day } = useDates();
  const job = useTranscriptionJobsStore((s) => s.jobs[entry.id]);
  const { togglePinned, remove } = useTranscripts.getState();
  const source = useSource(entry);
  const project = useProjectName(inProject ? null : entry.project_id);
  const text = entryText(entry);
  const today = day(entry.timestamp) === t("workspace.today");
  const when = today ? time(entry.timestamp) : day(entry.timestamp);

  return (
    <li className="group rounded-card px-2 pb-1.5 pt-3 hover:bg-panel">
      <EntryText
        entry={entry}
        job={job}
        clamp={first ? "line-clamp-5" : "line-clamp-2"}
      />
      <div className="mt-0.5 flex items-center">
        <span className="min-w-0 flex-1 truncate text-small text-ink-3">
          {[when, source, project].filter(Boolean).join(", ")}
        </span>
        {job ? (
          <IconButton
            label={t("settings.history.cancelTranscription")}
            onClick={() =>
              void commands.cancelHistoryEntryTranscription(entry.id)
            }
          >
            <X size={16} />
          </IconButton>
        ) : text ? (
          <>
            <span className="hidden group-focus-within:flex group-hover:flex">
              <IconButton
                label={t("workspace.delete")}
                onClick={() => remove(entry)}
              >
                <Trash2 size={16} />
              </IconButton>
              <ProjectButton entry={entry} />
              <IconButton
                label={t("workspace.transcripts.addToNote")}
                onClick={() => void addToOpenNote(text)}
              >
                <NotebookPen size={16} />
              </IconButton>
            </span>
            <IconButton
              label={entry.saved ? t("workspace.unpin") : t("workspace.pin")}
              pressed={entry.saved}
              onClick={() => void togglePinned(entry.id)}
            >
              <Bookmark
                size={16}
                fill={entry.saved ? "currentColor" : "none"}
              />
            </IconButton>
            <button
              type="button"
              className="h-[34px] cursor-pointer rounded-lg px-2 text-sm font-medium hover:bg-hover"
              title={t("workspace.insertHint")}
              onClick={() => void insertText(text)}
            >
              {t("workspace.insert")}
            </button>
            <button
              type="button"
              className="h-[34px] cursor-pointer rounded-lg px-2 text-sm font-medium text-accent-ink hover:bg-hover"
              onClick={() => void copyText(text)}
            >
              {t("workspace.copy")}
            </button>
          </>
        ) : (
          <>
            <IconButton
              label={t("workspace.delete")}
              onClick={() => remove(entry)}
            >
              <Trash2 size={16} />
            </IconButton>
            <button
              type="button"
              className="h-[34px] cursor-pointer rounded-lg px-2 text-sm font-medium text-accent-ink hover:bg-hover"
              onClick={() =>
                void commands.retryHistoryEntryTranscription(entry.id)
              }
            >
              {t("workspace.retry")}
            </button>
          </>
        )}
      </div>
    </li>
  );
};

/** An entry in the full window: time, text, and actions on one row. */
const FullRow: React.FC<RowProps> = ({ entry, inProject }) => {
  const { t } = useTranslation();
  const { time } = useDates();
  const job = useTranscriptionJobsStore((s) => s.jobs[entry.id]);
  const { togglePinned, remove } = useTranscripts.getState();
  const source = useSource(entry);
  const text = entryText(entry);
  const { toggle, player } = useRecordingPlayer(entry);

  return (
    <li className="group grid grid-cols-[74px_minmax(0,1fr)_auto] items-start gap-3.5 border-b border-line py-3">
      <time className="pt-0.5 text-small tabular-nums text-ink-3">
        {time(entry.timestamp)}
      </time>
      <div className="min-w-0">
        <EntryText entry={entry} job={job} clamp="line-clamp-2" />
        <div className="mt-0.5 flex items-center gap-3 text-small text-ink-3 empty:hidden">
          {source && <span className="truncate">{source}</span>}
          {!inProject && <ProjectTag id={entry.project_id} />}
        </div>
        {player}
      </div>
      <div className="-my-1 flex items-center">
        {job ? (
          <IconButton
            label={t("settings.history.cancelTranscription")}
            onClick={() =>
              void commands.cancelHistoryEntryTranscription(entry.id)
            }
          >
            <X size={16} />
          </IconButton>
        ) : (
          <>
            <span className="flex opacity-0 focus-within:opacity-100 group-hover:opacity-100">
              <IconButton
                label={t("workspace.transcripts.play")}
                onClick={() => void toggle()}
              >
                <Play size={16} />
              </IconButton>
              <ProjectButton entry={entry} />
              {text && (
                <IconButton
                  label={t("workspace.transcripts.saveAsNote")}
                  onClick={() => void saveAsNote(text, entry.project_id)}
                >
                  <NotebookPen size={16} />
                </IconButton>
              )}
              <IconButton
                label={t("workspace.transcripts.again")}
                onClick={() =>
                  void commands.retryHistoryEntryTranscription(entry.id)
                }
              >
                <RotateCcw size={16} />
              </IconButton>
              <IconButton
                label={t("workspace.delete")}
                onClick={() => remove(entry)}
              >
                <Trash2 size={16} />
              </IconButton>
            </span>
            <IconButton
              label={entry.saved ? t("workspace.unpin") : t("workspace.pin")}
              pressed={entry.saved}
              onClick={() => void togglePinned(entry.id)}
            >
              <Bookmark
                size={16}
                fill={entry.saved ? "currentColor" : "none"}
              />
            </IconButton>
            {text && (
              <IconButton
                label={t("workspace.copy")}
                onClick={() => void copyText(text)}
              >
                <Copy size={16} />
              </IconButton>
            )}
          </>
        )}
      </div>
    </li>
  );
};

export const SearchField: React.FC<{
  value: string;
  onChange: (value: string) => void;
  label: string;
}> = ({ value, onChange, label }) => (
  <label className="relative block min-w-0 flex-1">
    <Search
      size={16}
      aria-hidden="true"
      className="absolute start-3 top-[11px] text-ink-3"
    />
    <input
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={label}
      aria-label={label}
      className="ws-field ps-9"
    />
  </label>
);

/** The side panel's search, with room only for the pinned filter. */
export const PanelTools: React.FC = () => {
  const { t } = useTranslation();
  const { query, filter, setQuery, setFilter } = useTranscripts();
  const pinned = filter === "pinned";
  return (
    <div className="flex items-center gap-1">
      <SearchField
        value={query}
        onChange={setQuery}
        label={t("workspace.transcripts.search")}
      />
      <IconButton
        label={t("workspace.transcripts.filters.pinned")}
        pressed={pinned}
        onClick={() => setFilter(pinned ? "all" : "pinned")}
      >
        <Bookmark size={16} fill={pinned ? "currentColor" : "none"} />
      </IconButton>
    </div>
  );
};

/** Transcribes files the user picks, into the open project if there is one. */
export const FileButton: React.FC = () => {
  const { t } = useTranslation();
  const addFile = async () => {
    try {
      await pickAndTranscribeFiles();
    } catch (error) {
      console.error("Failed to pick a file to transcribe:", error);
      notify({ title: t("settings.history.transcribeFailed") });
    }
  };

  return (
    <button type="button" className="ws-btn" onClick={addFile}>
      <FilePlus size={16} aria-hidden="true" />
      {t("workspace.home.file")}
    </button>
  );
};

export const TranscriptTools: React.FC = () => {
  const { t } = useTranslation();
  const { query, filter, setQuery, setFilter } = useTranscripts();
  return (
    <div className="flex items-center gap-2.5">
      <SearchField
        value={query}
        onChange={setQuery}
        label={t("workspace.transcripts.search")}
      />
      <div
        role="group"
        aria-label={t("workspace.transcripts.filter")}
        className="flex gap-0.5 rounded-control border border-line bg-panel p-[3px]"
      >
        {FILTERS.map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={filter === id}
            onClick={() => setFilter(id)}
            className="ws-nav h-[30px] flex-1 justify-center whitespace-nowrap px-2.5 text-small"
          >
            {t(`workspace.transcripts.filters.${id}`)}
          </button>
        ))}
      </div>
    </div>
  );
};

export const TranscriptList: React.FC<{
  layout: "panel" | "full";
  /** Shown elsewhere on the page, so left out until searching or filtering. */
  skipId?: number;
  /** Shows only this project's. */
  projectId?: number | null;
}> = ({ layout, skipId, projectId = null }) => {
  const { t } = useTranslation();
  const { day } = useDates();
  const { entries, loading, query, filter } = useTranscripts();
  const reads = useFileReadsStore((s) => s.reads);
  const activeId = useProjects((s) => s.activeId);
  const [shown, setShown] = useState(PAGE);
  const endRef = useRef<HTMLDivElement>(null);
  // A file being read will land in the active project.
  const showReads = projectId === null || projectId === activeId;
  const browsing = !query.trim() && filter === "all";

  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return entries.filter((entry) => {
      if (projectId !== null && entry.project_id !== projectId) return false;
      if (browsing && entry.id === skipId) return false;
      if (filter === "pinned" && !entry.saved) return false;
      if (filter === "retry" && entryText(entry)) return false;
      if (!needle) return true;
      return [entryText(entry), entry.app_name, entry.source_name].some(
        (value) => value?.toLowerCase().includes(needle),
      );
    });
  }, [entries, query, filter, browsing, skipId, projectId]);

  useEffect(() => setShown(PAGE), [query, filter, projectId]);

  const more = matches.length > shown;
  useEffect(() => {
    if (!more || !endRef.current) return;
    const observer = new IntersectionObserver(([end]) => {
      if (end.isIntersecting) setShown((count) => count + PAGE);
    });
    observer.observe(endRef.current);
    return () => observer.disconnect();
  }, [more, shown]);

  if (loading) return null;
  if (matches.length === 0 && !(showReads && reads.length)) {
    if (skipId !== undefined && browsing) return null;
    return (
      <p className="px-2 py-10 text-center text-ink-3">
        {query.trim()
          ? t("workspace.transcripts.noMatch", { query: query.trim() })
          : filter === "all" && projectId !== null
            ? t("workspace.projects.empty")
            : t(`workspace.transcripts.none.${filter}`)}
      </p>
    );
  }

  const Row = layout === "panel" ? PanelRow : FullRow;
  let lastDay = "";
  return (
    <>
      <ul>
        {browsing &&
          showReads &&
          reads.map((read) => (
            <li key={`read-${read.id}`} className="px-2 py-3">
              <p className="truncate">{read.name}</p>
              <p className="text-small text-ink-3 motion-safe:animate-pulse">
                {t("settings.history.readingFile")}
              </p>
            </li>
          ))}
        {matches.slice(0, shown).map((entry, index) => {
          const entryDay = day(entry.timestamp);
          const heading = layout === "full" && entryDay !== lastDay;
          lastDay = entryDay;
          return (
            <React.Fragment key={entry.id}>
              {heading && (
                <li className="border-b border-line pb-1.5 pt-5 text-small text-ink-3">
                  {entryDay}
                </li>
              )}
              <Row
                entry={entry}
                first={index === 0 && browsing}
                inProject={projectId !== null}
              />
            </React.Fragment>
          );
        })}
      </ul>
      {more && <div ref={endRef} className="h-px" />}
    </>
  );
};
