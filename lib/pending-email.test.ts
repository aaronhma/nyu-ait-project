import { describe, expect, it } from "vitest";
import {
  parsePendingEmail,
  serializePendingEmail,
} from "./pending-email";

const now = Date.parse("2026-11-05T18:00:00Z");

describe("parsePendingEmail", () => {
  it("returns the address saved after a code is sent", () => {
    const raw = serializePendingEmail("Ada@Example.com", now - 1000);
    expect(parsePendingEmail(raw, now)).toEqual({ email: "ada@example.com", sentAt: now - 1000 });
  });

  it("drops an expired code so a later refresh starts clean", () => {
    const raw = serializePendingEmail("ada@example.com", now - 61 * 60 * 1000);
    expect(parsePendingEmail(raw, now)).toBeNull();
  });

  it("drops malformed values", () => {
    expect(parsePendingEmail(null, now)).toBeNull();
    expect(parsePendingEmail("ada@example.com", now)).toBeNull();
    expect(parsePendingEmail("{}", now)).toBeNull();
  });
});
