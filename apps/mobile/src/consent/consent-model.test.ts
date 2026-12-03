import { expect, it } from "vitest";

import {
  CONSENT_CATEGORIES,
  CONSENT_TEXT_VERSION,
  defaultConsent,
  visibleCategories,
} from "./consent-model";

it("has the default states of the spec", () => {
  expect(
    defaultConsent({ cycle: "yes", shareGoalsWithPartner: false }),
  ).toEqual({
    CYCLE_HINTS: false,
    CYCLE_DETAIL: false,
    CHECKIN: false,
    SHARED_CHORES: true,
    SHARED_MENTAL_LOAD: true,
    ONBOARDING_GOALS: false,
  });
});

it("follows the onboarding switch for goals", () => {
  const states = defaultConsent({ cycle: "no", shareGoalsWithPartner: true });
  expect(states.ONBOARDING_GOALS).toBe(true);
});

it("offers cycle hints only to a person with a cycle", () => {
  expect(
    visibleCategories({ cycle: "yes", shareGoalsWithPartner: false }),
  ).toEqual(CONSENT_CATEGORIES);
  for (const cycle of ["no", "not-now"] as const) {
    const visible = visibleCategories({ cycle, shareGoalsWithPartner: false });
    expect(visible).not.toContain("CYCLE_HINTS");
    expect(visible).toHaveLength(CONSENT_CATEGORIES.length - 1);
  }
});

it("raised the text version after the new consent text", () => {
  expect(CONSENT_TEXT_VERSION).toBeGreaterThan(1);
});

it("never offers CYCLE_DETAIL as a plain switch", () => {
  for (const cycle of ["yes", "no"] as const) {
    expect(
      visibleCategories({ cycle, shareGoalsWithPartner: false }),
    ).not.toContain("CYCLE_DETAIL");
  }
  expect(CONSENT_CATEGORIES).not.toContain("CYCLE_DETAIL");
});
