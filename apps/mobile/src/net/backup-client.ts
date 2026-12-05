import { base64urlEncode } from "@parapka/crypto";
import {
  buildSignedText,
  type GetBackupResponse,
  type PutBackupRequest,
  type PutBackupResponse,
} from "@parapka/protocol";
import { hex, parse, send, type RelayClientOptions } from "./relay-client";
import { kindOfStatus, RelayError } from "./relay-error";

export interface BackupClientOptions extends Omit<
  RelayClientOptions,
  "credentials"
> {
  /** 16 bytes in base64url without padding. */
  readonly backupId: string;
  /** The 64-byte Ed25519 private key of the `auth` pair. */
  readonly authPrivateKey: Uint8Array;
}

export interface BackupClient {
  putBackup(request: PutBackupRequest): Promise<PutBackupResponse>;
  getBackup(): Promise<GetBackupResponse>;
  deleteBackup(): Promise<void>;
}

const encoder = new TextEncoder();

function failure(status: number): RelayError {
  return new RelayError(kindOfStatus(status), status);
}

/** Fetches a challenge and signs the call with the backup key (spec 7.4). */
async function perform(
  options: BackupClientOptions,
  call: { method: string; body?: string },
): Promise<{ status: number; text: string }> {
  const base = options.baseUrl.replace(/\/+$/, "");
  const path = `/v1/backups/${encodeURIComponent(options.backupId)}`;
  const challenge = await send(options, `${base}${path}/challenges`, {
    method: "POST",
    headers: {},
  });
  if (challenge.status !== 201) throw failure(challenge.status);
  const { challengeId, nonce } = parse(challenge.status, challenge.text) as {
    challengeId: string;
    nonce: string;
  };
  const body = call.body ?? "";
  const text = buildSignedText({
    method: call.method,
    url: path,
    challengeId,
    nonce,
    bodyHashHex: hex(await options.sha256(encoder.encode(body))),
  });
  const headers: Record<string, string> = {
    "X-Challenge-Id": challengeId,
    "X-Signature": base64urlEncode(
      options.sodium.sign(encoder.encode(text), options.authPrivateKey),
    ),
  };
  if (call.body !== undefined) headers["content-type"] = "application/json";
  return send(options, `${base}${path}`, {
    method: call.method,
    headers,
    ...(call.body === undefined ? {} : { body: call.body }),
  });
}

async function perform2xx(
  options: BackupClientOptions,
  call: { method: string; body?: string },
): Promise<unknown> {
  const response = await perform(options, call);
  if (response.status < 200 || response.status >= 300) {
    throw failure(response.status);
  }
  return parse(response.status, response.text);
}

/** The backup client: signs every request with the backup key, not the device key. */
export function createBackupClient(options: BackupClientOptions): BackupClient {
  return {
    putBackup: async (request) =>
      (await perform2xx(options, {
        method: "PUT",
        body: JSON.stringify(request),
      })) as PutBackupResponse,
    getBackup: async () =>
      (await perform2xx(options, { method: "GET" })) as GetBackupResponse,
    deleteBackup: async () => {
      const response = await perform(options, { method: "DELETE" });
      if (response.status === 404) return;
      if (response.status < 200 || response.status >= 300) {
        throw failure(response.status);
      }
    },
  };
}
