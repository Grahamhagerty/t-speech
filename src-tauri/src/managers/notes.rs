//! Notes the user writes or dictates into, kept in their own `notes.db` so the
//! transcript database stays readable by upstream builds.

use anyhow::{anyhow, Result};
use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use specta::Type;
use std::path::PathBuf;
use tauri::AppHandle;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct Note {
    pub id: i64,
    pub title: String,
    pub body: String,
    /// Unix seconds of the last edit.
    pub updated_at: i64,
}

pub struct NotesManager {
    db_path: PathBuf,
}

impl NotesManager {
    pub fn new(app: &AppHandle) -> Result<Self> {
        let dir = crate::portable::app_data_dir(app)?;
        std::fs::create_dir_all(&dir)?;
        Self::open(dir.join("notes.db"))
    }

    fn open(db_path: PathBuf) -> Result<Self> {
        let manager = Self { db_path };
        manager.connection()?.execute_batch(
            "CREATE TABLE IF NOT EXISTS notes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                body TEXT NOT NULL,
                updated_at INTEGER NOT NULL
            );",
        )?;
        Ok(manager)
    }

    fn connection(&self) -> Result<Connection> {
        Ok(Connection::open(&self.db_path)?)
    }

    fn map_note(row: &rusqlite::Row<'_>) -> rusqlite::Result<Note> {
        Ok(Note {
            id: row.get("id")?,
            title: row.get("title")?,
            body: row.get("body")?,
            updated_at: row.get("updated_at")?,
        })
    }

    /// Every note, most recently edited first.
    pub fn list(&self) -> Result<Vec<Note>> {
        let conn = self.connection()?;
        let mut stmt = conn.prepare(
            "SELECT id, title, body, updated_at FROM notes ORDER BY updated_at DESC, id DESC",
        )?;
        let notes = stmt
            .query_map([], Self::map_note)?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(notes)
    }

    pub fn create(&self, title: &str, body: &str) -> Result<Note> {
        let conn = self.connection()?;
        let updated_at = Utc::now().timestamp();
        conn.execute(
            "INSERT INTO notes (title, body, updated_at) VALUES (?1, ?2, ?3)",
            params![title, body, updated_at],
        )?;
        Ok(Note {
            id: conn.last_insert_rowid(),
            title: title.to_string(),
            body: body.to_string(),
            updated_at,
        })
    }

    pub fn update(&self, id: i64, title: &str, body: &str) -> Result<Note> {
        let conn = self.connection()?;
        conn.execute(
            "UPDATE notes SET title = ?1, body = ?2, updated_at = ?3 WHERE id = ?4",
            params![title, body, Utc::now().timestamp(), id],
        )?;
        conn.query_row(
            "SELECT id, title, body, updated_at FROM notes WHERE id = ?1",
            [id],
            Self::map_note,
        )
        .optional()?
        .ok_or_else(|| anyhow!("Note {id} not found"))
    }

    pub fn delete(&self, id: i64) -> Result<()> {
        self.connection()?
            .execute("DELETE FROM notes WHERE id = ?1", [id])?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn notes_survive_reopening() {
        let dir = tempfile::tempdir().expect("temp dir");
        let path = dir.path().join("notes.db");
        let notes = NotesManager::open(path.clone()).expect("open");
        let kept = notes.create("Kept", "one").expect("create");
        let gone = notes.create("Gone", "two").expect("create");
        notes.update(kept.id, "Kept", "one more").expect("update");
        notes.delete(gone.id).expect("delete");

        let notes = NotesManager::open(path).expect("reopen");
        let all = notes.list().expect("list");
        assert_eq!(all.len(), 1);
        assert_eq!(all[0].body, "one more");
        assert!(notes.update(gone.id, "", "").is_err());
    }
}
