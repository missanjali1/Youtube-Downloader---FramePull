import { AlertCircle, RotateCcw, Scissors } from 'lucide-react';
import { formatDuration, formatTimestampInput } from '../utils/formatters';

interface AudioTrimControlProps {
  isAudioMode: boolean;
  duration: number | null;
  enabled: boolean;
  startText: string;
  endText: string;
  parsedStart: number | null;
  parsedEnd: number | null;
  error: string | null;
  onSwitchToAudioAndEnable: () => void;
  onToggleEnabled: (next: boolean) => void;
  onChangeStartText: (next: string) => void;
  onChangeEndText: (next: string) => void;
  onScrubStart: (seconds: number) => void;
  onScrubEnd: (seconds: number) => void;
  onReset: () => void;
}

export function AudioTrimControl({
  isAudioMode,
  duration,
  enabled,
  startText,
  endText,
  parsedStart,
  parsedEnd,
  error,
  onSwitchToAudioAndEnable,
  onToggleEnabled,
  onChangeStartText,
  onChangeEndText,
  onScrubStart,
  onScrubEnd,
  onReset,
}: AudioTrimControlProps) {
  const hasKnownDuration = typeof duration === 'number' && Number.isFinite(duration) && duration >= 2;
  const maxSec = hasKnownDuration ? Math.floor(duration) : 0;

  const sliderStart = hasKnownDuration
    ? Math.min(Math.max(0, Math.round(parsedStart ?? 0)), Math.max(0, maxSec - 1))
    : 0;
  const sliderEnd = hasKnownDuration
    ? Math.min(Math.max(sliderStart + 1, Math.round(parsedEnd ?? maxSec)), maxSec)
    : 0;

  const startPct = hasKnownDuration && maxSec > 0 ? (sliderStart / maxSec) * 100 : 0;
  const endPct = hasKnownDuration && maxSec > 0 ? (sliderEnd / maxSec) * 100 : 100;

  const effectiveStart = parsedStart ?? 0;
  const effectiveEnd = parsedEnd ?? (hasKnownDuration ? duration : null);
  const clipLength =
    !error && effectiveEnd !== null && effectiveEnd > effectiveStart
      ? Math.max(0, effectiveEnd - effectiveStart)
      : null;

  const isTrimmedRange =
    enabled &&
    !error &&
    (effectiveStart > 0 ||
      (parsedEnd !== null && (!hasKnownDuration || parsedEnd < duration)));

  const summaryText = !isAudioMode
    ? 'Audio Only mode'
    : !enabled
      ? 'Full track'
      : error
        ? 'Check timestamps'
        : isTrimmedRange
          ? `${formatTimestampInput(effectiveStart)} – ${
              parsedEnd !== null ? formatTimestampInput(parsedEnd) : 'end'
            }${clipLength !== null ? ` (${formatDuration(clipLength)})` : ''}`
          : 'Full track';

  const nudgeStart = (delta: number) => {
    const base = parsedStart ?? 0;
    const upperBound =
      parsedEnd !== null
        ? Math.max(0, parsedEnd - 1)
        : hasKnownDuration
          ? Math.max(0, maxSec - 1)
          : 86_399;
    const next = Math.min(upperBound, Math.max(0, Math.round((base + delta) * 10) / 10));
    onChangeStartText(formatTimestampInput(next));
  };

  const nudgeEnd = (delta: number) => {
    const fallbackBase = hasKnownDuration ? maxSec : (parsedStart ?? 0) + 30;
    const base = parsedEnd ?? fallbackBase;
    const lowerBound = (parsedStart ?? 0) + 1;
    const upperBound = hasKnownDuration ? maxSec : 86_400;
    const next = Math.min(upperBound, Math.max(lowerBound, Math.round((base + delta) * 10) / 10));
    onChangeEndText(formatTimestampInput(next));
  };

  return (
    <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        {isAudioMode ? (
          <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => onToggleEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-neutral-300 dark:border-neutral-700 accent-red-600 cursor-pointer"
            />
            <Scissors className="h-4 w-4 text-neutral-500 dark:text-neutral-400 shrink-0" />
            <span className="text-xs font-semibold text-neutral-900 dark:text-neutral-100 whitespace-nowrap">
              Audio Trim
            </span>
            <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">·</span>
            <span
              className={`font-mono text-xs tabular-nums whitespace-nowrap ${
                error
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-neutral-600 dark:text-neutral-400'
              }`}
            >
              {summaryText}
            </span>
          </label>
        ) : (
          <div className="inline-flex items-center gap-2.5">
            <Scissors className="h-4 w-4 text-neutral-400 dark:text-neutral-500 shrink-0" />
            <span className="text-xs font-semibold text-neutral-900 dark:text-neutral-100 whitespace-nowrap">
              Audio Trim
            </span>
            <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">·</span>
            <span className="text-xs text-neutral-500 dark:text-neutral-400">
              Clip start &amp; end timestamps in Audio Only mode
            </span>
          </div>
        )}

        {!isAudioMode ? (
          <button
            type="button"
            onClick={onSwitchToAudioAndEnable}
            className="text-xs font-semibold text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 transition-colors whitespace-nowrap shrink-0"
          >
            Trim audio
          </button>
        ) : enabled ? (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 text-xs font-medium text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset full
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onToggleEnabled(true)}
            className="text-xs font-medium text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 transition-colors whitespace-nowrap shrink-0"
          >
            Set timestamps
          </button>
        )}
      </div>

      {/* Expandable Trim Body */}
      {isAudioMode && enabled && (
        <div className="border-t border-neutral-200 dark:border-neutral-800 px-4 py-4 space-y-4">
          {/* Interactive Range Timeline when duration is known */}
          {hasKnownDuration && (
            <div className="space-y-2">
              <div className="relative flex h-6 items-center">
                {/* Base Rail */}
                <div className="h-1.5 w-full rounded-full bg-neutral-200 dark:bg-neutral-800" />
                {/* Active Selected Segment */}
                <div
                  className="pointer-events-none absolute h-1.5 rounded-full bg-red-600"
                  style={{
                    left: `${startPct}%`,
                    width: `${Math.max(0, endPct - startPct)}%`,
                  }}
                />
                {/* Start Thumb */}
                <input
                  type="range"
                  aria-label="Trim start position"
                  min={0}
                  max={maxSec}
                  step={1}
                  value={sliderStart}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    const clamped = Math.min(val, Math.max(0, sliderEnd - 1));
                    onScrubStart(clamped);
                  }}
                  className="pointer-events-none absolute inset-0 h-full w-full appearance-none bg-transparent [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:cursor-ew-resize [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-red-600 [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-sm dark:[&::-webkit-slider-thumb]:bg-neutral-950 [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:cursor-ew-resize [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-red-600 [&::-moz-range-thumb]:bg-white dark:[&::-moz-range-thumb]:bg-neutral-950"
                />
                {/* End Thumb */}
                <input
                  type="range"
                  aria-label="Trim end position"
                  min={0}
                  max={maxSec}
                  step={1}
                  value={sliderEnd}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    const clamped = Math.max(val, Math.min(maxSec, sliderStart + 1));
                    onScrubEnd(clamped);
                  }}
                  className="pointer-events-none absolute inset-0 h-full w-full appearance-none bg-transparent [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:cursor-ew-resize [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-red-600 [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-sm dark:[&::-webkit-slider-thumb]:bg-neutral-950 [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:cursor-ew-resize [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-red-600 [&::-moz-range-thumb]:bg-white dark:[&::-moz-range-thumb]:bg-neutral-950"
                />
              </div>

              <div className="flex items-center justify-between font-mono text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
                <span>0:00</span>
                <span>
                  {clipLength !== null ? `Clip length ${formatDuration(clipLength)}` : 'Adjust range'}
                </span>
                <span>{formatDuration(duration)}</span>
              </div>
            </div>
          )}

          {/* Exact Start & End Timestamp Inputs */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {/* Start Timestamp */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="audio-trim-start"
                  className="text-xs font-medium text-neutral-600 dark:text-neutral-400"
                >
                  Start timestamp
                </label>
                <span className="font-mono text-[11px] text-neutral-400 dark:text-neutral-500">
                  MM:SS or HH:MM:SS
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => nudgeStart(-5)}
                  aria-label="Subtract 5 seconds from start"
                  className="h-9 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 px-2.5 font-mono text-xs text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100 transition-colors whitespace-nowrap shrink-0"
                >
                  -5s
                </button>
                <input
                  id="audio-trim-start"
                  type="text"
                  inputMode="numeric"
                  value={startText}
                  onChange={(e) => onChangeStartText(e.target.value)}
                  placeholder="0:00"
                  aria-invalid={Boolean(error)}
                  className={`h-9 min-w-0 flex-1 rounded-lg border bg-neutral-50 dark:bg-neutral-900 px-3 font-mono text-xs tabular-nums text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:bg-white dark:focus:bg-neutral-950 focus:outline-none ${
                    error
                      ? 'border-red-500 focus:border-red-600'
                      : 'border-neutral-200 dark:border-neutral-800 focus:border-red-600'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => nudgeStart(5)}
                  aria-label="Add 5 seconds to start"
                  className="h-9 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 px-2.5 font-mono text-xs text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100 transition-colors whitespace-nowrap shrink-0"
                >
                  +5s
                </button>
              </div>
            </div>

            {/* End Timestamp */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="audio-trim-end"
                  className="text-xs font-medium text-neutral-600 dark:text-neutral-400"
                >
                  End timestamp
                </label>
                <span className="font-mono text-[11px] text-neutral-400 dark:text-neutral-500">
                  {hasKnownDuration ? `Max ${formatDuration(duration)}` : 'Blank = end'}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => nudgeEnd(-5)}
                  aria-label="Subtract 5 seconds from end"
                  className="h-9 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 px-2.5 font-mono text-xs text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100 transition-colors whitespace-nowrap shrink-0"
                >
                  -5s
                </button>
                <input
                  id="audio-trim-end"
                  type="text"
                  inputMode="numeric"
                  value={endText}
                  onChange={(e) => onChangeEndText(e.target.value)}
                  placeholder={hasKnownDuration ? formatTimestampInput(duration) : 'End of track'}
                  aria-invalid={Boolean(error)}
                  className={`h-9 min-w-0 flex-1 rounded-lg border bg-neutral-50 dark:bg-neutral-900 px-3 font-mono text-xs tabular-nums text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:bg-white dark:focus:bg-neutral-950 focus:outline-none ${
                    error
                      ? 'border-red-500 focus:border-red-600'
                      : 'border-neutral-200 dark:border-neutral-800 focus:border-red-600'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => nudgeEnd(5)}
                  aria-label="Add 5 seconds to end"
                  className="h-9 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 px-2.5 font-mono text-xs text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100 transition-colors whitespace-nowrap shrink-0"
                >
                  +5s
                </button>
              </div>
            </div>
          </div>

          {error ? (
            <div role="alert" className="flex items-center gap-1.5 text-xs text-red-600 dark:text-red-400">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          ) : (
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
              FFmpeg extracts and encodes only the selected audio segment. Leave end blank to trim through the end of
              the track.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
