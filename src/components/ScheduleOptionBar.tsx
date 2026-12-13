import { useEffect, useMemo, useState } from 'react';
import { CalendarClock, Clock } from 'lucide-react';
import {
  MAX_SCHEDULE_HORIZON_MS,
  buildOffPeakPresets,
  formatCountdown,
  formatHourLabel,
  formatScheduledDateTime,
  fromDateTimeLocalValue,
  getNextOccurrenceOfHour,
  toDateTimeLocalValue,
  validateScheduledTimestamp,
} from '../utils/scheduler';

interface ScheduleOptionBarProps {
  enabled: boolean;
  scheduledFor: number | null;
  preferredOffPeakHour: number;
  contextHint?: string;
  onToggleEnabled: (next: boolean) => void;
  onChangeScheduledFor: (nextTimestamp: number | null) => void;
}

export function ScheduleOptionBar({
  enabled,
  scheduledFor,
  preferredOffPeakHour,
  contextHint,
  onToggleEnabled,
  onChangeScheduledFor,
}: ScheduleOptionBarProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [customInput, setCustomInput] = useState<string>(() =>
    toDateTimeLocalValue(scheduledFor ?? getNextOccurrenceOfHour(preferredOffPeakHour))
  );

  // Refresh relative countdown every 15s while open
  useEffect(() => {
    if (!enabled) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, [enabled]);

  // Keep datetime-local synced whenever scheduledFor changes via presets
  useEffect(() => {
    if (scheduledFor !== null) {
      setCustomInput(toDateTimeLocalValue(scheduledFor));
    }
  }, [scheduledFor]);

  const presets = useMemo(
    () => buildOffPeakPresets(preferredOffPeakHour, nowMs),
    [preferredOffPeakHour, nowMs]
  );

  const handleToggle = (next: boolean) => {
    onToggleEnabled(next);
    if (next) {
      const currentError = validateScheduledTimestamp(scheduledFor, Date.now());
      if (scheduledFor === null || currentError) {
        const defaultTs = getNextOccurrenceOfHour(preferredOffPeakHour, 0, Date.now());
        onChangeScheduledFor(defaultTs);
        setCustomInput(toDateTimeLocalValue(defaultTs));
      }
    }
  };

  const validationError = enabled ? validateScheduledTimestamp(scheduledFor, nowMs) : null;

  const summaryText =
    enabled && scheduledFor !== null && !validationError
      ? `${formatScheduledDateTime(scheduledFor, nowMs)} · in ${formatCountdown(scheduledFor, nowMs)}`
      : enabled
        ? 'Choose a future time'
        : 'Off · Run immediately';

  const minDateTime = toDateTimeLocalValue(nowMs + 60_000);
  const maxDateTime = toDateTimeLocalValue(nowMs + MAX_SCHEDULE_HORIZON_MS - 60_000);

  return (
    <div className="surface-3d rounded-xl">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <label className="inline-flex items-center gap-2.5 cursor-pointer select-none min-w-0">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => handleToggle(e.target.checked)}
            className="h-4 w-4 rounded border-neutral-300 dark:border-neutral-700 accent-red-600 cursor-pointer shrink-0"
          />
          <Clock className="h-4 w-4 text-neutral-500 dark:text-neutral-400 shrink-0" />
          <span className="text-xs font-semibold text-neutral-900 dark:text-neutral-100 whitespace-nowrap">
            Off-Peak Scheduler
          </span>
          <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">·</span>
          <span
            className={`text-xs truncate tabular-nums ${
              enabled && !validationError
                ? 'font-mono font-medium text-amber-700 dark:text-amber-400'
                : 'text-neutral-600 dark:text-neutral-400'
            }`}
          >
            {summaryText}
          </span>
        </label>

        {!enabled && (
          <button
            type="button"
            onClick={() => handleToggle(true)}
            className="text-xs font-medium text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 transition-colors whitespace-nowrap shrink-0"
          >
            Schedule for {formatHourLabel(preferredOffPeakHour)}
          </button>
        )}
      </div>

      {enabled && (
        <div className="border-t border-neutral-200/80 dark:border-neutral-800 px-4 py-3.5 space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            {/* Quick Off-Peak Window Presets */}
            <div
              role="group"
              aria-label="Off-peak schedule presets"
              className="tray-3d flex flex-wrap items-center gap-1 rounded-lg p-1"
            >
              {presets.map((preset) => {
                const isSelected =
                  scheduledFor !== null && Math.abs(scheduledFor - preset.timestamp) < 60_000;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={isSelected}
                    title={`${preset.label} (${preset.sublabel})`}
                    onClick={() => {
                      onChangeScheduledFor(preset.timestamp);
                      setCustomInput(toDateTimeLocalValue(preset.timestamp));
                    }}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-all whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 ${
                      isSelected
                        ? 'segment-3d-active text-neutral-900 dark:text-white'
                        : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            {/* Custom Date & Time Picker */}
            <div className="flex items-center gap-2 shrink-0">
              <CalendarClock className="h-3.5 w-3.5 text-neutral-400 shrink-0" />
              <input
                type="datetime-local"
                aria-label="Custom scheduled start time"
                min={minDateTime}
                max={maxDateTime}
                value={customInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setCustomInput(val);
                  onChangeScheduledFor(fromDateTimeLocalValue(val));
                }}
                className="input-3d-well h-9 rounded-lg px-2.5 font-mono text-xs tabular-nums text-neutral-900 dark:text-neutral-100 focus:outline-none"
              />
            </div>
          </div>

          {validationError ? (
            <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
              {validationError}
            </p>
          ) : (
            <p className="text-[11px] leading-relaxed text-neutral-500 dark:text-neutral-400">
              {contextHint ||
                'Queued on the server and started automatically at your selected off-peak time. You can reschedule or run it early anytime from the Queue tab.'}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
