// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { pl } from "../i18n/pl";
import { CELL, QUIET_ZONE, QrCode } from "./QrCode";

afterEach(cleanup);

const LINK = "pair-link-abc";

it("is an image named by the QR label", () => {
  render(<QrCode link={LINK} />);
  expect(
    screen.getByRole("img", { name: pl.pairing.invitation.qrLabel }),
  ).toBeTruthy();
});

it("sits in a white framed card with a quiet zone of at least 4 modules", () => {
  render(<QrCode link={LINK} />);
  const card = screen.getByRole("img");
  expect(QUIET_ZONE).toBeGreaterThanOrEqual(4);
  expect(parseFloat(card.style.paddingLeft)).toBeGreaterThanOrEqual(4 * CELL);
  expect(card.style.backgroundColor).toBe("rgb(255, 255, 255)");
  expect(parseFloat(card.style.borderWidth)).toBeGreaterThan(0);
});
