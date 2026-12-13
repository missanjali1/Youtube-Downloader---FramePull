import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Download,
  Gauge,
  KeyRound,
  ListPlus,
  Loader2,
  Play,
  Trash2,
  X,
} from 'lucide-react';
import type { BandwidthSample, DiskSpaceInfo, DownloadJob } from '../types/media';
import {
  BANDWIDTH_PRESETS,
  formatAudioTrimSummary,
  formatBandwidthLimit,
  formatBytes,
  formatResolutionTag,
  formatSubtitleSummary,
  formatThumbnailSummary,
} from '../utils/formatters';
import {
  OFF_PEAK_HOUR_CHOICES,
  buildOffPeakPresets,
  formatCountdown,
  formatHourLabel,
  formatScheduledDateTime,
  fromDateTimeLocalValue,
  toDateTimeLocalValue,
  validateScheduledTimestamp,
} from '../utils/scheduler';
import { ThumbnailImage } from './ThumbnailImage';
import { DiskSpaceIndicator } from './DiskSpaceIndicator';
import { BandwidthSpeedChart } from './BandwidthSpeedChart';

interface DownloadQueueProps {
  jobs: DownloadJob[];
  speedHistory: BandwidthSample[];
  darkMode: boolean;
  autoSave: boolean;
  rateLimitKbps: number | null;
  preferredOffPeakHour: number;
  diskSpace: DiskSpaceInfo | null;
  onRefreshDiskSpace: () => Promise<void>;
  onClearSpeedHistory: () => void;
  onChangeRateLimit: (nextKbps: number | null) => void;
  onChangePreferredOffPeakHour: (hour: number) => void;
  onToggleAutoSave: (next: boolean) => void;
  onCancelJob: (jobId: string) => void;
  onRunJobNow: (jobId: string) => Promise<void>;
  onRescheduleJob: (jobId: string, scheduledFor: number) => Promise<void>;
  onRunAllScheduledNow: () => Promise<void>;
  savingJobIds: Set<string>;
  savedJobIds: Set<string>;
  onSaveFile: (job: DownloadJob) => void;
  onOpenCookiesModal: () => void;
  onOpenBulkImport: () => void;
  onGoToDownloader: () => void;
}

export function DownloadQueue({
  jobs,
  speedHistory,
  darkMode,
  autoSave,
  rateLimitKbps,
  preferredOffPeakHour,
  diskSpace,
  onRefreshDiskSpace,
  onClearSpeedHistory,
  onChangeRateLimit,
  onChangePreferredOffPeakHour,
  onToggleAutoSave,
  onCancelJob,
  onRunJobNow,
  onRescheduleJob,
  onRunAllScheduledNow,
  savingJobIds,
  savedJobIds,
  onSaveFile,
  onOpenCookiesModal,
  onOpenBulkImport,
  onGoToDownloader,
}: DownloadQueueProps) {
  const [customValue, setCustomValue] = useState('');
  const [customUnit, setCustomUnit] = useState<'MB' | 'KB'>('MB');
  const [customError, setCustomError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [reschedulingJobId, setReschedulingJobId] = useState<string | null>(null);
  const [rescheduleValue, setRescheduleValue] = useState('');
  const [rescheduleError, setRescheduleError] = useState<string | null>(null);
  const [busyJobId, setBusyJobId] = useState<string | null>(null);
  const [runningAllScheduled, setRunningAllScheduled] = useState(false);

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

  const scheduledJobs = useMemo(
    () =>
      jobs
        .filter((j) => j.status === 'scheduled' && typeof j.scheduledFor === 'number')
        .sort((a, b) => (a.scheduledFor ?? 0) - (b.scheduledFor ?? 0)),
    [jobs]
  );
  const scheduledCount = scheduledJobs.length;
  const nextScheduledTimestamp = scheduledJobs.length > 0 ? scheduledJobs[0].scheduledFor : null;

  useEffect(() => {
    if (scheduledCount === 0 && !reschedulingJobId) return;
    setNowMs(Date.now());
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(interval);
  }, [scheduledCount, reschedulingJobId]);

  const reschedulePresets = useMemo(
    () => buildOffPeakPresets(preferredOffPeakHour, nowMs),
    [preferredOffPeakHour, Math.floor(nowMs / 60_000)]
  );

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

  const openRescheduleEditor = (job: DownloadJob) => {
    if (reschedulingJobId === job.id) {
      setReschedulingJobId(null);
      setRescheduleError(null);
      return;
    }
    const fallbackTs = reschedulePresets[0]?.timestamp ?? Date.now() + 60 * 60 * 1000;
    const initialTs =
      typeof job.scheduledFor === 'number' && job.scheduledFor > Date.now() + 60_000
        ? job.scheduledFor
        : fallbackTs;
    setReschedulingJobId(job.id);
    setRescheduleValue(toDateTimeLocalValue(initialTs));
    setRescheduleError(null);
  };

  const handleSaveReschedule = async (jobId: string, overrideTimestamp?: number) => {
    const targetTs = overrideTimestamp ?? fromDateTimeLocalValue(rescheduleValue);
    const err = validateScheduledTimestamp(targetTs, Date.now());
    if (err || targetTs === null) {
      setRescheduleError(err || 'Pick a valid future time.');
      return;
    }
    setBusyJobId(jobId);
    setRescheduleError(null);
    try {
      await onRescheduleJob(jobId, targetTs);
      setReschedulingJobId(null);
    } finally {
      setBusyJobId(null);
    }
  };

  const handleRunSingleNow = async (jobId: string) => {
    setBusyJobId(jobId);
    try {
      await onRunJobNow(jobId);
      if (reschedulingJobId === jobId) {
        setReschedulingJobId(null);
      }
    } finally {
      setBusyJobId(null);
    }
  };

  const handleRunAllNow = async () => {
    setRunningAllScheduled(true);
    try {
      await onRunAllScheduledNow();
      setReschedulingJobId(null);
    } finally {
      setRunningAllScheduled(false);
    }
  };

  const activeCount = jobs.filter(
    (j) => j.status === 'queued' || j.status === 'downloading' || j.status === 'merging' || j.status === 'packaging'
  ).length;
  const activeDownloadingCount = jobs.filter((j) => j.status === 'downloading').length;
  const readyCount = jobs.filter((j) => j.status === 'ready').length;

  return (
    <section className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-neutral-200 dark:border-neutral-800 pb-5">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50">
            Download Queue
          </h2>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            {scheduledCount > 0 && (
              <>
                <span className="font-mono tabular-nums">{scheduledCount}</span> scheduled
                <span aria-hidden="true" className="mx-2 text-neutral-300 dark:text-neutral-700">·</span>
              </>
            )}
            <span className="font-mono tabular-nums">{activeCount}</span> active
            <span aria-hidden="true" className="mx-2 text-neutral-300 dark:text-neutral-700">·</span>
            <span className="font-mono tabular-nums">{readyCount}</span> ready to save
            <span aria-hidden="true" className="mx-2 text-neutral-300 dark:text-neutral-700">·</span>
            Files remain available for 20 minutes
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <label className="inline-flex items-center gap-2.5 text-xs font-medium text-neutral-700 dark:text-neutral-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoSave}
              onChange={(e) => onToggleAutoSave(e.target.checked)}
              className="h-4 w-4 rounded border-neutral-300 dark:border-neutral-700 accent-red-600"
            />
            Auto-save files when ready
          </label>

          <button
            type="button"
            onClick={onOpenBulkImport}
            className="btn-3d-neutral inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-neutral-800 dark:text-neutral-200 whitespace-nowrap shrink-0"
          >
            <ListPlus className="h-3.5 w-3.5" />
            Bulk Import
          </button>
        </div>
      </div>

      {/* Off-Peak Download Scheduler Panel */}
      <div className="surface-3d rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <h3 className="font-display text-sm font-bold text-neutral-900 dark:text-neutral-100">
              Off-Peak Download Scheduler
            </h3>
          </div>
          <div className="text-xs text-neutral-500 dark:text-neutral-400">
            {scheduledCount > 0 && nextScheduledTimestamp ? (
              <>
                <span className="font-mono font-semibold text-neutral-900 dark:text-neutral-100 tabular-nums">
                  {scheduledCount}
                </span>{' '}
                scheduled
                <span aria-hidden="true" className="mx-2 text-neutral-300 dark:text-neutral-700">·</span>
                Next starts{' '}
                <span className="font-mono font-semibold text-neutral-900 dark:text-neutral-100 tabular-nums">
                  {formatScheduledDateTime(nextScheduledTimestamp, nowMs)}
                </span>{' '}
                (
                <span className="font-mono tabular-nums">
                  {formatCountdown(nextScheduledTimestamp, nowMs)}
                </span>
                )
              </>
            ) : (
              <>
                Preferred off-peak start:{' '}
                <span className="font-mono font-semibold text-neutral-900 dark:text-neutral-100 tabular-nums">
                  {formatHourLabel(preferredOffPeakHour)}
                </span>
                <span aria-hidden="true" className="mx-2 text-neutral-300 dark:text-neutral-700">·</span>
                <span>Schedule 4K videos &amp; playlist ZIPs from the Downloader</span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
              Default off-peak hour
            </span>
            <div
              role="group"
              aria-label="Preferred off-peak start hour"
              className="tray-3d flex flex-wrap items-center gap-1 rounded-lg p-1"
            >
              {OFF_PEAK_HOUR_CHOICES.map((choice) => {
                const active = preferredOffPeakHour === choice.hour;
                return (
                  <button
                    key={choice.hour}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChangePreferredOffPeakHour(choice.hour)}
                    className={`rounded-md px-2.5 py-1.5 font-mono text-xs font-medium tabular-nums transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 ${
                      active
                        ? 'segment-3d-active text-neutral-900 dark:text-white'
                        : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                    }`}
                  >
                    {choice.label}
                  </button>
                );
              })}
            </div>
          </div>

          {scheduledCount > 0 && (
            <button
              type="button"
              disabled={runningAllScheduled}
              onClick={handleRunAllNow}
              className="btn-3d-neutral inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold text-neutral-800 dark:text-neutral-200 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {runningAllScheduled ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              Run All Scheduled Now ({scheduledCount})
            </button>
          )}
        </div>
      </div>

      {/* Bandwidth & Speed Throttling Controls */}
      <div className="surface-3d rounded-xl p-4 sm:p-5 space-y-4">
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
            className="tray-3d flex flex-wrap items-center gap-1 rounded-lg p-1"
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
                      ? 'segment-3d-active text-neutral-900 dark:text-white'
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

      {/* Real-Time Download Speed Graph (Recharts) */}
      <BandwidthSpeedChart
        samples={speedHistory}
        rateLimitKbps={rateLimitKbps}
        darkMode={darkMode}
        activeDownloadingCount={activeDownloadingCount}
        onClearHistory={onClearSpeedHistory}
      />

      {/* Free Disk Space Indicator */}
      <DiskSpaceIndicator diskSpace={diskSpace} onRefresh={onRefreshDiskSpace} variant="card" />

      {jobs.length === 0 ? (
        <div className="surface-3d rounded-xl py-16 px-6 text-center space-y-3">
          <p className="font-display text-lg font-semibold text-neutral-900 dark:text-neutral-100">
            No downloads in the queue
          </p>
          <p className="mx-auto max-w-md text-sm text-neutral-500 dark:text-neutral-400">
            Analyze a YouTube video or playlist to start downloading immediately or schedule large 4K files and ZIP
            archives for off-peak hours.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={onGoToDownloader}
              className="btn-3d-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold text-white"
            >
              Open Downloader
            </button>
          </div>
        </div>
      ) : (
        <div className="surface-3d divide-y divide-neutral-200 dark:divide-neutral-800 overflow-hidden rounded-xl">
          {jobs.map((job) => {
            const isScheduled = job.status === 'scheduled';
            const isWorking =
              job.status === 'queued' ||
              job.status === 'downloading' ||
              job.status === 'merging' ||
              job.status === 'packaging';
            const isReady = job.status === 'ready';
            const isError = job.status === 'error';
            const isEditingSchedule = isScheduled && reschedulingJobId === job.id;
            const isBusy = busyJobId === job.id;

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
                            {job.mediaType === 'audio' && job.audioBitrateKbps ? (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">{job.audioBitrateKbps} kbps</span>
                              </>
                            ) : null}
                            {formatSubtitleSummary(job.subtitles) ? (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{formatSubtitleSummary(job.subtitles)}</span>
                              </>
                            ) : null}
                          </>
                        )}
                        {formatThumbnailSummary(job.thumbnailOption) ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{formatThumbnailSummary(job.thumbnailOption)}</span>
                          </>
                        ) : null}
                        {formatAudioTrimSummary(job.audioTrim) ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{formatAudioTrimSummary(job.audioTrim)}</span>
                          </>
                        ) : null}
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

                      <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium pt-0.5">
                        {isScheduled && typeof job.scheduledFor === 'number' && (
                          <>
                            <Clock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                            <span className="text-amber-800 dark:text-amber-300">
                              Scheduled for{' '}
                              <span className="font-mono tabular-nums">
                                {formatScheduledDateTime(job.scheduledFor, nowMs)}
                              </span>
                              <span aria-hidden="true" className="mx-1.5 text-amber-400 dark:text-amber-600">·</span>
                              starts in{' '}
                              <span className="font-mono tabular-nums">
                                {formatCountdown(job.scheduledFor, nowMs)}
                              </span>
                            </span>
                          </>
                        )}
                        {isWorking && (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-red-600" />
                            <span className="text-neutral-700 dark:text-neutral-300">{job.phaseText}</span>
                          </>
                        )}
                        {isReady && (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-500" />
                            <span className="text-emerald-700 dark:text-emerald-400">
                              {savingJobIds.has(job.id)
                                ? 'Transferring file to your device...'
                                : savedJobIds.has(job.id)
                                  ? `${job.phaseText} · Saved to device`
                                  : job.phaseText}
                            </span>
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

                  <div className="flex flex-wrap items-center gap-2 shrink-0 self-end sm:self-center">
                    {isScheduled && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleRunSingleNow(job.id)}
                          className="btn-3d-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-white disabled:opacity-60 whitespace-nowrap"
                        >
                          {isBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Play className="h-3.5 w-3.5" />
                          )}
                          Run Now
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openRescheduleEditor(job)}
                          className="btn-3d-neutral inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-neutral-800 dark:text-neutral-200 disabled:opacity-60 whitespace-nowrap"
                        >
                          <CalendarClock className="h-3.5 w-3.5" />
                          {isEditingSchedule ? 'Close' : 'Reschedule'}
                        </button>
                      </>
                    )}

                    {isReady && (
                      <button
                        type="button"
                        disabled={savingJobIds.has(job.id)}
                        onClick={() => onSaveFile(job)}
                        className={`${
                          savedJobIds.has(job.id)
                            ? 'btn-3d-neutral text-neutral-800 dark:text-neutral-200'
                            : 'btn-3d-primary text-white'
                        } inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold disabled:opacity-60 whitespace-nowrap`}
                      >
                        {savingJobIds.has(job.id) ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Download className="h-3.5 w-3.5" />
                        )}
                        {savingJobIds.has(job.id)
                          ? 'Saving...'
                          : savedJobIds.has(job.id)
                            ? 'Save Again'
                            : 'Save File'}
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
                      aria-label={
                        isWorking
                          ? 'Cancel download'
                          : isScheduled
                            ? 'Cancel scheduled download'
                            : 'Remove from queue'
                      }
                      className="inline-flex items-center justify-center rounded-lg border border-neutral-200 dark:border-neutral-800 p-2 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100 transition-colors"
                    >
                      {isWorking || isScheduled ? <X className="h-4 w-4" /> : <Trash2 className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {isEditingSchedule && (
                  <div className="border-t border-neutral-200 dark:border-neutral-800 pt-3 space-y-2.5">
                    <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
                      <div
                        role="group"
                        aria-label="Quick reschedule presets"
                        className="tray-3d flex flex-wrap items-center gap-1 rounded-lg p-1"
                      >
                        {reschedulePresets.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setRescheduleValue(toDateTimeLocalValue(preset.timestamp));
                              setRescheduleError(null);
                            }}
                            className="rounded-md px-2.5 py-1 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:bg-white dark:hover:bg-neutral-800 transition-colors whitespace-nowrap"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <label
                          htmlFor={`reschedule-input-${job.id}`}
                          className="text-xs font-medium text-neutral-500 dark:text-neutral-400 whitespace-nowrap"
                        >
                          Run at
                        </label>
                        <input
                          id={`reschedule-input-${job.id}`}
                          type="datetime-local"
                          value={rescheduleValue}
                          min={toDateTimeLocalValue(Date.now() + 60_000)}
                          onChange={(e) => {
                            setRescheduleValue(e.target.value);
                            if (rescheduleError) setRescheduleError(null);
                          }}
                          className="input-3d-well h-9 rounded-lg px-2.5 font-mono text-xs tabular-nums text-neutral-900 dark:text-neutral-100 focus:border-red-600 focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleSaveReschedule(job.id)}
                          className="btn-3d-primary h-9 rounded-lg px-3 text-xs font-semibold text-white disabled:opacity-60 whitespace-nowrap"
                        >
                          Save Time
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setReschedulingJobId(null);
                            setRescheduleError(null);
                          }}
                          className="text-xs font-medium text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 transition-colors whitespace-nowrap px-1"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                    {rescheduleError && (
                      <p className="text-xs text-red-600 dark:text-red-400">{rescheduleError}</p>
                    )}
                  </div>
                )}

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

