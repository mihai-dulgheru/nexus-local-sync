use crate::database::{AppState, CreateTodoRequest, DiscoveredMasterInfo, Todo, UpdateTodoRequest};
use crate::{http_server, mdns};
use std::sync::Arc;
use tauri::{AppHandle, Manager, State};

#[tauri::command]
pub async fn get_app_mode(state: State<'_, Arc<AppState>>) -> Result<String, String> {
    if *state.is_master.read() {
        Ok("master".to_string())
    } else if state.discovered_master.read().is_some() {
        Ok("client".to_string())
    } else {
        Ok("neutral".to_string())
    }
}

#[tauri::command]
pub async fn start_master_server(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
) -> Result<String, String> {
    if *state.is_master.read() {
        return Ok("Already running".to_string());
    }

    let app_data_dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&app_data_dir).map_err(|e| e.to_string())?;

    state
        .init_db(app_data_dir)
        .await
        .map_err(|e| e.to_string())?;

    let port = http_server::start_server(state.inner().clone())
        .await
        .map_err(|e| e.to_string())?;

    mdns::start_mdns_broadcast(state.inner().clone()).map_err(|e| e.to_string())?;

    *state.is_master.write() = true;

    Ok(format!("Master started on port {}", port))
}

#[tauri::command]
pub async fn get_http_port(state: State<'_, Arc<AppState>>) -> Result<Option<u16>, String> {
    Ok(*state.http_port.read())
}

#[tauri::command]
pub async fn get_discovered_master(
    state: State<'_, Arc<AppState>>,
) -> Result<Option<DiscoveredMasterInfo>, String> {
    Ok(state.discovered_master.read().clone())
}

#[tauri::command]
pub async fn get_local_ips() -> Result<Vec<String>, String> {
    let mut ips = Vec::new();

    if let Ok(interfaces) = std::net::UdpSocket::bind("0.0.0.0:0") {
        if interfaces.connect("8.8.8.8:80").is_ok() {
            if let Ok(addr) = interfaces.local_addr() {
                ips.push(addr.ip().to_string());
            }
        }
    }

    if ips.is_empty() {
        ips.push("127.0.0.1".to_string());
    }

    Ok(ips)
}

#[tauri::command]
pub async fn db_get_todos(state: State<'_, Arc<AppState>>) -> Result<Vec<Todo>, String> {
    state.get_all_todos().await
}

#[tauri::command]
pub async fn db_add_todo(
    state: State<'_, Arc<AppState>>,
    request: CreateTodoRequest,
) -> Result<Todo, String> {
    state.create_todo(request).await
}

#[tauri::command]
pub async fn db_update_todo(
    state: State<'_, Arc<AppState>>,
    id: String,
    request: UpdateTodoRequest,
) -> Result<Todo, String> {
    state.update_todo(&id, request).await
}

#[tauri::command]
pub async fn db_delete_todo(state: State<'_, Arc<AppState>>, id: String) -> Result<(), String> {
    state.soft_delete_todo(&id).await
}

#[tauri::command]
pub async fn db_get_unsynced(state: State<'_, Arc<AppState>>) -> Result<Vec<Todo>, String> {
    state.get_unsynced().await
}

#[tauri::command]
pub async fn db_mark_synced(state: State<'_, Arc<AppState>>, id: String) -> Result<(), String> {
    state.mark_synced(&id).await
}

#[tauri::command]
pub async fn db_hard_delete(state: State<'_, Arc<AppState>>, id: String) -> Result<(), String> {
    state.hard_delete(&id).await
}

#[tauri::command]
pub async fn db_bulk_put(state: State<'_, Arc<AppState>>, todos: Vec<Todo>) -> Result<(), String> {
    state.bulk_put(todos).await
}
