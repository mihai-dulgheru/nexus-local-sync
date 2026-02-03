// @ts-check
import { useEffect } from "react";
import { DataManager } from "../lib/dataManager";
import { supabase } from "../lib/supabase";

/**
 * Sync hook - ONLY runs in Master mode
 * Handles bi-directional sync between local SQLite and Supabase cloud
 */
export function useSync() {
  useEffect(() => {
    let intervalId = null;
    let channel = null;
    let isSyncing = false;

    const initSync = async () => {
      const isMaster = await DataManager.isMasterMode();
      if (!isMaster) return;

      const fetchFromCloud = async () => {
        try {
          const { data, error } = await supabase.from("todos").select("*");

          if (error) {
            console.error("Cloud pull error:", error);
            return;
          }

          if (data && data.length > 0) {
            const tasks = data.map((item) => ({
              id: item.id,
              title: item.title,
              is_done: item.is_done,
              synced: 1,
              deleted: false,
              updated_at: item.updated_at,
            }));
            await DataManager.bulkPut(tasks);
          }
        } catch (e) {
          console.error("Failed to fetch from cloud:", e);
        }
      };

      await fetchFromCloud();

      channel = supabase
        .channel("table_db_changes")
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "todos" },
          async (payload) => {
            try {
              /** @type {any} */
              const p = payload;

              if (p.eventType === "INSERT" || p.eventType === "UPDATE") {
                await DataManager.bulkPut([
                  {
                    id: p.new.id,
                    title: p.new.title,
                    is_done: p.new.is_done,
                    synced: 1,
                    deleted: false,
                    updated_at: p.new.updated_at,
                  },
                ]);
              } else if (p.eventType === "DELETE") {
                await DataManager.hardDelete(p.old.id);
              }
            } catch (e) {
              console.error("Realtime sync error:", e);
            }
          }
        )
        .subscribe();

      const pushToCloud = async () => {
        if (isSyncing) {
          return;
        }
        isSyncing = true;

        try {
          const unsynced = await DataManager.getUnsyncedTodos();

          if (unsynced.length === 0) {
            return;
          }

          for (const todo of unsynced) {
            if (todo.deleted) {
              const { error } = await supabase
                .from("todos")
                .delete()
                .eq("id", todo.id);

              if (!error) {
                await DataManager.hardDelete(todo.id);
              }
            } else {
              const todoForCloud = {
                id: todo.id,
                title: todo.title,
                is_done: todo.is_done,
                updated_at: todo.updated_at,
              };

              const { error } = await supabase
                .from("todos")
                .upsert(todoForCloud);

              if (!error) {
                await DataManager.markSynced(todo.id);
              }
            }
          }
        } catch (e) {
          console.error("Push to cloud error:", e);
        } finally {
          isSyncing = false;
        }
      };

      intervalId = setInterval(pushToCloud, 5000);
    };

    initSync();

    return () => {
      if (channel) {
        supabase.removeChannel(channel);
      }
      if (intervalId) {
        clearInterval(intervalId);
      }
    };
  }, []);
}
