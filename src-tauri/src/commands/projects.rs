use crate::managers::history::HistoryManager;
use crate::managers::notes::NotesManager;
use crate::managers::projects::{Project, ProjectsManager};
use std::sync::Arc;
use tauri::State;

#[tauri::command]
#[specta::specta]
pub fn get_projects(projects: State<'_, Arc<ProjectsManager>>) -> Result<Vec<Project>, String> {
    projects.list().map_err(|e| e.to_string())
}

#[tauri::command]
#[specta::specta]
pub fn create_project(
    projects: State<'_, Arc<ProjectsManager>>,
    name: String,
) -> Result<Project, String> {
    projects.create(&name).map_err(|e| e.to_string())
}

#[tauri::command]
#[specta::specta]
pub fn rename_project(
    projects: State<'_, Arc<ProjectsManager>>,
    id: i64,
    name: String,
) -> Result<(), String> {
    projects.rename(id, &name).map_err(|e| e.to_string())
}

#[tauri::command]
#[specta::specta]
pub fn set_active_project(
    projects: State<'_, Arc<ProjectsManager>>,
    id: Option<i64>,
) -> Result<(), String> {
    projects.set_active(id).map_err(|e| e.to_string())
}

/// Deletes a project but nothing in it. Its contents are released first, so a
/// failure part way leaves a project that can be deleted again.
#[tauri::command]
#[specta::specta]
pub fn delete_project(
    projects: State<'_, Arc<ProjectsManager>>,
    history: State<'_, Arc<HistoryManager>>,
    notes: State<'_, Arc<NotesManager>>,
    id: i64,
) -> Result<(), String> {
    history
        .release_project(id)
        .and_then(|()| notes.release_project(id))
        .and_then(|()| projects.delete(id))
        .map_err(|e| e.to_string())
}

#[tauri::command]
#[specta::specta]
pub fn set_history_entry_project(
    history: State<'_, Arc<HistoryManager>>,
    id: i64,
    project_id: Option<i64>,
) -> Result<(), String> {
    history
        .set_project(id, project_id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
#[specta::specta]
pub fn set_note_project(
    notes: State<'_, Arc<NotesManager>>,
    id: i64,
    project_id: Option<i64>,
) -> Result<(), String> {
    notes.set_project(id, project_id).map_err(|e| e.to_string())
}
