"use client";

import { Check, ChevronDown } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { findTyped, placeList } from "@/lib/picker";

export type SelectOption<T extends string = string> = { value: T; label: string };

// How long a pause ends a typed search, so the next letter starts a new one.
const TYPING_PAUSE = 600;
// How far Page Up and Page Down move.
const PAGE = 8;

// On a touch screen each option is a finger tall. The focus ring sits inside
// the option, where the scrolling list can't clip it.
const optionClass =
  "flex min-h-9 w-full items-center gap-3 rounded-sm px-3 py-2 text-left text-sm text-ink hover:bg-canvas focus-visible:bg-canvas focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent aria-selected:font-medium pointer-coarse:min-h-11";

// The app's options picker, used in place of the browser's <select>, whose
// list every system draws its own way. The button shows the chosen option
// and opens a list of them all.
//
// The list is pinned to the window and rendered at the end of <body>, so no
// scrolling panel or sticky bar can clip or cover it. It opens under the
// button, or over it when there is more room there, follows the button as the
// page scrolls, and closes once the button scrolls out of view. It never
// leaves the window: a long list scrolls, long names wrap, and with little
// room either side (a phone held sideways) it takes the window's height.
//
// Opening it moves the focus to the chosen option, which is how screen
// readers, on phones too, find the list. Arrow keys, Home, End, Page Up and
// Page Down move through it, typing jumps to an option by name, Enter or
// Space chooses, and Escape or Tab goes back to the button.
//
// Name it with `label`, or with `labelledBy`, the id of the text beside it.
export function Select<T extends string>({
  value,
  options,
  onChange,
  label,
  labelledBy,
  className = "",
  align = "start",
}: {
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  label?: string;
  labelledBy?: string;
  // The button's own look: its size, border and type.
  className?: string;
  // Which of the button's edges the list lines up with.
  align?: "start" | "end";
}) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const typing = useRef({ text: "", at: 0 });
  // The option to open on, when a letter typed on the button opened the list.
  const landOn = useRef<number | null>(null);
  const chosen = options.findIndex((option) => option.value === value);

  function close(refocus = true) {
    setOpen(false);
    if (refocus) buttonRef.current?.focus();
  }

  // Adds a key to the search typed so far, and finds the option it lands on.
  function search(key: string, from: number) {
    const now = Date.now();
    const text = now - typing.current.at > TYPING_PAUSE ? key : typing.current.text + key;
    typing.current = { text, at: now };
    return findTyped(
      options.map((option) => option.label),
      text,
      from,
    );
  }

  // Placed and focused before paint, so the list never shows in the wrong place.
  useLayoutEffect(() => {
    if (!open) return;
    const button = buttonRef.current;
    const list = listRef.current;
    if (!button || !list) return;

    const place = () => {
      const box = button.getBoundingClientRect();
      // The sticky nav bar covers the top of the window: the page's scroll padding.
      const covered = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      if (box.bottom < covered || box.top > window.innerHeight) {
        setOpen(false);
        // Without scrolling back to the button, which just scrolled away.
        button.focus({ preventScroll: true });
        return;
      }
      // At least as wide as its button, and as wide as its longest option.
      list.style.minWidth = `${box.width}px`;
      const borders = list.offsetHeight - list.clientHeight;
      const spot = placeList(
        box,
        // A pixel over, so rounding can't leave a list that fits with a scrollbar.
        { width: list.offsetWidth, height: list.scrollHeight + borders + 1 },
        { width: document.documentElement.clientWidth, height: window.innerHeight, top: covered },
        align,
      );
      list.style.top = `${spot.top}px`;
      list.style.left = `${spot.left}px`;
      list.style.maxHeight = `${spot.maxHeight}px`;
    };

    place();
    const items = list.querySelectorAll<HTMLElement>("[role='option']");
    const first =
      (landOn.current == null ? list.querySelector<HTMLElement>("[aria-selected='true']") : items[landOn.current]) ??
      items[0];
    landOn.current = null;
    if (first) {
      // The chosen option opens in the middle of a list that scrolls.
      list.scrollTop = first.offsetTop - (list.clientHeight - first.offsetHeight) / 2;
      // Focusing must not scroll the page: the list would read that as the page moving.
      first.focus({ preventScroll: true });
    }

    const onScroll = (event: Event) => {
      // The list's own scrolling doesn't move the button.
      if (!list.contains(event.target as Node)) place();
    };
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", place);
    };
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      // The list is not inside the button, so check both.
      if (!buttonRef.current?.contains(target) && !listRef.current?.contains(target)) setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  function onButtonKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (open) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
    } else if (isLetter(event)) {
      // Typing on the closed button opens the list at the option typed.
      const index = search(event.key, chosen);
      if (index < 0) return;
      // Handled, so a page's own shortcut keys leave it alone.
      event.preventDefault();
      landOn.current = index;
      setOpen(true);
    }
  }

  function onListKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>("[role='option']")];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const last = items.length - 1;
    // A space is part of a name while one is being typed. Otherwise it chooses.
    const midSearch = event.key === " " && typing.current.text !== "" && Date.now() - typing.current.at <= TYPING_PAUSE;
    let to: number;

    if (event.key === "Escape" || event.key === "Tab") {
      // The list sits at the end of the page, where Tab would lose its place,
      // so both go back to the button. Marked handled, so nothing around the
      // picker closes on the same Escape.
      event.preventDefault();
      close();
      return;
    } else if (event.key === "ArrowDown") to = Math.min(at + 1, last);
    else if (event.key === "ArrowUp") to = Math.max(at - 1, 0);
    else if (event.key === "PageDown") to = Math.min(at + PAGE, last);
    else if (event.key === "PageUp") to = Math.max(at - PAGE, 0);
    else if (event.key === "Home") to = 0;
    else if (event.key === "End") to = last;
    else if (isLetter(event) || midSearch) to = search(event.key, at);
    else return;

    event.preventDefault();
    // Focusing an option scrolls the list to it.
    items[to]?.focus();
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={label}
        aria-labelledby={labelledBy}
        className={`flex items-center gap-1.5 text-left ${className}`}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={onButtonKeyDown}
      >
        <span className="min-w-0 flex-1 truncate">{options[chosen]?.label}</span>
        <ChevronDown aria-hidden className="size-4 shrink-0 text-muted" />
      </button>
      {open &&
        createPortal(
          <div
            ref={listRef}
            id={listId}
            role="listbox"
            aria-label={label}
            aria-labelledby={labelledBy}
            tabIndex={-1}
            className="fixed top-0 left-0 z-50 w-max max-w-[min(26rem,calc(100vw-1rem))] overflow-y-auto overscroll-contain rounded-md border border-line bg-paper p-1 shadow-lg"
            onKeyDown={onListKeyDown}
            onBlur={(event) => {
              // The focus went somewhere else on the page, so the list is done.
              const next = event.relatedTarget as Node | null;
              if (next && next !== buttonRef.current && !event.currentTarget.contains(next)) close(false);
            }}
          >
            {options.map((option) => (
              <button
                key={option.value}
                type="button"
                role="option"
                aria-selected={option.value === value}
                tabIndex={-1}
                className={optionClass}
                onClick={() => {
                  // Like <select>, choosing the chosen option changes nothing.
                  if (option.value !== value) onChange(option.value);
                  close();
                }}
              >
                <span className="min-w-0 flex-1 break-words">{option.label}</span>
                {option.value === value && <Check aria-hidden className="size-4 shrink-0" />}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}

// A key that types a character, rather than a shortcut or a space.
function isLetter(event: KeyboardEvent) {
  return event.key.length === 1 && event.key !== " " && !event.ctrlKey && !event.metaKey && !event.altKey;
}
