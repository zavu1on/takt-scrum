import { filterCommands, type PaletteCommand } from './commands';

const command = (label: string, keywords: string[] = []): PaletteCommand => ({
  id: label,
  group: 'sections',
  label,
  keywords,
  icon: null,
  run: () => {},
});
const labels = (commands: PaletteCommand[]) => commands.map(({ label }) => label);

describe('filterCommands', () => {
  const themes = [command('Светлая тема'), command('Тёмная тема')];

  it('ignores the case, the spaces at the edges and the difference of «е» and «ё»', () => {
    expect(labels(filterCommands(themes, ' ТЕМНАЯ '))).toEqual(['Тёмная тема']);
    expect(labels(filterCommands([command('Отчеты')], 'отчё'))).toEqual(['Отчеты']);
  });

  it('keeps everything without a text', () => {
    expect(filterCommands(themes, '  ')).toEqual(themes);
  });

  it('looks into the keywords too and keeps the order', () => {
    const rows = [command('Takt', ['TKT']), command('Сайт', ['WEB'])];
    expect(labels(filterCommands(rows, 'web'))).toEqual(['Сайт']);
    expect(labels(filterCommands(rows, 't'))).toEqual(['Takt']);
  });
});
