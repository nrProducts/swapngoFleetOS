// A throwaway Postgres built from every migration in the repo. No Docker, no
// Supabase project, nothing to connect to.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { postgis } from "@electric-sql/pglite-postgis";

const here = path.dirname(fileURLToPath(import.meta.url));
const migrations = path.resolve(here, "../../../supabase/migrations");

export async function buildDatabase() {
    const db = new PGlite({ extensions: { btree_gist, pg_trgm, pgcrypto, postgis } });
    await db.exec(fs.readFileSync(path.join(here, "supabase-stubs.sql"), "utf8"));
    for (const file of fs.readdirSync(migrations).filter((f) => f.endsWith(".sql")).sort()) {
        // pg_cron and pg_net do not exist here; the stubs stand in for them.
        const sql = fs.readFileSync(path.join(migrations, file), "utf8")
            .replace(/^create extension if not exists (pg_cron|pg_net)\b[^;]*;/gim, "");
        try {
            await db.exec("set search_path = public, extensions;");
            await db.exec(sql);
        } catch (error) {
            throw new Error(`${file}: ${error.message}`);
        }
    }
    return db;
}
