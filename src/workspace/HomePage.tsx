import React from "react";
import { useTranslation } from "react-i18next";
import { Copy, FilePlus, NotebookPen, RotateCcw } from "lucide-react";
import { commands } from "@/bindings";
import { pickAndTranscribeFiles } from "@/components/settings/history/transcribeFiles";
import { useSettings } from "@/hooks/useSettings";
import { useModelStore } from "@/stores/modelStore";
import { notify } from "@/stores/noticeStore";
import { useTranscriptionJobsStore } from "@/stores/transcriptionJobsStore";
import { useAppearance } from "./appearance";
import { TalkButton, useDictationKeys } from "./dictation";
import { saveAsNote } from "./notesStore";
import {
  copyText,
  TranscriptList,
  TranscriptTools,
  useDates,
} from "./Transcripts";
import { entryText, useTranscripts } from "./transcriptsStore";
import { useViewStore } from "./viewStore";

const wordCount = (text: string) => text.match(/\S+/g)?.length ?? 0;

const StatusLink: React.FC<{
  label: string;
  value: string;
  onClick: () => void;
}> = ({ label, value, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="max-w-full cursor-pointer truncate rounded-sm hover:text-text"
  >
    {label}{" "}
    <span className="text-ink-2 underline decoration-line-strong underline-offset-4">
      {value}
    </span>
  </button>
);

export const HomePage: React.FC = () => {
  const { t } = useTranslation();
  const { time, day } = useDates();
  const { getSetting } = useSettings();
  const { currentModel, models } = useModelStore();
  const entries = useTranscripts((s) => s.entries);
  const appName = useAppearance((s) => s.appName);
  const openSettings = useViewStore((s) => s.openSettings);
  const keys = useDictationKeys();

  const latest = entries[0];
  const latestText = latest ? entryText(latest) : "";
  const busy = useTranscriptionJobsStore((s) =>
    latest ? s.jobs[latest.id] !== undefined : false,
  );
  const today = t("workspace.today");
  const words = entries
    .filter((entry) => day(entry.timestamp) === today && !entry.source_name)
    .reduce((sum, entry) => sum + wordCount(entryText(entry)), 0);
  const source =
    latest?.source_name ??
    (latest?.app_name === "~" ? appName : latest?.app_name);

  const microphone = getSetting("selected_microphone");
  const modelName = models.find((model) => model.id === currentModel)?.name;

  const addFile = async () => {
    try {
      await pickAndTranscribeFiles();
    } catch (error) {
      console.error("Failed to pick a file to transcribe:", error);
      notify({ title: t("settings.history.transcribeFailed") });
    }
  };

  return (
    <div className="mx-auto max-w-[920px] px-8 pb-12 pt-7">
      <header className="flex items-center gap-2.5">
        <h1 className="flex-1 text-title font-semibold tracking-tight">
          {t("workspace.nav.home")}
        </h1>
        <button type="button" className="ws-btn" onClick={addFile}>
          <FilePlus size={16} aria-hidden="true" />
          {t("workspace.home.file")}
        </button>
        <TalkButton />
      </header>
      <div className="mb-6 mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-3">
        {keys && <span>{t("workspace.home.shortcut", { keys })}</span>}
        <StatusLink
          label={t("workspace.home.microphone")}
          value={
            !microphone || microphone.toLowerCase() === "default"
              ? t("workspace.home.defaultMicrophone")
              : microphone
          }
          onClick={() => openSettings("audio")}
        />
        <StatusLink
          label={t("workspace.home.model")}
          value={modelName ?? t("workspace.home.noModel")}
          onClick={() => openSettings("models")}
        />
      </div>

      {latest && !busy && latestText && (
        <section className="rounded-panel border border-line bg-panel px-5 pb-4 pt-5">
          <div className="flex justify-between gap-4 text-small text-ink-3">
            <h2 className="truncate font-normal">
              {[
                t("workspace.home.latest"),
                day(latest.timestamp) === today ? null : day(latest.timestamp),
                time(latest.timestamp),
                source,
              ]
                .filter(Boolean)
                .join(", ")}
            </h2>
            {words > 0 && (
              <span className="shrink-0">
                {t("workspace.home.words", { n: words.toLocaleString() })}
              </span>
            )}
          </div>
          <p className="my-3 max-h-56 select-text overflow-y-auto whitespace-pre-wrap text-[19px] leading-normal [overflow-wrap:anywhere]">
            {latestText}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="ws-btn ws-btn-primary"
              onClick={() => void copyText(latestText)}
            >
              <Copy size={16} aria-hidden="true" />
              {t("workspace.copy")}
            </button>
            <button
              type="button"
              className="ws-btn"
              onClick={() => void saveAsNote(latestText)}
            >
              <NotebookPen size={16} aria-hidden="true" />
              {t("workspace.transcripts.saveAsNote")}
            </button>
            <button
              type="button"
              className="ws-btn"
              onClick={() =>
                void commands.retryHistoryEntryTranscription(latest.id)
              }
            >
              <RotateCcw size={16} aria-hidden="true" />
              {t("workspace.transcripts.again")}
            </button>
          </div>
        </section>
      )}

      <div className="mb-1 mt-7">
        <TranscriptTools />
      </div>
      <TranscriptList
        layout="full"
        skipId={latestText && !busy ? latest?.id : undefined}
      />
    </div>
  );
};
