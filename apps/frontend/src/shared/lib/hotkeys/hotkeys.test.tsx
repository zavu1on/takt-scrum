import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import {
  ariaKeyShortcuts,
  formatHotkey,
  HotkeysProvider,
  useHotkey,
  usePauseHotkeys,
  type HotkeyKeys,
} from '.';

function Hotkey({ keys, onKey }: { keys: HotkeyKeys; onKey: () => void }) {
  useHotkey(keys, onKey);
  return null;
}

function Pause({ paused }: { paused: boolean }) {
  usePauseHotkeys(paused);
  return null;
}

/** Renders the provider with the given keys registered and returns a spy for each of them. */
function setup(keys: HotkeyKeys[], children?: ReactNode) {
  const spies = keys.map(() => vi.fn<() => void>());
  render(
    <HotkeysProvider>
      {keys.map((key, i) => (
        <Hotkey key={String(key)} keys={key} onKey={spies[i]!} />
      ))}
      {children}
    </HotkeysProvider>,
  );
  return spies;
}

describe('hotkeys', () => {
  it('calls the handler of the pressed key', async () => {
    const [n, o] = setup(['n', 'o']);
    await userEvent.keyboard('n');
    expect(n).toHaveBeenCalledTimes(1);
    expect(o).not.toHaveBeenCalled();
  });

  it('stays silent while the user types in a text field', async () => {
    const spies = setup(['g', 'o', '?', '/', 'n'], <input aria-label="Поиск" />);
    const field = screen.getByRole('textbox', { name: 'Поиск' });
    await userEvent.type(field, 'go?/n');
    expect(field).toHaveValue('go?/n');
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });

  it.each(['{Control>}o{/Control}', '{Meta>}o{/Meta}', '{Alt>}o{/Alt}', '{Shift>}O{/Shift}'])(
    'ignores %s',
    async (keys) => {
      const [o] = setup(['o']);
      await userEvent.keyboard(keys);
      expect(o).not.toHaveBeenCalled();
    },
  );

  it.each([{ repeat: true }, { isComposing: true }])('ignores a key with %o', (init) => {
    const [o] = setup(['o']);
    fireEvent.keyDown(document.body, { key: 'o', code: 'KeyO', ...init });
    expect(o).not.toHaveBeenCalled();
  });

  it('ignores a key that another listener has already handled', async () => {
    const [o] = setup(['o'], <button onKeyDown={(event) => event.preventDefault()}>Кнопка</button>);
    screen.getByRole('button', { name: 'Кнопка' }).focus();
    await userEvent.keyboard('o');
    expect(o).not.toHaveBeenCalled();
  });

  // Russian, AZERTY and Dvorak: the letter printed on the key, or its place for a non-Latin one.
  it.each([
    ['n', 'т', 'KeyN'],
    ['n', 'N', 'KeyN'],
    ['a', 'a', 'KeyQ'],
    ['l', 'l', 'KeyP'],
    ['/', '/', 'Digit7'],
    ['/', '.', 'Slash'],
    ['?', '?', 'Digit7'],
    ['?', ',', 'Slash'],
  ])('reads «%s» from the key «%s» at %s', (hotkey, key, code) => {
    const [spy] = setup([hotkey]);
    const shiftKey = hotkey === '?';
    fireEvent.keyDown(document.body, { key, code, shiftKey });
    expect(spy).toHaveBeenCalledTimes(1);
  });

  // Dvorak prints punctuation where the US layout has letters.
  it.each([
    ['e', '.', 'KeyE'],
    ['w', ',', 'KeyW'],
  ])('does not read «%s» from the key «%s» at %s', (hotkey, key, code) => {
    const [spy] = setup([hotkey]);
    fireEvent.keyDown(document.body, { key, code });
    expect(spy).not.toHaveBeenCalled();
  });

  it.each(['dialog', 'alertdialog', 'menu', 'listbox'])(
    'stays silent while a %s is open',
    async (role) => {
      const spies = setup(
        ['n', '/', '?'],
        <div role={role}>
          <button>Кнопка</button>
        </div>,
      );
      screen.getByRole('button', { name: 'Кнопка' }).focus();
      await userEvent.keyboard('n/?');
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    },
  );

  it('works next to the card of an issue', async () => {
    const [n] = setup(['n'], <div role="dialog" data-hotkeys-passthrough />);
    await userEvent.keyboard('n');
    expect(n).toHaveBeenCalledTimes(1);
  });

  // Radix keeps a closing layer in the DOM until its animation ends.
  it('works while a layer with a list is closing', async () => {
    const [n] = setup(
      ['n'],
      <div role="dialog" data-state="closed">
        <div role="listbox" />
      </div>,
    );
    await userEvent.keyboard('n');
    expect(n).toHaveBeenCalledTimes(1);
  });
});

describe('hotkey sequences', () => {
  const press = (key: string, code: string, init?: KeyboardEventInit) =>
    fireEvent.keyDown(document.body, { key, code, ...init });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('goes by the sequence on the Russian layout', () => {
    const [toBacklog] = setup([['g', 'b']]);
    press('п', 'KeyG');
    press('и', 'KeyB');
    expect(toBacklog).toHaveBeenCalledTimes(1);
  });

  it('gives the letter after G to the sequence, not to the single key', async () => {
    const [toSprint, status] = setup([['g', 's'], 's']);
    await userEvent.keyboard('gs');
    expect(toSprint).toHaveBeenCalledTimes(1);
    expect(status).not.toHaveBeenCalled();
    await userEvent.keyboard('s');
    expect(status).toHaveBeenCalledTimes(1);
  });

  it('does nothing on a letter without a sequence', async () => {
    const [toBacklog, priority] = setup([['g', 'b'], 'p']);
    await userEvent.keyboard('gp');
    expect(priority).not.toHaveBeenCalled();
    await userEvent.keyboard('b');
    expect(toBacklog).not.toHaveBeenCalled();
  });

  it.each([
    [1400, 1, 0],
    [2000, 0, 1],
  ])('waits 1.5 seconds for the second key: after %i ms', (delay, sequence, single) => {
    vi.useFakeTimers();
    const [toSprint, status] = setup([['g', 's'], 's']);
    press('g', 'KeyG');
    vi.advanceTimersByTime(delay);
    press('s', 'KeyS');
    expect(toSprint).toHaveBeenCalledTimes(sequence);
    expect(status).toHaveBeenCalledTimes(single);
  });

  it.each(['{Shift}', '{Control}', '{Alt}', '{Meta}'])(
    'keeps waiting after %s alone',
    async (key) => {
      const [toBacklog] = setup([['g', 'b']]);
      await userEvent.keyboard(`g${key}b`);
      expect(toBacklog).toHaveBeenCalledTimes(1);
    },
  );

  it.each(['{Control>}k{/Control}', '{Escape}', '{Tab}', '{Enter}'])(
    'stops waiting on %s',
    async (keys) => {
      const [toSprint, status] = setup([['g', 's'], 's']);
      await userEvent.keyboard(`g${keys}s`);
      expect(toSprint).not.toHaveBeenCalled();
      expect(status).toHaveBeenCalledTimes(1);
    },
  );
});

describe('paused hotkeys', () => {
  function tree(onKey: () => void, pauses: boolean[]) {
    return (
      <HotkeysProvider>
        <Hotkey keys="n" onKey={onKey} />
        {pauses.map((paused, i) => (
          <Pause key={i} paused={paused} />
        ))}
      </HotkeysProvider>
    );
  }

  it('stays silent while any user of the pause asks for it, also after one of them leaves', async () => {
    const n = vi.fn<() => void>();
    const { rerender } = render(tree(n, [true, true]));
    await userEvent.keyboard('n');

    rerender(tree(n, [false, true]));
    await userEvent.keyboard('n');
    expect(n).not.toHaveBeenCalled();

    // The second one is unmounted while it still pauses.
    rerender(tree(n, [false]));
    await userEvent.keyboard('n');
    expect(n).toHaveBeenCalledTimes(1);
  });
});

describe('mod+k', () => {
  const onPlatform = (platform: string) =>
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue(platform);
  const press = (init: KeyboardEventInit) =>
    fireEvent.keyDown(document.body, { key: 'k', code: 'KeyK', ...init });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it.each([
    ['Linux x86_64', { ctrlKey: true }, 1],
    ['Linux x86_64', { metaKey: true }, 0],
    ['MacIntel', { metaKey: true }, 1],
    // `Ctrl+K` deletes to the end of the line on macOS.
    ['MacIntel', { ctrlKey: true }, 0],
    ['Linux x86_64', { ctrlKey: true, shiftKey: true }, 0],
    ['Linux x86_64', { ctrlKey: true, altKey: true }, 0],
    ['Linux x86_64', {}, 0],
  ])('on %s with %o runs %i times', (platform, init, times) => {
    onPlatform(platform);
    const [palette] = setup(['mod+k']);
    press(init);
    expect(palette).toHaveBeenCalledTimes(times);
  });

  it('works on the Russian layout', () => {
    const [palette] = setup(['mod+k']);
    press({ key: 'л', ctrlKey: true });
    expect(palette).toHaveBeenCalledTimes(1);
  });

  it('works in a text field and with the hotkeys turned off', async () => {
    localStorage.setItem('takt-hotkeys', 'off');
    const [palette, n] = setup(['mod+k', 'n'], <input aria-label="Поиск" />);
    await userEvent.keyboard('n{Control>}k{/Control}');
    await userEvent.type(screen.getByRole('textbox', { name: 'Поиск' }), '{Control>}k{/Control}');
    expect(palette).toHaveBeenCalledTimes(2);
    expect(n).not.toHaveBeenCalled();
  });

  it.each([{ repeat: true }, { isComposing: true }])('ignores it with %o', (init) => {
    const [palette] = setup(['mod+k']);
    press({ ctrlKey: true, ...init });
    expect(palette).not.toHaveBeenCalled();
  });

  it('ignores it when another listener has already handled it', async () => {
    const [palette] = setup(
      ['mod+k'],
      <button onKeyDown={(event) => event.preventDefault()}>Кнопка</button>,
    );
    screen.getByRole('button', { name: 'Кнопка' }).focus();
    await userEvent.keyboard('{Control>}k{/Control}');
    expect(palette).not.toHaveBeenCalled();
  });

  it.each(['dialog', 'alertdialog', 'menu', 'listbox'])(
    'stays silent while a %s is open',
    async (role) => {
      const [palette] = setup(
        ['mod+k'],
        <div role={role}>
          <input aria-label="Поле" />
        </div>,
      );
      await userEvent.type(screen.getByRole('textbox', { name: 'Поле' }), '{Control>}k{/Control}');
      expect(palette).not.toHaveBeenCalled();
    },
  );

  it('stays silent during a pause', async () => {
    const [palette] = setup(['mod+k'], <Pause paused />);
    await userEvent.keyboard('{Control>}k{/Control}');
    expect(palette).not.toHaveBeenCalled();
  });

  it.each([
    ['Linux x86_64', 'Ctrl K', 'Control+K'],
    ['MacIntel', '⌘ K', 'Meta+K'],
  ])('is named on %s as «%s»', (platform, label, aria) => {
    onPlatform(platform);
    expect(formatHotkey('mod+k')).toBe(label);
    expect(ariaKeyShortcuts('mod+k')).toBe(aria);
  });
});
