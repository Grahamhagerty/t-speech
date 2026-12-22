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
    /// The project it's filed in.
    pub project_id: Option<i64>,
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
        let conn = manager.connection()?;
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS notes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                body TEXT NOT NULL,
                updated_at INTEGER NOT NULL
            );",
        )?;
        let has_project: bool = conn.query_row(
            "SELECT COUNT(*) > 0 FROM pragma_table_info('notes') WHERE name = 'project_id'",
            [],
            |row| row.get(0),
        )?;
        if !has_project {
            conn.execute("ALTER TABLE notes ADD COLUMN project_id INTEGER", [])?;
        }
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
            project_id: row.get("project_id")?,
        })
    }

    /// Every note, most recently edited first.
    pub fn list(&self) -> Result<Vec<Note>> {
        let conn = self.connection()?;
        let mut stmt = conn.prepare(
            "SELECT id, title, body, updated_at, project_id FROM notes ORDER BY updated_at DESC, id DESC",
        )?;
        let notes = stmt
            .query_map([], Self::map_note)?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(notes)
    }

    pub fn create(&self, title: &str, body: &str, project_id: Option<i64>) -> Result<Note> {
        let conn = self.connection()?;
        let updated_at = Utc::now().timestamp();
        conn.execute(
            "INSERT INTO notes (title, body, updated_at, project_id) VALUES (?1, ?2, ?3, ?4)",
            params![title, body, updated_at, project_id],
        )?;
        Ok(Note {
            id: conn.last_insert_rowid(),
            title: title.to_string(),
            body: body.to_string(),
            updated_at,
            project_id,
        })
    }

    pub fn update(&self, id: i64, title: &str, body: &str) -> Result<Note> {
        let conn = self.connection()?;
        conn.execute(
            "UPDATE notes SET title = ?1, body = ?2, updated_at = ?3 WHERE id = ?4",
            params![title, body, Utc::now().timestamp(), id],
        )?;
        conn.query_row(
            "SELECT id, title, body, updated_at, project_id FROM notes WHERE id = ?1",
            [id],
            Self::map_note,
        )
        .optional()?
        .ok_or_else(|| anyhow!("Note {id} not found"))
    }

    /// Files a note in a project, or takes it out, without counting as an edit.
    pub fn set_project(&self, id: i64, project_id: Option<i64>) -> Result<()> {
        self.connection()?.execute(
            "UPDATE notes SET project_id = ?1 WHERE id = ?2",
            params![project_id, id],
        )?;
        Ok(())
    }

    /// Takes every note out of a deleted project.
    pub fn release_project(&self, project_id: i64) -> Result<()> {
        self.connection()?.execute(
            "UPDATE notes SET project_id = NULL WHERE project_id = ?1",
            [project_id],
        )?;
        Ok(())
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
        let kept = notes.create("Kept", "one", Some(4)).expect("create");
        let gone = notes.create("Gone", "two", None).expect("create");
        notes.update(kept.id, "Kept", "one more").expect("update");
        notes.delete(gone.id).expect("delete");

        let notes = NotesManager::open(path).expect("reopen");
        let all = notes.list().expect("list");
        assert_eq!(all.len(), 1);
        assert_eq!(all[0].body, "one more");
        assert_eq!(all[0].project_id, Some(4));
        assert!(notes.update(gone.id, "", "").is_err());

        notes.release_project(4).expect("release");
        assert_eq!(notes.list().expect("list")[0].project_id, None);
    }

    #[test]
    fn notes_from_before_projects_still_open() {
        let dir = tempfile::tempdir().expect("temp dir");
        let path = dir.path().join("notes.db");
        Connection::open(&path)
            .and_then(|conn| {
                conn.execute_batch(
                    "CREATE TABLE notes (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL,
                        body TEXT NOT NULL, updated_at INTEGER NOT NULL);
                     INSERT INTO notes (title, body, updated_at) VALUES ('Old', 'text', 1);",
                )
            })
            .expect("old database");
        let notes = NotesManager::open(path).expect("open");
        let old = notes.list().expect("list").remove(0);
        assert_eq!((old.title.as_str(), old.project_id), ("Old", None));

        notes.set_project(old.id, Some(2)).expect("file");
        let filed = notes.list().expect("list").remove(0);
        assert_eq!((filed.project_id, filed.updated_at), (Some(2), 1));
    }
}
