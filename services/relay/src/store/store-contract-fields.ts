import { expect, it } from "vitest";
import type { InvitationField, RelayStore } from "./store.js";

type GetStore = () => RelayStore;

const FIELDS: readonly InvitationField[] = [
  "commitB",
  "inviterNonce",
  "acceptorNonce",
];

async function putOpen(store: RelayStore): Promise<void> {
  await store.putInvitation({
    invitationId: "i1",
    deviceId: "a",
    expiresAtMs: 9,
    acceptedByDeviceId: null,
    encryptedKeysB: null,
  });
}

export function invitationFieldTests(store: GetStore): void {
  it("has no commitment fields before they are written", async () => {
    await putOpen(store());
    const got = await store().getInvitation("i1");
    for (const field of FIELDS) expect(got?.[field] ?? null).toBeNull();
  });

  for (const field of FIELDS) {
    it(`writes ${field} once and keeps the first value`, async () => {
      await putOpen(store());
      expect(await store().setInvitationField("i1", field, "v1")).toBe(true);
      expect(await store().setInvitationField("i1", field, "v2")).toBe(false);
      expect((await store().getInvitation("i1"))?.[field]).toBe("v1");
    });
  }

  it("keeps the fields independent of each other", async () => {
    await putOpen(store());
    expect(await store().setInvitationField("i1", "commitB", "c")).toBe(true);
    expect(
      (await store().getInvitation("i1"))?.inviterNonce ?? null,
    ).toBeNull();
    expect(await store().setInvitationField("i1", "inviterNonce", "n")).toBe(
      true,
    );
    expect(await store().setInvitationField("i1", "acceptorNonce", "m")).toBe(
      true,
    );
    const got = await store().getInvitation("i1");
    expect([got?.commitB, got?.inviterNonce, got?.acceptorNonce]).toEqual([
      "c",
      "n",
      "m",
    ]);
  });

  it("returns false for an invitation that does not exist", async () => {
    expect(await store().setInvitationField("none", "commitB", "c")).toBe(
      false,
    );
  });
}
