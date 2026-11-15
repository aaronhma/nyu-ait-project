import { describe, expect, it } from "vitest";
import { findTyped, placeList, TALLEST } from "./picker";

// A laptop window, with the nav bar covering its top 61px.
const laptop = { width: 1280, height: 800, top: 61 };
// A phone upright, and on its side.
const phone = { width: 375, height: 667, top: 61 };
const sideways = { width: 667, height: 375, top: 61 };

const button = (top: number, left = 100, width = 160, height = 36) => ({
  top,
  bottom: top + height,
  left,
  right: left + width,
});

describe("where a picker's list opens", () => {
  it("opens under its button, lined up with it", () => {
    expect(placeList(button(200), { width: 200, height: 120 }, laptop)).toEqual({ top: 240, left: 100, maxHeight: 120 });
  });

  it("lines up with the button's right edge when asked", () => {
    expect(placeList(button(200), { width: 200, height: 120 }, laptop, "end").left).toBe(60);
  });

  it("opens over the button when there is no room under it", () => {
    expect(placeList(button(700), { width: 200, height: 120 }, laptop)).toEqual({ top: 576, left: 100, maxHeight: 120 });
  });

  it("stays in the window when it is wider than the room beside its button", () => {
    // Against the right edge, and against the left one.
    expect(placeList(button(200, 300, 60), { width: 240, height: 120 }, phone).left).toBe(375 - 8 - 240);
    expect(placeList(button(200, 20, 60), { width: 240, height: 120 }, phone, "end").left).toBe(8);
    // Wider than the window: from the left edge.
    expect(placeList(button(200, 300, 60), { width: 400, height: 120 }, phone).left).toBe(8);
  });

  it("caps a long list, which then scrolls", () => {
    const spot = placeList(button(100), { width: 200, height: 2_000 }, laptop);
    expect(spot).toEqual({ top: 140, left: 100, maxHeight: TALLEST });
  });

  it("scrolls on the roomier side when a long list fits neither", () => {
    // 271px under the button, 231px over it.
    expect(placeList(button(304), { width: 200, height: 2_000 }, phone)).toEqual({ top: 344, left: 100, maxHeight: 315 });
    // 131px under it, 427px over it: over, ending at the button.
    const over = placeList(button(500), { width: 200, height: 2_000 }, { ...phone, height: 675 });
    expect(over).toEqual({ top: 500 - 4 - TALLEST, left: 100, maxHeight: TALLEST });
    const tight = placeList(button(400), { width: 200, height: 2_000 }, { ...phone, height: 560 });
    expect(tight).toEqual({ top: 69, left: 100, maxHeight: 327 });
    expect(tight.top + tight.maxHeight).toBe(400 - 4);
  });

  it("takes the window's height, over its button, on a phone held sideways", () => {
    // 123px under the button and 127px over it: neither is enough to scroll in.
    const spot = placeList(button(200), { width: 200, height: 2_000 }, sideways);
    expect(spot).toEqual({ top: 69, left: 100, maxHeight: 375 - 8 - 69 });
    // A short list starts at its button.
    expect(placeList(button(200), { width: 200, height: 150 }, sideways)).toEqual({ top: 200, left: 100, maxHeight: 150 });
    // Or as near to it as leaves the whole list in the window.
    expect(placeList(button(200), { width: 200, height: 250 }, sideways).top).toBe(375 - 8 - 250);
  });

  it("never opens under the nav bar or past the window's foot", () => {
    for (const view of [laptop, phone, sideways]) {
      for (let top = view.top; top < view.height - 36; top += 7) {
        for (const height of [40, 150, 400, 3_000]) {
          const spot = placeList(button(top), { width: 200, height }, view);
          expect(spot.top).toBeGreaterThanOrEqual(view.top + 8);
          expect(spot.top + spot.maxHeight).toBeLessThanOrEqual(view.height - 8);
          expect(spot.maxHeight).toBeGreaterThanOrEqual(Math.min(height, 176));
        }
      }
    }
  });
});

describe("typing to find an option", () => {
  const labels = ["Arizona", "Boston", "Buffalo", "Chicago", "Baltimore"];

  it("goes to the next option starting with the letter, and round again", () => {
    expect(findTyped(labels, "b", 0)).toBe(1);
    expect(findTyped(labels, "b", 1)).toBe(2);
    expect(findTyped(labels, "b", 2)).toBe(4);
    expect(findTyped(labels, "b", 4)).toBe(1);
  });

  it("steps through them when the letter is typed again and again", () => {
    expect(findTyped(labels, "bb", 1)).toBe(2);
    expect(findTyped(labels, "bbb", 2)).toBe(4);
  });

  it("narrows as more is typed, staying put while it still matches", () => {
    expect(findTyped(labels, "bu", 1)).toBe(2);
    expect(findTyped(labels, "buf", 2)).toBe(2);
    expect(findTyped(labels, "ba", 1)).toBe(4);
  });

  it("ignores case, and starts from the top when nothing has the focus", () => {
    expect(findTyped(labels, "C", -1)).toBe(3);
    expect(findTyped(labels, "a", -1)).toBe(0);
  });

  it("finds nothing for letters no option starts with", () => {
    expect(findTyped(labels, "z", 0)).toBe(-1);
    expect(findTyped(labels, "", 0)).toBe(-1);
    expect(findTyped([], "a", -1)).toBe(-1);
  });
});
