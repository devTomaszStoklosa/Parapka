import { expect, it } from "vitest";
import { androidInvitation, APP_URL } from "./android-links";
import { invitationLink } from "../pairing/invitation-link";

it("accepts only the dedicated Android invitation route", () => {
  expect(androidInvitation(invitationLink(APP_URL, "v1.some.text"))).toBe(
    "v1.some.text",
  );
  for (const bad of [
    null,
    "parapka://app/pair#",
    "parapka://other/pair#abc",
    "parapka://app/pair#" + "x".repeat(4096),
    "https://app/pair#abc",
  ]) {
    expect(androidInvitation(bad)).toBeNull();
  }
});
