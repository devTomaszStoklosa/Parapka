import type { ContentLibrary } from "@parapka/content";
import { fromDayNumber, toDayNumber } from "@parapka/domain";
import { useEffect, useMemo, useState } from "react";

import {
  createProfileRepository,
  type ProfileRepository,
} from "../data/profile-repository";
import type { Platform } from "../platform/context";
import { loadContent } from "./content";
import type { CycleService } from "./cycle-service";
import type { DetailSettings } from "./detail-settings";
import {
  buildUpcomingDays,
  UPCOMING_DAYS,
  type UpcomingDays,
} from "./upcoming-days";
import { wireCycle, wireCycleHints } from "./wiring";

interface Sources {
  readonly service: CycleService;
  readonly detail: DetailSettings;
  readonly profiles: ProfileRepository;
  readonly library: ContentLibrary | null;
}

/** Reads the phases of today and the next days, the flag and the profile. */
async function readModel(sources: Sources): Promise<UpcomingDays> {
  const { service, detail, profiles, library } = sources;
  const today = service.today();
  const start = toDayNumber(today);
  const [estimates, hormonal, profile] = await Promise.all([
    Promise.all(
      Array.from({ length: UPCOMING_DAYS }, (_, offset) =>
        service.phaseOn(fromDayNumber(start + offset), today),
      ),
    ),
    detail.hormonal(),
    profiles.get(),
  ]);
  return buildUpcomingDays({
    estimates,
    hormonal,
    library: library?.expectations.entries ?? null,
    form: profile?.form ?? "neutral",
  });
}

/**
 * The card of the next days: null while loading. Loads again after every
 * change of the cycle data, the hormonal flag or the profile. It only reads.
 */
export function useUpcomingDays(
  platform: Platform,
  load: () => ContentLibrary | null = loadContent,
): UpcomingDays | null {
  const service = useMemo(() => wireCycle(platform), [platform]);
  const { detail } = useMemo(() => wireCycleHints(platform), [platform]);
  const profiles = useMemo(
    () => createProfileRepository(platform.database),
    [platform],
  );
  const library = useMemo(load, [load]);
  const [model, setModel] = useState<UpcomingDays | null>(null);
  useEffect(() => {
    let active = true;
    let latest = 0;
    const refresh = () => {
      latest += 1;
      const issued = latest;
      const settle = (next: UpcomingDays) => {
        if (active && issued === latest) setModel(next);
      };
      readModel({ service, detail, profiles, library }).then(settle, () => {
        settle({ status: "hidden" });
      });
    };
    refresh();
    const stops = [
      service.subscribe(refresh),
      detail.subscribe(refresh),
      profiles.subscribe(refresh),
    ];
    return () => {
      active = false;
      for (const stop of stops) stop();
    };
  }, [service, detail, profiles, library]);
  return model;
}
