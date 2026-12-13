export interface TimezoneOption {
  /** IANA name, for example `Europe/Moscow`. */
  id: string;
  offsetMinutes: number;
  /** Offset text such as `UTC+03:00`. */
  offsetLabel: string;
  /** Lower-case name where `_` and `/` are spaces. It is what the search looks at. */
  searchText: string;
}

const OFFSET_PATTERN = /^(?:GMT|UTC)(?:([+\-−])(\d{1,2})(?::(\d{2}))?)?$/;

/** Reads the offset of a zone from `Intl`, because the language of the output does not change the digits. */
function readOffset(timeZone: string, locale: string): { minutes: number; label: string } {
  const part = new Intl.DateTimeFormat(locale, { timeZone, timeZoneName: 'longOffset' })
    .formatToParts(new Date())
    .find((p) => p.type === 'timeZoneName')?.value;
  const match = part ? OFFSET_PATTERN.exec(part) : null;
  if (!match?.[1]) return { minutes: 0, label: 'UTC+00:00' };
  const sign = match[1] === '+' ? 1 : -1;
  const hours = Number(match[2]);
  const minutes = Number(match[3] ?? 0);
  const hh = String(hours).padStart(2, '0');
  const mm = String(minutes).padStart(2, '0');
  return {
    minutes: sign * (hours * 60 + minutes),
    label: `UTC${sign === 1 ? '+' : '-'}${hh}:${mm}`,
  };
}

/** Offset from UTC of a zone now, for example `UTC+03:00`. */
export function timezoneOffsetLabel(timeZone: string, locale: string): string {
  return readOffset(timeZone, locale).label;
}

function toSearchText(id: string): string {
  return id.toLowerCase().replaceAll(/[_/]/g, ' ');
}

/** All zones of the browser and `UTC`, sorted by the offset and then by the name. */
export function listTimezones(locale: string): TimezoneOption[] {
  const ids = new Set(['UTC', ...Intl.supportedValuesOf('timeZone')]);
  return [...ids]
    .map((id) => {
      const { minutes, label } = readOffset(id, locale);
      return { id, offsetMinutes: minutes, offsetLabel: label, searchText: toSearchText(id) };
    })
    .toSorted(
      (a, b) => a.offsetMinutes - b.offsetMinutes || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
}

/** Keeps the zones whose name contains the query. Case is ignored, and `_` and `/` count as spaces. */
export function searchTimezones(options: TimezoneOption[], query: string): TimezoneOption[] {
  const needle = toSearchText(query).trim();
  if (!needle) return options;
  return options.filter((option) => option.searchText.includes(needle));
}

/** The zone the browser reports, or `UTC` if it reports nothing. */
export function browserTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}
