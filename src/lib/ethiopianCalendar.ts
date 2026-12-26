/**
 * Exact Dual Calendar Utility — Gregorian & Ethiopian (Ge'ez) Calendar
 *
 * Uses exact Julian Day Number (JDN) arithmetic matching ICU / Dershowitz & Reingold
 * Calendrical Calculations. Zero manual day approximations.
 *
 * Key verified anchor points:
 *   - Ethiopian Epoch (Meskerem 1, 1 EC) = JDN 1724221 (Aug 29, 8 CE Julian)
 *   - Ethiopian Leap Year: ethYear % 4 === 3 (Pagume has 6 days instead of 5)
 *   - Meskerem 1, 2016 = Sep 12, 2023 (day after Pagume 6, 2015)
 *   - Meskerem 1, 2017 = Sep 11, 2024 (Gregorian leap year pulls back to Sep 11)
 *   - Meskerem 1, 2019 = Sep 11, 2026
 *   - Nov 27, 2026     = Hidar 18, 2019
 */

export type CalendarSystem = 'gregorian' | 'ethiopian';

export interface EthiopianDate {
  year: number;
  month: number; // 1..13 (13 = Pagume)
  day: number; // 1..30 (or 1..5 / 1..6 for Pagume)
}

export interface GregorianDate {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
}

export const ETHIOPIAN_MONTHS = [
  'Meskerem',
  'Tikimt',
  'Hidar',
  'Tahsas',
  'Tir',
  'Yekatit',
  'Megabit',
  'Miazia',
  'Ginbot',
  'Sene',
  'Hamle',
  'Nehase',
  'Pagume',
] as const;

export const ETHIOPIAN_MONTH_ALIASES: Record<string, number> = {
  meskerem: 1,
  meskerm: 1,
  tikimt: 2,
  tekemt: 2,
  teqemt: 2,
  tikemt: 2,
  hidar: 3,
  hedar: 3,
  tahsas: 4,
  tahesas: 4,
  tir: 5,
  ter: 5,
  yekatit: 6,
  yekatet: 6,
  megabit: 7,
  miazia: 8,
  miyazia: 8,
  miyazya: 8,
  ginbot: 9,
  genbot: 9,
  sene: 10,
  hamle: 11,
  nehase: 12,
  nehassie: 12,
  pagume: 13,
  pagumen: 13,
  puagme: 13,
};

export const GREGORIAN_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export const GREGORIAN_MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

// Ethiopian epoch offset: JDN of Meskerem 0, year 0 (so ethiopianToJdn(1,1,1) = 1724221)
const ETHIOPIAN_EPOCH = 1723856;

export function isGregorianLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * In the Ethiopian calendar, year Y is a leap year (Pagume has 6 days)
 * whenever (Y % 4 === 3), e.g., 2015, 2019, 2023.
 */
export function isEthiopianLeapYear(ethYear: number): boolean {
  return ((ethYear % 4) + 4) % 4 === 3;
}

export function getGregorianMonthDays(year: number, month: number): number {
  if (month === 2) return isGregorianLeapYear(year) ? 29 : 28;
  if ([4, 6, 9, 11].includes(month)) return 30;
  return 31;
}

export function getEthiopianMonthDays(ethYear: number, ethMonth: number): number {
  if (ethMonth < 1 || ethMonth > 13) return 0;
  if (ethMonth === 13) return isEthiopianLeapYear(ethYear) ? 6 : 5;
  return 30;
}

/**
 * Fliegel-Van Flandern exact Gregorian to Julian Day Number conversion.
 */
export function gregorianToJdn(year: number, month: number, day: number): number {
  const a = Math.floor((14 - month) / 12);
  const y = year + 4800 - a;
  const m = month + 12 * a - 3;
  return (
    day +
    Math.floor((153 * m + 2) / 5) +
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) -
    32045
  );
}

/**
 * Exact Julian Day Number to Gregorian Date conversion.
 */
export function jdnToGregorian(jdn: number): GregorianDate {
  const a = jdn + 32044;
  const b = Math.floor((4 * a + 3) / 146097);
  const c = a - Math.floor((146097 * b) / 4);
  const d = Math.floor((4 * c + 3) / 1461);
  const e = c - Math.floor((1461 * d) / 4);
  const m = Math.floor((5 * e + 2) / 153);
  const day = e - Math.floor((153 * m + 2) / 5) + 1;
  const month = m + 3 - 12 * Math.floor(m / 10);
  const year = 100 * b + d - 4800 + Math.floor(m / 10);
  return { year, month, day };
}

/**
 * Exact Ethiopian Date to Julian Day Number conversion.
 */
export function ethiopianToJdn(year: number, month: number, day: number): number {
  return (
    ETHIOPIAN_EPOCH +
    365 +
    365 * (year - 1) +
    Math.floor(year / 4) +
    30 * (month - 1) +
    (day - 1)
  );
}

/**
 * Exact Julian Day Number to Ethiopian Date conversion.
 */
export function jdnToEthiopian(jdn: number): EthiopianDate {
  const r = (((jdn - ETHIOPIAN_EPOCH) % 1461) + 1461) % 1461;
  const n = (r % 365) + 365 * Math.floor(r / 1460);
  const year =
    4 * Math.floor((jdn - ETHIOPIAN_EPOCH) / 1461) +
    Math.floor(r / 365) -
    Math.floor(r / 1460);
  const month = Math.floor(n / 30) + 1;
  const day = (n % 30) + 1;
  return { year, month, day };
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function gregorianToIso(g: GregorianDate): string {
  return `${String(g.year).padStart(4, '0')}-${pad2(g.month)}-${pad2(g.day)}`;
}

/**
 * Parse YYYY-MM-DD or full ISO string into GregorianDate (preserving local/UTC date portion safely).
 */
export function parseIsoToGregorian(input?: string | Date | null): GregorianDate | null {
  if (!input) return null;
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) return null;
    return {
      year: input.getFullYear(),
      month: input.getMonth() + 1,
      day: input.getDate(),
    };
  }
  const str = String(input).trim();
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(str);
  if (isoMatch) {
    return {
      year: Number(isoMatch[1]),
      month: Number(isoMatch[2]),
      day: Number(isoMatch[3]),
    };
  }
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return null;
  return {
    year: parsed.getFullYear(),
    month: parsed.getMonth() + 1,
    day: parsed.getDate(),
  };
}

export function gregorianToEthiopian(input: string | Date): EthiopianDate | null {
  const g = parseIsoToGregorian(input);
  if (!g) return null;
  const jdn = gregorianToJdn(g.year, g.month, g.day);
  return jdnToEthiopian(jdn);
}

export function ethiopianToGregorian(year: number, month: number, day: number): GregorianDate {
  const maxDay = getEthiopianMonthDays(year, month);
  const clampedDay = Math.max(1, Math.min(maxDay || 1, Math.floor(day)));
  const clampedMonth = Math.max(1, Math.min(13, Math.floor(month)));
  const jdn = ethiopianToJdn(Math.floor(year), clampedMonth, clampedDay);
  return jdnToGregorian(jdn);
}

export function ethiopianToIso(year: number, month: number, day: number): string {
  return gregorianToIso(ethiopianToGregorian(year, month, day));
}

export function getEthiopianMonthName(month: number): string {
  return ETHIOPIAN_MONTHS[month - 1] || `Month ${month}`;
}

export function getGregorianMonthName(month: number, short = false): string {
  return (short ? GREGORIAN_MONTH_SHORT : GREGORIAN_MONTHS)[month - 1] || `Month ${month}`;
}

export function parseEthiopianMonthName(nameOrNumber: string | number): number | null {
  if (typeof nameOrNumber === 'number') {
    return nameOrNumber >= 1 && nameOrNumber <= 13 ? Math.floor(nameOrNumber) : null;
  }
  const cleaned = nameOrNumber.trim().toLowerCase();
  if (/^\d+$/.test(cleaned)) {
    const n = Number(cleaned);
    return n >= 1 && n <= 13 ? n : null;
  }
  if (ETHIOPIAN_MONTH_ALIASES[cleaned]) return ETHIOPIAN_MONTH_ALIASES[cleaned];
  for (const [alias, idx] of Object.entries(ETHIOPIAN_MONTH_ALIASES)) {
    if (alias.startsWith(cleaned) && cleaned.length >= 3) return idx;
  }
  return null;
}

/**
 * Returns the exact Gregorian ISO start and end dates covering an entire Ethiopian month.
 */
export function getEthiopianMonthGregorianRange(
  ethYear: number,
  ethMonth: number
): { startIso: string; endIso: string; label: string } {
  const lastDay = getEthiopianMonthDays(ethYear, ethMonth);
  const startIso = ethiopianToIso(ethYear, ethMonth, 1);
  const endIso = ethiopianToIso(ethYear, ethMonth, lastDay);
  return {
    startIso,
    endIso,
    label: `${getEthiopianMonthName(ethMonth)} ${ethYear} EC (${startIso} to ${endIso})`,
  };
}

/**
 * Returns the exact Gregorian ISO start and end dates covering an entire Ethiopian year.
 */
export function getEthiopianYearGregorianRange(ethYear: number): {
  startIso: string;
  endIso: string;
  label: string;
} {
  const startIso = ethiopianToIso(ethYear, 1, 1);
  const endIso = ethiopianToIso(ethYear, 13, getEthiopianMonthDays(ethYear, 13));
  return {
    startIso,
    endIso,
    label: `Ethiopian Year ${ethYear} EC (${startIso} to ${endIso})`,
  };
}

/**
 * Returns exact Gregorian ISO start and end dates for a Gregorian month.
 */
export function getGregorianMonthRange(
  year: number,
  month: number
): { startIso: string; endIso: string; label: string } {
  const lastDay = getGregorianMonthDays(year, month);
  const startIso = `${year}-${pad2(month)}-01`;
  const endIso = `${year}-${pad2(month)}-${pad2(lastDay)}`;
  return {
    startIso,
    endIso,
    label: `${getGregorianMonthName(month)} ${year}`,
  };
}

/**
 * Computes preset date ranges (today, yesterday, this_week, this_month, this_year)
 * respecting the active calendar system (Gregorian or Ethiopian)!
 */
export function getDatePresetRange(
  preset: 'today' | 'yesterday' | 'this_week' | 'this_month' | 'this_year',
  calendar: CalendarSystem = 'gregorian',
  now: Date = new Date()
): { startIso: string; endIso: string; label: string } {
  const todayG: GregorianDate = {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
  };
  const todayIso = gregorianToIso(todayG);
  const todayEt = gregorianToEthiopian(now)!;

  if (preset === 'today') {
    const label =
      calendar === 'ethiopian'
        ? `Today (${getEthiopianMonthName(todayEt.month)} ${todayEt.day}, ${todayEt.year} EC)`
        : `Today (${getGregorianMonthName(todayG.month, true)} ${todayG.day}, ${todayG.year})`;
    return { startIso: todayIso, endIso: todayIso, label };
  }

  if (preset === 'yesterday') {
    const yDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const yIso = gregorianToIso({
      year: yDate.getFullYear(),
      month: yDate.getMonth() + 1,
      day: yDate.getDate(),
    });
    const yEt = gregorianToEthiopian(yDate)!;
    const label =
      calendar === 'ethiopian'
        ? `Yesterday (${getEthiopianMonthName(yEt.month)} ${yEt.day}, ${yEt.year} EC)`
        : `Yesterday (${yIso})`;
    return { startIso: yIso, endIso: yIso, label };
  }

  if (preset === 'this_week') {
    const dayOfWeek = now.getDay(); // 0=Sun..6=Sat
    const mondayOffset = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - mondayOffset);
    const startIso = gregorianToIso({
      year: start.getFullYear(),
      month: start.getMonth() + 1,
      day: start.getDate(),
    });
    return {
      startIso,
      endIso: todayIso,
      label: `This Week (${formatDisplayDate(startIso, calendar)} – ${formatDisplayDate(todayIso, calendar)})`,
    };
  }

  if (preset === 'this_month') {
    if (calendar === 'ethiopian') {
      return getEthiopianMonthGregorianRange(todayEt.year, todayEt.month);
    }
    return getGregorianMonthRange(todayG.year, todayG.month);
  }

  // this_year
  if (calendar === 'ethiopian') {
    return getEthiopianYearGregorianRange(todayEt.year);
  }
  return {
    startIso: `${todayG.year}-01-01`,
    endIso: `${todayG.year}-12-31`,
    label: `Year ${todayG.year}`,
  };
}

export function formatEthiopianDate(input?: string | Date | null, includeSuffix = true): string {
  if (!input) return '—';
  const et = gregorianToEthiopian(input);
  if (!et) return typeof input === 'string' ? input : '—';
  return `${getEthiopianMonthName(et.month)} ${et.day}, ${et.year}${includeSuffix ? ' EC' : ''}`;
}

export function formatGregorianDate(input?: string | Date | null, longMonth = false): string {
  if (!input) return '—';
  const g = parseIsoToGregorian(input);
  if (!g) return typeof input === 'string' ? input : '—';
  return `${getGregorianMonthName(g.month, !longMonth)} ${g.day}, ${g.year}`;
}

export function formatDisplayDate(
  input?: string | Date | null,
  calendar: CalendarSystem = 'gregorian',
  options?: { longMonth?: boolean; includeDual?: boolean }
): string {
  if (!input) return '—';
  const primary =
    calendar === 'ethiopian'
      ? formatEthiopianDate(input, true)
      : formatGregorianDate(input, options?.longMonth ?? false);
  if (!options?.includeDual) return primary;
  const secondary =
    calendar === 'ethiopian'
      ? formatGregorianDate(input, false)
      : formatEthiopianDate(input, true);
  return `${primary} (${secondary})`;
}

export function formatDisplayDateTime(
  input?: string | Date | null,
  calendar: CalendarSystem = 'gregorian'
): string {
  if (!input) return '—';
  const datePart = formatDisplayDate(input, calendar);
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return datePart;
  // If string is date-only YYYY-MM-DD, don't append misleading 00:00 time
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) {
    return datePart;
  }
  const timePart = d.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${datePart}, ${timePart}`;
}

export function getTodayDualSummary(now: Date = new Date()): {
  iso: string;
  gregorian: string;
  ethiopian: string;
  et: EthiopianDate;
  gr: GregorianDate;
} {
  const gr = parseIsoToGregorian(now)!;
  const et = gregorianToEthiopian(now)!;
  return {
    iso: gregorianToIso(gr),
    gregorian: formatGregorianDate(now, true),
    ethiopian: formatEthiopianDate(now, true),
    et,
    gr,
  };
}
