import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import { createMemoryKeyStore } from "../platform/memory-key-store";
import { describeLocalDatabaseContract } from "./local-database.contract";
import { sqlCipherDatabase } from "./sqlcipher";

type Dependencies = Parameters<typeof sqlCipherDatabase>[0];

// Exercise the adapter SQL on real SQLite. Only the extension version probe
// is simulated. Actual encryption needs the Android build.
function fixture(cipher = true) {
  const keys = createMemoryKeyStore();
  const statements: string[] = [];
  const open: Dependencies["open"] = () => {
    const db = new DatabaseSync(":memory:");
    const connection = {
      execAsync(sql: string) {
        statements.push(sql);
        db.exec(sql);
        return Promise.resolve();
      },
      closeAsync() {
        db.close();
        return Promise.resolve();
      },
      getFirstAsync(sql: string, ...args: string[]) {
        if (cipher && sql === "PRAGMA cipher_version")
          return Promise.resolve({ cipher_version: "test" });
        return Promise.resolve(db.prepare(sql).get(...args) ?? null);
      },
      runAsync(sql: string, ...args: string[]) {
        return Promise.resolve(db.prepare(sql).run(...args));
      },
      getAllAsync(sql: string, ...args: string[]) {
        return Promise.resolve(db.prepare(sql).all(...args));
      },
    };
    return Promise.resolve(
      connection as unknown as Awaited<ReturnType<Dependencies["open"]>>,
    );
  };
  const db = sqlCipherDatabase({
    open,
    keys,
    remove: () => Promise.resolve(),
    sodium: { randomBytes: (n) => new Uint8Array(n).fill(17) },
  });
  return { db, keys, statements };
}
describeLocalDatabaseContract("Android SQL records", () => fixture().db);
it("refuses plaintext SQLite before creating any table", async () => {
  const { db, statements } = fixture(false);
  await expect(db.put("private", "me", "example")).rejects.toThrow(
    "SQLCipher required",
  );
  expect(statements).toEqual([`PRAGMA key = "x'${"11".repeat(32)}'";`]);
});
it("serializes first open and removes the database key on reset", async () => {
  const { db, keys, statements } = fixture();
  await Promise.all([db.put("a", "1", true), db.put("a", "2", false)]);
  expect(statements.filter((s) => s.startsWith("PRAGMA key"))).toHaveLength(1);
  expect(await keys.get("database-key")).toHaveLength(32);
  await db.clear();
  expect(await keys.get("database-key")).toBeNull();
});
