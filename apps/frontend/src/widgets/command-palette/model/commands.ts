import type { ReactNode } from 'react';

/** The groups of the palette in the order of the list. A group without commands does not show. */
export const COMMAND_GROUPS = [
  'actions',
  'currentProject',
  'sections',
  'projects',
  'organizations',
  'theme',
] as const;

export type CommandGroupId = (typeof COMMAND_GROUPS)[number];

/** One row of the palette. */
export interface PaletteCommand {
  id: string;
  group: CommandGroupId;
  label: string;
  /** Other texts the filter looks into, like the key of a project. */
  keywords: string[];
  icon: ReactNode;
  run: () => void;
  /** The focus goes back where it was before the palette, and the command runs after that. */
  returnsFocus?: boolean;
  /** The command opens a field or a dialog on the page, so it cannot run under the palette. */
  opensOverPage?: boolean;
  /** Set only for a choice between options: whether this one is current. */
  checked?: boolean;
}

/** What runs when a row of the palette is chosen, a command or a found issue. */
export type PaletteAction = Pick<PaletteCommand, 'run' | 'returnsFocus' | 'opensOverPage'>;

/** How many projects show before the user types, so the groups below stay near. */
const PROJECTS_WITHOUT_TEXT = 5;

const normalize = (text: string) => text.trim().toLocaleLowerCase().replaceAll('ё', 'е');

/**
 * The commands whose label or keywords contain the text. Case, spaces at the edges and the
 * difference of «е» and «ё» do not count. The order is kept. Without a text only the first
 * five projects stay.
 */
export function filterCommands(commands: PaletteCommand[], text: string): PaletteCommand[] {
  const search = normalize(text);
  if (!search) {
    let projects = 0;
    return commands.filter(
      (command) => command.group !== 'projects' || ++projects <= PROJECTS_WITHOUT_TEXT,
    );
  }
  return commands.filter((command) =>
    [command.label, ...command.keywords].some((value) => normalize(value).includes(search)),
  );
}
