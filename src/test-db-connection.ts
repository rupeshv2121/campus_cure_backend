import "dotenv/config";
import pg from "pg";

const connectionString = process.env.DATABASE_URL?.trim();

if (!connectionString) {
  console.error("Database connection check failed: DATABASE_URL is not set.");
  process.exitCode = 1;
} else {
  const supabaseUrl = process.env.SUPABASE_URL?.trim();
  if (supabaseUrl) {
    const databaseUrl = new URL(connectionString);
    const databaseProjectRef = decodeURIComponent(databaseUrl.username).split(".")[1];
    const supabaseProjectRef = new URL(supabaseUrl).hostname.split(".")[0];

    if (
      databaseUrl.hostname.endsWith(".pooler.supabase.com") &&
      databaseProjectRef &&
      supabaseProjectRef &&
      databaseProjectRef !== supabaseProjectRef
    ) {
      console.error(
        "Configuration mismatch: DATABASE_URL references a different Supabase project than SUPABASE_URL.",
      );
    }
  }

  const pool = new pg.Pool({
    connectionString,
    max: 1,
    connectionTimeoutMillis: 8_000,
  });

  try {
    await pool.query("SELECT 1");
    console.log("Database connection check passed.");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown connection error.";
    console.error(
      "Database connection check failed:",
      message.replace(connectionString, "[DATABASE_URL redacted]"),
    );
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
