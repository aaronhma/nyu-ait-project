"use client";

export function toggleTheme() {
  const theme = document.documentElement.classList.toggle("dark") ? "dark" : "light";
  document.documentElement.style.colorScheme = theme;
  localStorage.setItem("theme", theme);
}

export function ThemeToggle() {
  return (
    <button
      type="button"
      aria-label="Switch color theme"
      className="grid size-9 place-items-center rounded-md border border-line text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      onClick={toggleTheme}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4 dark:hidden">
        <path fill="currentColor" d="M14.5 3.1a8.8 8.8 0 1 0 6.4 14.2A8.2 8.2 0 0 1 14.5 3.1Z" />
      </svg>
      <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4 hidden dark:block">
        <circle cx="12" cy="12" r="3.2" fill="currentColor" />
        <path
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.6 1.6M16.4 16.4 18 18M18 6l-1.6 1.6M7.6 16.4 6 18"
        />
      </svg>
    </button>
  );
}
