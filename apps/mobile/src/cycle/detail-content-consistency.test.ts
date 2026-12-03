import { DETAIL_TOPICS, type ContentLibrary } from "@parapka/content";
import { describe, expect, it } from "vitest";

import { loadContent } from "./content";

const library = loadContent() as ContentLibrary;
const templates = library.detailedTemplates.entries;
const topicRules = library.engineRules.entries.filter((rule) => rule.topic);

describe("the detailed content of the real library", () => {
  it("loads", () => {
    expect(loadContent()).not.toBeNull();
  });

  it("has a rule for the topics it has templates for", () => {
    expect(topicRules.length).toBeGreaterThan(0);
    for (const rule of topicRules) {
      expect(DETAIL_TOPICS, rule.id).toContain(rule.topic);
    }
  });

  it("has a template of the topic in every category of every rule with a topic", () => {
    for (const rule of topicRules) {
      for (const category of rule.categories) {
        const found = templates.filter(
          (entry) => entry.topic === rule.topic && entry.category === category,
        );
        expect(found.length, `${rule.id}: ${category}`).toBeGreaterThan(0);
      }
    }
  });

  it("has at least 8 templates per topic", () => {
    for (const topic of DETAIL_TOPICS) {
      const count = templates.filter((entry) => entry.topic === topic).length;
      expect(count, topic).toBeGreaterThanOrEqual(8);
    }
  });

  it("has a template with personalText in every category of the pattern rules", () => {
    const rules = topicRules.filter((rule) =>
      rule.id.startsWith("detail-pattern-"),
    );
    expect(rules.length).toBeGreaterThan(0);
    for (const rule of rules) {
      for (const category of rule.categories) {
        const found = templates.filter(
          (entry) =>
            entry.topic === rule.topic &&
            entry.category === category &&
            entry.personalText,
        );
        expect(found.length, `${rule.id}: ${category}`).toBeGreaterThan(0);
      }
    }
  });
});
