import { readdirSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { DatabaseSync } from "node:sqlite";

export const env = {};
export const headers = () => env.headers;
export function redirect() {
  throw new Error("Unexpected redirect");
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (["cloudflare:workers", "next/headers", "next/navigation"].includes(specifier)) {
      return { shortCircuit: true, url: import.meta.url };
    }
    if (specifier.startsWith(".") && context.parentURL?.endsWith(".ts") && !specifier.endsWith(".ts")) {
      return nextResolve(specifier + ".ts", context);
    }
    return nextResolve(specifier, context);
  },
});

export function signIn(id) {
  env.headers = new Headers(
    id
      ? {
          "oai-authenticated-user-id": id,
          "oai-authenticated-user-email": id + "@example.invalid",
        }
      : {},
  );
}

export function setup(t) {
  const sql = new DatabaseSync(":memory:");
  t.after(() => sql.close());
  const migrations = new URL("../drizzle/", import.meta.url);
  for (const file of readdirSync(migrations)
    .filter((name) => name.endsWith(".sql"))
    .sort()) {
    sql.exec(readFileSync(new URL(file, migrations), "utf8"));
  }
  env.DB = {
    prepare(query) {
      const statement = sql.prepare(query);
      let values = [];
      return {
        bind(...args) {
          values = args;
          return this;
        },
        first() {
          return statement.get(...values) ?? null;
        },
        all() {
          return { results: statement.all(...values) };
        },
        run() {
          return { meta: statement.run(...values) };
        },
      };
    },
    batch(statements) {
      sql.exec("BEGIN");
      try {
        const results = statements.map((s) => s.run());
        sql.exec("COMMIT");
        return results;
      } catch (error) {
        sql.exec("ROLLBACK");
        throw error;
      }
    },
  };
  env.MODERATOR_USER_IDS = "moderator";
  signIn("visitor");
  return sql;
}
