import { LOCALES } from '@takt/contracts';
import { resources } from './resources';

const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;

type Tree = { [key: string]: string | Tree };

function leaves(tree: Tree, prefix = ''): Map<string, string> {
  const result = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') result.set(path, value);
    else for (const [p, v] of leaves(value, path)) result.set(p, v);
  }
  return result;
}

/** Groups keys by the name without the plural suffix, collecting the suffixes of each group. */
function groups(tree: Tree): Map<string, Set<string>> {
  const result = new Map<string, Set<string>>();
  for (const path of leaves(tree).keys()) {
    const base = path.replace(PLURAL_SUFFIX, '');
    const forms = result.get(base) ?? new Set<string>();
    const suffix = PLURAL_SUFFIX.exec(path)?.[1];
    if (suffix) forms.add(suffix);
    result.set(base, forms);
  }
  return result;
}

describe('dictionaries', () => {
  const namespaces = Object.keys(resources.ru);

  it('have the same namespaces in every language', () => {
    expect(Object.keys(resources.en).toSorted()).toEqual(namespaces.toSorted());
  });

  it.each(namespaces)('have the same keys in RU and EN for the namespace %s', (ns) => {
    const ru = groups(resources.ru[ns as keyof typeof resources.ru] as Tree);
    const en = groups(resources.en[ns as keyof typeof resources.en] as Tree);
    expect([...en.keys()].toSorted()).toEqual([...ru.keys()].toSorted());
  });

  it.each(LOCALES)('have no empty value in %s', (locale) => {
    for (const [ns, tree] of Object.entries(resources[locale]))
      for (const [path, value] of leaves(tree as Tree))
        expect(value.trim(), `${locale}:${ns}.${path}`).not.toBe('');
  });

  it.each(LOCALES)('have every plural form of %s for each counted text', (locale) => {
    const expected = [
      ...new Intl.PluralRules(locale).resolvedOptions().pluralCategories,
    ].toSorted();
    const incomplete: string[] = [];
    for (const [ns, tree] of Object.entries(resources[locale]))
      for (const [base, forms] of groups(tree as Tree))
        if (forms.size > 0 && [...forms].toSorted().join() !== expected.join())
          incomplete.push(`${ns}.${base}`);
    expect(incomplete).toEqual([]);
  });
});
