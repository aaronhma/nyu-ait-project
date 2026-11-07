import { describe, expect, it } from "vitest";
import type { Tick } from "@/lib/markets/types";
import { fillPrice, isOnTick, reaches, snapPrice, tradingFee } from "./pricing";

const quote = { yesBid: 0.55, yesAsk: 0.57 };

describe("fill prices", () => {
  it("buys at the ask and sells at the bid, with NO mirroring YES", () => {
    expect(fillPrice(quote, "buy", "yes")).toBe(0.57);
    expect(fillPrice(quote, "sell", "yes")).toBe(0.55);
    expect(fillPrice(quote, "buy", "no")).toBe(0.45);
    expect(fillPrice(quote, "sell", "no")).toBe(0.43);
  });

  it("has no price when that side of the book is empty", () => {
    expect(fillPrice({ yesBid: null, yesAsk: 0.57 }, "sell", "yes")).toBeNull();
    expect(fillPrice({ yesBid: 0, yesAsk: 1 }, "buy", "yes")).toBeNull(); // an ask of $1 is no offer
    expect(fillPrice({ yesBid: 0, yesAsk: 1 }, "buy", "no")).toBeNull();
  });

  it("decides whether a limit trades", () => {
    expect(reaches("buy", 0.57, 0.57)).toBe(true);
    expect(reaches("buy", 0.58, 0.57)).toBe(false);
    expect(reaches("sell", 0.55, 0.56)).toBe(false);
    expect(reaches("sell", 0.56, 0.56)).toBe(true);
    expect(reaches("buy", null, 0.99)).toBe(false);
  });
});

describe("ticks", () => {
  const cents: Tick[] = [{ start: 0, end: 1, step: 0.01 }];
  const tapered: Tick[] = [
    { start: 0, end: 0.1, step: 0.001 },
    { start: 0.1, end: 0.9, step: 0.01 },
    { start: 0.9, end: 1, step: 0.001 },
  ];

  it("snaps to the nearest step, strictly between 0 and $1", () => {
    expect(snapPrice(cents, 0.564)).toBe(0.56);
    expect(snapPrice(cents, 0.567)).toBe(0.57);
    expect(snapPrice(cents, 0)).toBe(0.01);
    expect(snapPrice(cents, 1.2)).toBe(0.99);
    expect(snapPrice(tapered, 0.0534)).toBe(0.053);
    expect(snapPrice(tapered, 0.5534)).toBe(0.55);
    expect(snapPrice(tapered, 0.9534)).toBe(0.953);
    expect(snapPrice(tapered, 0.9999)).toBe(0.999);
  });

  it("accepts only prices on a step", () => {
    expect(isOnTick(cents, 0.56)).toBe(true);
    expect(isOnTick(cents, 0.565)).toBe(false);
    expect(isOnTick(cents, 0)).toBe(false);
    expect(isOnTick(cents, 1)).toBe(false);
    expect(isOnTick(tapered, 0.053)).toBe(true);
    expect(isOnTick(tapered, 0.535)).toBe(false);
    expect(isOnTick(tapered, Number.NaN)).toBe(false);
  });
});

describe("fees", () => {
  it("charges Kalshi takers 7% × C × P × (1 − P), rounded up to the cent", () => {
    expect(tradingFee("kalshi", 10, 0.56)).toBe(0.18); // 0.17248, as on the wireframe
    expect(tradingFee("kalshi", 100, 0.5)).toBe(1.75); // exactly 1.75, no rounding
    expect(tradingFee("kalshi", 1, 0.01)).toBe(0.01); // 0.000693 rounds up
  });

  it("charges Polymarket US takers 9.5% × C × P × (1 − P), rounded half to even", () => {
    expect(tradingFee("polymarketus", 10, 0.56)).toBe(0.23); // 0.23408
    expect(tradingFee("polymarketus", 4, 0.5)).toBe(0.1); // 0.095 is a tie: 9.5¢ goes to the even 10¢
    expect(tradingFee("polymarketus", 12, 0.5)).toBe(0.28); // 0.285 is a tie: 28.5¢ goes to the even 28¢
    expect(tradingFee("polymarketus", 1, 0.01)).toBe(0); // 0.0009405 rounds to nothing
  });

  it("charges resting (maker) fills nothing", () => {
    expect(tradingFee("kalshi", 10, 0.56, true)).toBe(0);
    expect(tradingFee("polymarketus", 10, 0.56, true)).toBe(0);
  });
});
