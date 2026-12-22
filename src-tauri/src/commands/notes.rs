use crate::managers::notes::{Note, NotesManager};
use std::sync::Arc;
use tauri::State;

#[tauri::command]
#[specta::specta]
pub fn get_notes(notes: State<'_, Arc<NotesManager>>) -> Result<Vec<Note>, String> {
    notes.list().map_err(|e| e.to_string())
}

#[tauri::command]
#[specta::specta]
pub fn create_note(
    notes: State<'_, Arc<NotesManager>>,
    title: String,
    body: String,
    project_id: Option<i64>,
) -> Result<Note, String> {
    notes
        .create(&title, &body, project_id)
        .map_err(|e| e.to_string())
}

#[tauri::command]
#[specta::specta]
pub fn update_note(
    notes: State<'_, Arc<NotesManager>>,
    id: i64,
    title: String,
    body: String,
) -> Result<Note, String> {
    notes.update(id, &title, &body).map_err(|e| e.to_string())
}

#[tauri::command]
#[specta::specta]
pub fn delete_note(notes: State<'_, Arc<NotesManager>>, id: i64) -> Result<(), String> {
    notes.delete(id).map_err(|e| e.to_string())
}
