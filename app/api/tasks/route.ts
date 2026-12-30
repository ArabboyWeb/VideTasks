import { NextResponse } from "next/server";
import { getDbPool } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_CATEGORIES = new Set(["personal", "work", "shopping", "health"]);
const ALLOWED_PRIORITIES = new Set(["low", "medium", "high"]);
const ALLOWED_RECURRENCES = new Set(["none", "daily", "weekly", "monthly"]);
const MAX_TASKS = 500;
const MAX_SUBTASKS = 30;
const MAX_TITLE_LEN = 300;
const MAX_DESC_LEN = 2_000;
const MAX_ID_LEN = 120;

type TaskRow = {
  id: string;
  title: string;
  description: string | null;
  category: string;
  priority: string;
  due_date: string | null;
  recurrence: string;
  completed: boolean;
  completed_at: string | null;
  in_progress: boolean;
  subtasks: unknown;
  created_at: string;
  updated_at: string;
};

type TaskPayload = {
  id?: unknown;
  title?: unknown;
  description?: unknown;
  category?: unknown;
  priority?: unknown;
  dueDate?: unknown;
  recurrence?: unknown;
  completed?: unknown;
  completedAt?: unknown;
  inProgress?: unknown;
  subtasks?: unknown;
  createdAt?: unknown;
};

type SubtaskItem = {
  title: string;
  completed: boolean;
};

function isAuthorized(req: Request): boolean {
  const token = process.env.TASKS_API_TOKEN;
  if (!token) return true;
  const authHeader = req.headers.get("authorization") || "";
  return authHeader === `Bearer ${token}`;
}

function isValidIsoTimestamp(value: unknown): value is string {
  if (typeof value !== "string" || !value.trim()) return false;
  return !Number.isNaN(Date.parse(value));
}

function normalizeDateOnly(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    const isoMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})T/);
    if (isoMatch) return isoMatch[1];
  }
  return null;
}

function normalizeSubtasks(input: unknown): SubtaskItem[] {
  if (!Array.isArray(input)) return [];
  const clean: SubtaskItem[] = [];
  for (const item of input.slice(0, MAX_SUBTASKS)) {
    if (!item || typeof item !== "object") continue;
    const title = String((item as Record<string, unknown>).title || "")
      .trim()
      .slice(0, MAX_TITLE_LEN);
    if (!title) continue;
    clean.push({
      title,
      completed: Boolean((item as Record<string, unknown>).completed),
    });
  }
  return clean;
}

function toTask(row: TaskRow) {
  return {
    id: row.id,
    title: row.title,
    description: row.description || "",
    category: row.category,
    priority: row.priority,
    dueDate: normalizeDateOnly(row.due_date),
    recurrence: row.recurrence,
    completed: Boolean(row.completed),
    completedAt: row.completed_at,
    inProgress: Boolean(row.in_progress),
    subtasks: Array.isArray(row.subtasks) ? row.subtasks : [],
    createdAt: row.created_at,
  };
}

function normalizeTask(input: TaskPayload) {
  if (!input || typeof input !== "object") return null;

  const id = String(input.id || "").trim().slice(0, MAX_ID_LEN);
  const title = String(input.title || "").trim().slice(0, MAX_TITLE_LEN);

  if (!id || !title) {
    return null;
  }

  const category = String(input.category || "personal").toLowerCase();
  const priority = String(input.priority || "medium").toLowerCase();
  const recurrence = String(input.recurrence || "none").toLowerCase();
  const completed = Boolean(input.completed);

  return {
    id,
    title,
    description: String(input.description || "").slice(0, MAX_DESC_LEN),
    category: ALLOWED_CATEGORIES.has(category) ? category : "personal",
    priority: ALLOWED_PRIORITIES.has(priority) ? priority : "medium",
    dueDate: normalizeDateOnly(input.dueDate),
    recurrence: ALLOWED_RECURRENCES.has(recurrence) ? recurrence : "none",
    completed,
    completedAt: completed && isValidIsoTimestamp(input.completedAt)
      ? new Date(input.completedAt).toISOString()
      : null,
    inProgress: completed ? false : Boolean(input.inProgress),
    subtasks: normalizeSubtasks(input.subtasks),
    createdAt: isValidIsoTimestamp(input.createdAt)
      ? new Date(input.createdAt).toISOString()
      : new Date().toISOString(),
  };
}

export async function GET(req: Request) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const pool = getDbPool();
    const result = await pool.query<TaskRow>(
      `SELECT
        id,
        title,
        description,
        category,
        priority,
        TO_CHAR(due_date, 'YYYY-MM-DD') AS due_date,
        recurrence,
        completed,
        completed_at,
        in_progress,
        subtasks,
        created_at,
        updated_at
      FROM tasks
      ORDER BY created_at DESC`,
    );
    return NextResponse.json(
      { tasks: result.rows.map(toTask) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Database error";
    console.error("[GET /api/tasks]", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { tasks?: unknown };
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
    }
    body = parsed as { tasks?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  if (!Array.isArray(body.tasks)) {
    return NextResponse.json(
      { error: "Invalid payload: `tasks` must be an array." },
      { status: 400 },
    );
  }

  if (body.tasks.length > MAX_TASKS) {
    return NextResponse.json(
      { error: `Too many tasks (max ${MAX_TASKS}).` },
      { status: 400 },
    );
  }

  const seenIds = new Set<string>();
  const tasks = [];
  for (const item of body.tasks) {
    const normalized = normalizeTask(item as TaskPayload);
    if (!normalized || seenIds.has(normalized.id)) continue;
    seenIds.add(normalized.id);
    tasks.push(normalized);
  }

  try {
    const pool = getDbPool();
    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      if (tasks.length === 0) {
        await client.query("DELETE FROM tasks");
      } else {
        const keepIds = tasks.map((t) => t.id);
        await client.query("DELETE FROM tasks WHERE NOT (id = ANY($1::text[]))", [keepIds]);

        for (const task of tasks) {
          await client.query(
            `INSERT INTO tasks (
              id, title, description, category, priority, due_date, recurrence,
              completed, completed_at, in_progress, subtasks, created_at, updated_at
            ) VALUES ($1, $2, $3, $4, $5, $6::date, $7, $8, $9, $10, $11::jsonb, $12, NOW())
            ON CONFLICT (id) DO UPDATE SET
              title = EXCLUDED.title,
              description = EXCLUDED.description,
              category = EXCLUDED.category,
              priority = EXCLUDED.priority,
              due_date = EXCLUDED.due_date,
              recurrence = EXCLUDED.recurrence,
              completed = EXCLUDED.completed,
              completed_at = EXCLUDED.completed_at,
              in_progress = EXCLUDED.in_progress,
              subtasks = EXCLUDED.subtasks,
              created_at = EXCLUDED.created_at,
              updated_at = NOW()`,
            [
              task.id,
              task.title,
              task.description,
              task.category,
              task.priority,
              task.dueDate,
              task.recurrence,
              task.completed,
              task.completedAt,
              task.inProgress,
              JSON.stringify(task.subtasks),
              task.createdAt,
            ],
          );
        }
      }

      await client.query("COMMIT");
      return NextResponse.json({ ok: true, count: tasks.length });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Database error";
    console.error("[PUT /api/tasks]", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
