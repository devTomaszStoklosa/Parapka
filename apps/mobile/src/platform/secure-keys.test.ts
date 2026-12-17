import { expect, it } from "vitest";
import { describeKeyStoreContract } from "./key-store.contract";
import { secureKeys } from "./secure-keys";

function vault() {
  const entries = new Map<string, string>();
  return {
    getItemAsync: (name: string) => Promise.resolve(entries.get(name) ?? null),
    setItemAsync(name: string, value: string) {
      entries.set(name, value);
      return Promise.resolve();
    },
    deleteItemAsync(name: string) {
      entries.delete(name);
      return Promise.resolve();
    },
  };
}
describeKeyStoreContract("Android secure storage", () => secureKeys(vault()));
it("retains concurrent key updates and clears every key after reopening", async () => {
  const storage = vault();
  const keys = secureKeys(storage);
  await Promise.all([
    keys.set("a/1", Uint8Array.of(0, 255)),
    keys.set("a/2", Uint8Array.of(4)),
  ]);
  const reopened = secureKeys(storage);
  expect(await reopened.get("a/1")).toEqual(Uint8Array.of(0, 255));
  expect(await reopened.get("a/2")).toEqual(Uint8Array.of(4));
  await reopened.clear();
  expect(await keys.get("a/2")).toBeNull();
});
