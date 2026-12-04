import type { Envelope } from "./envelope.js";

// Request and response bodies of the relay endpoints (spec 7.4, draft).

/** POST /v1/devices */
export interface RegisterDeviceRequest {
  /** Ed25519 public key used to sign requests, base64url without padding (RFC 4648 §5), 32 bytes. */
  readonly signingPublicKey: string;
}
export interface RegisterDeviceResponse {
  /** Derived from the key: the first 16 bytes of its BLAKE2b-512, base64url. The same key gets the same id. */
  readonly deviceId: string;
}

/** PUT /v1/devices/{id}/push-token */
export interface SetPushTokenRequest {
  readonly platform: "apns" | "fcm";
  readonly pushToken: string;
}
export type SetPushTokenResponse = Record<string, never>;

/** DELETE /v1/devices/{id}: no request body. */
export type DeleteDeviceResponse = Record<string, never>;

/** POST /v1/invitations */
export interface CreateInvitationRequest {
  readonly deviceId: string;
}
export interface CreateInvitationResponse {
  readonly invitationId: string;
  readonly expiresAt: string;
}

/** POST /v1/invitations/{id}/accept */
export interface AcceptInvitationRequest {
  /** Keys of device B sealed for device A; the relay does not read them. */
  readonly encryptedKeys: string;
  /**
   * Commitment of device B to its keys and nonce: base64url without padding,
   * 32 bytes. Optional until the relay and the client switch to it.
   */
  readonly commit?: string;
}
export interface AcceptInvitationResponse {
  readonly pairId: string;
  readonly pairMailboxId: string;
}

/** GET /v1/invitations/{id}/keys: no request body. */
export interface FetchInvitationKeysResponse {
  readonly encryptedKeys: string;
  readonly acceptedByDeviceId: string;
  readonly pairMailboxId: string;
  /** The commitment of device B for device A (same format as in the request). */
  readonly commit?: string;
}

/**
 * PUT /v1/invitations/{id}/inviter-nonce (written by A, read by B) and
 * PUT /v1/invitations/{id}/acceptor-nonce (written by B once the nonce of A is
 * on the relay, read by A).
 */
export interface PutInvitationNonceRequest {
  /** Base64url without padding, 32 bytes. */
  readonly nonce: string;
}

/** GET /v1/invitations/{id}/inviter-nonce and .../acceptor-nonce. */
export interface InvitationNonceResponse {
  /** Base64url without padding, 32 bytes. */
  readonly nonce: string;
}

/** POST /v1/pairs/{id}/envelopes */
export interface SendEnvelopeRequest {
  readonly envelope: Envelope;
}
export interface SendEnvelopeResponse {
  readonly envelopeId: string;
  /** False when the relay already had this `envelopeId`. */
  readonly accepted: boolean;
}

/** GET /v1/pairs/{id}/envelopes?after={cursor} */
export interface FetchEnvelopesQuery {
  readonly after?: string;
}
export interface FetchEnvelopesResponse {
  readonly envelopes: readonly {
    readonly cursor: string;
    readonly envelope: Envelope;
  }[];
  /** Cursor to pass as `after` next time. */
  readonly nextCursor: string | null;
}

/** POST /v1/pairs/{id}/acks */
export interface AckRequest {
  readonly envelopeIds: readonly string[];
}
export interface AckResponse {
  /** Number of envelopes the relay deleted. */
  readonly deleted: number;
}

/** DELETE /v1/pairs/{id}: no request body. */
export type ClosePairResponse = Record<string, never>;

/** Error body of every endpoint. */
export interface ErrorResponse {
  readonly error: string;
  readonly message?: string;
}

/**
 * PUT /v1/backups/{backupId}: signed with the backup key (Ed25519).
 * `publicKey` (base64url, 32 bytes) comes only with the first write.
 */
export interface PutBackupRequest {
  readonly schemaVersion: number;
  readonly counter: number;
  readonly publicKey?: string;
  /** Standard base64. */
  readonly ciphertext: string;
}
export interface PutBackupResponse {
  readonly counter: number;
}

/** GET /v1/backups/{backupId}: no request body; DELETE has none either and answers `{}`. */
export interface GetBackupResponse {
  readonly schemaVersion: number;
  readonly counter: number;
  /** Standard base64. */
  readonly ciphertext: string;
  /** Milliseconds since the epoch. */
  readonly updatedAt: number;
}
