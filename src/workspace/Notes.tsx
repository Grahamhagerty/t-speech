import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { Copy, Plus, Trash2 } from "lucide-react";
import type { Note } from "@/bindings";
import { insertText, NOTE_BODY_ID, TalkButton } from "./dictation";
import { noteTitle, useNotes, useSelectedNote } from "./notesStore";
import { copyText, SearchField, useDates } from "./Transcripts";
import { useViewStore } from "./viewStore";

const noteText = (note: Note) =>
  [note.title.trim(), note.body].filter(Boolean).join("\n\n");

const useNewNote = () => {
  const create = useNotes((s) => s.create);
  return async () => {
    await create();
    // Once the editor for it is on screen.
    requestAnimationFrame(() => document.getElementById(NOTE_BODY_ID)?.focus());
  };
};

const Editor: React.FC<{ note: Note; compact?: boolean }> = ({
  note,
  compact = false,
}) => {
  const { t } = useTranslation();
  const edit = useNotes((s) => s.edit);
  return (
    // Keyed so undo history doesn't carry from one note into the next.
    <div key={note.id} className="flex min-h-0 flex-1 flex-col">
      <input
        value={note.title}
        onChange={(event) => edit(note.id, { title: event.target.value })}
        placeholder={t("workspace.notes.untitled")}
        aria-label={t("workspace.notes.title")}
        className={`ws-text font-semibold tracking-tight ${compact ? "pb-2 text-[19px]" : "px-8 pb-1 pt-6 text-title"}`}
      />
      <textarea
        id={NOTE_BODY_ID}
        value={note.body}
        onChange={(event) => edit(note.id, { body: event.target.value })}
        placeholder={t("workspace.notes.placeholder")}
        aria-label={t("workspace.notes.body")}
        className={`ws-text min-h-0 flex-1 leading-relaxed ${compact ? "rounded-card bg-background px-4 py-3" : "px-8 pb-8 pt-1.5 text-base"}`}
      />
    </div>
  );
};

export const NotesPage: React.FC = () => {
  const { t } = useTranslation();
  const { time, day } = useDates();
  const { notes, select, remove } = useNotes();
  const selected = useSelectedNote();
  const newNote = useNewNote();
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const matches = notes.filter((note) =>
    `${note.title}\n${note.body}`.toLowerCase().includes(needle),
  );

  return (
    <div className="grid h-full grid-cols-[250px_minmax(0,1fr)]">
      <div className="flex min-h-0 flex-col border-e border-line">
        <header className="space-y-3 px-4 pb-3 pt-6">
          <div className="flex items-center justify-between">
            <h1 className="text-title font-semibold tracking-tight">
              {t("workspace.nav.notes")}
            </h1>
            <button
              type="button"
              className="ws-icon"
              title={t("workspace.notes.new")}
              aria-label={t("workspace.notes.new")}
              onClick={newNote}
            >
              <Plus size={18} />
            </button>
          </div>
          <SearchField
            value={query}
            onChange={setQuery}
            label={t("workspace.notes.search")}
          />
        </header>
        <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-6">
          {matches.map((note) => (
            <button
              key={note.id}
              type="button"
              aria-pressed={note.id === selected?.id}
              onClick={() => select(note.id)}
              className="ws-nav w-full flex-col !items-start !gap-0 px-2.5 py-2 text-start"
            >
              <span className="w-full truncate font-medium text-text">
                {noteTitle(note)}
              </span>
              <span className="w-full truncate text-small font-normal text-ink-3">
                {[day(note.updated_at), note.body.slice(0, 60)]
                  .filter(Boolean)
                  .join(", ")}
              </span>
            </button>
          ))}
          {notes.length > 0 && matches.length === 0 && (
            <p className="py-8 text-center text-ink-3">
              {t("workspace.notes.noMatch")}
            </p>
          )}
        </div>
      </div>
      {selected ? (
        <div className="flex min-h-0 min-w-0 flex-col">
          <div className="flex items-center gap-1 border-b border-line px-5 py-2.5">
            <span className="min-w-0 flex-1 truncate text-small text-ink-3">
              {t("workspace.notes.edited", {
                when: `${day(selected.updated_at)}, ${time(selected.updated_at)}`,
              })}
            </span>
            <button
              type="button"
              className="ws-icon"
              title={t("workspace.delete")}
              aria-label={t("workspace.delete")}
              onClick={() => remove(selected)}
            >
              <Trash2 size={16} />
            </button>
            <button
              type="button"
              className="ws-icon"
              title={t("workspace.copy")}
              aria-label={t("workspace.copy")}
              onClick={() => void copyText(noteText(selected))}
            >
              <Copy size={16} />
            </button>
            <TalkButton intoNote className="ms-2" />
          </div>
          <Editor note={selected} />
        </div>
      ) : (
        <NoNotes onNew={newNote} />
      )}
    </div>
  );
};

const NoNotes: React.FC<{ onNew: () => void }> = ({ onNew }) => {
  const { t } = useTranslation();
  return (
    <div className="m-auto space-y-4 p-6 text-center text-ink-3">
      <p>{t("workspace.notes.none")}</p>
      <button type="button" className="ws-btn ws-btn-primary" onClick={onNew}>
        <Plus size={16} aria-hidden="true" />
        {t("workspace.notes.new")}
      </button>
    </div>
  );
};

export const NotesTab: React.FC = () => {
  const { t } = useTranslation();
  const { notes, select } = useNotes();
  const selected = useSelectedNote();
  const newNote = useNewNote();
  const openPage = useViewStore((s) => s.openPage);

  if (!selected) return <NoNotes onNew={newNote} />;
  // The open note keeps a place among the three most recent.
  const recent = notes.slice(0, 3);
  if (!recent.includes(selected)) recent[2] = selected;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5">
      <div className="flex gap-1.5">
        {recent.map((note) => (
          <button
            key={note.id}
            type="button"
            aria-pressed={note.id === selected.id}
            onClick={() => select(note.id)}
            className="ws-nav h-[34px] min-w-0 border border-line px-3 text-sm"
          >
            <span className="truncate">{noteTitle(note)}</span>
          </button>
        ))}
        <button
          type="button"
          className="ws-icon"
          title={t("workspace.notes.new")}
          aria-label={t("workspace.notes.new")}
          onClick={newNote}
        >
          <Plus size={17} />
        </button>
      </div>
      <Editor note={selected} compact />
      <div className="flex gap-2">
        <button
          type="button"
          className="ws-btn flex-1"
          title={t("workspace.insertHint")}
          disabled={!selected.body.trim()}
          onClick={() => void insertText(selected.body)}
        >
          {t("workspace.insert")}
        </button>
        <button
          type="button"
          className="ws-btn flex-1"
          onClick={() => void copyText(noteText(selected))}
        >
          {t("workspace.copy")}
        </button>
        <button
          type="button"
          className="ws-btn flex-1"
          onClick={() => openPage("notes")}
        >
          {t("workspace.notes.all")}
        </button>
      </div>
    </div>
  );
};
