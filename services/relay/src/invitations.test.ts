import { describe, expect, it } from "vitest";
import { INVITATION_TTL_MS } from "./invitations.js";
import { START, createInvitationHarness } from "./invitation-test-support.js";

const harness = createInvitationHarness();
const { register, call, invite, accept } = harness;

describe("POST /v1/invitations", () => {
  it("creates an invitation valid for 24 hours", async () => {
    const a = await register();
    const response = await call(a, "POST", "/v1/invitations");
    expect(response.statusCode).toBe(201);
    const { invitationId, expiresAt } = response.json<{
      invitationId: string;
      expiresAt: string;
    }>();
    expect(invitationId).toMatch(/^[A-Za-z0-9_-]{22,}$/);
    expect(Date.parse(expiresAt)).toBe(START + INVITATION_TTL_MS);
    expect((await harness.store.getInvitation(invitationId))?.deviceId).toBe(
      a.deviceId,
    );
  });

  it("answers 401 without a signature", async () => {
    const a = await register();
    const response = await call(a, "POST", "/v1/invitations", {
      signed: false,
    });
    expect(response.statusCode).toBe(401);
  });

  it("answers 409 to a device that is already paired", async () => {
    const a = await register();
    const b = await register();
    await accept(b, await invite(a));
    expect((await call(a, "POST", "/v1/invitations")).statusCode).toBe(409);
    expect((await call(b, "POST", "/v1/invitations")).statusCode).toBe(409);
  });
});

describe("POST /v1/invitations/{id}/accept", () => {
  it("stores the ciphertext and pairs both devices in a random mailbox", async () => {
    const a = await register();
    const b = await register();
    const id = await invite(a);
    const response = await accept(b, id, "OPAQUE");
    expect(response.statusCode).toBe(200);
    const { pairMailboxId } = response.json<{ pairMailboxId: string }>();
    expect(pairMailboxId).toMatch(/^[A-Za-z0-9_-]{22,}$/);
    expect(await harness.store.getMailbox(pairMailboxId)).toEqual({
      pairMailboxId,
      deviceIdA: a.deviceId,
      deviceIdB: b.deviceId,
      createdAtMs: harness.now(),
    });
    expect((await harness.store.getInvitation(id))?.encryptedKeysB).toBe(
      "OPAQUE",
    );
  });

  it("answers 400 without ciphertext and 404 for an unknown invitation", async () => {
    const a = await register();
    const b = await register();
    const id = await invite(a);
    const bad = await call(b, "POST", `/v1/invitations/${id}/accept`, {
      body: {},
    });
    expect(bad.statusCode).toBe(400);
    expect((await accept(b, "nope")).statusCode).toBe(404);
  });

  it("answers 410 to a used invitation and does not pair the third device", async () => {
    const a = await register();
    const b = await register();
    const c = await register();
    const id = await invite(a);
    await accept(b, id);
    expect((await accept(c, id)).statusCode).toBe(410);
    expect(await harness.store.findMailboxByDevice(c.deviceId)).toBeNull();
  });

  it("is valid just before 24 hours and answers 410 from 24 hours on", async () => {
    const a = await register();
    const b = await register();
    const c = await register();
    const early = await invite(a);
    harness.setNow(START + INVITATION_TTL_MS - 1);
    expect((await accept(b, early)).statusCode).toBe(200);

    const d = await register();
    const e = await register();
    const late = await invite(d);
    harness.setNow(harness.now() + INVITATION_TTL_MS);
    expect((await accept(e, late)).statusCode).toBe(410);
    expect(await harness.store.findMailboxByDevice(d.deviceId)).toBeNull();
    expect(await harness.store.findMailboxByDevice(e.deviceId)).toBeNull();
    expect(c.deviceId).not.toBe(e.deviceId);
  });

  it("refuses the own invitation with 403", async () => {
    const a = await register();
    const id = await invite(a);
    expect((await accept(a, id)).statusCode).toBe(403);
    expect(await harness.store.findMailboxByDevice(a.deviceId)).toBeNull();
    expect(
      (await harness.store.getInvitation(id))?.acceptedByDeviceId,
    ).toBeNull();
  });

  it("answers 409 when the accepting device is already paired", async () => {
    const a = await register();
    const b = await register();
    const c = await register();
    await accept(b, await invite(a));
    const id = await invite(c);
    expect((await accept(b, id)).statusCode).toBe(409);
    expect(
      (await harness.store.getInvitation(id))?.acceptedByDeviceId,
    ).toBeNull();
  });

  it("answers 409 when the inviting device got paired meanwhile", async () => {
    const a = await register();
    const b = await register();
    const c = await register();
    const first = await invite(a);
    const second = await invite(a);
    await accept(b, first);
    expect((await accept(c, second)).statusCode).toBe(409);
    expect(await harness.store.findMailboxByDevice(c.deviceId)).toBeNull();
  });
});

describe("accept race", () => {
  it("answers 410 when the store reports the invitation as taken", async () => {
    const a = await register();
    const b = await register();
    const id = await invite(a);
    harness.store.acceptInvitation = () => Promise.resolve("used");
    expect((await accept(b, id)).statusCode).toBe(410);
  });

  it("answers 409 when the store reports a device as paired", async () => {
    const a = await register();
    const b = await register();
    const id = await invite(a);
    harness.store.acceptInvitation = () => Promise.resolve("paired");
    expect((await accept(b, id)).statusCode).toBe(409);
  });
});

describe("GET /v1/invitations/{id}/keys", () => {
  it("returns the ciphertext to the creator only", async () => {
    const a = await register();
    const b = await register();
    const c = await register();
    const id = await invite(a);
    const url = `/v1/invitations/${id}/keys`;
    expect((await call(a, "GET", url)).statusCode).toBe(404);
    const accepted = await accept(b, id, "OPAQUE");
    const { pairMailboxId } = accepted.json<{ pairMailboxId: string }>();
    const own = await call(a, "GET", url);
    expect(own.statusCode).toBe(200);
    expect(own.json()).toEqual({
      encryptedKeys: "OPAQUE",
      acceptedByDeviceId: b.deviceId,
      pairMailboxId,
    });
    expect((await call(b, "GET", url)).statusCode).toBe(403);
    expect((await call(c, "GET", url)).statusCode).toBe(403);
    expect((await call(a, "GET", url, { signed: false })).statusCode).toBe(401);
    expect((await call(a, "GET", "/v1/invitations/nope/keys")).statusCode).toBe(
      404,
    );
  });

  it("answers 410 when the pair mailbox is closed", async () => {
    const a = await register();
    const b = await register();
    const id = await invite(a);
    const { pairMailboxId } = (await accept(b, id)).json<{
      pairMailboxId: string;
    }>();
    await harness.store.closeMailbox(pairMailboxId, harness.now(), b.deviceId);
    const response = await call(a, "GET", `/v1/invitations/${id}/keys`);
    expect(response.statusCode).toBe(410);
  });

  it("answers 410 when the pair mailbox is deleted", async () => {
    const a = await register();
    const b = await register();
    const id = await invite(a);
    const { pairMailboxId } = (await accept(b, id)).json<{
      pairMailboxId: string;
    }>();
    await harness.store.deleteMailbox(pairMailboxId);
    const response = await call(a, "GET", `/v1/invitations/${id}/keys`);
    expect(response.statusCode).toBe(410);
  });
});
