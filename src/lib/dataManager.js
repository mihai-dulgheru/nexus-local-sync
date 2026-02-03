// @ts-check

/**
 * @typedef {'master' | 'client'} AppMode
 */

/**
 * @typedef {Object} Todo
 * @property {string} id
 * @property {string} title
 * @property {boolean} is_done
 * @property {number} synced
 * @property {boolean} [deleted]
 * @property {string} [updated_at]
 */

/**
 * @typedef {Object} CreateTodoRequest
 * @property {string} title
 * @property {string} [id]
 */

/**
 * @typedef {Object} UpdateTodoRequest
 * @property {string} [title]
 * @property {boolean} [is_done]
 * @property {boolean} [deleted]
 */

/**
 * Check if we're running in Tauri context (dynamic check)
 * Tauri v2 uses __TAURI_INTERNALS__, v1 used __TAURI__
 * @returns {boolean}
 */
function checkIsTauri() {
  return (
    typeof window !== "undefined" &&
    ("__TAURI_INTERNALS__" in window || "__TAURI__" in window)
  );
}

/**
 * Get the Tauri invoke function if available
 * @returns {Promise<Function | null>}
 */
async function getTauriInvoke() {
  if (!checkIsTauri()) return null;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    return invoke;
  } catch {
    return null;
  }
}

/**
 * Get stored Master URL from localStorage
 * @returns {string | null}
 */
function getStoredMasterUrl() {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("nexus_master_url");
}

/**
 * Store Master URL in localStorage
 * @param {string} url
 */
export function setMasterUrl(url) {
  if (typeof window === "undefined") return;
  localStorage.setItem("nexus_master_url", url);
}

/**
 * Get configured app mode
 * @returns {'master' | 'client' | null}
 */
export function getConfiguredMode() {
  if (typeof window === "undefined") return null;
  return /** @type {'master' | 'client' | null} */ (
    localStorage.getItem("nexus_app_mode")
  );
}

/**
 * Set app mode configuration
 * @param {'master' | 'client'} mode
 */
export function setConfiguredMode(mode) {
  if (typeof window === "undefined") return;
  localStorage.setItem("nexus_app_mode", mode);
}

/**
 * Get stored Master port
 * @returns {number | null}
 */
export function getStoredMasterPort() {
  if (typeof window === "undefined") return null;
  const port = localStorage.getItem("nexus_master_port");
  return port ? parseInt(port, 10) : null;
}

/**
 * Store Master port
 * @param {number} port
 */
export function setStoredMasterPort(port) {
  if (typeof window === "undefined") return;
  localStorage.setItem("nexus_master_port", port.toString());
}

/**
 * Check if mode is configured
 * @returns {boolean}
 */
export function isModeConfigured() {
  return getConfiguredMode() !== null;
}

/**
 * DataManager - Abstraction layer for data access
 * Automatically routes to either Tauri commands (Master) or HTTP API (Client)
 */
export const DataManager = {
  /**
   * Subscribe to real-time updates from Master via WebSocket
   * @param {() => void} onChange
   * @returns {() => void} Unsubscribe function
   */
  subscribe(onChange) {
    // Simplification: Try to derive WS URL from what we have.

    const setup = async () => {
      let url = "";

      // Check mode
      const mode = await this.getMode();

      if (mode === "master") {
        const port = await this.getHttpPort();
        if (port) {
          url = `ws://127.0.0.1:${port}/ws`;
        }
      } else {
        const masterUrl = getStoredMasterUrl();
        if (masterUrl) {
          url = masterUrl.replace(/^http/, "ws") + "/ws";
        }
      }

      if (!url) return null;
      return url;
    };

    let socket = null;
    let isClosed = false;
    let reconnectTimeout = null;

    const connect = async () => {
      if (isClosed) return;

      const url = await setup();
      if (!url) {
        // Retry later if URL not found yet (e.g. initializing)
        reconnectTimeout = setTimeout(connect, 2000);
        return;
      }

      socket = new WebSocket(url);

      socket.onopen = () => {
        console.log("WebSocket connected to", url);
      };

      socket.onmessage = (event) => {
        if (event.data === "update") {
          onChange();
        }
      };

      socket.onclose = () => {
        if (!isClosed) {
          reconnectTimeout = setTimeout(connect, 2000);
        }
      };

      socket.onerror = (e) => {
        // console.error("WebSocket error", e);
      };
    };

    connect();

    return () => {
      isClosed = true;
      if (socket) socket.close();
      if (reconnectTimeout) clearTimeout(reconnectTimeout);
    };
  },

  /**
   * Detect current app mode
   * In Tauri context: defaults to master, can be overridden to client
   * Outside Tauri: always client
   * @returns {Promise<AppMode>}
   */
  async getMode() {
    const invoke = await getTauriInvoke();

    if (invoke) {
      const configuredMode = getConfiguredMode();

      if (!configuredMode) {
        return null;
      }

      return configuredMode;
    }

    return "client";
  },

  /**
   * Check if running in Master mode
   * @returns {Promise<boolean>}
   */
  async isMasterMode() {
    return (await this.getMode()) === "master";
  },

  /**
   * Check if running in Tauri context
   * @returns {boolean}
   */
  isTauriContext() {
    return checkIsTauri();
  },

  /**
   * Get the HTTP server port (Master only) - also stores port for persistence
   * @returns {Promise<number | null>}
   */
  async getHttpPort() {
    const invoke = await getTauriInvoke();
    if (invoke) {
      try {
        const port = await invoke("get_http_port");
        if (port) {
          // Store the port for persistence
          setStoredMasterPort(port);
        }
        return port;
      } catch {
        // Fall back to stored port
        return getStoredMasterPort();
      }
    }
    return getStoredMasterPort();
  },

  /**
   * Get the Master URL for client mode
   * @returns {string | null}
   */
  getMasterUrl() {
    return getStoredMasterUrl();
  },

  /**
   * Get info about a discovered Master on the network (if any)
   * This is used when the app detects another Master already running
   * @returns {Promise<{hostname: string, ip: string, port: number} | null>}
   */
  async getDiscoveredMaster() {
    const invoke = await getTauriInvoke();
    if (invoke) {
      try {
        return await invoke("get_discovered_master");
      } catch {
        return null;
      }
    }
    return null;
  },

  /**
   * Get all todos
   * @returns {Promise<Todo[]>}
   */
  async getTodos() {
    const invoke = await getTauriInvoke();
    const isMaster = await this.isMasterMode();

    if (invoke && isMaster) {
      return await invoke("db_get_todos");
    }

    const masterUrl = getStoredMasterUrl();
    if (!masterUrl) {
      console.warn("No Master URL configured");
      return [];
    }

    try {
      const response = await fetch(`${masterUrl}/todos`);
      if (!response.ok) throw new Error("Fetch failed");
      return await response.json();
    } catch (e) {
      console.error("Get todos error:", e);
      return [];
    }
  },

  /**
   * Add a new todo
   * @param {CreateTodoRequest} request
   * @returns {Promise<Todo>}
   */
  async addTodo(request) {
    const invoke = await getTauriInvoke();
    const isMaster = await this.isMasterMode();

    if (invoke && isMaster) {
      return await invoke("db_add_todo", { request });
    }

    const masterUrl = getStoredMasterUrl();
    if (!masterUrl) throw new Error("No Master URL");

    const response = await fetch(`${masterUrl}/todos`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    });

    if (!response.ok) throw new Error(`Add failed: ${response.statusText}`);
    return response.json();
  },

  /**
   * Update an existing todo
   * @param {string} id
   * @param {UpdateTodoRequest} request
   * @returns {Promise<Todo>}
   */
  async updateTodo(id, request) {
    const invoke = await getTauriInvoke();
    const isMaster = await this.isMasterMode();

    if (invoke && isMaster) {
      return await invoke("db_update_todo", { id, request });
    }

    const masterUrl = getStoredMasterUrl();
    if (!masterUrl) throw new Error("No Master URL");

    const response = await fetch(`${masterUrl}/todos/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    });

    if (!response.ok) throw new Error(`Update failed: ${response.statusText}`);
    return response.json();
  },

  /**
   * Delete a todo (soft delete)
   * @param {string} id
   * @returns {Promise<void>}
   */
  async deleteTodo(id) {
    const invoke = await getTauriInvoke();
    const isMaster = await this.isMasterMode();

    if (invoke && isMaster) {
      return await invoke("db_delete_todo", { id });
    }

    const masterUrl = getStoredMasterUrl();
    if (!masterUrl) throw new Error("No Master URL");

    const response = await fetch(`${masterUrl}/todos/${id}`, {
      method: "DELETE",
    });

    if (!response.ok) throw new Error(`Delete failed: ${response.statusText}`);
  },

  /**
   * Test connection to Master node
   * @param {string} url
   * @returns {Promise<boolean>}
   */
  async testConnection(url) {
    try {
      const response = await fetch(`${url}/health`, {
        method: "GET",
        signal: AbortSignal.timeout(5000),
      });
      if (response.ok) {
        const data = await response.json();
        return data.mode === "master";
      }
      return false;
    } catch {
      return false;
    }
  },

  // === Master-only sync functions ===

  /**
   * Get unsynced todos (Master only)
   * @returns {Promise<Todo[]>}
   */
  async getUnsyncedTodos() {
    const invoke = await getTauriInvoke();
    if (!invoke) {
      throw new Error("getUnsyncedTodos is only available in Master mode");
    }
    return await invoke("db_get_unsynced");
  },

  /**
   * Mark a todo as synced (Master only)
   * @param {string} id
   * @returns {Promise<void>}
   */
  async markSynced(id) {
    const invoke = await getTauriInvoke();
    if (!invoke) {
      throw new Error("markSynced is only available in Master mode");
    }
    return await invoke("db_mark_synced", { id });
  },

  /**
   * Hard delete a todo (Master only)
   * @param {string} id
   * @returns {Promise<void>}
   */
  async hardDelete(id) {
    const invoke = await getTauriInvoke();
    if (!invoke) {
      throw new Error("hardDelete is only available in Master mode");
    }
    return await invoke("db_hard_delete", { id });
  },

  /**
   * Bulk put todos from cloud (Master only)
   * @param {Todo[]} todos
   * @returns {Promise<void>}
   */
  async bulkPut(todos) {
    const invoke = await getTauriInvoke();
    if (!invoke) {
      throw new Error("bulkPut is only available in Master mode");
    }
    return await invoke("db_bulk_put", { todos });
  },
};

export default DataManager;
