/** Makes `matchMedia` answer `(min-width: Npx)` queries for a window of the given width. Reset to the jsdom stub after the test. */
export function setViewportWidth(width: number) {
  const original = window.matchMedia;
  window.matchMedia = (query: string) => {
    const min = /\(min-width:\s*(\d+)px\)/.exec(query);
    return {
      matches: min ? width >= Number(min[1]) : false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    } as unknown as MediaQueryList;
  };
  return () => {
    window.matchMedia = original;
  };
}
