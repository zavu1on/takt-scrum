type Listener = (event: { matches: boolean; media: string }) => void;

let currentWidth = 1280;
const listeners = new Set<{ query: string; listener: Listener }>();

function matches(query: string) {
  const min = /\(min-width:\s*(\d+)px\)/.exec(query);
  return min ? currentWidth >= Number(min[1]) : false;
}

/** Makes `matchMedia` answer `(min-width: Npx)` queries for a window of the given width. Reset to the jsdom stub after the test. */
export function setViewportWidth(width: number) {
  const original = window.matchMedia;
  currentWidth = width;
  window.matchMedia = (query: string) => {
    const entries = new Map<Listener, { query: string; listener: Listener }>();
    return {
      get matches() {
        return matches(query);
      },
      media: query,
      addEventListener: (_type: string, listener: Listener) => {
        const entry = { query, listener };
        entries.set(listener, entry);
        listeners.add(entry);
      },
      removeEventListener: (_type: string, listener: Listener) => {
        const entry = entries.get(listener);
        if (entry) listeners.delete(entry);
        entries.delete(listener);
      },
    } as unknown as MediaQueryList;
  };
  return () => {
    window.matchMedia = original;
    listeners.clear();
  };
}

/** Changes the width of the window set by `setViewportWidth` and notifies the media query listeners. */
export function resizeViewport(width: number) {
  currentWidth = width;
  for (const { query, listener } of listeners) listener({ matches: matches(query), media: query });
}
