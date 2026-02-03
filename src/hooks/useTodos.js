// @ts-check
import { useState, useCallback, useMemo } from "react";
import { DataManager } from "../lib/dataManager";
import { supabase } from "../lib/supabase";

/**
 * @typedef {import('../lib/dataManager').Todo} Todo
 * @typedef {import('../lib/dataManager').CreateTodoRequest} CreateTodoRequest
 * @typedef {import('../lib/dataManager').UpdateTodoRequest} UpdateTodoRequest
 */

/**
 * Smart hook that selects the data strategy based on environment
 * - Tauri/Local: Uses DataManager (SQLite/HTTP)
 * - Web: Uses Supabase directly
 */
export function useTodos() {
  const isTauri =
    typeof window !== "undefined" &&
    ("__TAURI_INTERNALS__" in window || "__TAURI__" in window);

  const localStrategy = useLocalStrategy();
  const supabaseStrategy = useSupabaseStrategy();

  // Select strategy based on environment
  // Always call both hooks to preserve Rules of Hooks order
  return isTauri ? localStrategy : supabaseStrategy;
}

/**
 * Strategy for Local/LAN environment (Desktop & Tablet)
 * Uses DataManager which handles Master (SQLite) vs Client (HTTP)
 */
function useLocalStrategy() {
  const getTodos = useCallback(async () => {
    return await DataManager.getTodos();
  }, []);

  const addTodo = useCallback(
    async (/** @type {CreateTodoRequest} */ request) => {
      return await DataManager.addTodo(request);
    },
    []
  );

  const updateTodo = useCallback(
    async (
      /** @type {string} */ id,
      /** @type {UpdateTodoRequest} */ request
    ) => {
      return await DataManager.updateTodo(id, request);
    },
    []
  );

  const deleteTodo = useCallback(async (/** @type {string} */ id) => {
    return await DataManager.deleteTodo(id);
  }, []);

  const subscribe = useCallback((onChange) => {
    // Use WebSocket via DataManager
    const unsubscribe = DataManager.subscribe(onChange);
    return unsubscribe;
  }, []);

  return useMemo(
    () => ({
      getTodos,
      addTodo,
      updateTodo,
      deleteTodo,
      subscribe,
      mode: "local",
    }),
    [getTodos, addTodo, updateTodo, deleteTodo, subscribe]
  );
}

/**
 * Strategy for Web environment (Online Only)
 * Connects directly to Supabase
 */
function useSupabaseStrategy() {
  const getTodos = useCallback(async () => {
    const { data, error } = await supabase
      .from("todos")
      .select("*")
      .order("updated_at", { ascending: false });

    if (error) throw error;

    // Map to application Todo format (ensure boolean is_done)
    return (
      data
        .map((item) => ({
          ...item,
          is_done: !!item.is_done,
        }))
        // Filter out deleted items locally since column might not exist yet
        .filter((item) => !item.deleted)
    );
  }, []);

  const addTodo = useCallback(
    async (/** @type {CreateTodoRequest} */ request) => {
      // Construct insert object
      const todo = {
        title: request.title,
        is_done: false,
        // We'll try to insert synced/deleted if your schema supports it,
        // but if we get an error, we might need to fallback.
        // For now, let's keep it simple and assume standard columns or rely on defaults.
        // If 'synced' and 'deleted' columns are missing, this insert might fail too.
        // Let's remove them for Web Strategy if we suspect schema mismatch.
        // Or better: Let Supabase handle defaults.
      };

      const { data, error } = await supabase
        .from("todos")
        .insert([todo])
        .select()
        .single();

      if (error) throw error;
      return data;
    },
    []
  );

  const updateTodo = useCallback(
    async (
      /** @type {string} */ id,
      /** @type {UpdateTodoRequest} */ request
    ) => {
      const { data, error } = await supabase
        .from("todos")
        .update(request)
        .eq("id", id)
        .select()
        .single();

      if (error) throw error;
      return data;
    },
    []
  );

  const deleteTodo = useCallback(async (/** @type {string} */ id) => {
    // Soft delete in Supabase to maintain sync integrity if needed,
    // or hard delete if web-only doesn't care about sync history.
    // For consistency with Master logic, let's just delete or flag deleted.
    // However, Supabase strategy usually implies direct manipulation.
    // Let's do a hard delete for simplicity in "Web Mode", or matches Master's logic?
    // User request said "Read directly from Supabase", implies standard CRUD.

    const { error } = await supabase.from("todos").delete().eq("id", id);

    if (error) throw error;
  }, []);

  const subscribe = useCallback((onChange) => {
    // Realtime subscription for Supabase
    const channel = supabase
      .channel("realtime_todos")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "todos" },
        () => {
          onChange();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  return useMemo(
    () => ({
      getTodos,
      addTodo,
      updateTodo,
      deleteTodo,
      subscribe,
      mode: "web",
    }),
    [getTodos, addTodo, updateTodo, deleteTodo, subscribe]
  );
}
