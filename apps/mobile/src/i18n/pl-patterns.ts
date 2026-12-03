/** The texts of the card "Twoje wzorce"; `pl.patterns` is this object. */
export const plPatterns = {
  patterns: {
    title: "Twoje wzorce",
    start: "W dniach {from}–{to} cyklu najczęściej zapisujesz: {list}",
    startOne: "W {day}. dniu cyklu najczęściej zapisujesz: {list}",
    end: "Na {from}–{to} dni przed miesiączką najczęściej zapisujesz: {list}",
    endOne: "Na {day} dni przed miesiączką najczęściej zapisujesz: {list}",
    endFirst: "Na 1 dzień przed miesiączką najczęściej zapisujesz: {list}",
    note: "Na podstawie Twoich wpisów. Zostaje tylko na tym telefonie.",
    signal: {
      energy_low: "niższą energię",
      mood_low: "niższy nastrój",
      tension_high: "większe napięcie",
      desire_high: "większą ochotę",
      desire_low: "mniejszą ochotę",
    },
  },
} as const;
