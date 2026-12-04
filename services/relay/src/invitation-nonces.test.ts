import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { INVITATION_TTL_MS } from "./invitations.js";
import {
  START,
  createInvitationHarness,
  type TestDevice,
} from "./invitation-test-support.js";

const harness = createInvitationHarness();
const { register, call, invite, accept } = harness;

const bytes = () => randomBytes(32).toString("base64url");
const put = (d: TestDevice, id: string, path: string, nonce: unknown) =>
  call(d, "PUT", `/v1/invitations/${id}/${path}`, { body: { nonce } });
const get = (d: TestDevice, id: string, path: string) =>
  call(d, "GET", `/v1/invitations/${id}/${path}`);

/** A invites, B accepts with a commit. */
async function pair(withCommit = true) {
  const a = await register();
  const b = await register();
  const id = await invite(a);
  await accept(b, id, "SEALED", withCommit ? bytes() : undefined);
  return { a, b, id };
}

describe("nonce exchange", () => {
  it("runs commit, nonce of A, nonce of B", async () => {
    const a = await register();
    const b = await register();
    const id = await invite(a);
    const commit = bytes();
    expect((await accept(b, id, "SEALED", commit)).statusCode).toBe(200);
    const keys = await call(a, "GET", `/v1/invitations/${id}/keys`);
    expect(keys.json<{ commit: string }>().commit).toBe(commit);
    const nonceA = bytes();
    const nonceB = bytes();
    const putA = await put(a, id, "inviter-nonce", nonceA);
    expect(putA.statusCode).toBe(200);
    expect(putA.json()).toEqual({});
    const readA = await get(b, id, "inviter-nonce");
    expect(readA.json()).toEqual({ nonce: nonceA });
    expect((await put(b, id, "acceptor-nonce", nonceB)).statusCode).toBe(200);
    expect((await get(a, id, "acceptor-nonce")).json()).toEqual({
      nonce: nonceB,
    });
  });

  it("accepts without a commit and keys carry no commit", async () => {
    const { a, id } = await pair(false);
    const keys = await call(a, "GET", `/v1/invitations/${id}/keys`);
    expect(keys.statusCode).toBe(200);
    expect(keys.json()).not.toHaveProperty("commit");
  });

  it("rejects a malformed commit and leaves the invitation unchanged", async () => {
    const a = await register();
    const b = await register();
    const id = await invite(a);
    for (const commit of ["short", bytes() + "=", 5 as unknown as string]) {
      const bad = await accept(b, id, "SEALED", commit);
      expect(bad.statusCode).toBe(400);
      expect(bad.json()).toEqual({ error: "invalid commit" });
    }
    const stored = await harness.store.getInvitation(id);
    expect(stored?.acceptedByDeviceId).toBeNull();
    expect(stored?.commitB ?? null).toBeNull();
  });

  it("answers 404, 410 and 403 in order on all four routes", async () => {
    const { a, b, id } = await pair();
    const c = await register();
    const routes = [
      ["PUT", "inviter-nonce", a, b],
      ["GET", "inviter-nonce", b, a],
      ["PUT", "acceptor-nonce", b, a],
      ["GET", "acceptor-nonce", a, b],
    ] as const;
    for (const [method, path, right, wrong] of routes) {
      const url = (i: string) => `/v1/invitations/${i}/${path}`;
      const body = method === "PUT" ? { body: { nonce: bytes() } } : {};
      const send = (d: TestDevice, i: string) => call(d, method, url(i), body);
      const unknown = await send(right, "nope");
      expect(unknown.json()).toEqual({ error: "unknown invitation" });
      expect(unknown.statusCode).toBe(404);
      expect((await send(wrong, id)).json()).toEqual({ error: "forbidden" });
      expect((await send(c, id)).statusCode).toBe(403);
    }
    const open = await invite(c);
    const idle = await get(c, open, "inviter-nonce");
    expect(idle.json()).toEqual({ error: "invitation not accepted" });
    expect(idle.statusCode).toBe(404);
    harness.setNow(START + INVITATION_TTL_MS);
    const late = await get(b, id, "inviter-nonce");
    expect(late.statusCode).toBe(410);
    expect(late.json()).toEqual({ error: "invitation is used or expired" });
  });

  it("requires the commit and the nonce of A first", async () => {
    const { a, b, id } = await pair(false);
    const noCommit = await put(a, id, "inviter-nonce", bytes());
    expect(noCommit.statusCode).toBe(409);
    expect(noCommit.json()).toEqual({ error: "commit missing" });
    const early = await put(b, id, "acceptor-nonce", bytes());
    expect(early.statusCode).toBe(409);
    expect(early.json()).toEqual({ error: "inviter nonce missing" });
  });

  it("validates the nonce and writes it once", async () => {
    const { a, b, id } = await pair();
    for (const nonce of ["short", bytes() + "=", undefined, 7]) {
      const bad = await put(a, id, "inviter-nonce", nonce);
      expect(bad.statusCode).toBe(400);
      expect(bad.json()).toEqual({ error: "invalid nonce" });
    }
    const unset = await get(b, id, "inviter-nonce");
    expect(unset.statusCode).toBe(404);
    expect(unset.json()).toEqual({ error: "nonce not set" });
    expect((await put(a, id, "inviter-nonce", bytes())).statusCode).toBe(200);
    const again = await put(a, id, "inviter-nonce", bytes());
    expect(again.statusCode).toBe(409);
    expect(again.json()).toEqual({ error: "nonce already set" });
  });
});
