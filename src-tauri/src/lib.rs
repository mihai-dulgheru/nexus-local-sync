mod commands;
mod database;
mod http_server;
mod mdns;

use database::{AppState, DiscoveredMasterInfo};
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app_state = AppState::new();

    tauri::Builder::default()
        .manage(app_state.clone())
        .plugin(
            tauri_plugin_log::Builder::default()
                .level(log::LevelFilter::Info)
                .build(),
        )
        .setup(move |app| {
            let app_handle = app.handle().clone();
            let state = app_state.clone();

            let app_data_dir = app_handle
                .path()
                .app_data_dir()
                .expect("Failed to get app data directory");

            std::fs::create_dir_all(&app_data_dir).expect("Failed to create app data directory");

            std::thread::spawn(move || {
                log::info!("Checking for existing Master on the network...");
                match mdns::check_for_existing_master() {
                    Ok(Some(existing)) => {
                        log::warn!(
                            "Another Master already exists: {} at {}:{}",
                            existing.hostname,
                            existing.ip,
                            existing.port
                        );
                        *state.discovered_master.write() = Some(DiscoveredMasterInfo {
                            hostname: existing.hostname,
                            ip: existing.ip.clone(),
                            port: existing.port,
                        });
                        *state.http_port.write() = Some(existing.port);
                        log::info!("Running in Client mode - connecting to existing Master");
                    }
                    Ok(None) => {
                        log::info!("No existing Master found. Waiting for user configuration.");
                    }
                    Err(e) => {
                        log::warn!(
                            "Failed to check for existing Master: {}. Waiting for user configuration.",
                            e
                        );
                    }
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_app_mode,
            commands::get_http_port,
            commands::get_local_ips,
            commands::get_discovered_master,
            commands::db_get_todos,
            commands::db_add_todo,
            commands::db_update_todo,
            commands::db_delete_todo,
            commands::db_get_unsynced,
            commands::db_mark_synced,
            commands::db_hard_delete,
            commands::db_bulk_put,
            commands::start_master_server
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
