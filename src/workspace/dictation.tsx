import React from "react";
import { useTranslation } from "react-i18next";
import { Mic, Square } from "lucide-react";
import { create } from "zustand";
import { commands, events } from "@/bindings";
import i18n from "@/i18n";
import { useSettings } from "@/hooks/useSettings";
import { useOsType } from "@/hooks/useOsType";
import { formatKeyCombination } from "@/lib/utils/keyboard";
import { flash } from "./flash";

export const useRecording = create<{ recording: boolean }>()(() => ({
  recording: false,
}));

let listening = false;
export const initRecordingState = () => {
  if (listening) return;
  listening = true;
  void events.recordingStateEvent.listen(({ payload: { phase } }) =>
    useRecording.setState({
      recording: phase === "started" || phase === "locked",
    }),
  );
};

export const NOTE_BODY_ID = "note-body";

/** The dictation shortcut as text, such as "Ctrl + Space". */
export const useDictationKeys = () => {
  const { getSetting } = useSettings();
  const osType = useOsType();
  const binding = getSetting("bindings")?.transcribe?.current_binding ?? "";
  return formatKeyCombination(binding, osType);
};

/** Starts or finishes a dictation, into the open note or the app behind. */
const toggleDictation = async (intoNote: boolean) => {
  // The transcript is pasted wherever the caret is, so put it in the note.
  const body = document.getElementById(
    NOTE_BODY_ID,
  ) as HTMLTextAreaElement | null;
  const keepFocus = intoNote && body !== null;
  if (keepFocus && document.activeElement !== body) {
    body.focus();
    body.setSelectionRange(body.value.length, body.value.length);
  }
  const result = await commands.toggleDictation(keepFocus);
  if (result.status === "error") {
    console.error("Failed to toggle dictation:", result.error);
  }
};

/** The toolbar's Talk button. */
export const TalkIcon: React.FC = () => {
  const { t } = useTranslation();
  const recording = useRecording((s) => s.recording);
  const label = recording
    ? t("workspace.talk.done")
    : t("workspace.talk.start");
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => void toggleDictation(false)}
      className="ws-btn ws-btn-primary size-10 !p-0"
    >
      {recording ? <Square size={16} /> : <Mic size={18} />}
    </button>
  );
};

interface TalkButtonProps {
  /** Dictate into the open note instead of the app behind this window. */
  intoNote?: boolean;
  className?: string;
  title?: string;
}

export const TalkButton: React.FC<TalkButtonProps> = ({
  intoNote = false,
  className = "",
  title,
}) => {
  const { t } = useTranslation();
  const recording = useRecording((s) => s.recording);

  return (
    <div className={`flex gap-2 ${className}`}>
      <button
        type="button"
        title={title}
        // Keep the caret where it is in the note.
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => void toggleDictation(intoNote)}
        className="ws-btn ws-btn-primary flex-1"
      >
        {recording ? (
          <Square size={16} aria-hidden="true" />
        ) : (
          <Mic size={17} aria-hidden="true" />
        )}
        {recording ? t("workspace.talk.done") : t("workspace.talk.start")}
      </button>
      {recording && (
        <button
          type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => void commands.cancelOperation()}
          className="ws-btn"
        >
          {t("workspace.talk.cancel")}
        </button>
      )}
    </div>
  );
};

/** Puts text into the app the user was in before this window. */
export const insertText = async (text: string) => {
  const result = await commands.insertIntoPreviousApp(text);
  if (result.status === "ok" && result.data) return;
  if (result.status === "error") {
    console.error("Failed to insert the text:", result.error);
  }
  flash(i18n.t("workspace.insertFailed"));
};
