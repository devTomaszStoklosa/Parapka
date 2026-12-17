import { base64urlDecode, base64urlEncode } from "@parapka/crypto";
import type { KeyStore } from "./key-store";

interface Vault {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

// SecureStore cannot enumerate keys. Keep the small, bounded set of device,
// pair, database and recovery keys together so reset cannot miss an entry.
const SLOT = "parapka.keys.v1";
export function secureKeys(vault: Vault): KeyStore {
  let pending = Promise.resolve();
  function queue<T>(task: () => Promise<T>) {
    const next = pending.then(task);
    pending = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }
  async function load() {
    const raw = await vault.getItemAsync(SLOT);
    return new Map<string, string>(
      raw === null ? [] : (JSON.parse(raw) as [string, string][]),
    );
  }
  function change(edit: (keys: Map<string, string>) => void) {
    return queue(async () => {
      const keys = await load();
      edit(keys);
      await vault.setItemAsync(SLOT, JSON.stringify([...keys]));
    });
  }
  return {
    get: (name) =>
      queue(async () => {
        const raw = (await load()).get(name);
        return raw === undefined ? null : base64urlDecode(raw);
      }),
    set(name, bytes) {
      const encoded = base64urlEncode(bytes);
      return change((keys) => {
        keys.set(name, encoded);
      });
    },
    delete: (name) =>
      change((keys) => {
        keys.delete(name);
      }),
    clear: () => queue(() => vault.deleteItemAsync(SLOT)),
  };
}
