// @ts-check
import Link from "next/link";
import { useEffect, useState } from "react";
import { useAppMode } from "../hooks/useAppMode";
import {
  DataManager,
  getConfiguredMode,
  getStoredMasterPort,
  setConfiguredMode,
  setMasterUrl,
} from "../lib/dataManager";

export default function Settings() {
  const appMode = useAppMode();
  const [url, setUrl] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [saved, setSaved] = useState(false);
  const [selectedMode, setSelectedMode] = useState(
    /** @type {'master' | 'client' | null} */ (null)
  );

  useEffect(() => {
    if (!appMode.isLoading && !appMode.isTauri) {
      window.location.href = "/";
    }
  }, [appMode.isLoading, appMode.isTauri]);

  useEffect(() => {
    if (appMode.masterUrl) {
      setUrl(appMode.masterUrl);
    }
    const configured = getConfiguredMode();
    if (configured) {
      setSelectedMode(configured);
    }
  }, [appMode.masterUrl]);

  const handleTest = async () => {
    if (!url) return;

    setTesting(true);
    setTestResult(null);

    let testUrl = url;
    if (!testUrl.startsWith("http://") && !testUrl.startsWith("https://")) {
      testUrl = `http://${testUrl}`;
    }

    const connected = await DataManager.testConnection(testUrl);
    setTestResult(connected ? "success" : "fail");
    setTesting(false);

    if (connected) {
      setUrl(testUrl);
    }
  };

  const handleSave = () => {
    if (!url) return;

    let saveUrl = url;
    if (!saveUrl.startsWith("http://") && !saveUrl.startsWith("https://")) {
      saveUrl = `http://${saveUrl}`;
    }

    setMasterUrl(saveUrl);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const handleModeChange = async (/** @type {'master' | 'client'} */ mode) => {
    setSelectedMode(mode);
    setConfiguredMode(mode);

    if (mode === "master" && canRunAsMaster) {
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        await invoke("start_master_server");
        window.location.href = "/";
      } catch (e) {
        console.error("Failed to start master:", e);
        alert("Error starting Master: " + e);
      }
    }
  };

  const storedPort = getStoredMasterPort();
  const [canRunAsMaster, setCanRunAsMaster] = useState(false);
  const [localIp, setLocalIp] = useState(/** @type {string | null} */ (null));

  useEffect(() => {
    const checkTauri = async () => {
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        await invoke("get_app_mode");
        setCanRunAsMaster(true);

        try {
          const ips = await invoke("get_local_ips");
          if (ips && ips.length > 0) {
            setLocalIp(ips[0]);
          }
        } catch {}
      } catch {
        setCanRunAsMaster(false);
      }
    };
    checkTauri();
  }, []);

  return (
    <div className="flex min-h-screen justify-center bg-gray-50 px-6 py-20 font-sans text-gray-900">
      <div className="w-full max-w-lg">
        <div className="mb-8 flex items-center justify-between">
          <h1 className="text-3xl font-semibold tracking-tight text-gray-800">
            Settings
          </h1>
          <Link
            href="/"
            className="text-sm font-medium text-gray-500 transition-colors hover:text-black"
          >
            ← Back
          </Link>
        </div>

        <div className="mb-8 rounded-xl border border-gray-100 bg-white p-6 shadow-sm">
          <h2 className="mb-4 text-sm font-medium tracking-widest text-gray-400 uppercase">
            Startup Mode
          </h2>

          <div className="space-y-3">
            <label
              className={`flex cursor-pointer items-center gap-4 rounded-lg border p-4 transition-all ${
                selectedMode === "master"
                  ? "border-black bg-gray-50"
                  : "border-gray-200 hover:border-gray-300"
              } ${!canRunAsMaster ? "cursor-not-allowed opacity-50" : ""}`}
            >
              <input
                type="radio"
                name="mode"
                value="master"
                checked={selectedMode === "master"}
                onChange={() => handleModeChange("master")}
                disabled={!canRunAsMaster}
                className="h-4 w-4 accent-black"
              />
              <div className="flex-1">
                <div className="font-medium">Master Mode</div>
                <div className="text-sm text-gray-500">
                  Run as the central server for other devices
                </div>
              </div>
              <div className="h-3 w-3 rounded-full bg-green-500" />
            </label>

            <label
              className={`flex cursor-pointer items-center gap-4 rounded-lg border p-4 transition-all ${
                selectedMode === "client"
                  ? "border-black bg-gray-50"
                  : "border-gray-200 hover:border-gray-300"
              }`}
            >
              <input
                type="radio"
                name="mode"
                value="client"
                checked={selectedMode === "client"}
                onChange={() => handleModeChange("client")}
                className="h-4 w-4 accent-black"
              />
              <div className="flex-1">
                <div className="font-medium">Client Mode</div>
                <div className="text-sm text-gray-500">
                  Connect to a Master node on your network
                </div>
              </div>
              <div className="h-3 w-3 rounded-full bg-blue-500" />
            </label>
          </div>

          {!canRunAsMaster && (
            <p className="mt-3 text-xs text-orange-600">
              Master mode is only available in the desktop app
            </p>
          )}

          {appMode.discoveredMaster && (
            <div className="mt-4 rounded-lg border border-yellow-300 bg-yellow-50 p-4">
              <div className="flex items-center gap-2 font-medium text-yellow-800">
                <span className="text-lg">⚠️</span>
                Another Master already exists
              </div>
              <p className="mt-2 text-sm text-yellow-700">
                A Master node was found on your network:
              </p>
              <div className="mt-2 rounded bg-yellow-100 p-2 font-mono text-sm text-yellow-900">
                {appMode.discoveredMaster.hostname} at{" "}
                <strong>
                  http://{appMode.discoveredMaster.ip}:
                  {appMode.discoveredMaster.port}
                </strong>
              </div>
              <p className="mt-2 text-xs text-yellow-600">
                Only one Master can run on the network. This device is running
                as a Client.
              </p>
            </div>
          )}
        </div>

        <div className="mb-8 rounded-xl border border-gray-100 bg-white p-6 shadow-sm">
          <h2 className="mb-3 text-sm font-medium tracking-widest text-gray-400 uppercase">
            Current Status
          </h2>
          <div className="flex items-center gap-3">
            <div
              className={`h-3 w-3 rounded-full ${
                appMode.isLoading
                  ? "bg-yellow-400"
                  : appMode.mode === "master"
                    ? "bg-green-500"
                    : appMode.isConnected
                      ? "bg-blue-500"
                      : "bg-red-400"
              }`}
            />
            <span className="text-lg font-medium capitalize">
              {appMode.isLoading
                ? "Detecting..."
                : appMode.mode === "master"
                  ? "Master Node"
                  : "Client Mode"}
            </span>
          </div>

          {appMode.mode === "master" && appMode.httpPort && (
            <div className="mt-3 rounded-lg bg-green-50 p-3 text-sm text-green-700">
              <span className="font-medium">Master Address:</span>
              <div className="mt-2 rounded bg-green-100 p-2 font-mono text-base font-bold select-all">
                http://{localIp || "loading..."}:{appMode.httpPort}
              </div>
              <p className="mt-2 text-xs text-green-600">
                Use this address to connect from other devices on your network
              </p>
            </div>
          )}

          {storedPort && appMode.mode !== "master" && (
            <p className="mt-3 text-sm text-gray-500">
              Last known Master port:{" "}
              <span className="font-mono font-medium">{storedPort}</span>
            </p>
          )}

          {appMode.mode === "client" && (
            <p className="mt-3 text-sm text-gray-500">
              {appMode.isConnected
                ? "Connected to Master"
                : "Not connected to Master"}
            </p>
          )}
        </div>

        {selectedMode === "client" && (
          <div className="rounded-xl border border-gray-100 bg-white p-6 shadow-sm">
            <h2 className="mb-4 text-sm font-medium tracking-widest text-gray-400 uppercase">
              Master Node Configuration
            </h2>

            <div className="space-y-4">
              <div>
                <label
                  htmlFor="masterUrl"
                  className="mb-2 block text-sm font-medium text-gray-700"
                >
                  Master URL
                </label>
                <input
                  id="masterUrl"
                  type="text"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder={`http://192.168.1.100:${storedPort || "4000"}`}
                  className="w-full border-b border-gray-300 bg-transparent px-2 py-3 text-lg placeholder-gray-400 transition-colors focus:border-black focus:outline-none"
                />
                <p className="mt-2 text-xs text-gray-400">
                  Enter the IP address and port of the Master node
                </p>
              </div>

              <div className="flex gap-3">
                <button
                  onClick={handleTest}
                  disabled={testing || !url}
                  className="cursor-pointer rounded-lg bg-gray-100 px-4 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-200 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {testing ? "Testing..." : "Test Connection"}
                </button>
                <button
                  onClick={handleSave}
                  disabled={!url}
                  className="cursor-pointer rounded-lg bg-black px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {saved ? "Saved!" : "Save"}
                </button>
              </div>

              {testResult && (
                <div
                  className={`rounded-lg p-3 text-sm ${
                    testResult === "success"
                      ? "bg-green-50 text-green-700"
                      : "bg-red-50 text-red-700"
                  }`}
                >
                  {testResult === "success"
                    ? "✓ Successfully connected to Master node"
                    : "✗ Could not connect to Master node"}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
