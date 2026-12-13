export interface OffPeakPresetOption {
  id: string;
  label: string;
  sublabel: string;
  timestamp: number;
}

export const OFF_PEAK_HOUR_STORAGE_KEY = 'framepull_offpeak_hour_v1';

export const OFF_PEAK_HOUR_CHOICES: Array<{ hour: number; label: string }> = [
  { hour: 22, label: '10:00 PM' },
  { hour: 23, label: '11:00 PM' },
  { hour: 0, label: '12:00 AM' },
  { hour: 1, label: '1:00 AM' },
  { hour: 2, label: '2:00 AM' },
  { hour: 3, label: '3:00 AM' },
  { hour: 4, label: '4:00 AM' },
  { hour: 5, label: '5:00 AM' },
];

export function loadPreferredOffPeakHour(): number {
  try {
    const raw = localStorage.getItem(OFF_PEAK_HOUR_STORAGE_KEY);
    if (raw !== null) {
      const n = Number(raw);
      if (Number.isInteger(n) && n >= 0 && n <= 23) return n;
    }
  } catch {
    // ignore storage errors
  }
  return 2; // Default 2:00 AM off-peak window
}

export function savePreferredOffPeakHour(hour: number): void {
  try {
    if (Number.isInteger(hour) && hour >= 0 && hour <= 23) {
      localStorage.setItem(OFF_PEAK_HOUR_STORAGE_KEY, String(hour));
    }
  } catch {
    // ignore storage errors
  }
}

export function formatHourLabel(hour: number): string {
  const normalized = ((hour % 24) + 24) % 24;
  const suffix = normalized >= 12 ? 'PM' : 'AM';
  const h12 = normalized % 12 === 0 ? 12 : normalized % 12;
  return `${h12}:00 ${suffix}`;
}

export function getNextOccurrenceOfHour(hour: number, minute = 0, nowMs = Date.now()): number {
  const target = new Date(nowMs);
  target.setSeconds(0, 0);
  target.setHours(hour, minute, 0, 0);
  // Require at least 2 minutes lead time so "next occurrence" is clearly in the future
  if (target.getTime() <= nowMs + 2 * 60 * 1000) {
    target.setDate(target.getDate() + 1);
  }
  return target.getTime();
}

export function buildOffPeakPresets(preferredHour: number, nowMs = Date.now()): OffPeakPresetOption[] {
  const preferredTs = getNextOccurrenceOfHour(preferredHour, 0, nowMs);
  const presets: OffPeakPresetOption[] = [
    {
      id: 'off-peak-default',
      label: `Off-Peak (${formatHourLabel(preferredHour)})`,
      sublabel: formatRelativeDayShort(preferredTs, nowMs),
      timestamp: preferredTs,
    },
  ];

  const secondaryHours = [23, 2, 5].filter((h) => h !== preferredHour).slice(0, 2);
  for (const h of secondaryHours) {
    const ts = getNextOccurrenceOfHour(h, 0, nowMs);
    presets.push({
      id: `hour-${h}`,
      label: formatHourLabel(h),
      sublabel: formatRelativeDayShort(ts, nowMs),
      timestamp: ts,
    });
  }

  const plusOneHour = Math.ceil((nowMs + 60 * 60 * 1000) / 60_000) * 60_000;
  presets.push({
    id: 'plus-1h',
    label: 'In 1 hour',
    sublabel: formatTimeShort(plusOneHour),
    timestamp: plusOneHour,
  });

  return presets;
}

export function formatRelativeDayShort(timestamp: number, nowMs = Date.now()): string {
  const now = new Date(nowMs);
  const target = new Date(timestamp);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
  const dayDiff = Math.round((startOfTarget - startOfToday) / (24 * 60 * 60 * 1000));
  if (dayDiff === 0) return 'Today';
  if (dayDiff === 1) return 'Tomorrow';
  return target.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

export function formatTimeShort(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatScheduledDateTime(timestamp: number, nowMs = Date.now()): string {
  const day = formatRelativeDayShort(timestamp, nowMs);
  const time = formatTimeShort(timestamp);
  return `${day}, ${time}`;
}

export function formatCountdown(targetMs: number, nowMs = Date.now()): string {
  const remainingSec = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  if (remainingSec <= 0) return 'Starting now';
  const days = Math.floor(remainingSec / 86400);
  const hrs = Math.floor((remainingSec % 86400) / 3600);
  const mins = Math.floor((remainingSec % 3600) / 60);
  const secs = remainingSec % 60;

  if (days > 0) {
    return `${days}d ${hrs}h ${mins}m`;
  }
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
  }
  if (mins > 0) {
    return `${mins}m ${String(secs).padStart(2, '0')}s`;
  }
  return `${secs}s`;
}

export function toDateTimeLocalValue(timestamp: number): string {
  const d = new Date(timestamp);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromDateTimeLocalValue(raw: string): number | null {
  if (!raw || !raw.trim()) return null;
  const parsed = new Date(raw);
  const ms = parsed.getTime();
  return Number.isFinite(ms) ? ms : null;
}

export const MAX_SCHEDULE_HORIZON_MS = 7 * 24 * 60 * 60 * 1000;
export const MIN_SCHEDULE_LEAD_MS = 15 * 1000;

export function validateScheduledTimestamp(timestamp: number | null, nowMs = Date.now()): string | null {
  if (timestamp === null) return 'Pick a future date and time.';
  if (!Number.isFinite(timestamp)) return 'Enter a valid date and time.';
  if (timestamp < nowMs + MIN_SCHEDULE_LEAD_MS) {
    return 'Scheduled time must be in the future.';
  }
  if (timestamp > nowMs + MAX_SCHEDULE_HORIZON_MS) {
    return 'Downloads can be scheduled up to 7 days in advance.';
  }
  return null;
}
