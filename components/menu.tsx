"use client";

import { Check, ChevronRight, type LucideIcon } from "lucide-react";
import Link from "next/link";
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

type MenuState = {
  close: () => void;
  // The id of the open submenu, if any.
  submenu: string | null;
  setSubmenu: (id: string | null) => void;
};

const MenuContext = createContext<MenuState | null>(null);

// On phones a menu can be taller than the window, like the account menu on a
// phone turned sideways. It can't scroll off with the page when it's in the
// sticky nav bar, so it scrolls itself. Only there, since scrolling would clip
// a submenu opened beside it.
const panelClass =
  "rounded-md border border-line bg-paper p-1 shadow-lg menu-inline:max-h-[calc(100dvh-var(--nav-height)-0.5rem)] menu-inline:overflow-y-auto menu-inline:overscroll-contain";
const itemClass =
  "flex w-full items-center gap-3 rounded-sm px-3 py-2 text-left text-sm text-ink hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const iconClass = "size-4 shrink-0 text-muted";

// `floating` pins the menu to the window instead of the trigger's box, so a
// scrolling container (like a wide table) can't clip it. It renders at the end
// of <body>, so nothing layered over the trigger (like the outcome rows on a
// market card) can cover it either. It opens below the trigger, or above when
// there is no room below, follows the trigger as the page scrolls, and closes
// once the trigger scrolls out of view or under the nav bar.
export function Menu({
  label,
  trigger,
  triggerClassName,
  floating = false,
  children,
}: {
  label: string;
  trigger: ReactNode;
  triggerClassName: string;
  floating?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  // Null until measured: a floating menu stays fixed and transparent until then,
  // so its first frame can't stretch or scroll the container around the trigger.
  // Transparent rather than hidden, since the first item takes focus in that frame.
  const [placement, setPlacement] = useState<CSSProperties | null>(null);
  const [submenu, setSubmenu] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const trigger = triggerRef.current;
    // Focusing must not scroll: a floating menu would read that as the page moving.
    [...(menuRef.current?.querySelectorAll<HTMLElement>("[role^='menuitem']") ?? [])]
      .find(isShown)
      ?.focus({ preventScroll: true });

    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      // A floating menu is not inside the root, so check it too.
      if (!rootRef.current?.contains(target) && !menuRef.current?.contains(target)) setOpen(false);
    }

    function onKeyDown(event: KeyboardEvent) {
      // An open submenu takes Escape for itself and marks it handled.
      if (event.key === "Escape" && !event.defaultPrevented) setOpen(false);
    }

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      // Closing hands focus back to the button that opened the menu.
      trigger?.focus();
    };
  }, [open]);

  // Measured before paint, so the menu never shows in the wrong place.
  useLayoutEffect(() => {
    if (!open || !floating) return;

    function place() {
      const button = triggerRef.current?.getBoundingClientRect();
      const panel = menuRef.current?.getBoundingClientRect();
      if (!button || !panel) return;
      // The sticky nav bar covers the top of the window: the page's scroll padding.
      const covered = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      if (button.bottom < covered || button.top > window.innerHeight) {
        setOpen(false);
        return;
      }
      const right = document.documentElement.clientWidth - button.right;
      const fitsBelow = button.bottom + 8 + panel.height <= window.innerHeight - 8;
      setPlacement(
        fitsBelow || button.top - covered < panel.height + 16
          ? { position: "fixed", right, top: button.bottom + 8, marginTop: 0 }
          : { position: "fixed", right, bottom: window.innerHeight - button.top + 8, marginTop: 0 },
      );
    }

    place();
    function onScroll(event: Event) {
      // The menu's own list scrolling doesn't move the trigger.
      if (!menuRef.current?.contains(event.target as Node)) place();
    }
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", place);
    return () => {
      setPlacement(null);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", place);
    };
  }, [open, floating]);

  const panel = (
    <div
      ref={menuRef}
      id={menuId}
      role="menu"
      aria-label={label}
      className={`absolute right-0 mt-2 w-52 ${floating ? "z-50" : "z-20"} ${panelClass}`}
      style={floating ? (placement ?? { position: "fixed", top: 0, right: 0, opacity: 0 }) : undefined}
      onKeyDown={(event) => {
        // Tab leaves the menu. A floating one sits at the end of the page,
        // where Tab would lose focus, so it closes and focus goes back to the
        // button that opened it.
        if (event.key === "Tab" && floating) {
          event.preventDefault();
          setOpen(false);
          return;
        }
        moveFocus(event);
      }}
    >
      {children}
    </div>
  );

  return (
    <MenuContext value={{ close: () => setOpen(false), submenu, setSubmenu }}>
      <div ref={rootRef} className="relative">
        <button
          ref={triggerRef}
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? menuId : undefined}
          aria-label={label}
          className={triggerClassName}
          onClick={() => {
            setOpen((value) => !value);
            setSubmenu(null);
          }}
        >
          {trigger}
        </button>
        {open && !floating && panel}
      </div>
      {open && floating && createPortal(panel, document.body)}
    </MenuContext>
  );
}

// An item without `onSelect` leaves the menu open.
export function MenuItem({
  icon: Icon,
  children,
  onSelect,
}: {
  icon?: LucideIcon;
  children: ReactNode;
  onSelect?: () => void;
}) {
  const menu = useContext(MenuContext);
  const hover = useHoverSubmenu(null);

  return (
    <button
      type="button"
      role="menuitem"
      className={itemClass}
      {...hover}
      onClick={() => {
        if (!onSelect) return;
        onSelect();
        menu?.close();
      }}
    >
      {Icon && <Icon className={iconClass} />}
      {children}
    </button>
  );
}

// An item that goes to another page. Following it closes the menu. The page
// that's open is marked, with its icon in the accent color.
export function MenuLink({
  icon: Icon,
  href,
  current = false,
  className = "",
  children,
}: {
  icon: LucideIcon;
  href: string;
  current?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const menu = useContext(MenuContext);
  const hover = useHoverSubmenu(null);

  return (
    <Link
      href={href}
      role="menuitem"
      aria-current={current ? "page" : undefined}
      className={`${itemClass} ${current ? "font-medium" : ""} ${className}`}
      {...hover}
      onClick={() => menu?.close()}
    >
      <Icon className={current ? "size-4 shrink-0 text-accent" : iconClass} />
      {children}
    </Link>
  );
}

// An item that opens a submenu on hover, click, Enter, Space, or ArrowRight.
// It opens to the right of the menu, or the left when the right would run off
// the screen. On phones, either way up, the choices open in place, under the
// item, so the items below stay reachable. A second click, ArrowLeft, or Escape closes it.
export function SubMenu({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
  const menu = useContext(MenuContext);
  const id = useId();
  const open = menu?.submenu === id;
  const hover = useHoverSubmenu(id);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const focusOnOpen = useRef(false);
  // Whether a click opened it (or kept it open), so the next click closes it.
  const clicked = useRef(false);
  const [side, setSide] = useState<"right" | "left">("right");

  // Measured before paint, so a flip to the left never shows.
  useLayoutEffect(() => {
    if (!open) return;
    const list = listRef.current;
    if (list && list.getBoundingClientRect().right > document.documentElement.clientWidth - 8) setSide("left");
    return () => {
      setSide("right");
      clicked.current = false;
    };
  }, [open]);

  // Keyboard users land on the checked choice, or else the first.
  function focusList() {
    const list = listRef.current;
    const choice =
      list?.querySelector<HTMLElement>("[aria-checked='true']") ?? list?.querySelector<HTMLElement>("[role^='menuitem']");
    choice?.focus();
  }

  useEffect(() => {
    if (!open || !focusOnOpen.current) return;
    focusOnOpen.current = false;
    focusList();
  }, [open]);

  function show(focus: boolean) {
    if (open) {
      if (focus) focusList();
      return;
    }
    focusOnOpen.current = focus;
    menu?.setSubmenu(id);
  }

  return (
    <div className="relative" {...hover}>
      <button
        ref={triggerRef}
        type="button"
        role="menuitem"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        className={`group ${itemClass} aria-expanded:bg-canvas`}
        onClick={(event) => {
          // Enter and Space click with detail 0: they move into the submenu.
          const byKey = event.detail === 0;
          if (open && !byKey && clicked.current) {
            menu?.setSubmenu(null);
            return;
          }
          clicked.current = !byKey;
          show(byKey);
        }}
        onKeyDown={(event) => {
          if (event.key !== "ArrowRight") return;
          event.preventDefault();
          show(true);
        }}
      >
        <Icon className={iconClass} />
        {label}
        <ChevronRight className={`ml-auto menu-inline:group-aria-expanded:rotate-90 ${iconClass}`} />
      </button>
      {open && (
        <div
          ref={listRef}
          id={id}
          role="menu"
          aria-label={label}
          className={`menu-inline:pl-3 menu-beside:absolute menu-beside:-top-1 menu-beside:z-10 menu-beside:w-44 menu-beside:rounded-md menu-beside:border menu-beside:border-line menu-beside:bg-paper menu-beside:p-1 menu-beside:shadow-lg ${
            side === "right" ? "menu-beside:left-full menu-beside:ml-2" : "menu-beside:right-full menu-beside:mr-2"
          }`}
          onKeyDown={(event) => {
            // Keys pressed in here belong to the submenu, not the menu around it.
            event.stopPropagation();
            if (event.key === "ArrowLeft" || event.key === "Escape") {
              event.preventDefault();
              menu?.setSubmenu(null);
              triggerRef.current?.focus();
            } else {
              moveFocus(event);
            }
          }}
        >
          {children}
        </div>
      )}
    </div>
  );
}

// One of a submenu's choices, checked when it's the current one. Choosing one
// leaves the menu open, so the check moves to it.
export function MenuRadioItem({
  icon: Icon,
  checked,
  onSelect,
  children,
}: {
  icon: LucideIcon;
  checked: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" role="menuitemradio" aria-checked={checked} className={itemClass} onClick={onSelect}>
      <Icon className={iconClass} />
      {children}
      {checked && <Check className="ml-auto size-4 shrink-0" />}
    </button>
  );
}

// An on/off choice, like membership in a list. Choosing it leaves the menu open.
export function MenuCheckboxItem({
  checked,
  disabled = false,
  onSelect,
  children,
}: {
  checked: boolean;
  disabled?: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={checked}
      disabled={disabled}
      className={`${itemClass} disabled:opacity-50`}
      onClick={onSelect}
    >
      <span className={`grid size-4 shrink-0 place-items-center rounded-sm border ${checked ? "border-accent bg-accent text-accent-ink" : "border-line"}`}>
        {checked && <Check className="size-3" strokeWidth={3} />}
      </span>
      <span className="min-w-0 truncate">{children}</span>
    </button>
  );
}

export function MenuSeparator({ className = "" }: { className?: string }) {
  return <div role="separator" className={`my-1 h-px bg-line ${className}`} />;
}

// Items can be hidden at some screen sizes, and a hidden item can't take focus.
function isShown(item: HTMLElement) {
  return item.getClientRects().length > 0;
}

// Pointing at an item opens its submenu, or closes the open one for a plain
// item. While another submenu is open it waits a moment, so the pointer can
// cross other items on its way into that submenu.
function useHoverSubmenu(target: string | null) {
  const menu = useContext(MenuContext);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  return {
    onPointerEnter(event: React.PointerEvent) {
      if (event.pointerType !== "mouse" || !menu || menu.submenu === target) return;
      clearTimeout(timer.current);
      if (menu.submenu == null) menu.setSubmenu(target);
      else timer.current = setTimeout(() => menu.setSubmenu(target), 200);
    },
    onPointerLeave() {
      clearTimeout(timer.current);
    },
  };
}

// ArrowUp and ArrowDown move through this menu's own items, not a submenu's.
function moveFocus(event: React.KeyboardEvent<HTMLElement>) {
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  event.preventDefault();
  const menu = event.currentTarget;
  const items = [...menu.querySelectorAll<HTMLElement>("[role^='menuitem']")].filter(
    (item) => item.closest("[role='menu']") === menu && isShown(item),
  );
  const index = items.indexOf(document.activeElement as HTMLElement);
  const step = event.key === "ArrowDown" ? 1 : -1;
  items[(index + step + items.length) % items.length]?.focus();
}
