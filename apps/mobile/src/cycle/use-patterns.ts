import { computeCyclePatterns, type CyclePattern } from "@parapka/domain";
import { useEffect, useMemo, useState } from "react";

import type { Platform } from "../platform/context";
import { wireCycle } from "./wiring";

/**
 * The person's own patterns: empty while loading and after a read error.
 * Loads again after every change of the periods or the entries. It only reads.
 */
export function usePatterns(platform: Platform): CyclePattern[] {
  const service = useMemo(() => wireCycle(platform), [platform]);
  const [patterns, setPatterns] = useState<CyclePattern[]>([]);
  useEffect(() => {
    let active = true;
    let latest = 0;
    const refresh = () => {
      latest += 1;
      const issued = latest;
      const settle = (next: CyclePattern[]) => {
        if (active && issued === latest) setPatterns(next);
      };
      service
        .personalData()
        .then((input) => computeCyclePatterns(input))
        .then(settle, () => {
          settle([]);
        });
    };
    refresh();
    const stops = [
      service.subscribe(refresh),
      service.subscribeWellbeing(refresh),
    ];
    return () => {
      active = false;
      for (const stop of stops) stop();
    };
  }, [service]);
  return patterns;
}
