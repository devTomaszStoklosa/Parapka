import { DETAIL_TOPICS } from "@parapka/content";
import type { ContentLibrary, DetailTopic } from "@parapka/content";
import type { GrammaticalForm } from "@parapka/domain";
import { useEffect, useMemo, useState } from "react";

import type { ConsentRepository } from "../consent/consent-repository";
import { wireConsent } from "../consent/wiring";
import { createCycleSettingsRepository } from "../data/cycle-settings";
import {
  createProfileRepository,
  type ProfileRepository,
} from "../data/profile-repository";
import { t } from "../i18n";
import type { Platform } from "../platform/context";
import { loadContent } from "./content";
import type { DetailSettings } from "./detail-settings";
import { wireCycleHints } from "./wiring";

const EXAMPLES_PER_TOPIC = 2;

export interface DetailSettingsData {
  /** Whether the consent to the detailed hints is on. */
  readonly consent: boolean;
  readonly topics: readonly DetailTopic[];
  readonly hormonal: boolean;
  /** The topics do not work while the hormonal flag is on (FR-CYC-18). */
  readonly paused: boolean;
  /** Two texts per topic, in the form the partner sees. */
  readonly examples: Readonly<Record<DetailTopic, readonly string[]>>;
  /** The message of the last failed save; null after a success. */
  readonly error: string | null;
}

/**
 * The state of the section: loading, only the explanation (no consent, hints
 * off or no cycle panel), the library unavailable, or ready with the data.
 */
export type DetailSettingsState =
  | { readonly status: "loading" }
  | { readonly status: "explain-only" }
  | { readonly status: "unavailable" }
  | ({ readonly status: "ready" } & DetailSettingsData);

type Loaded = Exclude<DetailSettingsState, { status: "loading" }>;

/** The first two templates of every topic by id, in the form of the person. */
function examplesOf(library: ContentLibrary, form: GrammaticalForm) {
  const entries = library.detailedTemplates.entries;
  return Object.fromEntries(
    DETAIL_TOPICS.map((topic) => [
      topic,
      entries
        .filter((entry) => entry.topic === topic)
        .sort((a, b) => (a.id < b.id ? -1 : 1))
        .slice(0, EXAMPLES_PER_TOPIC)
        .map((entry) => entry.text[form]),
    ]),
  ) as Record<DetailTopic, string[]>;
}

interface Sources {
  readonly platform: Platform;
  readonly detail: DetailSettings;
  readonly consent: ConsentRepository;
  readonly profiles: ProfileRepository;
  readonly library: ContentLibrary | null;
}

/** Reads what the section shows. */
async function readState(sources: Sources): Promise<Loaded> {
  const { platform, detail, consent, profiles, library } = sources;
  const profile = await profiles.get();
  const panel = await createCycleSettingsRepository(platform.database).get();
  const hints = await consent.isShared("CYCLE_HINTS");
  if (!hints || !panel || profile?.cycle !== "yes") {
    return { status: "explain-only" };
  }
  if (!library) return { status: "unavailable" };
  const hormonal = await detail.hormonal();
  return {
    status: "ready",
    consent: await consent.isShared("CYCLE_DETAIL"),
    topics: await detail.topics(),
    hormonal,
    paused: hormonal,
    examples: examplesOf(library, profile.form),
    error: null,
  };
}

/** Reads the state and reads it again after every change of its sources. */
function useLoaded(sources: Sources): Loaded | null {
  const { detail, consent, profiles } = sources;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  useEffect(() => {
    let active = true;
    let latest = 0;
    const refresh = () => {
      latest += 1;
      const issued = latest;
      void readState(sources).then((next) => {
        if (active && issued === latest) setLoaded(next);
      });
    };
    refresh();
    const stops = [
      detail.subscribe(refresh),
      consent.onChange(refresh),
      consent.onSaved(refresh),
      consent.onCleared(refresh),
      profiles.subscribe(refresh),
    ];
    return () => {
      active = false;
      for (const stop of stops) stop();
    };
  }, [sources, detail, consent, profiles]);
  return loaded;
}

/**
 * The settings of the detailed hints: the consent, the topics and the hormonal
 * flag, with the texts the partner will see. Loads again after every change.
 */
export function useDetailSettings(
  platform: Platform,
  load: () => ContentLibrary | null = loadContent,
) {
  const { detail } = useMemo(() => wireCycleHints(platform), [platform]);
  const { consent } = useMemo(() => wireConsent(platform), [platform]);
  const profiles = useMemo(
    () => createProfileRepository(platform.database),
    [platform],
  );
  const library = useMemo(load, [load]);
  const sources = useMemo(
    () => ({ platform, detail, consent, profiles, library }),
    [platform, detail, consent, profiles, library],
  );
  const loaded = useLoaded(sources);
  const [error, setError] = useState<string | null>(null);
  // A failed save only sets the message; the state stays as it was.
  const attempt = async (action: () => Promise<void>) => {
    try {
      await action();
      setError(null);
    } catch {
      setError(t("cycleDetail.failed"));
    }
  };
  let state: DetailSettingsState = { status: "loading" };
  if (loaded?.status === "ready") state = { ...loaded, error };
  else if (loaded) state = loaded;
  return {
    state,
    setConsent: (on: boolean) =>
      attempt(() => consent.setCategory("CYCLE_DETAIL", on)),
    setTopic: (topic: DetailTopic, on: boolean) =>
      on && !library
        ? Promise.resolve()
        : attempt(() => detail.setTopic(topic, on)),
    setHormonal: (on: boolean) => attempt(() => detail.setHormonal(on)),
  };
}
