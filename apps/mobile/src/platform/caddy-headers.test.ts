import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const caddyfile = readFileSync(
  new URL("../../../../deploy/Caddyfile", import.meta.url),
  "utf8",
);

function header(name: string): string | undefined {
  const line = caddyfile
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l.startsWith(`${name} "`));
  return line?.slice(name.length + 2, line.lastIndexOf('"'));
}

const csp = header("Content-Security-Policy") ?? "";
const directives = new Map(
  csp.split(";").map((part) => {
    const [name, ...values] = part.trim().split(/\s+/);
    return [name, values] as const;
  }),
);

describe("Caddyfile security headers", () => {
  it("sets the six headers", () => {
    expect(header("Strict-Transport-Security")).toBe("max-age=31536000");
    expect(header("X-Content-Type-Options")).toBe("nosniff");
    expect(header("Referrer-Policy")).toBe("no-referrer");
    expect(header("X-Frame-Options")).toBe("DENY");
    expect(header("Cross-Origin-Opener-Policy")).toBe("same-origin");
    expect(header("Permissions-Policy")).toBe(
      "camera=(self), microphone=(), geolocation=(), payment=()",
    );
  });

  it("keeps HSTS without includeSubDomains", () => {
    expect(header("Strict-Transport-Security")).not.toContain(
      "includeSubDomains",
    );
  });

  it("denies everything by default in the CSP", () => {
    expect(directives.get("default-src")).toEqual(["'none'"]);
    expect(directives.get("frame-ancestors")).toEqual(["'none'"]);
    expect(directives.get("object-src")).toEqual(["'none'"]);
  });

  it("allows WebAssembly but no inline or eval scripts", () => {
    const script = directives.get("script-src") ?? [];
    expect(script).toContain("'wasm-unsafe-eval'");
    expect(script).not.toContain("'unsafe-inline'");
    expect(script).not.toContain("'unsafe-eval'");
  });
});
