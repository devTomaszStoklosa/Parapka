import { createReadStream, readFileSync } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";

const root = resolve(import.meta.dirname, "../apps/mobile/dist");
const port = Number(process.env["PORT"] ?? 8100);

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".ttf": "font/ttf",
  ".wasm": "application/wasm",
};

/**
 * The headers of the `header { ... }` block of a Caddyfile, without HSTS (the
 * tests use http). The relay placeholder of the CSP becomes the relay address.
 */
export function caddyHeaders(
  text: string,
  relayUrl: string,
): Record<string, string> {
  const block = /^\s*header\s*\{\n([^]*?)\n\s*\}\s*$/m.exec(text)?.[1] ?? "";
  const relay = `${relayUrl} ${relayUrl.replace(/^http/, "ws")}`;
  const headers: Record<string, string> = {};
  for (const line of block.split("\n")) {
    const match = /^\s*([A-Za-z-]+)\s+"(.*)"\s*$/.exec(line);
    if (match?.[1] === undefined || match[2] === undefined) continue;
    if (match[1] === "Strict-Transport-Security") continue;
    headers[match[1]] = match[2].replace(/wss:\/\/\{\$\w+\}/, relay);
  }
  if (headers["Content-Security-Policy"] === undefined) {
    throw new Error("deploy/Caddyfile has no Content-Security-Policy header");
  }
  return headers;
}

const headers = caddyHeaders(
  readFileSync(resolve(import.meta.dirname, "../deploy/Caddyfile"), "utf8"),
  process.env["EXPO_PUBLIC_RELAY_URL"] ?? "http://localhost:3100",
);

/** The file of a request path inside `root`, or the SPA entry for any other path. */
async function fileFor(pathname: string): Promise<string> {
  const candidate = join(root, normalize(decodeURIComponent(pathname)));
  const inside = candidate.startsWith(root);
  const found = inside && (await stat(candidate).catch(() => null));
  return found && found.isFile() ? candidate : join(root, "index.html");
}

createServer((request, response) => {
  const { pathname } = new URL(request.url ?? "/", "http://web.test");
  fileFor(pathname).then(
    (file) => {
      response.writeHead(200, {
        ...headers,
        "Content-Type": TYPES[extname(file)] ?? "application/octet-stream",
      });
      createReadStream(file).pipe(response);
    },
    () => {
      response.writeHead(500).end();
    },
  );
}).listen(port);
