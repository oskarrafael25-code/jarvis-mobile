import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MAX_MEMORIES,
  approveMemorySuggestion,
  filterMemories,
  formatMemoriesForPrompt,
  isDuplicateMemory,
  normalizeMemoryCategory,
  removeMemoryById,
  sanitizeMemoryContent,
  sanitizeMemoryList,
} from "./memory.ts";

describe("long-term memory helpers", () => {
  it("normalizes categories and sanitizes control chars", () => {
    assert.equal(normalizeMemoryCategory("Preference"), "preference");
    assert.equal(normalizeMemoryCategory("projects"), "project");
    assert.equal(normalizeMemoryCategory("anything"), "context");
    assert.equal(sanitizeMemoryContent("  Build\n\tVolt  kart  "), "Build Volt kart");
  });

  it("approves new suggestions, updates duplicates, and removes by id", () => {
    const first = approveMemorySuggestion(
      [],
      { id: "s1", category: "preference", content: "Prefer concise replies" },
      "2026-12-27T10:00:00.000Z"
    );
    assert.equal(first.length, 1);
    assert.equal(first[0].category, "preference");
    assert.equal(isDuplicateMemory(first, "prefer concise replies!"), true);

    const updated = approveMemorySuggestion(
      first,
      { id: "s2", category: "project", content: "Prefer concise replies" },
      "2026-12-27T11:00:00.000Z"
    );
    assert.equal(updated.length, 1);
    assert.equal(updated[0].category, "project");
    assert.equal(updated[0].updatedAt, "2026-12-27T11:00:00.000Z");

    const second = approveMemorySuggestion(updated, {
      id: "s3",
      category: "context",
      content: "Based in Kuala Lumpur",
    });
    assert.equal(second.length, 2);
    assert.equal(filterMemories(second, "context").length, 1);
    assert.equal(removeMemoryById(second, second[0].id).length, 1);
  });

  it("caps and deduplicates sanitized memory lists", () => {
    const noisy = Array.from({ length: MAX_MEMORIES + 10 }, (_, idx) => ({
      id: `id-${idx}`,
      category: "project",
      content: `Project item ${idx}`,
    }));
    noisy.push({ id: "dup", category: "project", content: "project item 0" });
    const cleaned = sanitizeMemoryList(noisy);
    assert.equal(cleaned.length, MAX_MEMORIES);
  });

  it("formats approved memories cleanly and respects maxChars", () => {
    const formatted = formatMemoriesForPrompt([
      { category: "preference", content: "Use metric units" },
      { category: "project", content: "Building JARVIS assistant" },
      { category: "context", content: "Dog named Max" },
    ]);
    assert.match(formatted, /Preferences:/);
    assert.match(formatted, /Use metric units/);
    assert.match(formatted, /Ongoing projects:/);
    assert.match(formatted, /Background context:/);

    const capped = formatMemoriesForPrompt(
      [{ category: "project", content: "A".repeat(200) }],
      40
    );
    assert.equal(capped.length <= 40, true);
  });
});
