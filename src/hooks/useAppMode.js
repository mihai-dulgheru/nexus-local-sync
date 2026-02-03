// @ts-check
import { useEffect, useState } from "react";
import { DataManager, setMasterUrl } from "../lib/dataManager";

/**
 * @typedef {Object} DiscoveredMaster
 * @property {string} hostname
 * @property {string} ip
 * @property {number} port
 */

/**
 * @typedef {Object} AppModeState
 * @property {'master' | 'client'} mode
 * @property {string | null} masterUrl
 * @property {number | null} httpPort
 * @property {boolean} isLoading
 * @property {boolean} isConnected
 * @property {DiscoveredMaster | null} discoveredMaster
 * @property {boolean} isTauri
 */

/**
 * Hook to detect and manage application mode
 * @returns {AppModeState}
 */
export function useAppMode() {
  const [state, setState] = useState(
    /** @type {AppModeState} */ ({
      mode: "client",
      masterUrl: null,
      httpPort: null,
      isLoading: true,
      isConnected: false,
      discoveredMaster: null,
      isTauri: false,
    })
  );

  useEffect(() => {
    const detectMode = async () => {
      const mode = await DataManager.getMode();
      const isTauri = DataManager.isTauriContext();

      if (mode === null && isTauri) {
        setState({
          mode: null,
          masterUrl: null,
          httpPort: null,
          isLoading: false,
          isConnected: false,
          discoveredMaster: null,
          isTauri: true,
        });
        return;
      }

      // If we are NOT in Tauri, we are in Web Mode (Client)
      // We do NOT need to discover a local Master, as we connect to Supabase.
      if (!isTauri) {
        setState({
          mode: "client",
          masterUrl: null,
          httpPort: null,
          isLoading: false,
          isConnected: true, // "Connected" to the App (Web Mode)
          discoveredMaster: null,
          isTauri: false,
        });
        return;
      }

      if (mode === "master") {
        // Master mode - get HTTP port
        const httpPort = await DataManager.getHttpPort();
        setState({
          mode: "master",
          masterUrl: null,
          httpPort,
          isLoading: false,
          isConnected: true,
          discoveredMaster: null,
          isTauri: true,
        });
      } else {
        // Client mode (Tauri) - check if there's a discovered master
        const discoveredMaster = await DataManager.getDiscoveredMaster();

        if (discoveredMaster) {
          // Auto-configure to connect to discovered master
          const masterUrl = `http://${discoveredMaster.ip}:${discoveredMaster.port}`;
          setMasterUrl(masterUrl);
          const isConnected = await DataManager.testConnection(masterUrl);

          setState({
            mode: "client",
            masterUrl,
            httpPort: null,
            isLoading: false,
            isConnected,
            discoveredMaster,
            isTauri: true,
          });
        } else {
          // No discovered master, use stored URL
          const masterUrl = DataManager.getMasterUrl();
          let isConnected = false;

          if (masterUrl) {
            isConnected = await DataManager.testConnection(masterUrl);
          }

          setState({
            mode: "client",
            masterUrl,
            httpPort: null,
            isLoading: false,
            isConnected,
            discoveredMaster: null,
            isTauri: true,
          });
        }
      }
    };

    detectMode();
  }, []);

  return state;
}
