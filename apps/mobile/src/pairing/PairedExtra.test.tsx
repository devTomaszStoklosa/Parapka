// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it } from "vitest";

import { PairingScreen } from "./PairingScreen";

afterEach(cleanup);

function renderScreen(pair: unknown, pairedExtra?: ReactNode) {
  const unused = {} as never;
  return render(
    <PairingScreen
      inviter={unused}
      acceptor={unused}
      pairs={{ current: () => Promise.resolve(pair as never) }}
      consent={{ canSync: () => Promise.resolve(true), save: () => unused }}
      profiles={{ get: () => Promise.resolve(null) }}
      partner={{
        get: () => Promise.resolve(null),
        subscribe: () => () => undefined,
      }}
      loadSafetyCode={() => Promise.resolve("")}
      disconnect={{
        state: () => Promise.resolve("none"),
        acknowledge: () => Promise.resolve(),
        subscribe: () => () => undefined,
      }}
      onDisconnect={() => Promise.resolve()}
      pause={{
        isPaused: () => Promise.resolve(false),
        setPaused: () => Promise.resolve(),
        subscribe: () => () => undefined,
      }}
      pairedExtra={pairedExtra}
    />,
  );
}

it("shows the extra under the status of a paired view", async () => {
  renderScreen({ state: "confirmed" }, <p>extra</p>);
  const status = await screen.findByText("Jesteście w parze.");
  const pause = await screen.findByText("Pauza");
  const extra = screen.getByText("extra");
  expect(status.compareDocumentPosition(extra)).toBe(
    Node.DOCUMENT_POSITION_FOLLOWING,
  );
  expect(extra.compareDocumentPosition(pause)).toBe(
    Node.DOCUMENT_POSITION_FOLLOWING,
  );
});

it("adds nothing without the extra", async () => {
  renderScreen({ state: "confirmed" });
  await screen.findByText("Jesteście w parze.");
  expect(screen.queryByText("extra")).toBeNull();
});

it("does not show the extra without a pair", async () => {
  renderScreen(null, <p>extra</p>);
  await screen.findByRole("button", { name: "Zaproś partnera" });
  expect(screen.queryByText("extra")).toBeNull();
});
