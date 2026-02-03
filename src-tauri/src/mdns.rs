use crate::database::AppState;
use mdns_sd::{ServiceDaemon, ServiceEvent, ServiceInfo};
use std::sync::Arc;
use std::time::Duration;

const SERVICE_TYPE: &str = "_nexus-sync._tcp.local.";
const SERVICE_NAME: &str = "NexusMaster";

#[derive(Debug, Clone)]
pub struct DiscoveredMaster {
    pub hostname: String,
    pub ip: String,
    pub port: u16,
}

pub fn check_for_existing_master() -> Result<Option<DiscoveredMaster>, String> {
    let mdns = ServiceDaemon::new().map_err(|e| format!("Failed to create mDNS daemon: {}", e))?;

    let receiver = mdns
        .browse(SERVICE_TYPE)
        .map_err(|e| format!("Failed to browse mDNS: {}", e))?;

    let timeout = Duration::from_secs(2);
    let start = std::time::Instant::now();

    while start.elapsed() < timeout {
        match receiver.recv_timeout(Duration::from_millis(500)) {
            Ok(event) => {
                if let ServiceEvent::ServiceResolved(info) = event {
                    let ip = info
                        .get_addresses()
                        .iter()
                        .find(|ip| ip.is_ipv4())
                        .or_else(|| info.get_addresses().iter().next())
                        .map(|a| a.to_string())
                        .unwrap_or_default();

                    if ip == "127.0.0.1" && info.get_addresses().len() > 1 {
                        continue;
                    }

                    let discovered = DiscoveredMaster {
                        hostname: info.get_hostname().to_string(),
                        ip,
                        port: info.get_port(),
                    };

                    let _ = mdns.stop_browse(SERVICE_TYPE);

                    log::info!(
                        "Found existing Master: {} at {}:{}",
                        discovered.hostname,
                        discovered.ip,
                        discovered.port
                    );

                    return Ok(Some(discovered));
                }
            }
            Err(_) => continue,
        }
    }

    let _ = mdns.stop_browse(SERVICE_TYPE);

    Ok(None)
}

pub fn start_mdns_broadcast(state: Arc<AppState>) -> Result<ServiceDaemon, String> {
    let mdns = ServiceDaemon::new().map_err(|e| format!("Failed to create mDNS daemon: {}", e))?;

    let port = state
        .http_port
        .read()
        .ok_or_else(|| "HTTP port not set".to_string())?;

    let hostname = hostname::get()
        .map(|h| h.to_string_lossy().to_string())
        .unwrap_or_else(|_| "nexus-master".to_string());

    let service_info = ServiceInfo::new(
        SERVICE_TYPE,
        SERVICE_NAME,
        &format!("{}.local.", hostname),
        "",
        port,
        None,
    )
    .map_err(|e| format!("Failed to create service info: {}", e))?
    .enable_addr_auto();

    mdns.register(service_info)
        .map_err(|e| format!("Failed to register mDNS service: {}", e))?;

    log::info!("mDNS service registered: {} on port {}", SERVICE_TYPE, port);

    Ok(mdns)
}
