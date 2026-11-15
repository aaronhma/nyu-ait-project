// Where an options picker's list opens, and the typing that jumps to an
// option. Worked out here, away from the page, so it can be tested.

export type Box = { top: number; bottom: number; left: number; right: number };
export type Spot = { top: number; left: number; maxHeight: number };

// Between the button and its list.
const GAP = 4;
// Kept clear between the list and the window's edges.
const MARGIN = 8;
// The tallest a list gets before it scrolls: eight options on a touch screen.
export const TALLEST = 352;
// With less room than this, four options on a touch screen, a list is too
// short to scroll through.
const CRAMPED = 176;

// Places a list against the button that opens it, in window coordinates.
// `list` is its full size, as tall as all of its options. `view` is the
// window, with `top` the height the nav bar covers. The list lines up with the
// button's left edge, or its right edge with `align` "end", and is nudged
// sideways to stay in the window.
export function placeList(
  button: Box,
  list: { width: number; height: number },
  view: { width: number; height: number; top: number },
  align: "start" | "end" = "start",
): Spot {
  const ceiling = view.top + MARGIN;
  const floor = view.height - MARGIN;
  const height = Math.min(list.height, TALLEST);
  const below = floor - button.bottom - GAP;
  const above = button.top - GAP - ceiling;
  const wanted = align === "end" ? button.right - list.width : button.left;
  const left = Math.max(MARGIN, Math.min(wanted, view.width - MARGIN - list.width));

  // Under the button when it fits there, else over it.
  if (height <= below) return { top: button.bottom + GAP, left, maxHeight: height };
  if (height <= above) return { top: button.top - GAP - height, left, maxHeight: height };

  // It fits neither side whole, so it scrolls on the roomier one.
  if (Math.max(below, above) >= CRAMPED) {
    return below >= above
      ? { top: button.bottom + GAP, left, maxHeight: below }
      : { top: ceiling, left, maxHeight: above };
  }

  // Hardly any room on either side, like a phone held sideways. The list
  // takes what it needs of the window's height, over the button.
  const tall = Math.max(0, Math.min(height, floor - ceiling));
  return { top: Math.max(ceiling, Math.min(button.top, floor - tall)), left, maxHeight: tall };
}

// The option typing lands on: the next one whose label starts with what was
// typed, looking from `from` on and round past the end. One letter typed again
// and again steps through the options that start with it. -1 when none does.
export function findTyped(labels: string[], typed: string, from: number) {
  const search = typed.toLowerCase();
  if (search === "") return -1;
  const repeated = [...search].every((letter) => letter === search[0]);
  const prefix = repeated ? search[0] : search;
  // A longer search can stay where it is. A single letter moves on.
  const start = repeated ? from + 1 : Math.max(from, 0);
  for (let step = 0; step < labels.length; step += 1) {
    const index = (start + step) % labels.length;
    if (labels[index].trim().toLowerCase().startsWith(prefix)) return index;
  }
  return -1;
}
