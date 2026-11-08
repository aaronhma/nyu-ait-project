// Watchlist names and the URL slugs made from them. Shared by the server and
// the create form, which previews the slug as you type.

export const MAX_NAME = 60;
export const MAX_NOTE = 280;
const MAX_SLUG = 60;

// "Macro & weather" → "macro-weather". A name with no letters or digits
// becomes "watchlist".
export function slugify(name: string) {
  const slug = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, MAX_SLUG)
    .replace(/^-+|-+$/g, "");
  return slug || "watchlist";
}

// The slug, or the slug with the first free number after it: "nfl", "nfl-2", "nfl-3".
export function uniqueSlug(slug: string, taken: Iterable<string>) {
  const used = new Set(taken);
  if (!used.has(slug)) return slug;
  for (let n = 2; ; n += 1) {
    const candidate = `${slug}-${n}`;
    if (!used.has(candidate)) return candidate;
  }
}

// The trimmed name, or an error message.
export function checkName(value: unknown): { name: string } | { error: string } {
  const name = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  if (!name) return { error: "Give the watchlist a name." };
  if (name.length > MAX_NAME) return { error: `Keep the name under ${MAX_NAME} characters.` };
  return { name };
}
