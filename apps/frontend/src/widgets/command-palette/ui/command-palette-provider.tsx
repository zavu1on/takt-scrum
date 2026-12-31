import {
  createContext,
  use,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { useLocation } from 'react-router';

interface PaletteState {
  isOpen: boolean;
  /** Counts the openings, so each one starts with a fresh list. */
  opening: number;
  setOpen: (open: boolean) => void;
  /** The button of the header. It takes the focus back when the previous element is gone. */
  triggerRef: RefObject<HTMLButtonElement | null>;
  /** The main area of the page. It takes the focus after a move chosen in the palette. */
  mainRef: RefObject<HTMLElement | null>;
}

const PaletteContext = createContext<PaletteState | null>(null);

export function useCommandPalette(): PaletteState {
  const state = use(PaletteContext);
  if (!state) throw new Error('The command palette must be used within CommandPaletteProvider');
  return state;
}

/** Keeps the open state of the palette for the button of the header and the dialog. */
export function CommandPaletteProvider({
  mainRef,
  children,
}: {
  mainRef: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  const { pathname, search } = useLocation();
  const address = `${pathname}${search}`;
  const [openedAt, setOpenedAt] = useState<string | null>(null);
  // Dropped, not only compared: «Back» and then «Forward» must not open the palette again.
  if (openedAt !== null && openedAt !== address) setOpenedAt(null);
  const [opening, setOpening] = useState(0);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const value = useMemo<PaletteState>(
    () => ({
      isOpen: openedAt === address,
      opening,
      setOpen: (open) => {
        setOpenedAt(open ? address : null);
        if (open) setOpening((count) => count + 1);
      },
      triggerRef,
      mainRef,
    }),
    [openedAt, address, opening, mainRef],
  );
  return <PaletteContext value={value}>{children}</PaletteContext>;
}
