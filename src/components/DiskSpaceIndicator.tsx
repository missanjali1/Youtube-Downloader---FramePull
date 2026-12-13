import { useState } from 'react';
import { AlertTriangle, HardDrive, RefreshCw } from 'lucide-react';
import type { DiskSpaceInfo } from '../types/media';
import { formatDiskBytes } from '../utils/formatters';

interface DiskSpaceIndicatorProps {
  diskSpace: DiskSpaceInfo | null;
  onRefresh: () => Promise<void>;
  variant?: 'card' | 'inline';
}

export function DiskSpaceIndicator({
  diskSpace,
  onRefresh,
  variant = 'card',
}: DiskSpaceIndicatorProps) {
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const usedBytes = diskSpace ? Math.max(0, diskSpace.totalBytes - diskSpace.availableBytes) : 0;
  const usedPercent =
    diskSpace && diskSpace.totalBytes > 0
      ? Math.min(100, Math.max(0, Math.round((usedBytes / diskSpace.totalBytes) * 100)))
      : 0;

  const isCritical = diskSpace?.level === 'critical';
  const isLow = diskSpace?.level === 'low';

  const barColorClass = isCritical
    ? 'bg-red-600'
    : isLow
      ? 'bg-amber-500'
      : 'bg-neutral-800 dark:bg-neutral-200';

  const wrapperClass =
    variant === 'card'
      ? `surface-3d rounded-xl p-4 sm:p-5 space-y-3 ${
          isCritical
            ? '!border-red-300 dark:!border-red-900/70 !bg-red-50/75 dark:!bg-red-950/40'
            : isLow
              ? '!border-amber-300 dark:!border-amber-900/70 !bg-amber-50/75 dark:!bg-amber-950/35'
              : ''
        }`
      : 'border-t border-neutral-200 dark:border-neutral-800 pt-4 space-y-3';

  return (
    <div className={wrapperClass}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <HardDrive className="h-4 w-4 text-neutral-500 dark:text-neutral-400 shrink-0" />
          <h3 className="font-display text-sm font-bold text-neutral-900 dark:text-neutral-100">
            Temporary Storage
          </h3>
          {diskSpace && (
            <>
              <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">·</span>
              <span
                className={`inline-flex items-center gap-1 text-xs font-medium ${
                  isCritical
                    ? 'text-red-700 dark:text-red-400'
                    : isLow
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {(isCritical || isLow) && <AlertTriangle className="h-3.5 w-3.5 shrink-0" />}
                {isCritical ? 'Critically low' : isLow ? 'Low free space' : 'Ready for 4K & ZIP'}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-3 text-xs text-neutral-500 dark:text-neutral-400">
          {diskSpace ? (
            <span className="font-mono tabular-nums">
              <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                {formatDiskBytes(diskSpace.availableBytes)}
              </span>{' '}
              free of {formatDiskBytes(diskSpace.totalBytes)}
              {diskSpace.usedByJobsBytes > 0 && (
                <>
                  <span aria-hidden="true" className="mx-1.5 text-neutral-300 dark:text-neutral-700">·</span>
                  <span>{formatDiskBytes(diskSpace.usedByJobsBytes)} in queue</span>
                </>
              )}
            </span>
          ) : (
            <span>Storage stats unavailable</span>
          )}

          <button
            type="button"
            disabled={refreshing}
            onClick={handleRefresh}
            aria-label="Refresh free disk space"
            className="inline-flex items-center gap-1 font-medium text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {diskSpace && (
        <div className="space-y-2">
          <div className="flex items-center gap-3">
            <div
              role="progressbar"
              aria-label="Disk space usage"
              aria-valuenow={usedPercent}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-1.5 flex-1 overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800"
            >
              <div
                className={`h-full rounded-full transition-[width] duration-200 ${barColorClass}`}
                style={{ width: `${Math.max(2, usedPercent)}%` }}
              />
            </div>
            <span className="w-16 text-right font-mono text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums whitespace-nowrap">
              {usedPercent}% used
            </span>
          </div>

          {isCritical ? (
            <p className="flex items-start gap-1.5 text-xs leading-relaxed text-red-700 dark:text-red-400">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                Less than 1 GB free on temporary storage. Large 4K videos and multi-video playlist ZIP archives may fail
                during FFmpeg muxing—remove finished downloads or choose 1080p/audio formats.
              </span>
            </p>
          ) : isLow ? (
            <p className="flex items-start gap-1.5 text-xs leading-relaxed text-amber-800 dark:text-amber-300">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                Under 5 GB free. High-bitrate 4K 60fps streams and playlist ZIP bundles temporarily need roughly 2× the
                final file size while FFmpeg merges video and audio tracks.
              </span>
            </p>
          ) : (
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
              Sufficient headroom for 4K FFmpeg muxing and playlist ZIP archives. Completed files auto-expire after 20
              minutes.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
