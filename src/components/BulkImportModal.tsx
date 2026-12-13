import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ClipboardPaste,
  Clock,
  Download,
  ListPlus,
  Loader2,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type {
  AudioBitrateKbps,
  DownloadJob,
  ExportPreset,
  MediaType,
  SubtitleDeliveryMode,
  SubtitleFormat,
  SubtitleSelection,
  ThumbnailDeliveryMode,
  ThumbnailFormat,
  ThumbnailSelection,
} from '../types/media';
import { COMMON_SUBTITLE_TRACKS, formatBandwidthLimit } from '../utils/formatters';
import { AUDIO_BITRATE_OPTIONS, formatPresetSpec } from '../utils/presets';
import { getNextOccurrenceOfHour, validateScheduledTimestamp } from '../utils/scheduler';
import { SubtitleSelector } from './SubtitleSelector';
import { ThumbnailOptionBar } from './ThumbnailOptionBar';
import { ScheduleOptionBar } from './ScheduleOptionBar';

interface BulkImportModalProps {
  open: boolean;
  rateLimitKbps: number | null;
  preferredOffPeakHour: number;
  presets: ExportPreset[];
  onOpenPresetManager: () => void;
  onClose: () => void;
  onQueued: (result: {
    jobs: DownloadJob[];
    queuedCount: number;
    invalidCount: number;
    duplicateCount: number;
    trimmedByCapacity: number;
    scheduledFor: number | null;
  }) => void;
}

const MAX_BULK_ITEMS = 25;
const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const ALLOWED_YT_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
]);


const RESOLUTION_OPTIONS = [
  { value: 'best', label: 'Best (Up to 4K)' },
  { value: '2160', label: '2160p 4K' },
  { value: '1440', label: '1440p QHD' },
  { value: '1080', label: '1080p Full HD' },
  { value: '720', label: '720p HD' },
  { value: '480', label: '480p SD' },
  { value: '360', label: '360p' },
];

const SAMPLE_BULK_URLS = [
  'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
  'https://www.youtube.com/watch?v=YE7VzlLtp-4',
  'https://youtu.be/eRsGyueVLvQ',
].join('\n');

function extractYouTubeVideoId(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return null;
  let parsed: URL;
  try {
    parsed = new URL(
      trimmed.startsWith('http://') || trimmed.startsWith('https://') ? trimmed : `https://${trimmed}`
    );
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_YT_HOSTS.has(host)) return null;

  if (host === 'youtu.be') {
    const candidate = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
    return VIDEO_ID_RE.test(candidate) ? candidate : null;
  }

  const vParam = parsed.searchParams.get('v');
  if (vParam && VIDEO_ID_RE.test(vParam)) return vParam;

  const segments = parsed.pathname.split('/').filter(Boolean);
  if (
    segments.length >= 2 &&
    (segments[0] === 'shorts' || segments[0] === 'embed' || segments[0] === 'live') &&
    VIDEO_ID_RE.test(segments[1])
  ) {
    return segments[1];
  }
  return null;
}

export function BulkImportModal({
  open,
  rateLimitKbps,
  preferredOffPeakHour,
  presets,
  onOpenPresetManager,
  onClose,
  onQueued,
}: BulkImportModalProps) {
  const [rawText, setRawText] = useState('');
  const [mediaType, setMediaType] = useState<MediaType>('video');
  const [resolution, setResolution] = useState('1080');
  const [container, setContainer] = useState('mp4');
  const [audioBitrateKbps, setAudioBitrateKbps] = useState<AudioBitrateKbps>(320);
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(null);

  const [subsEnabled, setSubsEnabled] = useState(false);
  const [subLangs, setSubLangs] = useState<string[]>(['en']);
  const [subFormat, setSubFormat] = useState<SubtitleFormat>('srt');
  const [subMode, setSubMode] = useState<SubtitleDeliveryMode>('with-media');

  const [thumbEnabled, setThumbEnabled] = useState(false);
  const [thumbFormat, setThumbFormat] = useState<ThumbnailFormat>('jpg');
  const [thumbMode, setThumbMode] = useState<ThumbnailDeliveryMode>('sidecar');

  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [scheduledFor, setScheduledFor] = useState<number | null>(() =>
    getNextOccurrenceOfHour(preferredOffPeakHour)
  );

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, submitting, onClose]);

  const parsedInput = useMemo(() => {
    const tokens = rawText
      .split(/[\r\n,\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const validUrls: Array<{ videoId: string; url: string }> = [];
    const seen = new Set<string>();
    let duplicateCount = 0;
    let invalidCount = 0;
    let overflowCount = 0;

    for (const token of tokens) {
      const vid = extractYouTubeVideoId(token);
      if (!vid) {
        invalidCount++;
        continue;
      }
      if (seen.has(vid)) {
        duplicateCount++;
        continue;
      }
      seen.add(vid);
      if (validUrls.length >= MAX_BULK_ITEMS) {
        overflowCount++;
        continue;
      }
      validUrls.push({ videoId: vid, url: `https://www.youtube.com/watch?v=${vid}` });
    }

    return { validUrls, duplicateCount, invalidCount, overflowCount };
  }, [rawText]);

  const activeSubtitles: SubtitleSelection | null = useMemo(() => {
    if (!subsEnabled || subLangs.length === 0) return null;
    const effectiveMode: SubtitleDeliveryMode =
      mediaType === 'audio' && subMode === 'embed' ? 'with-media' : subMode;
    return {
      langs: subLangs,
      format: subFormat,
      mode: effectiveMode,
    };
  }, [subsEnabled, subLangs, subFormat, subMode, mediaType]);

  const allowThumbEmbed =
    container !== 'webm' && activeSubtitles?.mode !== 'subtitles-only';

  const activeThumbnailOption: ThumbnailSelection | null = useMemo(() => {
    if (!thumbEnabled) return null;
    const effectiveMode: ThumbnailDeliveryMode =
      !allowThumbEmbed && thumbMode === 'embed' ? 'sidecar' : thumbMode;
    return {
      format: thumbFormat,
      mode: effectiveMode,
    };
  }, [thumbEnabled, thumbFormat, thumbMode, allowThumbEmbed]);

  const scheduleError = scheduleEnabled ? validateScheduledTimestamp(scheduledFor) : null;
  const activeScheduledFor = scheduleEnabled && !scheduleError ? scheduledFor : null;

  if (!open) return null;

  const applyPreset = (preset: ExportPreset) => {
    setSelectedPresetId(preset.id);
    setMediaType(preset.mediaType);
    setResolution(preset.resolution);
    setContainer(preset.container);
    setAudioBitrateKbps(preset.audioBitrateKbps);
    if (preset.subtitles && preset.subtitles.langs.length > 0) {
      setSubsEnabled(true);
      setSubLangs(preset.subtitles.langs);
      setSubFormat(preset.subtitles.format);
      setSubMode(preset.subtitles.mode);
    } else {
      setSubsEnabled(false);
    }
    if (preset.thumbnailOption) {
      setThumbEnabled(true);
      setThumbFormat(preset.thumbnailOption.format);
      setThumbMode(preset.thumbnailOption.mode);
    } else {
      setThumbEnabled(false);
    }
  };

  const handleModeChange = (nextMode: MediaType) => {
    setMediaType(nextMode);
    if (nextMode === 'audio') {
      if (container !== 'mp3' && container !== 'm4a' && container !== 'opus') {
        setContainer('mp3');
      }
    } else if (container !== 'mp4' && container !== 'mkv' && container !== 'webm') {
      setContainer('mp4');
    }
  };

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text && text.trim()) {
        setRawText((prev) => (prev.trim() ? `${prev.trim()}\n${text.trim()}` : text.trim()));
        setError(null);
      }
    } catch {
      setError('Clipboard access is restricted here. Click inside the box and press Ctrl+V (or Cmd+V).');
    }
  };

  const handleSubmit = async () => {
    if (parsedInput.validUrls.length === 0) {
      setError('Paste at least one valid YouTube video or Shorts URL.');
      return;
    }
    if (scheduleError) {
      setError(scheduleError);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/jobs/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          urls: parsedInput.validUrls.map((v) => v.url),
          mediaType,
          resolution: mediaType === 'audio' ? 'best' : resolution,
          container,
          audioBitrateKbps: mediaType === 'audio' ? audioBitrateKbps : null,
          rateLimitKbps,
          subtitles: activeSubtitles,
          thumbnailOption: activeThumbnailOption,
          scheduledFor: activeScheduledFor,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        jobs?: DownloadJob[];
        queuedCount?: number;
        invalidCount?: number;
        duplicateCount?: number;
        trimmedByCapacity?: number;
      };
      if (!res.ok) {
        setError(data.error || 'Could not queue bulk downloads.');
        return;
      }

      setRawText('');
      onQueued({
        jobs: data.jobs || [],
        queuedCount: data.queuedCount ?? (data.jobs?.length || 0),
        invalidCount: (data.invalidCount ?? 0) + parsedInput.invalidCount,
        duplicateCount: (data.duplicateCount ?? 0) + parsedInput.duplicateCount,
        trimmedByCapacity: data.trimmedByCapacity ?? 0,
        scheduledFor: activeScheduledFor,
      });
    } catch {
      setError('Network error while queueing bulk URLs. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const count = parsedInput.validUrls.length;
  const itemNoun =
    activeSubtitles?.mode === 'subtitles-only'
      ? `Subtitle Job${count === 1 ? '' : 's'}`
      : mediaType === 'audio'
        ? `Audio Track${count === 1 ? '' : 's'}`
        : `Video${count === 1 ? '' : 's'}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-import-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="surface-3d-modal w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ListPlus className="h-4 w-4 text-red-600 shrink-0" />
              <h3
                id="bulk-import-modal-title"
                className="font-display text-lg font-bold text-neutral-900 dark:text-neutral-50"
              >
                Bulk URL Import
              </h3>
            </div>
            <p className="text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
              Paste up to <span className="font-mono tabular-nums">{MAX_BULK_ITEMS}</span> YouTube video or Shorts links
              to queue them simultaneously with shared format settings.
            </p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:hover:bg-neutral-800 dark:hover:text-neutral-100 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* URL Input Area */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="bulk-urls-textarea" className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
              YouTube Links (one per line)
            </label>
            <div className="flex items-center gap-3 text-xs">
              <button
                type="button"
                onClick={handlePasteClipboard}
                className="inline-flex items-center gap-1 font-medium text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 transition-colors whitespace-nowrap"
              >
                <ClipboardPaste className="h-3.5 w-3.5" />
                Paste
              </button>
              <button
                type="button"
                onClick={() => {
                  setRawText(SAMPLE_BULK_URLS);
                  setError(null);
                }}
                className="font-medium text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 transition-colors whitespace-nowrap"
              >
                Load sample links
              </button>
              {rawText && (
                <button
                  type="button"
                  onClick={() => {
                    setRawText('');
                    setError(null);
                  }}
                  className="font-medium text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 transition-colors whitespace-nowrap"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <textarea
            id="bulk-urls-textarea"
            rows={5}
            value={rawText}
            onChange={(e) => {
              setRawText(e.target.value);
              if (error) setError(null);
            }}
            placeholder={
              'https://www.youtube.com/watch?v=aqz-KE-bpKQ\nhttps://youtu.be/YE7VzlLtp-4\nhttps://www.youtube.com/shorts/...'
            }
            className="input-3d-well w-full rounded-lg p-3 font-mono text-xs leading-relaxed text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none"
          />

          {/* Clean unboxed live parsing telemetry */}
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-neutral-500 dark:text-neutral-400">
            <span className="font-mono font-semibold text-neutral-900 dark:text-neutral-100 tabular-nums">
              {count} valid {count === 1 ? 'link' : 'links'} detected
            </span>
            {parsedInput.duplicateCount > 0 && (
              <>
                <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">·</span>
                <span className="font-mono tabular-nums">
                  {parsedInput.duplicateCount} duplicate{parsedInput.duplicateCount === 1 ? '' : 's'} skipped
                </span>
              </>
            )}
            {parsedInput.invalidCount > 0 && (
              <>
                <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">·</span>
                <span className="font-mono tabular-nums text-amber-700 dark:text-amber-400">
                  {parsedInput.invalidCount} unrecognized
                </span>
              </>
            )}
            {parsedInput.overflowCount > 0 && (
              <>
                <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">·</span>
                <span className="font-mono tabular-nums text-amber-700 dark:text-amber-400">
                  Capped at {MAX_BULK_ITEMS} links
                </span>
              </>
            )}
          </div>
        </div>

        {/* Format Presets & Settings */}
        <div className="border-t border-neutral-200 dark:border-neutral-800 pt-4 space-y-3.5">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                Saved Export Presets
              </span>
              <button
                type="button"
                onClick={onOpenPresetManager}
                className="inline-flex items-center gap-1 text-xs font-medium text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 transition-colors whitespace-nowrap"
              >
                <SlidersHorizontal className="h-3 w-3" />
                Manage
              </button>
            </div>
            <div
              role="group"
              aria-label="Saved export presets"
              className="flex flex-wrap items-center gap-1.5"
            >
              {presets.map((preset) => {
                const isActive = selectedPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    title={formatPresetSpec(preset)}
                    aria-pressed={isActive}
                    onClick={() => applyPreset(preset)}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'border-red-600/60 bg-red-50/70 dark:bg-red-950/30 text-neutral-900 dark:text-white'
                        : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                    }`}
                  >
                    {preset.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Fine-tune Mode / Resolution / Container */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div
              role="group"
              aria-label="Stream mode"
              className="tray-3d inline-flex items-center gap-1 rounded-lg p-1"
            >
              {(
                [
                  { id: 'video', label: 'Video + Audio' },
                  { id: 'audio', label: 'Audio Only' },
                  { id: 'video-only', label: 'Video Only' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={mediaType === tab.id}
                  onClick={() => handleModeChange(tab.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                    mediaType === tab.id
                      ? 'segment-3d-active text-neutral-900 dark:text-white'
                      : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {mediaType !== 'audio' && (
              <select
                aria-label="Target resolution"
                value={resolution}
                onChange={(e) => setResolution(e.target.value)}
                className="input-3d-well h-9 rounded-lg px-3 text-xs font-medium text-neutral-900 dark:text-neutral-100 focus:outline-none"
              >
                {RESOLUTION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            )}

            <select
              aria-label="Container format"
              value={container}
              onChange={(e) => {
                setContainer(e.target.value);
                setSelectedPresetId(null);
              }}
              className="input-3d-well h-9 rounded-lg px-3 font-mono text-xs font-medium uppercase text-neutral-900 dark:text-neutral-100 focus:outline-none"
            >
              {(mediaType === 'audio' ? ['mp3', 'm4a', 'opus'] : ['mp4', 'mkv', 'webm']).map((ext) => (
                <option key={ext} value={ext}>
                  {ext.toUpperCase()}
                </option>
              ))}
            </select>

            {mediaType === 'audio' && (
              <select
                aria-label="Audio bitrate"
                value={audioBitrateKbps}
                onChange={(e) => {
                  setAudioBitrateKbps(Number(e.target.value) as AudioBitrateKbps);
                  setSelectedPresetId(null);
                }}
                className="input-3d-well h-9 rounded-lg px-3 font-mono text-xs font-medium tabular-nums text-neutral-900 dark:text-neutral-100 focus:outline-none"
              >
                {AUDIO_BITRATE_OPTIONS.map((kbps) => (
                  <option key={kbps} value={kbps}>
                    {kbps} kbps
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Shared Subtitle & Thumbnail Options */}
          <div className="space-y-2.5 pt-1">
            <SubtitleSelector
              tracks={COMMON_SUBTITLE_TRACKS}
              estimated
              allowEmbed={mediaType !== 'audio'}
              enabled={subsEnabled}
              selectedLangs={subLangs}
              format={subFormat}
              mode={subMode}
              onToggleEnabled={setSubsEnabled}
              onChangeLangs={setSubLangs}
              onChangeFormat={setSubFormat}
              onChangeMode={setSubMode}
            />

            <ThumbnailOptionBar
              enabled={thumbEnabled}
              format={thumbFormat}
              mode={thumbMode}
              allowEmbed={allowThumbEmbed}
              onToggleEnabled={setThumbEnabled}
              onChangeFormat={setThumbFormat}
              onChangeMode={setThumbMode}
            />

            <ScheduleOptionBar
              enabled={scheduleEnabled}
              scheduledFor={scheduledFor}
              preferredOffPeakHour={preferredOffPeakHour}
              contextHint="Defer this entire multi-URL batch to start automatically during off-peak hours."
              onToggleEnabled={setScheduleEnabled}
              onChangeScheduledFor={setScheduledFor}
            />
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-3 py-2.5 text-xs text-red-700 dark:text-red-400"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Footer */}
        <div className="flex flex-col gap-3 border-t border-neutral-200 dark:border-neutral-800 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-xs text-neutral-500 dark:text-neutral-400">
            Speed limit:{' '}
            <span className="font-mono font-medium text-neutral-800 dark:text-neutral-200 tabular-nums">
              {formatBandwidthLimit(rateLimitKbps)}
            </span>
            <span aria-hidden="true" className="mx-2 text-neutral-300 dark:text-neutral-700">·</span>
            <span>Up to 4 concurrent</span>
          </div>

          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="btn-3d-neutral rounded-lg px-4 py-2 text-xs font-semibold text-neutral-700 dark:text-neutral-200 whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting || count === 0 || Boolean(scheduleError)}
              onClick={handleSubmit}
              className="btn-3d-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  {activeScheduledFor ? 'Scheduling...' : 'Queueing...'}
                </>
              ) : activeScheduledFor ? (
                <>
                  <Clock className="h-3.5 w-3.5" />
                  {count > 0 ? `Schedule ${count} ${itemNoun}` : 'Schedule Downloads'}
                </>
              ) : (
                <>
                  <Download className="h-3.5 w-3.5" />
                  {count > 0 ? `Queue ${count} ${itemNoun}` : 'Queue Downloads'}
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
