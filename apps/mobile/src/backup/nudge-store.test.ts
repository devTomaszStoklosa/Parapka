import { expect, it } from "vitest";

import { createMemoryDatabase } from "../data/memory-database";
import { createNudgeStore } from "./nudge-store";

it("is not dismissed by default", async () => {
  expect(await createNudgeStore(createMemoryDatabase()).dismissed()).toBe(
    false,
  );
});

it("remembers the dismissal, also when dismissed twice", async () => {
  const store = createNudgeStore(createMemoryDatabase());
  await store.dismiss();
  await store.dismiss();
  expect(await store.dismissed()).toBe(true);
});
