import type { Label } from '@takt/contracts';

/**
 * The name for the «Создать метку» item, or `null` when there is nothing to create. A name is
 * offered when it is not empty after trimming and no label of the project has it, ignoring case.
 */
export function labelCreationOffer(query: string, labels: Pick<Label, 'name'>[]): string | null {
  const name = query.trim();
  if (name === '') return null;
  const lower = name.toLowerCase();
  return labels.some((label) => label.name.toLowerCase() === lower) ? null : name;
}
