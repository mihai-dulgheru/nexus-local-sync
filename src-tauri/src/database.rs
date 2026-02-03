use parking_lot::RwLock;
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, QueryBuilder, Sqlite, SqlitePool};
use std::path::PathBuf;
use std::sync::Arc;
use tokio::sync::OnceCell;

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct Todo {
    pub id: String,
    pub title: String,
    pub is_done: bool,
    pub synced: i32,
    #[serde(default)]
    #[sqlx(default)]
    pub deleted: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub updated_at: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CreateTodoRequest {
    pub title: String,
    #[serde(default)]
    pub id: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateTodoRequest {
    pub title: Option<String>,
    pub is_done: Option<bool>,
    pub deleted: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiscoveredMasterInfo {
    pub hostname: String,
    pub ip: String,
    pub port: u16,
}

pub struct AppState {
    pub db_path: RwLock<Option<PathBuf>>,
    pub http_port: RwLock<Option<u16>>,
    pub db_pool: OnceCell<SqlitePool>,
    pub discovered_master: RwLock<Option<DiscoveredMasterInfo>>,
    pub is_master: RwLock<bool>,
    pub tx: tokio::sync::broadcast::Sender<()>,
}

impl AppState {
    pub fn new() -> Arc<Self> {
        let (tx, _) = tokio::sync::broadcast::channel(100);
        Arc::new(Self {
            db_path: RwLock::new(None),
            http_port: RwLock::new(None),
            db_pool: OnceCell::new(),
            discovered_master: RwLock::new(None),
            is_master: RwLock::new(false),
            tx,
        })
    }

    pub async fn init_db(&self, app_data_dir: PathBuf) -> Result<(), String> {
        let db_path = app_data_dir.join("nexus.db");
        *self.db_path.write() = Some(db_path.clone());
        let db_url = format!("sqlite:{}?mode=rwc", db_path.display());
        let pool = SqlitePool::connect(&db_url)
            .await
            .map_err(|e| format!("DB Connect Error: {}", e))?;

        sqlx::query(
            r#"
            CREATE TABLE IF NOT EXISTS todos (
                id TEXT PRIMARY KEY NOT NULL,
                title TEXT NOT NULL,
                is_done INTEGER NOT NULL DEFAULT 0,
                synced INTEGER NOT NULL DEFAULT 0,
                deleted INTEGER NOT NULL DEFAULT 0,
                updated_at TEXT DEFAULT (datetime('now'))
            )
            "#,
        )
        .execute(&pool)
        .await
        .map_err(|e| format!("Migration Error: {}", e))?;

        let _ = sqlx::query("CREATE INDEX IF NOT EXISTS idx_todos_synced ON todos(synced)")
            .execute(&pool)
            .await;
        let _ = sqlx::query("CREATE INDEX IF NOT EXISTS idx_todos_deleted ON todos(deleted)")
            .execute(&pool)
            .await;

        self.db_pool
            .set(pool)
            .map_err(|_| "DB already init".to_string())?;
        Ok(())
    }

    pub fn get_pool(&self) -> Result<&SqlitePool, String> {
        self.db_pool.get().ok_or_else(|| "DB not init".to_string())
    }

    pub async fn get_all_todos(&self) -> Result<Vec<Todo>, String> {
        let pool = self.get_pool()?;
        sqlx::query_as::<_, Todo>("SELECT * FROM todos WHERE deleted = 0 ORDER BY updated_at DESC")
            .fetch_all(pool)
            .await
            .map_err(|e| e.to_string())
    }

    pub async fn get_todo_by_id(&self, id: &str) -> Result<Option<Todo>, String> {
        let pool = self.get_pool()?;
        sqlx::query_as::<_, Todo>("SELECT * FROM todos WHERE id = ?")
            .bind(id)
            .fetch_optional(pool)
            .await
            .map_err(|e| e.to_string())
    }

    pub async fn create_todo(&self, req: CreateTodoRequest) -> Result<Todo, String> {
        let pool = self.get_pool()?;
        let id = req.id.unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
        let now = chrono::Utc::now().to_rfc3339();

        sqlx::query("INSERT INTO todos (id, title, updated_at) VALUES (?, ?, ?)")
            .bind(&id)
            .bind(&req.title)
            .bind(&now)
            .execute(pool)
            .await
            .map_err(|e| e.to_string())?;

        let _ = self.tx.send(());

        Ok(Todo {
            id,
            title: req.title,
            is_done: false,
            synced: 0,
            deleted: false,
            updated_at: Some(now),
        })
    }

    pub async fn update_todo(&self, id: &str, req: UpdateTodoRequest) -> Result<Todo, String> {
        let pool = self.get_pool()?;
        let now = chrono::Utc::now().to_rfc3339();

        let mut builder: QueryBuilder<Sqlite> =
            QueryBuilder::new("UPDATE todos SET synced = 0, updated_at = ");
        builder.push_bind(&now);

        if let Some(title) = req.title {
            builder.push(", title = ");
            builder.push_bind(title);
        }
        if let Some(is_done) = req.is_done {
            builder.push(", is_done = ");
            builder.push_bind(is_done);
        }
        if let Some(deleted) = req.deleted {
            builder.push(", deleted = ");
            builder.push_bind(deleted);
        }

        builder.push(" WHERE id = ");
        builder.push_bind(id);

        let result = builder
            .build()
            .execute(pool)
            .await
            .map_err(|e: sqlx::Error| e.to_string())?;

        if result.rows_affected() == 0 {
            return Err("Todo not found".to_string());
        }

        let _ = self.tx.send(());

        self.get_todo_by_id(id)
            .await?
            .ok_or_else(|| "Error fetching updated todo".to_string())
    }

    pub async fn soft_delete_todo(&self, id: &str) -> Result<(), String> {
        let pool = self.get_pool()?;
        let now = chrono::Utc::now().to_rfc3339();

        let res =
            sqlx::query("UPDATE todos SET deleted = 1, synced = 0, updated_at = ? WHERE id = ?")
                .bind(now)
                .bind(id)
                .execute(pool)
                .await
                .map_err(|e| e.to_string())?;

        if res.rows_affected() == 0 {
            return Err("Todo not found".to_string());
        }
        let _ = self.tx.send(());
        Ok(())
    }

    pub async fn get_unsynced(&self) -> Result<Vec<Todo>, String> {
        let pool = self.get_pool()?;
        sqlx::query_as::<_, Todo>("SELECT * FROM todos WHERE synced = 0")
            .fetch_all(pool)
            .await
            .map_err(|e| e.to_string())
    }

    pub async fn mark_synced(&self, id: &str) -> Result<(), String> {
        let pool = self.get_pool()?;
        sqlx::query("UPDATE todos SET synced = 1 WHERE id = ?")
            .bind(id)
            .execute(pool)
            .await
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub async fn hard_delete(&self, id: &str) -> Result<(), String> {
        let pool = self.get_pool()?;
        sqlx::query("DELETE FROM todos WHERE id = ?")
            .bind(id)
            .execute(pool)
            .await
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub async fn bulk_put(&self, todos: Vec<Todo>) -> Result<(), String> {
        let pool = self.get_pool()?;
        let now = chrono::Utc::now().to_rfc3339();

        for todo in todos {
            sqlx::query(
                "INSERT INTO todos (id, title, is_done, synced, deleted, updated_at)
             VALUES (?, ?, ?, 1, ?, ?)
             ON CONFLICT(id) DO UPDATE SET
               title = excluded.title,
               is_done = excluded.is_done,
               synced = 1,
               deleted = excluded.deleted,
               updated_at = excluded.updated_at",
            )
            .bind(&todo.id)
            .bind(&todo.title)
            .bind(todo.is_done)
            .bind(todo.deleted)
            .bind(todo.updated_at.unwrap_or_else(|| now.clone()))
            .execute(pool)
            .await
            .map_err(|e| e.to_string())?;
        }
        let _ = self.tx.send(());
        Ok(())
    }
}
