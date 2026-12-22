//! Projects group transcripts and notes. Those carry a project's id in their own
//! databases; the projects themselves live in `projects.db`.

use anyhow::{anyhow, Result};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use specta::Type;
use std::path::PathBuf;
use tauri::AppHandle;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct Project {
    pub id: i64,
    pub name: String,
    /// New transcripts and notes go here. At most one project is active.
    pub active: bool,
}

pub struct ProjectsManager {
    db_path: PathBuf,
}

impl ProjectsManager {
    pub fn new(app: &AppHandle) -> Result<Self> {
        let dir = crate::portable::app_data_dir(app)?;
        std::fs::create_dir_all(&dir)?;
        Self::open(dir.join("projects.db"))
    }

    fn open(db_path: PathBuf) -> Result<Self> {
        let manager = Self { db_path };
        // AUTOINCREMENT: a deleted project's id is never given to a new one.
        manager.connection()?.execute_batch(
            "CREATE TABLE IF NOT EXISTS projects (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                active BOOLEAN NOT NULL DEFAULT 0
            );",
        )?;
        Ok(manager)
    }

    fn connection(&self) -> Result<Connection> {
        Ok(Connection::open(&self.db_path)?)
    }

    /// Every project, oldest first.
    pub fn list(&self) -> Result<Vec<Project>> {
        let conn = self.connection()?;
        let mut stmt = conn.prepare("SELECT id, name, active FROM projects ORDER BY id")?;
        let projects = stmt
            .query_map([], |row| {
                Ok(Project {
                    id: row.get("id")?,
                    name: row.get("name")?,
                    active: row.get("active")?,
                })
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(projects)
    }

    pub fn create(&self, name: &str) -> Result<Project> {
        let name = Self::valid_name(name)?;
        let conn = self.connection()?;
        conn.execute("INSERT INTO projects (name) VALUES (?1)", [name])?;
        Ok(Project {
            id: conn.last_insert_rowid(),
            name: name.to_string(),
            active: false,
        })
    }

    pub fn rename(&self, id: i64, name: &str) -> Result<()> {
        self.connection()?.execute(
            "UPDATE projects SET name = ?1 WHERE id = ?2",
            params![Self::valid_name(name)?, id],
        )?;
        Ok(())
    }

    /// Makes one project active, or none.
    pub fn set_active(&self, id: Option<i64>) -> Result<()> {
        self.connection()?
            .execute("UPDATE projects SET active = (id IS ?1)", [id])?;
        Ok(())
    }

    pub fn active(&self) -> Result<Option<i64>> {
        Ok(self
            .connection()?
            .query_row("SELECT id FROM projects WHERE active", [], |row| row.get(0))
            .optional()?)
    }

    pub fn delete(&self, id: i64) -> Result<()> {
        self.connection()?
            .execute("DELETE FROM projects WHERE id = ?1", [id])?;
        Ok(())
    }

    fn valid_name(name: &str) -> Result<&str> {
        let name = name.trim();
        if name.is_empty() {
            return Err(anyhow!("A project needs a name"));
        }
        Ok(name)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn projects_survive_reopening_with_one_active() {
        let dir = tempfile::tempdir().expect("temp dir");
        let path = dir.path().join("projects.db");
        let projects = ProjectsManager::open(path.clone()).expect("open");
        let first = projects.create(" Website ").expect("create");
        let second = projects.create("Book").expect("create");
        assert!(projects.create("  ").is_err());
        assert_eq!(projects.active().expect("active"), None);

        projects.set_active(Some(first.id)).expect("activate");
        projects.set_active(Some(second.id)).expect("activate");
        projects.rename(first.id, "Site").expect("rename");

        let projects = ProjectsManager::open(path).expect("reopen");
        let all = projects.list().expect("list");
        assert_eq!((all[0].name.as_str(), all[0].active), ("Site", false));
        assert_eq!(projects.active().expect("active"), Some(second.id));

        projects.delete(second.id).expect("delete");
        assert_eq!(projects.active().expect("active"), None);
        assert_ne!(projects.create("New").expect("create").id, second.id);
        projects.set_active(Some(first.id)).expect("activate");
        projects.set_active(None).expect("deactivate");
        assert_eq!(projects.active().expect("active"), None);
    }
}
