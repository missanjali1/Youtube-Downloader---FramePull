import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Gauge,
  KeyRound,
  Loader2,
  Trash2,
  X,
} from 'lucide-react';
import type { DownloadJob } from '../types/media';
import {
  BANDWIDTH_PRESETS,
  formatBandwidthLimit,
  formatBytes,
  formatResolutionTag,
  formatSubtitleSummary,
} from '../utils/formatters';
import { ThumbnailImage } from './ThumbnailImage';

interface DownloadQueueProps {
  jobs: DownloadJob[];
  autoSave: boolean;
  rateLimitKbps: number | null;
  onChangeRateLimit: (nextKbps: number | null) => void;
  onToggleAutoSave: (next: boolean) => void;
  onCancelJob: (jobId: string) => void;
  onSaveFile: (job: DownloadJob) => void;
  onOpenCookiesModal: () => void;
  onGoToDownloader: () => void;
}

export function DownloadQueue({
  jobs,
  autoSave,
  rateLimitKbps,
  onChangeRateLimit,
  onToggleAutoSave,
  onCancelJob,
  onSaveFile,
  onOpenCookiesModal,
  onGoToDownloader,
}: DownloadQueueProps) {
  const [customValue, setCustomValue] = useState('');
  const [customUnit, setCustomUnit] = useState<'MB' | 'KB'>('MB');
  const [customError, setCustomError] = useState<string | null>(null);

  const isPresetMatch = BANDWIDTH_PRESETS.some((p) => p.kbps === rateLimitKbps);

  useEffect(() => {
    if (rateLimitKbps === null) {
      setCustomValue('');
      setCustomError(null);
      return;
    }
    if (!isPresetMatch) {
      if (rateLimitKbps >= 1024 && rateLimitKbps % 1024 === 0) {
        setCustomUnit('MB');
        setCustomValue(String(rateLimitKbps / 1024));
      } else if (rateLimitKbps >= 1024) {
        setCustomUnit('MB');
        setCustomValue((rateLimitKbps / 1024).toFixed(1).replace(/\.0$/, ''));
      } else {
        setCustomUnit('KB');
        setCustomValue(String(rateLimitKbps));
      }
    }
  }, [rateLimitKbps, isPresetMatch]);

  const handleApplyCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customValue.trim();
    if (!trimmed) {
      onChangeRateLimit(null);
      setCustomError(null);
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setCustomError('Enter a positive speed limit.');
      return;
    }
    const kbps = Math.round(customUnit === 'MB' ? parsed * 1024 : parsed);
    if (kbps < 64 || kbps > 204800) {
      setCustomError('Limit must be between 64 KB/s and 200 MB/s.');
      return;
    }
    setCustomError(null);
    onChangeRateLimit(kbps);
  };

  const activeCount = jobs.filter(
    (j) => j.status === 'queued' || j.status === 'downloading' || j.status === 'merging' || j.status === 'packaging'
  ).length;
  const readyCount = jobs.filter((j) => j.status === 'ready').length;

  return (
    <section className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-neutral-200 dark:border-neutral-800 pb-5">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50">
            Download Queue
          </h2>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            <span className="font-mono tabular-nums">{activeCount}</span> active
            <span aria-hidden="true" className="mx-2 text-neutral-300 dark:text-neutral-700">·</span>
            <span className="font-mono tabular-nums">{readyCount}</span> ready to save
            <span aria-hidden="true" className="mx-2 text-neutral-300 dark:text-neutral-700">·</span>
            Files remain available for 20 minutes
          </p>
        </div>

        <label className="inline-flex items-center gap-2.5 text-xs font-medium text-neutral-700 dark:text-neutral-300 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={autoSave}
            onChange={(e) => onToggleAutoSave(e.target.checked)}
            className="h-4 w-4 rounded border-neutral-300 dark:border-neutral-700 accent-red-600"
          />
          Auto-save files when ready
        </label>
      </div>

      {/* Bandwidth & Speed Throttling Controls */}
      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Gauge className="h-4 w-4 text-neutral-500 dark:text-neutral-400 shrink-0" />
            <h3 className="font-display text-sm font-bold text-neutral-900 dark:text-neutral-100">
              Bandwidth &amp; Speed Limit
            </h3>
          </div>
          <div className="text-xs text-neutral-500 dark:text-neutral-400">
            Active cap:{' '}
            <span className="font-mono font-semibold text-neutral-900 dark:text-neutral-100 tabular-nums">
              {formatBandwidthLimit(rateLimitKbps)}
            </span>
            <span aria-hidden="true" className="mx-2 text-neutral-300 dark:text-neutral-700">·</span>
            <span>Applied to new downloads &amp; CLI commands</span>
          </div>
        </div>

        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          {/* Segmented Preset Buttons */}
          <div
            role="group"
            aria-label="Bandwidth limit presets"
            className="flex flex-wrap items-center gap-1 rounded-lg bg-neutral-100 dark:bg-neutral-900 p-1 border border-neutral-200/80 dark:border-neutral-800"
          >
            {BANDWIDTH_PRESETS.map((preset) => {
              const active = rateLimitKbps === preset.kbps;
              return (
                <button
                  key={preset.id}
                  type="button"
                  title={preset.description}
                  aria-pressed={active}
                  onClick={() => {
                    setCustomError(null);
                    onChangeRateLimit(preset.kbps);
                  }}
                  className={`rounded-md px-3 py-1.5 font-mono text-xs font-medium tabular-nums transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 ${
                    active
                      ? 'bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white shadow-xs'
                      : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {/* Custom Speed Cap Form */}
          <form onSubmit={handleApplyCustom} className="flex flex-wrap items-center gap-2">
            <label htmlFor="custom-speed-limit" className="text-xs font-medium text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
              Custom cap
            </label>
            <div className="flex items-center">
              <input
                id="custom-speed-limit"
                type="number"
                step="any"
                min={customUnit === 'MB' ? 0.1 : 64}
                max={customUnit === 'MB' ? 200 : 204800}
                value={customValue}
                onChange={(e) => {
                  setCustomValue(e.target.value);
                  if (customError) setCustomError(null);
                }}
                placeholder={customUnit === 'MB' ? 'e.g. 3.5' : 'e.g. 750'}
                className="h-9 w-24 rounded-l-lg border border-r-0 border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 px-2.5 font-mono text-xs tabular-nums text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:border-red-600 focus:bg-white dark:focus:bg-neutral-950 focus:outline-none"
              />
              <select
                aria-label="Speed limit unit"
                value={customUnit}
                onChange={(e) => setCustomUnit(e.target.value as 'MB' | 'KB')}
                className="h-9 rounded-r-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-neutral-900 px-2 font-mono text-xs font-medium text-neutral-700 dark:text-neutral-300 focus:border-red-600 focus:outline-none"
              >
                <option value="MB">MB/s</option>
                <option value="KB">KB/s</option>
              </select>
            </div>
            <button
              type="submit"
              className="h-9 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 text-xs font-semibold text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors whitespace-nowrap shrink-0"
            >
              Apply
            </button>
            {rateLimitKbps !== null && (
              <button
                type="button"
                onClick={() => {
                  setCustomValue('');
                  setCustomError(null);
                  onChangeRateLimit(null);
                }}
                className="text-xs font-medium text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 transition-colors whitespace-nowrap"
              >
                Reset
              </button>
            )}
          </form>
        </div>

        {customError && (
          <p className="text-xs text-red-600 dark:text-red-400">{customError}</p>
        )}
      </div>

      {jobs.length === 0 ? (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 py-16 px-6 text-center space-y-3">
          <p className="font-display text-lg font-semibold text-neutral-900 dark:text-neutral-100">
            No downloads in the queue
          </p>
          <p className="mx-auto max-w-md text-sm text-neutral-500 dark:text-neutral-400">
            Analyze a YouTube video or playlist and select a resolution to begin downloading and FFmpeg muxing.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={onGoToDownloader}
              className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 transition-colors"
            >
              Open Downloader
            </button>
          </div>
        </div>
      ) : (
        <div className="divide-y divide-neutral-200 dark:divide-neutral-800 overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950">
          {jobs.map((job) => {
            const isWorking =
              job.status === 'queued' ||
              job.status === 'downloading' ||
              job.status === 'merging' ||
              job.status === 'packaging';
            const isReady = job.status === 'ready';
            const isError = job.status === 'error';

            return (
              <div key={job.id} className="p-4 sm:p-5 space-y-3">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div className="w-24 shrink-0 overflow-hidden rounded-lg border border-neutral-200/70 dark:border-neutral-800">
                      <ThumbnailImage src={job.thumbnail} alt={job.title} compact />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <p className="truncate font-medium text-neutral-900 dark:text-neutral-100">
                        {job.title}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                        {job.subtitles?.mode === 'subtitles-only' ? (
                          <span>{formatSubtitleSummary(job.subtitles)}</span>
                        ) : (
                          <>
                            <span>{formatResolutionTag(job.resolution, job.mediaType)}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono uppercase">{job.kind === 'zip' ? 'ZIP' : job.container}</span>
                            {formatSubtitleSummary(job.subtitles) ? (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{formatSubtitleSummary(job.subtitles)}</span>
                              </>
                            ) : null}
                          </>
                        )}
                        {job.rateLimitKbps ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">Cap {formatBandwidthLimit(job.rateLimitKbps)}</span>
                          </>
                        ) : null}
                        {job.fileSize ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{formatBytes(job.fileSize)}</span>
                          </>
                        ) : null}
                        {job.speed ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{job.speed}</span>
                          </>
                        ) : null}
                        {job.eta ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">ETA {job.eta}</span>
                          </>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-1.5 text-xs font-medium pt-0.5">
                        {isWorking && (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-red-600" />
                            <span className="text-neutral-700 dark:text-neutral-300">{job.phaseText}</span>
                          </>
                        )}
                        {isReady && (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-500" />
                            <span className="text-emerald-700 dark:text-emerald-400">{job.phaseText}</span>
                          </>
                        )}
                        {isError && (
                          <>
                            <AlertCircle className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
                            <span className="text-red-700 dark:text-red-400">{job.phaseText}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                    {isReady && (
                      <button
                        type="button"
                        onClick={() => onSaveFile(job)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700 transition-colors whitespace-nowrap"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Save File
                      </button>
                    )}

                    {isError && job.errorCode === 'BOT_CHECK' && (
                      <button
                        type="button"
                        onClick={onOpenCookiesModal}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs font-semibold text-amber-900 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/70 transition-colors whitespace-nowrap"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        Configure Cookies
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onCancelJob(job.id)}
                      aria-label={isWorking ? 'Cancel download' : 'Remove from queue'}
                      className="inline-flex items-center justify-center rounded-lg border border-neutral-200 dark:border-neutral-800 p-2 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100 transition-colors"
                    >
                      {isWorking ? <X className="h-4 w-4" /> : <Trash2 className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {isWorking && (
                  <div className="flex items-center gap-3">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
                      <div
                        className="h-full rounded-full bg-red-600 transition-[width] duration-200"
                        style={{ width: `${Math.max(4, job.progress)}%` }}
                      />
                    </div>
                    <span className="w-10 text-right font-mono text-xs font-medium text-neutral-600 dark:text-neutral-400 tabular-nums">
                      {job.progress}%
                    </span>
                  </div>
                )}

                {isError && job.errorMessage && (
                  <p className="text-xs leading-relaxed text-red-700 dark:text-red-400 bg-red-50/70 dark:bg-red-950/25 rounded-lg px-3 py-2 border border-red-200/80 dark:border-red-900/50">
                    {job.errorMessage}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
