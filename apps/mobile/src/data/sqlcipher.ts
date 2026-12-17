import type { Sodium } from "@parapka/crypto";

import type { KeyStore } from "../platform/key-store";
import type { JsonValue, LocalDatabase } from "./local-database";
import { runMigrations } from "./migrations";

interface Connection {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, ...params: string[]): Promise<unknown>;
  getFirstAsync<T>(sql: string, ...params: string[]): Promise<T | null>;
  getAllAsync<T>(sql: string, ...params: string[]): Promise<T[]>;
  closeAsync(): Promise<void>;
}
interface Dependencies {
  open: () => Promise<Connection>;
  remove: () => Promise<void>;
  keys: KeyStore;
  sodium: Pick<Sodium, "randomBytes">;
}
const KEY = "database-key";
interface Row {
  id: string;
  value: string;
}

function records(db: Connection, clear: () => Promise<void>): LocalDatabase {
  return {
    async get(c, id) {
      const row = await db.getFirstAsync<Row>(
        "SELECT value FROM records WHERE collection=? AND id=?",
        c,
        id,
      );
      return row ? (JSON.parse(row.value) as JsonValue) : null;
    },
    async put(c, id, value) {
      await db.runAsync(
        "INSERT OR REPLACE INTO records(collection,id,value) VALUES(?,?,?)",
        c,
        id,
        JSON.stringify(value),
      );
    },
    async delete(c, id) {
      await db.runAsync(
        "DELETE FROM records WHERE collection=? AND id=?",
        c,
        id,
      );
    },
    async list(c) {
      const rows = await db.getAllAsync<Row>(
        "SELECT id,value FROM records WHERE collection=? ORDER BY id",
        c,
      );
      return rows.map(({ id, value }) => ({
        id,
        value: JSON.parse(value) as JsonValue,
      }));
    },
    clear,
  };
}

async function prepare(db: Connection, deps: Dependencies) {
  let key = await deps.keys.get(KEY);
  if (!key) {
    key = deps.sodium.randomBytes(32);
    await deps.keys.set(KEY, key);
  }
  if (key.length !== 32) throw new Error("Invalid database key");
  const hex = Array.from(key, (b) => b.toString(16).padStart(2, "0")).join("");
  await db.execAsync(`PRAGMA key = "x'${hex}'";`);
  // Standard SQLite ignores PRAGMA key. Never create plaintext tables.
  const info = await db.getFirstAsync<{ cipher_version: string }>(
    "PRAGMA cipher_version",
  );
  if (!info?.cipher_version) throw new Error("SQLCipher required");
  await db.execAsync(
    "CREATE TABLE IF NOT EXISTS records(collection TEXT NOT NULL, id TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY(collection,id))",
  );
}

async function start(deps: Dependencies, clear: () => Promise<void>) {
  const db = await deps.open();
  try {
    await prepare(db, deps);
    const store = records(db, clear);
    await runMigrations(store, {
      get: async () =>
        (
          await db.getFirstAsync<{ user_version: number }>(
            "PRAGMA user_version",
          )
        )?.user_version ?? 0,
      set: (version) =>
        db.execAsync(`PRAGMA user_version = ${String(version)}`),
    });
    return { store, db };
  } catch (error) {
    await db.closeAsync();
    throw error;
  }
}

// Serialize opens, migrations and deletion with all reads and writes.
export function sqlCipherDatabase(deps: Dependencies): LocalDatabase {
  let current: Awaited<ReturnType<typeof start>> | undefined;
  let pending = Promise.resolve();
  function queue<T>(run: () => Promise<T>) {
    const next = pending.then(run);
    pending = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }
  function clear() {
    return queue(async () => {
      await current?.db.closeAsync();
      current = undefined;
      await deps.remove();
      await deps.keys.delete(KEY);
    });
  }
  function use<T>(action: (store: LocalDatabase) => Promise<T>) {
    return queue(async () => {
      current ??= await start(deps, clear);
      return action(current.store);
    });
  }
  return {
    get: (c, id) => use((db) => db.get(c, id)),
    put: (c, id, v) => use((db) => db.put(c, id, v)),
    list: (c) => use((db) => db.list(c)),
    delete: (c, id) => use((db) => db.delete(c, id)),
    clear,
  };
}
