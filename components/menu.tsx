"use client";

import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";

const CloseMenu = createContext<(() => void) | null>(null);

export function Menu({
  label,
  trigger,
  triggerClassName,
  children,
}: {
  label: string;
  trigger: ReactNode;
  triggerClassName: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const trigger = triggerRef.current;
    menuRef.current?.querySelector<HTMLButtonElement>("[role='menuitem']")?.focus();

    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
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

  return (
    <CloseMenu.Provider value={() => setOpen(false)}>
      <div ref={rootRef} className="relative">
        <button
          ref={triggerRef}
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? menuId : undefined}
          aria-label={label}
          className={triggerClassName}
          onClick={() => setOpen((value) => !value)}
        >
          {trigger}
        </button>
        {open && (
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label={label}
            className="absolute right-0 z-20 mt-2 min-w-48 rounded-md border border-line bg-paper p-1"
            onKeyDown={(event) => {
              if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
              event.preventDefault();
              const items = [
                ...event.currentTarget.querySelectorAll<HTMLButtonElement>("[role='menuitem']"),
              ];
              const index = items.indexOf(document.activeElement as HTMLButtonElement);
              const step = event.key === "ArrowDown" ? 1 : -1;
              items[(index + step + items.length) % items.length]?.focus();
            }}
          >
            {children}
          </div>
        )}
      </div>
    </CloseMenu.Provider>
  );
}

// An item without `onSelect` leaves the menu open.
export function MenuItem({ children, onSelect }: { children: ReactNode; onSelect?: () => void }) {
  const close = useContext(CloseMenu);

  return (
    <button
      type="button"
      role="menuitem"
      className="flex w-full items-center gap-3 rounded-sm px-3 py-2 text-left text-sm text-ink hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      onClick={() => {
        if (!onSelect) return;
        onSelect();
        close?.();
      }}
    >
      {children}
    </button>
  );
}
