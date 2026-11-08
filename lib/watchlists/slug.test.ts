import { describe, expect, it } from "vitest";
import { checkName, slugify, uniqueSlug } from "./slug";

describe("slugify", () => {
  it("lowercases and joins words with dashes", () => {
    expect(slugify("Macro & weather")).toBe("macro-weather");
    expect(slugify("NBA tonight")).toBe("nba-tonight");
    expect(slugify("  Election   night!! ")).toBe("election-night");
  });

  it("drops accents", () => {
    expect(slugify("Café élections")).toBe("cafe-elections");
  });

  it("falls back when nothing is left", () => {
    expect(slugify("!!!")).toBe("watchlist");
    expect(slugify("🏈")).toBe("watchlist");
  });

  it("caps the length without a trailing dash", () => {
    const slug = slugify(`${"a".repeat(59)} b`);
    expect(slug.length).toBeLessThanOrEqual(60);
    expect(slug.endsWith("-")).toBe(false);
  });
});

describe("uniqueSlug", () => {
  it("keeps a free slug", () => {
    expect(uniqueSlug("nfl", ["nba"])).toBe("nfl");
  });

  it("numbers a taken slug", () => {
    expect(uniqueSlug("nfl", ["nfl"])).toBe("nfl-2");
    expect(uniqueSlug("nfl", ["nfl", "nfl-2"])).toBe("nfl-3");
  });
});

describe("checkName", () => {
  it("trims and collapses spaces", () => {
    expect(checkName("  NFL   Sundays ")).toEqual({ name: "NFL Sundays" });
  });

  it("rejects empty and long names", () => {
    expect(checkName("   ")).toHaveProperty("error");
    expect(checkName(42)).toHaveProperty("error");
    expect(checkName("x".repeat(61))).toHaveProperty("error");
  });
});
