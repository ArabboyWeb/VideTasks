import { Pool, types } from "pg";

// Preserve PostgreSQL DATE (OID 1082) values as plain 'YYYY-MM-DD' strings
// instead of converting them into timezone-shifted JavaScript Date objects.
types.setTypeParser(1082, (value: string) => value);

declare global {
  var __videTasksDbPool: Pool | undefined;
}

function shouldUseSsl(connectionString: string): boolean {
  try {
    const parsed = new URL(connectionString);
    const sslMode = parsed.searchParams.get("sslmode");
    if (sslMode === "disable") return false;
    const host = parsed.hostname.toLowerCase();
    if (host === "localhost" || host === "127.0.0.1" || host === "::1") {
      return sslMode === "require" || sslMode === "verify-full";
    }
    return true;
  } catch {
    return true;
  }
}

export function getDbPool(): Pool {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured.");
  }

  if (!globalThis.__videTasksDbPool) {
    globalThis.__videTasksDbPool = new Pool({
      connectionString,
      ssl: shouldUseSsl(connectionString)
        ? { rejectUnauthorized: true }
        : false,
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
  }

  return globalThis.__videTasksDbPool;
}
