// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { pl } from "../i18n/pl";
import type { PersonTones } from "../pairing/person-tone";
import { colors, fonts, MIN_TOUCH_TARGET } from "../ui/theme";
import {
  headOf,
  setup,
  show,
  typeInto,
  useSodium,
} from "./head-test-screen-support";
import { wireHead } from "./wiring";

const mocks = vi.hoisted(() => {
  const tones: PersonTones = { own: "personA", partner: "personB" };
  return { tones };
});
vi.mock("../pairing/use-person-tones", () => ({
  usePersonTones: () => mocks.tones,
}));

useSodium();
afterEach(() => {
  cleanup();
  mocks.tones = { own: "personA", partner: "personB" };
});

const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${String((n >> 16) & 255)}, ${String((n >> 8) & 255)}, ${String(n & 255)})`;
};

/** The element with the exact text that carries a color of its own. */
const chip = (text: string) =>
  screen
    .getAllByText(text, { exact: true })
    .find((node) =>
      getComputedStyle(node).fontFamily.includes(fonts.bodyBold),
    ) as HTMLElement;

const size = (value: string) => parseFloat(value) || 0;
const touchSize = (node: HTMLElement) => {
  const style = getComputedStyle(node);
  return {
    height: Math.max(size(style.minHeight), size(style.height)),
    width: Math.max(size(style.minWidth), size(style.width)),
  };
};

describe("the look of a thing", () => {
  it("colors the chip of the carrier with the tone of that person", async () => {
    mocks.tones = { own: "personB", partner: "personA" };
    const { platform, time } = await setup(true);
    await headOf(platform, time).add({ title: "Dentysta", carrier: "me" });
    show(platform);
    await screen.findByText("Dentysta");
    expect(getComputedStyle(chip("Ty")).color).toBe(rgb(colors.personBText));
  });

  it("gives a thing of both a neutral chip", async () => {
    const { platform, time } = await setup(true);
    await headOf(platform, time).add({ title: "Wspólna", carrier: "both" });
    show(platform);
    await screen.findByText("Wspólna");
    expect(getComputedStyle(chip("Oboje")).color).toBe(rgb(colors.text));
  });

  it("hides the weight bars and keeps the weight in the name of the row", async () => {
    const { platform, time } = await setup(true);
    await headOf(platform, time).add({
      title: "Pilna",
      carrier: "me",
      weight: 3,
    });
    show(platform);
    const row = await screen.findByRole("group", {
      name: "Pilna, Inne, Duża, Ty",
    });
    const bars = row.querySelector("[aria-hidden='true'] div + div + div");
    expect(bars).not.toBeNull();
    expect(
      Array.from(row.querySelectorAll("[aria-hidden='true']")).some(
        (node) => node.textContent === pl.head.weights["3"],
      ),
    ).toBe(false);
  });

  it("does not use the danger color for a thing of the partner", async () => {
    const { platform, time } = await setup(true);
    await headOf(platform, time).add({
      title: "Stara",
      carrier: "partner",
      dueDate: "2020-01-01",
    });
    const { container } = show(platform);
    await screen.findByText("Stara");
    expect(container.innerHTML.toLowerCase()).not.toContain(
      colors.danger.toLowerCase(),
    );
    expect(container.innerHTML).not.toContain(rgb(colors.danger));
  });

  it("gives the buttons of a row and of a request 44 px targets", async () => {
    const { platform, time } = await setup(true);
    const item = await headOf(platform, time).add({
      title: "Dentysta",
      carrier: "me",
    });
    await wireHead(platform).handovers.append({
      requestId: "request-1",
      itemId: item.id,
      requestedBy: "device-partner",
      status: "pending",
      shared: true,
    });
    show(platform);
    await screen.findByText(pl.head.handover.title);
    for (const name of [
      pl.head.handover.acceptLabel.replace("{title}", "Dentysta"),
      pl.head.handover.declineLabel.replace("{title}", "Dentysta"),
    ]) {
      const { height, width } = touchSize(screen.getByRole("button", { name }));
      expect(height).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
      expect(width).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    }
  });

  it("adds with a round 44 px button named as before", async () => {
    const { platform } = await setup(false);
    show(platform);
    await screen.findByText(pl.head.empty);
    const button = screen.getByRole("button", { name: pl.head.add.submit });
    const { height, width } = touchSize(button);
    expect(height).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    expect(width).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    expect(
      button.querySelector("svg path[d='M12 5v14M5 12h14']"),
    ).not.toBeNull();
    typeInto(pl.head.add.title, "Nowa");
    fireEvent.click(button);
    await screen.findByText("Nowa");
  });
});
