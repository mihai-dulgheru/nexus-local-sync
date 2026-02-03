// @ts-check
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { v4 as uuidv4 } from "uuid";
import { useAppMode } from "../hooks/useAppMode";
import { useSync } from "../hooks/useSync";
import { useTodos } from "../hooks/useTodos";

/**
 * @typedef {import('../lib/dataManager').Todo} Todo
 */

export default function Home() {
  const appMode = useAppMode();
  useSync();
  const todoService = useTodos(); // Use the smart hook

  const [input, setInput] = useState("");
  const [todos, setTodos] = useState(/** @type {Todo[]} */ ([]));
  const [loading, setLoading] = useState(true);

  // Fetch todos on mount and when connection state changes
  const fetchTodos = useCallback(async () => {
    try {
      setLoading(true);
      const data = await todoService.getTodos();
      // Filter deleted for local/master strategy, but supabase strategy might handle it differently
      // Our useTodos hook handles filtering for Supabase strategy too.
      // But for consistency we can filter locally too if needed.
      setTodos(data.filter((t) => !t.deleted));
    } catch (error) {
      console.error("Failed to fetch todos:", error);
    } finally {
      setLoading(false);
    }
  }, [todoService]);

  useEffect(() => {
    // Subscribe to real-time updates (Polling for Local, WebSockets for Web)
    const unsubscribe = todoService.subscribe(() => {
      fetchTodos();
    });

    return () => {
      unsubscribe();
    };
  }, [todoService, fetchTodos]);

  useEffect(() => {
    if (!appMode.isLoading) {
      // Only fetch if connected (Master always connected, Client needs connection)
      // OR if we are in "Web Mode" (todoService.mode === "web"), we should fetch.
      const shouldFetch =
        appMode.mode === "master" ||
        appMode.isConnected ||
        todoService.mode === "web";

      if (shouldFetch) {
        fetchTodos();
      } else {
        setLoading(false);
      }
    }
  }, [
    appMode.isLoading,
    appMode.mode,
    appMode.isConnected,
    fetchTodos,
    todoService.mode,
  ]);

  const addTodo = async () => {
    if (!input) return;

    try {
      const newTodo = await todoService.addTodo({
        id: uuidv4(),
        title: input,
      });
      // Update local state optimistic or via result
      // Supabase returns the inserted object. DataManager returns inserted object.
      // However, Supabase return might differ slightly in structure?
      // Our useSupabaseStrategy normalizes it? It returns `data` from insert().single().
      setTodos((prev) => [newTodo, ...prev]);
      setInput("");
    } catch (error) {
      console.error("Failed to add todo:", error);
    }
  };

  /**
   * @param {Todo} todo
   */
  const toggleTodo = async (todo) => {
    try {
      const updated = await todoService.updateTodo(todo.id, {
        is_done: !todo.is_done,
      });
      setTodos((prev) => prev.map((t) => (t.id === todo.id ? updated : t)));
    } catch (error) {
      console.error("Failed to toggle todo:", error);
    }
  };

  /**
   * @param {string} id
   */
  const deleteTodo = async (id) => {
    try {
      await todoService.deleteTodo(id);
      setTodos((prev) => prev.filter((t) => t.id !== id));
    } catch (error) {
      console.error("Failed to delete todo:", error);
    }
  };

  if (!appMode.isLoading && appMode.isTauri && appMode.mode === null) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-gray-50 px-6 font-sans text-gray-900">
        <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-xl">
          <div className="mb-6 text-6xl">🚀</div>
          <h1 className="mb-2 text-2xl font-bold text-gray-800">
            Welcome to Nexus
          </h1>
          <p className="mb-8 text-gray-500">
            Choose how this device should behave in your local network.
          </p>

          <div className="space-y-4">
            <Link
              href="/settings"
              className="block w-full rounded-xl bg-black py-4 text-center font-bold text-white shadow-lg transition-transform hover:scale-105 active:scale-95"
            >
              Configure Device
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Show connection message for Client mode
  if (
    !appMode.isLoading &&
    appMode.mode === "client" &&
    !appMode.isConnected &&
    todoService.mode !== "web"
  ) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-gray-50 px-6 font-sans text-gray-900">
        <div className="text-center">
          <div className="mb-4 text-6xl">📡</div>
          <h1 className="mb-4 text-2xl font-semibold text-gray-800">
            Not Connected
          </h1>
          <p className="mb-6 text-gray-500">
            Please configure the Master node URL to connect.
          </p>
          <Link
            href="/settings"
            className="inline-block rounded-lg bg-black px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-gray-800"
          >
            Go to Settings
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen justify-center bg-gray-50 px-6 py-20 font-sans text-gray-900">
      <div className="w-full max-w-lg">
        <div className="mb-12 flex items-center justify-between">
          <h1 className="text-3xl font-semibold tracking-tight text-gray-800">
            Tasks
          </h1>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <div
                className={`h-2 w-2 rounded-full ${
                  appMode.mode === "master"
                    ? "bg-green-500"
                    : appMode.isConnected
                      ? "bg-blue-500"
                      : "bg-red-400"
                }`}
              />
              <span className="text-xs text-gray-400">
                {appMode.mode === "master" ? "Master" : "Client"}
              </span>
            </div>
            {appMode.isTauri && (
              <Link
                href="/settings"
                className="text-sm text-gray-400 transition-colors hover:text-gray-700"
              >
                ⚙️
              </Link>
            )}
          </div>
        </div>

        <div className="mb-10 flex gap-4">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addTodo()}
            className="flex-1 border-b border-gray-300 bg-transparent px-2 py-3 text-lg placeholder-gray-400 transition-colors focus:border-black focus:outline-none"
            placeholder="Write a task..."
          />
          <button
            onClick={addTodo}
            className="cursor-pointer text-sm font-medium tracking-widest text-gray-500 uppercase transition-colors hover:text-black"
          >
            Add
          </button>
        </div>

        {loading ? (
          <div className="mt-12 text-center font-light text-gray-400">
            Loading...
          </div>
        ) : (
          <>
            <ul className="space-y-4">
              {todos.map((todo) => (
                <li
                  key={todo.id}
                  className="group flex items-center justify-between rounded-xl border border-gray-100 bg-white p-4 shadow-sm transition-all duration-200 hover:shadow-md"
                >
                  <div
                    className="flex cursor-pointer items-center gap-4"
                    onClick={() => toggleTodo(todo)}
                  >
                    <div
                      className={`flex h-6 w-6 items-center justify-center rounded-full border transition-colors ${
                        todo.is_done
                          ? "border-black bg-black"
                          : "border-gray-300 bg-white group-hover:border-gray-400"
                      }`}
                    >
                      {todo.is_done && (
                        <svg
                          className="h-3 w-3 text-white"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth="3"
                            d="M5 13l4 4L19 7"
                          />
                        </svg>
                      )}
                    </div>
                    <span
                      className={`text-lg transition-all ${
                        todo.is_done
                          ? "text-gray-400 line-through"
                          : "text-gray-700"
                      }`}
                    >
                      {todo.title}
                    </span>
                  </div>

                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteTodo(todo.id);
                    }}
                    className="cursor-pointer p-2 text-gray-300 opacity-0 transition-all group-hover:opacity-100 hover:text-red-500"
                    aria-label="Delete todo"
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      className="h-5 w-5"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                      />
                    </svg>
                  </button>
                </li>
              ))}
            </ul>

            {todos.length === 0 && (
              <div className="mt-12 text-center font-light text-gray-400">
                No tasks yet.
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
