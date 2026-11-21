import { describe, expect, it } from "vitest";
import { jsonItems } from "./stream";

async function* pieces(text: string, size: number) {
  for (let index = 0; index < text.length; index += size) yield text.slice(index, index + size);
}

async function read(text: string, size: number, depth: number) {
  const items: unknown[] = [];
  for await (const item of jsonItems(pieces(text, size), depth)) items.push(item);
  return items;
}

describe("a long JSON list, read as it arrives", () => {
  const series = [
    { ticker: "KXBTC15M", title: "BTC 15 min", tags: ["Crypto", "BTC"], sources: [{ name: "CF Benchmarks" }] },
    // Brackets, braces and quotes inside text are not structure.
    { ticker: "KXODD", title: 'He said "}{" and ]\\[', tags: [], note: "ends with a backslash \\" },
    { ticker: "KXÉ", title: "Beyoncé · halftime", nested: { deep: { deeper: [1, [2, { three: 3 }]] } } },
  ];
  const text = JSON.stringify({ cursor: "", series, total: { count: 3 } });

  it("hands over each object, however the text is cut", async () => {
    for (const size of [1, 2, 3, 7, 16, 64, text.length]) {
      expect(await read(text, size, 2)).toEqual(series);
    }
  });

  it("reads the objects at the depth asked for, and nothing else there", async () => {
    // One level up there is only the document itself.
    expect(await read(text, 5, 0)).toEqual([JSON.parse(text)]);
    // The list holds numbers and text beside its objects.
    expect(await read('{"series":[1,"{",{"a":1},null,[{"skipped":true}],{"b":[2]}]}', 4, 2)).toEqual([
      { a: 1 },
      { b: [2] },
    ]);
    expect(await read('{"series":[]}', 4, 2)).toEqual([]);
    expect(await read("", 4, 2)).toEqual([]);
  });

  it("stops at text that ends early", async () => {
    const cut = text.slice(0, text.indexOf("KXODD") + 20);
    expect(await read(cut, 9, 2)).toEqual([series[0]]);
  });
});
