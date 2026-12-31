// oxlint-disable-next-line import/no-unassigned-import -- registers jest-dom matchers
import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { toast } from 'sonner';
import { afterAll, afterEach, beforeEach } from 'vitest';
import { i18n } from '@/shared/i18n';
import { checkInDigestIs, checkInDraftIs, myCheckInIs, todayCheckInsAre } from './check-ins';
import { FakeEventSource } from './event-source';
import { sprintPulseIs } from './pulse';
import { retroIs, sprintReplayIs } from './retro';
import { server } from './server';
import { anyBurndownIs, completedSprintByNumberIs } from './sprints';

// The first render of a page loads many modules, which can take over a second on a busy machine.
configure({ asyncUtilTimeout: 4000 });

// Listen at import time, not in beforeAll: createAuthClient keeps a reference to the global
// fetch when it is created, and that must be the fetch patched by MSW.
server.listen({ onUnhandledFrame: 'error' });
// GitHub sign-in is off, no accounts are linked, there is nothing to notify about and no check-in to
// send by default.
// Tests override these handlers.
beforeEach(async () => {
  // Tests that do not render the app still expect the Russian texts.
  await i18n.changeLanguage('ru');
  server.use(
    http.get('*/api/auth-providers', () => HttpResponse.json({ github: false })),
    http.get('*/api/auth/list-accounts', () => HttpResponse.json([])),
    // The header bell of every organization page reads both lists.
    http.get('*/api/organizations/:orgId/notifications', () =>
      HttpResponse.json({ notifications: [], unreadCount: 0 }),
    ),
    http.get('*/api/me/invitations', () => HttpResponse.json([])),
    // The page of an active sprint reads it for those who may check in.
    myCheckInIs({ canCheckIn: false }),
    // The check-in form reads it when it opens.
    checkInDraftIs([]),
    // The page of an active sprint reads the digest of the team.
    checkInDigestIs(),
    // The page of an active sprint reads its Pulse.
    sprintPulseIs(),
    // The page of an active sprint reads its burndown.
    anyBurndownIs(),
    // The home reads it next to the active sprints.
    todayCheckInsAre([]),
    // The page of a completed sprint reads its retro.
    retroIs(),
    // The retro page reads both above its board.
    sprintReplayIs(),
    completedSprintByNumberIs(),
  );
});
afterEach(() => {
  cleanup();
  // Toasts live in a module-level store, so they would leak into the next test.
  toast.dismiss();
  server.resetHandlers();
  localStorage.clear();
  FakeEventSource.instances = [];
  document.documentElement.classList.remove('dark');
});
afterAll(() => server.close());

// jsdom does not implement EventSource, which the board and the retro use for live updates.
globalThis.EventSource = FakeEventSource as unknown as typeof EventSource;

// jsdom does not implement matchMedia.
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string): MediaQueryList =>
    ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }) as unknown as MediaQueryList,
});

// jsdom does not implement ResizeObserver, and Radix controls use it.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// jsdom does not implement scrollIntoView, and cmdk calls it when the active item changes.
Element.prototype.scrollIntoView ??= () => {};

// jsdom does not implement object URLs, which the avatar dialog uses to show the chosen file.
URL.createObjectURL ??= () => 'blob:takt-test';
URL.revokeObjectURL ??= () => {};

// The jsdom Blob has no `stream()`, and without it Node's fetch aborts a request that carries a jsdom FormData.
function blobStream(this: Blob) {
  return new ReadableStream<Uint8Array<ArrayBuffer>>({
    start: async (controller) => {
      controller.enqueue(new Uint8Array(await this.arrayBuffer()));
      controller.close();
    },
  });
}
if (typeof Blob.prototype.stream !== 'function') Blob.prototype.stream = blobStream;

// jsdom has no pointer capture, and Radix Select calls it when the user opens the list.
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.setPointerCapture ??= () => {};
Element.prototype.releasePointerCapture ??= () => {};

// jsdom has no layout, and ProseMirror measures ranges, elements and points when it scrolls and places the cursor.
const emptyRects = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] });
Range.prototype.getClientRects ??= emptyRects as unknown as Range['getClientRects'];
Range.prototype.getBoundingClientRect ??= () => new DOMRect();
document.elementFromPoint ??= () => null;
