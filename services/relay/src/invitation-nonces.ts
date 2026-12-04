import type { FastifyInstance, FastifyReply } from "fastify";
import { authenticate, decodeBase64Url } from "./auth.js";
import type { InvitationField, InvitationRecord } from "./store/store.js";

/** Length in bytes of a nonce. */
const NONCE_LENGTH = 32;

type Role = "inviter" | "acceptor";

interface NonceRoute {
  readonly path: string;
  readonly field: "inviterNonce" | "acceptorNonce";
  /** The only device that writes the nonce. */
  readonly writer: Role;
  /** The precondition of the write: the field that must be set before. */
  readonly requires: InvitationField;
  readonly missing: string;
}

const INVITER: NonceRoute = {
  path: "inviter-nonce",
  field: "inviterNonce",
  writer: "inviter",
  requires: "commitB",
  missing: "commit missing",
};

const ACCEPTOR: NonceRoute = {
  path: "acceptor-nonce",
  field: "acceptorNonce",
  writer: "acceptor",
  requires: "inviterNonce",
  missing: "inviter nonce missing",
};

type Params = { Params: { id: string }; Body: unknown };

function fail(reply: FastifyReply, status: number, error: string) {
  return reply.code(status).send({ error });
}

/** Loads the invitation for `role`, or answers the refusal and returns null. */
async function loadFor(
  app: FastifyInstance,
  request: { params: { id: string }; deviceId: string | null },
  reply: FastifyReply,
  role: Role,
): Promise<InvitationRecord | null> {
  const { store, clock } = app.relay;
  const invitation = await store.getInvitation(request.params.id);
  if (invitation === null) {
    await fail(reply, 404, "unknown invitation");
  } else if (invitation.expiresAtMs <= clock.nowMs()) {
    await fail(reply, 410, "invitation is used or expired");
  } else if (invitation.acceptedByDeviceId === null) {
    await fail(reply, 404, "invitation not accepted");
  } else if (
    request.deviceId !==
    (role === "inviter" ? invitation.deviceId : invitation.acceptedByDeviceId)
  ) {
    await fail(reply, 403, "forbidden");
  } else {
    return invitation;
  }
  return null;
}

function nonceOf(body: unknown): string | null {
  const nonce =
    typeof body === "object" && body !== null
      ? (body as Record<string, unknown>)["nonce"]
      : undefined;
  return typeof nonce === "string" && decodeBase64Url(nonce, NONCE_LENGTH)
    ? nonce
    : null;
}

function registerPut(app: FastifyInstance, route: NonceRoute): void {
  app.put<Params>(
    `/v1/invitations/:id/${route.path}`,
    { preHandler: authenticate },
    async (request, reply) => {
      const invitation = await loadFor(app, request, reply, route.writer);
      if (invitation === null) return reply;
      if (!invitation[route.requires]) {
        return fail(reply, 409, route.missing);
      }
      const nonce = nonceOf(request.body);
      if (nonce === null) return fail(reply, 400, "invalid nonce");
      const { store } = app.relay;
      if (
        !(await store.setInvitationField(
          invitation.invitationId,
          route.field,
          nonce,
        ))
      ) {
        return fail(reply, 409, "nonce already set");
      }
      return reply.code(200).send({});
    },
  );
}

function registerGet(app: FastifyInstance, route: NonceRoute): void {
  const reader: Role = route.writer === "inviter" ? "acceptor" : "inviter";
  app.get<Params>(
    `/v1/invitations/:id/${route.path}`,
    { preHandler: authenticate },
    async (request, reply) => {
      const invitation = await loadFor(app, request, reply, reader);
      if (invitation === null) return reply;
      const nonce = invitation[route.field];
      if (!nonce) return fail(reply, 404, "nonce not set");
      return reply.code(200).send({ nonce });
    },
  );
}

/** Registers the routes that exchange the nonces of an invitation (spec 7.4). */
export function registerNonceRoutes(app: FastifyInstance): void {
  for (const route of [INVITER, ACCEPTOR]) {
    registerPut(app, route);
    registerGet(app, route);
  }
}
