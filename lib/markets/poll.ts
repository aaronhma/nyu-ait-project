// Fetches `url` every `ms` while the tab is visible, and reports whether the
// last refresh failed. Returns the cleanup, so `useEffect(() => poll(...))` works.
export function poll<T>(
  url: string,
  ms: number,
  onData: (data: T) => void,
  onStale: (stale: boolean) => void,
) {
  let stopped = false;
  const id = window.setInterval(async () => {
    if (document.hidden) return;
    try {
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok) throw new Error("refresh");
      const data = (await response.json()) as T;
      if (stopped) return;
      onData(data);
      onStale(false);
    } catch {
      if (!stopped) onStale(true);
    }
  }, ms);

  return () => {
    stopped = true;
    window.clearInterval(id);
  };
}
