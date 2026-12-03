import { afterEach, describe, expect, it, vi } from "vitest";

import { defaultConsent } from "../consent/consent-model";
import {
  CYCLE,
  isRun,
  profile,
  SLOW,
  start,
  stoppers,
} from "../sync/wiring-test-support";
import {
  decryptedEnvelopes,
  deliverToPartner,
  privacyClock,
  setupCycleDevice,
} from "./cycle-test-support";
import { wireCycleHints } from "./wiring";

afterEach(() => {
  for (const stop of stoppers.splice(0)) stop();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const FORBIDDEN = [
  "cramps",
  "sleep",
  "topic",
  "templateId",
  "contentVersion",
  "tags",
  "desire",
  "pattern",
  "personalText",
  "phase",
  "menstruation",
  "follicular",
  "periovulatory",
  "luteal",
  "premenstrual",
];

interface Change {
  entity: string;
  id?: string;
  fields?: Record<string, { value: unknown }>;
}

const changesOf = (contents: string[]): Change[] =>
  contents.flatMap(
    (content) => (JSON.parse(content) as { changes: Change[] }).changes,
  );

async function detailedDevice() {
  const device = await setupCycleDevice();
  const { set, cycle } = device;
  const wired = wireCycleHints({ ...set.platform, clock: privacyClock });
  await set.consent.save({
    ...defaultConsent({ ...profile, cycle: "yes" }),
    CYCLE_HINTS: true,
    CYCLE_DETAIL: true,
  });
  await wired.detail.setTopic("cramps", true);
  await wired.detail.setTopic("sleep", true);
  await cycle.saveWellbeing({
    date: "2026-11-14",
    energy: 3,
    mood: 3,
    tension: 3,
    desire: 5,
    tags: ["cramps"],
    note: "private note",
  });
  await vi.waitFor(async () => {
    expect((await wired.hints.forDate("2026-11-14"))?.tier).toBe("detailed");
  }, CYCLE);
  return { ...device, wired };
}

describe("a detailed hint on the wire", () => {
  it(
    "puts the five fields in the envelope and no topic, tag or level anywhere else",
    async () => {
      const { set, wired } = await detailedDevice();
      const sent = set.nextCall(
        (call) => call.startsWith("POST") && isRun(call),
      );
      start(set.controller);
      await sent;
      const contents = decryptedEnvelopes(set.sodium, set.postedBodies());
      const hints = changesOf(contents).filter(
        ({ entity }) => entity === "Hint",
      );
      expect(hints.length).toBeGreaterThan(0);
      for (const { fields } of hints) {
        expect(Object.keys(fields ?? {}).sort()).toEqual([
          "category",
          "forDate",
          "status",
          "text",
          "tier",
        ]);
      }
      const tiers = hints.map(({ fields }) => fields?.["tier"]?.value);
      expect(tiers).toContain("detailed");
      for (const content of contents) {
        for (const word of FORBIDDEN) expect(content).not.toContain(word);
        // `detailed` is only the value of `tier`.
        expect(content.split("detailed")).toHaveLength(
          tiers.filter((t) => t === "detailed").length + 1,
        );
      }
      // The relay sees only the encrypted bodies.
      for (const body of set.postedBodies()) {
        expect(body).not.toContain("tier");
        expect(body).not.toContain("detailed");
        expect(Object.keys(JSON.parse(body) as object)).toEqual(["envelope"]);
      }

      const { received, dump } = await deliverToPartner(set);
      expect(await received.today()).not.toBeNull();
      for (const word of FORBIDDEN) expect(dump).not.toContain(word);
      expect(await wired.hints.forDate("2026-11-14")).not.toBeNull();
    },
    SLOW,
  );

  it(
    "sends only ids when one topic is turned off and only the tier when all are",
    async () => {
      const { set, wired } = await detailedDevice();
      const first = set.nextCall(
        (call) => call.startsWith("POST") && isRun(call),
      );
      start(set.controller);
      await first;
      const sentBefore = set.postedBodies().length;

      await wired.detail.setTopic("cramps", false);
      await vi.waitFor(() => {
        expect(set.postedBodies().length).toBeGreaterThan(sentBefore);
      }, CYCLE);
      const afterOne = set.postedBodies().length;
      await wired.detail.setTopic("sleep", false);
      await vi.waitFor(() => {
        expect(set.postedBodies().length).toBeGreaterThan(afterOne);
      }, CYCLE);

      const contents = decryptedEnvelopes(set.sodium, set.postedBodies());
      const commands = changesOf(contents).filter(
        ({ entity }) => entity === "HintWithdrawal",
      );
      const keys = commands.map(({ fields }) => Object.keys(fields ?? {}));
      expect(keys).toContainEqual(["ids"]);
      expect(keys).toContainEqual(["tier"]);
      for (const content of contents) {
        for (const word of FORBIDDEN) expect(content).not.toContain(word);
      }
    },
    SLOW,
  );

  it(
    "puts tier basic on a hint made without the detail level",
    async () => {
      const { set } = await setupCycleDevice();
      const wired = wireCycleHints({ ...set.platform, clock: privacyClock });
      await vi.waitFor(async () => {
        expect((await wired.hints.forDate("2026-11-14"))?.tier).toBe("basic");
      }, CYCLE);
      const sent = set.nextCall(
        (call) => call.startsWith("POST") && isRun(call),
      );
      start(set.controller);
      await sent;
      const contents = decryptedEnvelopes(set.sodium, set.postedBodies());
      const hints = changesOf(contents).filter(
        ({ entity }) => entity === "Hint",
      );
      expect(hints.length).toBeGreaterThan(0);
      for (const { fields } of hints) {
        expect(Object.keys(fields ?? {}).sort()).toEqual([
          "category",
          "forDate",
          "status",
          "text",
          "tier",
        ]);
        expect(fields?.["tier"]?.value).toBe("basic");
      }
      for (const content of contents) expect(content).not.toContain("detailed");
    },
    SLOW,
  );
});
