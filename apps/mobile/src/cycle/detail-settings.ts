import { DETAIL_TOPICS, type DetailTopic } from "@parapka/content";

import type { ConsentRepository } from "../consent/consent-repository";
import { changeChannel } from "../data/change-listeners";
import {
  createCycleSettingsRepository,
  type CycleSettings,
} from "../data/cycle-settings";
import type { LocalDatabase } from "../data/local-database";

export interface DetailSettings {
  /** The topics the person turned on; none by default. */
  topics(): Promise<readonly DetailTopic[]>;
  /** Turns a topic on or off; needs the cycle panel on. */
  setTopic(topic: DetailTopic, enabled: boolean): Promise<void>;
  /** Whether hormones, pregnancy, breastfeeding or menopause apply (FR-CYC-18). */
  hormonal(): Promise<boolean>;
  setHormonal(on: boolean): Promise<void>;
  /** The topics the hints may use: none without consent, panel or with the hormonal flag. */
  allowedTopics(): Promise<readonly DetailTopic[]>;
  /** Listens to the topics, the hormonal flag and the CYCLE_DETAIL consent. */
  subscribe(listener: () => void): () => void;
}

/** `change` of an update returns what to save, or null when nothing changes. */
type Change = Pick<CycleSettings, "detailTopics" | "hormonalContext">;

function withTopic(
  current: CycleSettings,
  topic: DetailTopic,
  enabled: boolean,
): Change | null {
  const before = current.detailTopics ?? [];
  if (before.includes(topic) === enabled) return null;
  const detailTopics = enabled
    ? [...before, topic]
    : before.filter((item) => item !== topic);
  return { detailTopics };
}

export function createDetailSettings(deps: {
  database: LocalDatabase;
  consent: Pick<ConsentRepository, "isShared" | "onChange">;
}): DetailSettings {
  const { database, consent } = deps;
  const settings = createCycleSettingsRepository(database);
  const cycle = changeChannel(database, "cycle");
  const detail = changeChannel(database, "cycle-detail");
  const update = async (change: (current: CycleSettings) => Change | null) => {
    const current = await settings.get();
    if (!current) throw new Error("The cycle panel is off");
    const next = change(current);
    if (!next) return;
    await settings.save({ ...current, ...next });
    cycle.notify();
    detail.notify();
  };
  return {
    topics: async () => (await settings.get())?.detailTopics ?? [],
    setTopic: async (topic, enabled) => {
      if (!DETAIL_TOPICS.includes(topic)) {
        throw new Error(`Unknown topic ${topic}`);
      }
      await update((current) => withTopic(current, topic, enabled));
    },
    hormonal: async () => (await settings.get())?.hormonalContext ?? false,
    setHormonal: (on) =>
      update((current) =>
        (current.hormonalContext ?? false) === on
          ? null
          : { hormonalContext: on },
      ),
    allowedTopics: async () => {
      const current = await settings.get();
      if (!current || current.hormonalContext) return [];
      if (!(await consent.isShared("CYCLE_DETAIL"))) return [];
      return current.detailTopics ?? [];
    },
    subscribe: (listener) => {
      const stop = consent.onChange(({ category }) => {
        if (category === "CYCLE_DETAIL") listener();
      });
      const stopDetail = detail.subscribe(listener);
      return () => {
        stop();
        stopDetail();
      };
    },
  };
}
