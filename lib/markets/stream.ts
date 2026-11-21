// Reads the objects out of a long JSON list as its text arrives, one at a
// time, so a list of tens of megabytes is never held whole: not as text, and
// not parsed. Kalshi's list of every series is one, and most of each entry is
// legal text the app has no use for.
//
// `depth` is how many brackets and braces enclose the list's objects: 2 for
// `{"series":[{...},{...}]}`. Each object is parsed on its own and handed
// over. Whatever else sits at that depth is skipped.
export async function* jsonItems(chunks: AsyncIterable<string>, depth: number): AsyncGenerator<unknown> {
  const QUOTE = 34;
  const BACKSLASH = 92;
  let level = 0;
  let inString = false;
  let escaped = false;
  // The text so far of an object that began in an earlier chunk, or null
  // between objects.
  let carried: string | null = null;

  for await (const text of chunks) {
    // Where the object being read begins in this chunk.
    let start = carried == null ? -1 : 0;
    for (let index = 0; index < text.length; index += 1) {
      const code = text.charCodeAt(index);
      // Brackets inside a string are text, and an escaped quote does not end it.
      if (inString) {
        if (escaped) escaped = false;
        else if (code === BACKSLASH) escaped = true;
        else if (code === QUOTE) inString = false;
        continue;
      }
      if (code === QUOTE) {
        inString = true;
      } else if (code === 123 || code === 91) {
        // "{" or "[".
        if (code === 123 && level === depth && start < 0) {
          start = index;
          carried = "";
        }
        level += 1;
      } else if (code === 125 || code === 93) {
        // "}" or "]".
        level -= 1;
        if (level === depth && start >= 0 && carried != null) {
          yield JSON.parse(carried + text.slice(start, index + 1)) as unknown;
          start = -1;
          carried = null;
        }
      }
    }
    if (start >= 0 && carried != null) carried += text.slice(start);
  }
}
