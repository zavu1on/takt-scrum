import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ThemeProvider, useTheme } from './theme-provider';

type Listener = () => void;

/** Replaces matchMedia with a controllable system color scheme. */
function mockSystemScheme(initialDark: boolean) {
  let dark = initialDark;
  const listeners = new Set<Listener>();
  window.matchMedia = ((query: string) => ({
    get matches() {
      return dark;
    },
    media: query,
    addEventListener: (_: string, listener: Listener) => listeners.add(listener),
    removeEventListener: (_: string, listener: Listener) => listeners.delete(listener),
  })) as unknown as typeof window.matchMedia;
  return {
    set(next: boolean) {
      dark = next;
      for (const listener of listeners) listener();
    },
  };
}

function Probe() {
  const { theme, setTheme } = useTheme();
  return (
    <>
      <span>current: {theme}</span>
      <button type="button" onClick={() => setTheme('dark')}>
        make dark
      </button>
    </>
  );
}

function renderProbe() {
  return render(
    <ThemeProvider>
      <Probe />
    </ThemeProvider>,
  );
}

describe('ThemeProvider', () => {
  it('follows the system theme without a reload when the choice is "system"', () => {
    const system = mockSystemScheme(false);
    renderProbe();
    expect(document.documentElement).not.toHaveClass('dark');

    act(() => system.set(true));
    expect(document.documentElement).toHaveClass('dark');

    act(() => system.set(false));
    expect(document.documentElement).not.toHaveClass('dark');
  });

  it('stores the guest choice in localStorage and restores it on the next load', async () => {
    mockSystemScheme(false);
    localStorage.setItem('takt-theme', 'light');
    const first = renderProbe();

    await userEvent.click(screen.getByRole('button', { name: 'make dark' }));
    expect(localStorage.getItem('takt-theme')).toBe('dark');

    first.unmount();
    document.documentElement.classList.remove('dark');
    renderProbe();
    expect(screen.getByText('current: dark')).toBeInTheDocument();
    expect(document.documentElement).toHaveClass('dark');
  });

  it('applies a manual choice through a view transition when the browser has one', async () => {
    mockSystemScheme(false);
    const startViewTransition = vi.fn<(update: () => void) => void>((update) => update());
    Object.defineProperty(document, 'startViewTransition', {
      configurable: true,
      value: startViewTransition,
    });
    try {
      renderProbe();
      await userEvent.click(screen.getByRole('button', { name: 'make dark' }));

      expect(startViewTransition).toHaveBeenCalledOnce();
      expect(document.documentElement).toHaveClass('dark');
    } finally {
      Reflect.deleteProperty(document, 'startViewTransition');
    }
  });

  it('applies a manual choice instantly when view transitions are not supported', async () => {
    mockSystemScheme(false);
    renderProbe();

    await userEvent.click(screen.getByRole('button', { name: 'make dark' }));

    expect(document.documentElement).toHaveClass('dark');
  });
});
