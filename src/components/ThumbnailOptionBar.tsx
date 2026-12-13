import { Image as ImageIcon } from 'lucide-react';
import type { ThumbnailDeliveryMode, ThumbnailFormat } from '../types/media';

interface ThumbnailOptionBarProps {
  enabled: boolean;
  format: ThumbnailFormat;
  mode: ThumbnailDeliveryMode;
  allowEmbed: boolean;
  onToggleEnabled: (next: boolean) => void;
  onChangeFormat: (next: ThumbnailFormat) => void;
  onChangeMode: (next: ThumbnailDeliveryMode) => void;
}

export function ThumbnailOptionBar({
  enabled,
  format,
  mode,
  allowEmbed,
  onToggleEnabled,
  onChangeFormat,
  onChangeMode,
}: ThumbnailOptionBarProps) {
  const effectiveMode: ThumbnailDeliveryMode =
    !allowEmbed && mode === 'embed' ? 'sidecar' : mode;

  const summaryText = enabled
    ? effectiveMode === 'embed'
      ? `Embedded cover · .${format.toUpperCase()}`
      : `Sidecar .${format.toUpperCase()} (.zip)`
    : 'Off';

  return (
    <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => onToggleEnabled(e.target.checked)}
            className="h-4 w-4 rounded border-neutral-300 dark:border-neutral-700 accent-red-600 cursor-pointer"
          />
          <ImageIcon className="h-4 w-4 text-neutral-500 dark:text-neutral-400 shrink-0" />
          <span className="text-xs font-semibold text-neutral-900 dark:text-neutral-100 whitespace-nowrap">
            High-Res Thumbnail
          </span>
          <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">·</span>
          <span className="text-xs text-neutral-600 dark:text-neutral-400 whitespace-nowrap">
            {summaryText}
          </span>
        </label>

        {enabled ? (
          <div className="flex flex-wrap items-center gap-2.5">
            <div
              role="group"
              aria-label="Thumbnail image format"
              className="inline-flex items-center gap-1 rounded-lg bg-neutral-100 dark:bg-neutral-900 p-1 border border-neutral-200/80 dark:border-neutral-800"
            >
              {(['jpg', 'webp'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  aria-pressed={format === fmt}
                  onClick={() => onChangeFormat(fmt)}
                  className={`rounded-md px-2.5 py-1 font-mono text-xs font-medium uppercase transition-colors whitespace-nowrap shrink-0 ${
                    format === fmt
                      ? 'bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white shadow-xs'
                      : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                  }`}
                >
                  .{fmt}
                </button>
              ))}
            </div>

            <div
              role="group"
              aria-label="Thumbnail delivery mode"
              className="inline-flex items-center gap-1 rounded-lg bg-neutral-100 dark:bg-neutral-900 p-1 border border-neutral-200/80 dark:border-neutral-800"
            >
              <button
                type="button"
                aria-pressed={effectiveMode === 'sidecar'}
                onClick={() => onChangeMode('sidecar')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  effectiveMode === 'sidecar'
                    ? 'bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white shadow-xs'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                }`}
              >
                Sidecar (.zip)
              </button>
              {allowEmbed && (
                <button
                  type="button"
                  aria-pressed={effectiveMode === 'embed'}
                  onClick={() => onChangeMode('embed')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    effectiveMode === 'embed'
                      ? 'bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white shadow-xs'
                      : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                  }`}
                >
                  Embed cover
                </button>
              )}
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onToggleEnabled(true)}
            className="text-xs font-medium text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 transition-colors whitespace-nowrap shrink-0"
          >
            Include with download
          </button>
        )}
      </div>
    </div>
  );
}
