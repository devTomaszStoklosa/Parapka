import type { FastifyReply, FastifyRequest } from "fastify";
import { describe, expect, it } from "vitest";
import { createIpRateLimiter } from "./ip-rate-limit.js";

const WINDOW_MS = 1000;

function setup(limit: number): {
  hit: (ip: string) => Promise<number | undefined>;
  advance: (ms: number) => void;
} {
  let now = 0;
  const limiter = createIpRateLimiter({ nowMs: () => now }, limit, WINDOW_MS);
  return {
    hit: async (ip) => {
      let status: number | undefined;
      const reply = {
        code(value: number) {
          status = value;
          return { send: () => reply };
        },
      } as unknown as FastifyReply;
      await limiter({ ip } as FastifyRequest, reply);
      return status;
    },
    advance: (ms) => {
      now += ms;
    },
  };
}

describe("createIpRateLimiter", () => {
  it("lets requests up to the limit through and answers 429 beyond it", async () => {
    const { hit } = setup(2);
    expect(await hit("1.1.1.1")).toBeUndefined();
    expect(await hit("1.1.1.1")).toBeUndefined();
    expect(await hit("1.1.1.1")).toBe(429);
  });

  it("counts every IP address separately", async () => {
    const { hit } = setup(1);
    await hit("1.1.1.1");
    expect(await hit("1.1.1.1")).toBe(429);
    expect(await hit("2.2.2.2")).toBeUndefined();
  });

  it("resets the counts in a new window", async () => {
    const { hit, advance } = setup(1);
    await hit("1.1.1.1");
    expect(await hit("1.1.1.1")).toBe(429);
    advance(WINDOW_MS);
    expect(await hit("1.1.1.1")).toBeUndefined();
  });
});
