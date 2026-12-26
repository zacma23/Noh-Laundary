import React, { useMemo, useState } from 'react';
import { Calendar, ArrowLeftRight } from 'lucide-react';
import {
  CalendarSystem,
  ETHIOPIAN_MONTHS,
  GREGORIAN_MONTHS,
  ethiopianToIso,
  formatDisplayDate,
  getDatePresetRange,
  getEthiopianMonthDays,
  getEthiopianMonthGregorianRange,
  getGregorianMonthRange,
  gregorianToEthiopian,
} from '../lib/ethiopianCalendar';

export type DualPreset =
  | 'all'
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'this_month'
  | 'this_year'
  | 'month'
  | 'custom';

export interface DualDateRangeValue {
  preset: DualPreset;
  startIso: string;
  endIso: string;
  label: string;
}

interface DualDatePickerProps {
  calendar: CalendarSystem;
  onChangeCalendar?: (cal: CalendarSystem) => void;
  value: DualDateRangeValue;
  onChange: (next: DualDateRangeValue) => void;
  compact?: boolean;
}

export const DualDatePicker: React.FC<DualDatePickerProps> = ({
  calendar,
  onChangeCalendar,
  value,
  onChange,
  compact = false,
}) => {
  const now = useMemo(() => new Date(), []);
  const todayEt = useMemo(() => gregorianToEthiopian(now)!, [now]);

  // Month picker state
  const [selectedGregYear, setSelectedGregYear] = useState(now.getFullYear());
  const [selectedGregMonth, setSelectedGregMonth] = useState(now.getMonth() + 1);
  const [selectedEthYear, setSelectedEthYear] = useState(todayEt.year);
  const [selectedEthMonth, setSelectedEthMonth] = useState(todayEt.month);

  // Ethiopian custom start/end parts
  const startEt = useMemo(
    () => (value.startIso ? gregorianToEthiopian(value.startIso) || todayEt : todayEt),
    [value.startIso, todayEt]
  );
  const endEt = useMemo(
    () => (value.endIso ? gregorianToEthiopian(value.endIso) || todayEt : todayEt),
    [value.endIso, todayEt]
  );

  const applyPreset = (preset: DualPreset, targetCal: CalendarSystem = calendar) => {
    if (preset === 'all') {
      onChange({ preset: 'all', startIso: '', endIso: '', label: 'All Time' });
      return;
    }
    if (preset === 'month') {
      const range =
        targetCal === 'ethiopian'
          ? getEthiopianMonthGregorianRange(selectedEthYear, selectedEthMonth)
          : getGregorianMonthRange(selectedGregYear, selectedGregMonth);
      onChange({
        preset: 'month',
        startIso: range.startIso,
        endIso: range.endIso,
        label: range.label,
      });
      return;
    }
    if (preset === 'custom') {
      const def = getDatePresetRange('this_month', targetCal);
      onChange({
        preset: 'custom',
        startIso: value.startIso || def.startIso,
        endIso: value.endIso || def.endIso,
        label: `${formatDisplayDate(value.startIso || def.startIso, targetCal)} – ${formatDisplayDate(value.endIso || def.endIso, targetCal)}`,
      });
      return;
    }

    const r = getDatePresetRange(preset, targetCal);
    onChange({
      preset,
      startIso: r.startIso,
      endIso: r.endIso,
      label: r.label,
    });
  };

  const handleMonthChange = (year: number, month: number) => {
    if (calendar === 'ethiopian') {
      setSelectedEthYear(year);
      setSelectedEthMonth(month);
      const r = getEthiopianMonthGregorianRange(year, month);
      onChange({ preset: 'month', startIso: r.startIso, endIso: r.endIso, label: r.label });
    } else {
      setSelectedGregYear(year);
      setSelectedGregMonth(month);
      const r = getGregorianMonthRange(year, month);
      onChange({ preset: 'month', startIso: r.startIso, endIso: r.endIso, label: r.label });
    }
  };

  const updateCustomRange = (nextStart: string, nextEnd: string) => {
    const s = nextStart;
    const e = nextEnd && nextStart && nextEnd < nextStart ? nextStart : nextEnd;
    onChange({
      preset: 'custom',
      startIso: s,
      endIso: e,
      label:
        s && e
          ? `${formatDisplayDate(s, calendar)} – ${formatDisplayDate(e, calendar)}`
          : s
            ? `From ${formatDisplayDate(s, calendar)}`
            : 'Custom Range',
    });
  };

  const ethYears = Array.from({ length: 10 }, (_, i) => todayEt.year - 5 + i);
  const gregYears = Array.from({ length: 10 }, (_, i) => now.getFullYear() - 5 + i);

  const presets: { id: DualPreset; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'today', label: 'Today' },
    { id: 'yesterday', label: 'Yesterday' },
    { id: 'this_week', label: 'This Week' },
    { id: 'this_month', label: 'This Month' },
    { id: 'this_year', label: 'This Year' },
    { id: 'month', label: calendar === 'ethiopian' ? 'Eth. Month' : 'Greg. Month' },
    { id: 'custom', label: 'Custom Range' },
  ];

  return (
    <div className={`space-y-3 ${compact ? '' : 'bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-xl p-4'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          {presets.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p.id)}
              className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                value.preset === p.id
                  ? 'bg-blue-600 text-white'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {onChangeCalendar && (
          <button
            type="button"
            onClick={() => {
              const nextCal: CalendarSystem = calendar === 'gregorian' ? 'ethiopian' : 'gregorian';
              onChangeCalendar(nextCal);
              if (value.preset !== 'all' && value.preset !== 'custom') {
                applyPreset(value.preset, nextCal);
              }
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-900 rounded-md cursor-pointer"
          >
            <ArrowLeftRight className="w-3 h-3" />
            {calendar === 'ethiopian' ? 'Ethiopian (EC)' : 'Gregorian (GC)'}
          </button>
        )}
      </div>

      {/* Month Picker (e.g., Hidar 2019 or November 2026) */}
      {value.preset === 'month' && (
        <div className="flex flex-wrap items-center gap-3 pt-1">
          {calendar === 'ethiopian' ? (
            <>
              <select
                value={selectedEthMonth}
                onChange={(e) => handleMonthChange(selectedEthYear, Number(e.target.value))}
                className="px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                {ETHIOPIAN_MONTHS.map((m, idx) => (
                  <option key={m} value={idx + 1}>
                    {idx + 1}. {m}
                  </option>
                ))}
              </select>
              <select
                value={selectedEthYear}
                onChange={(e) => handleMonthChange(Number(e.target.value), selectedEthMonth)}
                className="px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                {ethYears.map((y) => (
                  <option key={y} value={y}>
                    {y} EC
                  </option>
                ))}
              </select>
            </>
          ) : (
            <>
              <select
                value={selectedGregMonth}
                onChange={(e) => handleMonthChange(selectedGregYear, Number(e.target.value))}
                className="px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                {GREGORIAN_MONTHS.map((m, idx) => (
                  <option key={m} value={idx + 1}>
                    {m}
                  </option>
                ))}
              </select>
              <select
                value={selectedGregYear}
                onChange={(e) => handleMonthChange(Number(e.target.value), selectedGregMonth)}
                className="px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                {gregYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>
      )}

      {/* Custom Date Range Picker (Gregorian native or Ethiopian structured dropdowns) */}
      {value.preset === 'custom' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
          {calendar === 'gregorian' ? (
            <>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-500">From (Gregorian)</label>
                <input
                  type="date"
                  value={value.startIso}
                  onChange={(e) => updateCustomRange(e.target.value, value.endIso)}
                  className="w-full px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
                {value.startIso && (
                  <p className="text-[11px] text-slate-500">
                    Ethiopian: <span className="font-semibold">{formatDisplayDate(value.startIso, 'ethiopian')}</span>
                  </p>
                )}
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-500">To (Gregorian)</label>
                <input
                  type="date"
                  value={value.endIso}
                  onChange={(e) => updateCustomRange(value.startIso, e.target.value)}
                  className="w-full px-3 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                />
                {value.endIso && (
                  <p className="text-[11px] text-slate-500">
                    Ethiopian: <span className="font-semibold">{formatDisplayDate(value.endIso, 'ethiopian')}</span>
                  </p>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-500">From (Ethiopian EC)</label>
                <div className="grid grid-cols-3 gap-1.5">
                  <select
                    value={startEt.month}
                    onChange={(e) => {
                      const m = Number(e.target.value);
                      const maxD = getEthiopianMonthDays(startEt.year, m);
                      updateCustomRange(
                        ethiopianToIso(startEt.year, m, Math.min(startEt.day, maxD)),
                        value.endIso
                      );
                    }}
                    className="px-2 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    {ETHIOPIAN_MONTHS.map((m, idx) => (
                      <option key={m} value={idx + 1}>
                        {m}
                      </option>
                    ))}
                  </select>
                  <select
                    value={startEt.day}
                    onChange={(e) =>
                      updateCustomRange(
                        ethiopianToIso(startEt.year, startEt.month, Number(e.target.value)),
                        value.endIso
                      )
                    }
                    className="px-2 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    {Array.from(
                      { length: getEthiopianMonthDays(startEt.year, startEt.month) },
                      (_, i) => i + 1
                    ).map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                  <select
                    value={startEt.year}
                    onChange={(e) => {
                      const y = Number(e.target.value);
                      const maxD = getEthiopianMonthDays(y, startEt.month);
                      updateCustomRange(
                        ethiopianToIso(y, startEt.month, Math.min(startEt.day, maxD)),
                        value.endIso
                      );
                    }}
                    className="px-2 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    {ethYears.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
                {value.startIso && (
                  <p className="text-[11px] text-slate-500">
                    Gregorian: <span className="font-mono">{value.startIso}</span>
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-500">To (Ethiopian EC)</label>
                <div className="grid grid-cols-3 gap-1.5">
                  <select
                    value={endEt.month}
                    onChange={(e) => {
                      const m = Number(e.target.value);
                      const maxD = getEthiopianMonthDays(endEt.year, m);
                      updateCustomRange(
                        value.startIso,
                        ethiopianToIso(endEt.year, m, Math.min(endEt.day, maxD))
                      );
                    }}
                    className="px-2 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    {ETHIOPIAN_MONTHS.map((m, idx) => (
                      <option key={m} value={idx + 1}>
                        {m}
                      </option>
                    ))}
                  </select>
                  <select
                    value={endEt.day}
                    onChange={(e) =>
                      updateCustomRange(
                        value.startIso,
                        ethiopianToIso(endEt.year, endEt.month, Number(e.target.value))
                      )
                    }
                    className="px-2 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    {Array.from(
                      { length: getEthiopianMonthDays(endEt.year, endEt.month) },
                      (_, i) => i + 1
                    ).map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                  <select
                    value={endEt.year}
                    onChange={(e) => {
                      const y = Number(e.target.value);
                      const maxD = getEthiopianMonthDays(y, endEt.month);
                      updateCustomRange(
                        value.startIso,
                        ethiopianToIso(y, endEt.month, Math.min(endEt.day, maxD))
                      );
                    }}
                    className="px-2 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    {ethYears.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
                {value.endIso && (
                  <p className="text-[11px] text-slate-500">
                    Gregorian: <span className="font-mono">{value.endIso}</span>
                  </p>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* Active Dual-Calendar Summary Strip */}
      {value.preset !== 'all' && value.startIso && (
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400 pt-1">
          <Calendar className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
          <span>
            Active Range:{' '}
            <strong className="text-slate-800 dark:text-slate-200">
              {formatDisplayDate(value.startIso, 'gregorian')} –{' '}
              {formatDisplayDate(value.endIso || value.startIso, 'gregorian')}
            </strong>{' '}
            <span className="text-slate-400">|</span>{' '}
            <strong className="text-blue-700 dark:text-blue-300">
              {formatDisplayDate(value.startIso, 'ethiopian')} –{' '}
              {formatDisplayDate(value.endIso || value.startIso, 'ethiopian')}
            </strong>
          </span>
        </div>
      )}
    </div>
  );
};
