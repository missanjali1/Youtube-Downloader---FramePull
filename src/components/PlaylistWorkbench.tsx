import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Image as ImageIcon,
  Search,
  SlidersHorizontal,
  Video,
} from 'lucide-react';
import type {
  AudioBitrateKbps,
  DiskSpaceInfo,
  ExportPreset,
  MediaType,
  PlaylistEntry,
  PlaylistMetadata,
  SubtitleDeliveryMode,
  SubtitleFormat,
  SubtitleSelection,
  ThumbnailDeliveryMode,
  ThumbnailFormat,
  ThumbnailSelection,
} from '../types/media';
import {
  COMMON_SUBTITLE_TRACKS,
  buildCliCommand,
  buildThumbnailDownloadUrl,
  formatDiskBytes,
  formatDuration,
  formatThumbnailSummary,
  formatTotalDuration,
  formatViews,
} from '../utils/formatters';
import { AUDIO_BITRATE_OPTIONS, formatPresetSpec } from '../utils/presets';
import { getNextOccurrenceOfHour, validateScheduledTimestamp } from '../utils/scheduler';
import { ThumbnailImage } from './ThumbnailImage';
import { SubtitleSelector } from './SubtitleSelector';
import { ThumbnailOptionBar } from './ThumbnailOptionBar';
import { ScheduleOptionBar } from './ScheduleOptionBar';

interface PlaylistWorkbenchProps {
  playlist: PlaylistMetadata;
  rateLimitKbps: number | null;
  preferredOffPeakHour: number;
  diskSpace: DiskSpaceInfo | null;
  presets: ExportPreset[];
  onStartSingleDownload: (params: {
    videoId: string;
    title: string;
    thumbnail: string;
    resolution: string;
    mediaType: MediaType;
    container: string;
    audioBitrateKbps?: number | null;
    subtitles?: SubtitleSelection | null;
    thumbnailOption?: ThumbnailSelection | null;
    scheduledFor?: number | null;
  }) => Promise<void>;
  onStartBatchQueue: (
    entries: PlaylistEntry[],
    opts: {
      resolution: string;
      mediaType: MediaType;
      container: string;
      audioBitrateKbps?: number | null;
      subtitles?: SubtitleSelection | null;
      thumbnailOption?: ThumbnailSelection | null;
      scheduledFor?: number | null;
    }
  ) => Promise<void>;
  onStartPlaylistZip: (params: {
    playlistTitle: string;
    items: Array<{ videoId: string; title: string }>;
    resolution: string;
    mediaType: 'video' | 'audio';
    container: string;
    audioBitrateKbps?: number | null;
    subtitles?: SubtitleSelection | null;
    thumbnailOption?: ThumbnailSelection | null;
    scheduledFor?: number | null;
  }) => Promise<void>;
  onInspectVideo: (videoId: string) => void;
  onOpenPresetManager: () => void;
}

const QUALITY_OPTIONS = [
  { value: 'best', label: 'Best Available (Up to 4K)' },
  { value: '2160', label: '2160p 4K Ultra HD' },
  { value: '1440', label: '1440p QHD' },
  { value: '1080', label: '1080p Full HD' },
  { value: '720', label: '720p HD' },
  { value: '480', label: '480p SD' },
];

export function PlaylistWorkbench({
  playlist,
  rateLimitKbps,
  preferredOffPeakHour,
  diskSpace,
  presets,
  onStartSingleDownload,
  onStartBatchQueue,
  onStartPlaylistZip,
  onInspectVideo,
  onOpenPresetManager,
}: PlaylistWorkbenchProps) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(playlist.entries.slice(0, Math.min(10, playlist.entries.length)).map((e) => e.id))
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [mediaType, setMediaType] = useState<'video' | 'audio'>('video');
  const [resolution, setResolution] = useState('2160');
  const [container, setContainer] = useState('mp4');
  const [audioBitrateKbps, setAudioBitrateKbps] = useState<AudioBitrateKbps>(320);
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [rangeStart, setRangeStart] = useState('1');
  const [rangeEnd, setRangeEnd] = useState(String(Math.min(10, playlist.entries.length)));
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [copiedCli, setCopiedCli] = useState(false);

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

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return playlist.entries;
    return playlist.entries.filter(
      (entry) =>
        entry.title.toLowerCase().includes(q) ||
        entry.channel.toLowerCase().includes(q) ||
        String(entry.index).includes(q)
    );
  }, [playlist.entries, searchQuery]);

  const selectedEntries = useMemo(() => {
    return playlist.entries.filter((entry) => selectedIds.has(entry.id));
  }, [playlist.entries, selectedIds]);

  const selectedDuration = useMemo(() => {
    return selectedEntries.reduce((sum, e) => sum + (e.duration || 0), 0);
  }, [selectedEntries]);

  const allFilteredSelected =
    filteredEntries.length > 0 && filteredEntries.every((entry) => selectedIds.has(entry.id));

  const toggleEntry = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        filteredEntries.forEach((e) => next.delete(e.id));
      } else {
        filteredEntries.forEach((e) => next.add(e.id));
      }
      return next;
    });
  };

  const applyRangeSelection = () => {
    const start = Math.max(1, Number.parseInt(rangeStart, 10) || 1);
    const end = Math.min(playlist.entries.length, Number.parseInt(rangeEnd, 10) || playlist.entries.length);
    const lo = Math.min(start, end);
    const hi = Math.max(start, end);
    const next = new Set<string>();
    for (const entry of playlist.entries) {
      if (entry.index >= lo && entry.index <= hi) {
        next.add(entry.id);
      }
    }
    setSelectedIds(next);
  };

  const handleModeChange = (nextMode: 'video' | 'audio') => {
    setMediaType(nextMode);
    setContainer(nextMode === 'audio' ? 'mp3' : 'mp4');
    setActivePresetId(null);
  };

  const applyPresetToPlaylist = (preset: ExportPreset) => {
    setActivePresetId(preset.id);
    const nextMode: 'video' | 'audio' = preset.mediaType === 'audio' ? 'audio' : 'video';
    setMediaType(nextMode);
    setResolution(nextMode === 'audio' ? 'best' : preset.resolution);
    setContainer(
      nextMode === 'audio'
        ? preset.container === 'mp3' || preset.container === 'm4a' || preset.container === 'opus'
          ? preset.container
          : 'mp3'
        : preset.container === 'mp4' || preset.container === 'mkv' || preset.container === 'webm'
          ? preset.container
          : 'mp4'
    );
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

  const handleQueueSelected = async () => {
    if (selectedEntries.length === 0 || scheduleError) return;
    setBusyAction('queue');
    try {
      await onStartBatchQueue(selectedEntries, {
        resolution,
        mediaType,
        container,
        audioBitrateKbps: mediaType === 'audio' ? audioBitrateKbps : null,
        subtitles: activeSubtitles,
        thumbnailOption: activeThumbnailOption,
        scheduledFor: activeScheduledFor,
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadAll = async () => {
    if (playlist.entries.length === 0 || scheduleError) return;
    setSelectedIds(new Set(playlist.entries.map((e) => e.id)));
    setBusyAction('all');
    try {
      await onStartBatchQueue(playlist.entries, {
        resolution,
        mediaType,
        container,
        audioBitrateKbps: mediaType === 'audio' ? audioBitrateKbps : null,
        subtitles: activeSubtitles,
        thumbnailOption: activeThumbnailOption,
        scheduledFor: activeScheduledFor,
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleZipSelected = async () => {
    if (selectedEntries.length === 0 || scheduleError) return;
    setBusyAction('zip');
    try {
      await onStartPlaylistZip({
        playlistTitle: playlist.title,
        items: selectedEntries.slice(0, 200).map((e) => ({ videoId: e.id, title: e.title })),
        resolution,
        mediaType,
        container,
        audioBitrateKbps: mediaType === 'audio' ? audioBitrateKbps : null,
        subtitles: activeSubtitles,
        thumbnailOption: activeThumbnailOption,
        scheduledFor: activeScheduledFor,
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyBatchCli = async () => {
    const cmd = buildCliCommand({
      url: playlist.url,
      mediaType,
      resolution,
      container,
      audioBitrateKbps: mediaType === 'audio' ? audioBitrateKbps : null,
      isPlaylist: true,
      selectedIndices:
        selectedEntries.length > 0 && selectedEntries.length < playlist.entries.length
          ? selectedEntries.map((e) => e.index)
          : undefined,
      rateLimitKbps,
      subtitles: activeSubtitles,
      thumbnailOption: activeThumbnailOption,
    });
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCli(true);
      setTimeout(() => setCopiedCli(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <section className="border-t border-neutral-200 dark:border-neutral-800 pt-8 space-y-6">
      {/* Playlist Header Summary */}
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-2 max-w-3xl">
          <div className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            YouTube Playlist
            <span aria-hidden="true" className="mx-2 text-neutral-300 dark:text-neutral-700">·</span>
            <span className="font-mono tabular-nums">{playlist.videoCount} videos</span>
            {playlist.totalDuration > 0 && (
              <>
                <span aria-hidden="true" className="mx-2 text-neutral-300 dark:text-neutral-700">·</span>
                <span className="font-mono tabular-nums">{formatTotalDuration(playlist.totalDuration)} total</span>
              </>
            )}
          </div>

          <h2 className="font-display text-2xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50 [text-wrap:balance]">
            {playlist.title}
          </h2>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-neutral-600 dark:text-neutral-400">
            <span className="font-medium text-neutral-900 dark:text-neutral-200">{playlist.channel}</span>
            <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">·</span>
            <a
              href={playlist.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 transition-colors"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open on YouTube
            </a>
            {playlist.linkedVideoId && (
              <>
                <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">·</span>
                <button
                  type="button"
                  onClick={() => onInspectVideo(playlist.linkedVideoId!)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:text-red-700 dark:text-red-400 whitespace-nowrap"
                >
                  <Video className="h-3.5 w-3.5" />
                  Inspect linked video only
                </button>
              </>
            )}
          </div>
        </div>

        {/* Batch Format Settings */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="tray-3d inline-flex items-center gap-1 rounded-lg p-1">
            <button
              type="button"
              onClick={() => handleModeChange('video')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                mediaType === 'video'
                  ? 'segment-3d-active text-neutral-900 dark:text-white'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
              }`}
            >
              Video + Audio
            </button>
            <button
              type="button"
              onClick={() => handleModeChange('audio')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                mediaType === 'audio'
                  ? 'segment-3d-active text-neutral-900 dark:text-white'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
              }`}
            >
              Audio Only
            </button>
          </div>

          {mediaType === 'video' && (
            <label className="sr-only" htmlFor="playlist-quality">
              Target resolution
            </label>
          )}
          {mediaType === 'video' && (
            <select
              id="playlist-quality"
              value={resolution}
              onChange={(e) => setResolution(e.target.value)}
              className="h-9 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 px-3 text-xs font-medium text-neutral-900 dark:text-neutral-100 focus:border-red-600 focus:outline-none"
            >
              {QUALITY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          )}

          <select
            aria-label="Output format"
            value={container}
            onChange={(e) => {
              setContainer(e.target.value);
              setActivePresetId(null);
            }}
            className="h-9 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 px-3 font-mono text-xs font-medium uppercase text-neutral-900 dark:text-neutral-100 focus:border-red-600 focus:outline-none"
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
                setActivePresetId(null);
              }}
              className="h-9 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 px-3 font-mono text-xs font-medium tabular-nums text-neutral-900 dark:text-neutral-100 focus:border-red-600 focus:outline-none"
            >
              {AUDIO_BITRATE_OPTIONS.map((kbps) => (
                <option key={kbps} value={kbps}>
                  {kbps} kbps
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Saved Export Presets + Subtitle & Thumbnail Options for Playlist */}
      <div className="space-y-3">
        {presets.length > 0 && (
          <div className="surface-3d flex flex-wrap items-center justify-between gap-2.5 rounded-xl px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-900 dark:text-neutral-100 whitespace-nowrap">
                <SlidersHorizontal className="h-3.5 w-3.5 text-neutral-500 dark:text-neutral-400" />
                Presets
              </span>
              <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">·</span>
              {presets.map((preset) => {
                const isActive = activePresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    title={formatPresetSpec(preset)}
                    aria-pressed={isActive}
                    onClick={() => applyPresetToPlaylist(preset)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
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
            <button
              type="button"
              onClick={onOpenPresetManager}
              className="text-xs font-medium text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 transition-colors whitespace-nowrap shrink-0"
            >
              Manage
            </button>
          </div>
        )}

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
          contextHint="Queue large playlist ZIP archives or multi-video 4K batches to download automatically during off-peak hours."
          onToggleEnabled={setScheduleEnabled}
          onChangeScheduledFor={setScheduledFor}
        />
      </div>

      {/* Filter & Selection Toolbar */}
      <div className="surface-3d flex flex-col gap-3 rounded-xl p-3.5 md:flex-row md:items-center md:justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter playlist videos..."
            className="h-9 w-full rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 pl-9 pr-3 text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:border-red-600 focus:bg-white dark:focus:bg-neutral-950 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="text-neutral-500 dark:text-neutral-400">Range</span>
            <input
              type="number"
              min={1}
              max={playlist.entries.length}
              value={rangeStart}
              onChange={(e) => setRangeStart(e.target.value)}
              aria-label="Range start index"
              className="h-8 w-14 rounded-md border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 px-2 text-center font-mono tabular-nums text-neutral-900 dark:text-neutral-100 focus:border-red-600 focus:outline-none"
            />
            <span className="text-neutral-400">–</span>
            <input
              type="number"
              min={1}
              max={playlist.entries.length}
              value={rangeEnd}
              onChange={(e) => setRangeEnd(e.target.value)}
              aria-label="Range end index"
              className="h-8 w-14 rounded-md border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 px-2 text-center font-mono tabular-nums text-neutral-900 dark:text-neutral-100 focus:border-red-600 focus:outline-none"
            />
            <button
              type="button"
              onClick={applyRangeSelection}
              className="h-8 rounded-md border border-neutral-200 dark:border-neutral-700 px-2.5 font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors whitespace-nowrap"
            >
              Apply
            </button>
          </div>

          <span aria-hidden="true" className="hidden sm:inline text-neutral-300 dark:text-neutral-700">|</span>

          <button
            type="button"
            onClick={toggleAllFiltered}
            className="font-medium text-neutral-700 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white transition-colors whitespace-nowrap"
          >
            {allFilteredSelected
              ? searchQuery.trim()
                ? 'Deselect visible'
                : 'Deselect all'
              : searchQuery.trim()
                ? `Select all visible (${filteredEntries.length})`
                : `Select all (${playlist.entries.length})`}
          </button>

          {selectedIds.size > 0 && (
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="font-medium text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white transition-colors whitespace-nowrap"
            >
              Clear ({selectedIds.size})
            </button>
          )}
        </div>
      </div>

      {/* High-Density Playlist Data Grid */}
      <div className="surface-3d overflow-hidden rounded-xl">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/60 text-xs font-medium text-neutral-500 dark:text-neutral-400">
                <th className="w-11 py-3 pl-4 pr-2">
                  <input
                    type="checkbox"
                    checked={allFilteredSelected}
                    onChange={toggleAllFiltered}
                    aria-label="Select all visible videos"
                    className="h-4 w-4 rounded border-neutral-300 dark:border-neutral-700 accent-red-600 cursor-pointer"
                  />
                </th>
                <th className="w-12 px-2 py-3 font-mono font-medium">#</th>
                <th className="px-3 py-3 font-medium">Video</th>
                <th className="hidden sm:table-cell px-3 py-3 font-medium">Channel</th>
                <th className="px-3 py-3 text-right font-medium">Duration</th>
                <th className="py-3 pl-3 pr-4 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
              {filteredEntries.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-sm text-neutral-500 dark:text-neutral-400">
                    No videos match "{searchQuery}".
                  </td>
                </tr>
              ) : (
                filteredEntries.map((entry) => {
                  const isChecked = selectedIds.has(entry.id);
                  const views = formatViews(entry.viewCount);
                  return (
                    <tr
                      key={entry.id}
                      onClick={() => toggleEntry(entry.id)}
                      className={`cursor-pointer transition-colors ${
                        isChecked
                          ? 'bg-red-50/40 dark:bg-red-950/15'
                          : 'hover:bg-neutral-50 dark:hover:bg-neutral-900/40'
                      }`}
                    >
                      <td className="py-2.5 pl-4 pr-2" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleEntry(entry.id)}
                          aria-label={`Select ${entry.title}`}
                          className="h-4 w-4 rounded border-neutral-300 dark:border-neutral-700 accent-red-600 cursor-pointer"
                        />
                      </td>
                      <td className="px-2 py-2.5 font-mono text-xs text-neutral-400 dark:text-neutral-500 tabular-nums">
                        {String(entry.index).padStart(2, '0')}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-3 min-w-[240px]">
                          <div className="w-24 shrink-0 overflow-hidden rounded-md border border-neutral-200/70 dark:border-neutral-800">
                            <ThumbnailImage
                              src={entry.thumbnail}
                              fallbackSrc={entry.fallbackThumbnail}
                              alt={entry.title}
                              compact
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="line-clamp-1 font-medium text-neutral-900 dark:text-neutral-100">
                              {entry.title}
                            </p>
                            <div className="mt-0.5 flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
                              <span className="sm:hidden truncate">{entry.channel}</span>
                              {views && <span className="font-mono text-[11px] tabular-nums">{views}</span>}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="hidden sm:table-cell px-3 py-2.5 text-xs text-neutral-600 dark:text-neutral-400 whitespace-nowrap max-w-[180px] truncate">
                        {entry.channel}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-xs text-neutral-700 dark:text-neutral-300 tabular-nums whitespace-nowrap">
                        {formatDuration(entry.duration)}
                      </td>
                      <td
                        className="py-2.5 pl-3 pr-4 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          <a
                            href={buildThumbnailDownloadUrl(entry.id, thumbFormat, entry.title)}
                            download
                            title={`Download HD thumbnail (.${thumbFormat.toUpperCase()})`}
                            aria-label={`Download HD thumbnail for ${entry.title}`}
                            className="inline-flex items-center justify-center rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100 transition-colors"
                          >
                            <ImageIcon className="h-3.5 w-3.5" />
                          </a>
                          <button
                            type="button"
                            onClick={() => onInspectVideo(entry.id)}
                            className="rounded-md px-2.5 py-1.5 text-xs font-medium text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100 transition-colors"
                          >
                            Formats
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(scheduleError)}
                            onClick={() =>
                              onStartSingleDownload({
                                videoId: entry.id,
                                title: entry.title,
                                thumbnail: entry.fallbackThumbnail || entry.thumbnail,
                                resolution,
                                mediaType,
                                container,
                                audioBitrateKbps: mediaType === 'audio' ? audioBitrateKbps : null,
                                subtitles: activeSubtitles,
                                thumbnailOption: activeThumbnailOption,
                                scheduledFor: activeScheduledFor,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 py-1.5 text-xs font-semibold text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-50 transition-colors"
                          >
                            {activeScheduledFor ? (
                              <Clock className="h-3.5 w-3.5" />
                            ) : (
                              <Download className="h-3.5 w-3.5" />
                            )}
                            {activeScheduledFor ? 'Schedule' : 'Download'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Low Disk Space Warning before Playlist ZIP / Batch Downloads */}
      {diskSpace && diskSpace.level !== 'ok' && (
        <div
          role="alert"
          className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs leading-relaxed ${
            diskSpace.level === 'critical'
              ? 'border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/25 text-red-800 dark:text-red-300'
              : 'border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/25 text-amber-800 dark:text-amber-200/90'
          }`}
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            <span className="font-mono font-semibold tabular-nums">
              {formatDiskBytes(diskSpace.availableBytes)}
            </span>{' '}
            free on temporary storage. Bundling{' '}
            <span className="font-mono tabular-nums">{selectedEntries.length}</span> playlist items into a ZIP archive
            temporarily requires space for both the individual files and the combined archive—consider lowering the
            target resolution or selecting fewer videos at a time.
          </span>
        </div>
      )}

      {/* Batch Action Bar */}
      <div className="surface-3d flex flex-col gap-3 rounded-xl p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-sm text-neutral-600 dark:text-neutral-400">
          <span className="font-mono font-semibold text-neutral-900 dark:text-neutral-100 tabular-nums">
            {selectedEntries.length}
          </span>{' '}
          of{' '}
          <span className="font-mono tabular-nums">{playlist.entries.length}</span> videos selected
          {selectedDuration > 0 && (
            <>
              <span aria-hidden="true" className="mx-2 text-neutral-300 dark:text-neutral-700">·</span>
              <span className="font-mono text-xs tabular-nums">{formatTotalDuration(selectedDuration)}</span>
            </>
          )}
          <span aria-hidden="true" className="mx-2 text-neutral-300 dark:text-neutral-700">·</span>
          <span className="font-mono text-xs uppercase tabular-nums">
            {mediaType === 'audio'
              ? `${container} ${audioBitrateKbps}k`
              : `${resolution === 'best' ? '4K/Best' : `${resolution}p`} ${container}`}
          </span>
          {activeThumbnailOption && (
            <>
              <span aria-hidden="true" className="mx-2 text-neutral-300 dark:text-neutral-700">·</span>
              <span className="text-xs">{formatThumbnailSummary(activeThumbnailOption)}</span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleCopyBatchCli}
            className="btn-3d-neutral inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold text-neutral-700 dark:text-neutral-200 whitespace-nowrap shrink-0"
          >
            {copiedCli ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedCli ? 'Copied CLI' : 'Copy yt-dlp CLI'}
          </button>

          <button
            type="button"
            disabled={selectedEntries.length === 0 || busyAction !== null || Boolean(scheduleError)}
            onClick={handleZipSelected}
            className="btn-3d-neutral inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold text-neutral-800 dark:text-neutral-100 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {activeScheduledFor ? <Clock className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
            {busyAction === 'zip'
              ? activeScheduledFor
                ? 'Scheduling ZIP...'
                : 'Starting ZIP...'
              : activeScheduledFor
                ? `Schedule ZIP (${Math.min(selectedEntries.length, 200)})`
                : `Download as ZIP (${Math.min(selectedEntries.length, 200)})`}
          </button>

          {selectedEntries.length > 0 && selectedEntries.length < playlist.entries.length && (
            <button
              type="button"
              disabled={busyAction !== null || Boolean(scheduleError)}
              onClick={handleQueueSelected}
              className="btn-3d-neutral inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold text-neutral-800 dark:text-neutral-100 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {activeScheduledFor ? <Clock className="h-3.5 w-3.5" /> : <Download className="h-3.5 w-3.5" />}
              {busyAction === 'queue'
                ? activeScheduledFor
                  ? 'Scheduling...'
                  : 'Queueing...'
                : activeScheduledFor
                  ? `Schedule Selected (${selectedEntries.length})`
                  : `Queue Selected (${selectedEntries.length})`}
            </button>
          )}

          <button
            type="button"
            disabled={playlist.entries.length === 0 || busyAction !== null || Boolean(scheduleError)}
            onClick={handleDownloadAll}
            className="btn-3d-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
          >
            {activeScheduledFor ? <Clock className="h-3.5 w-3.5" /> : <Download className="h-3.5 w-3.5" />}
            {busyAction === 'all'
              ? activeScheduledFor
                ? 'Scheduling All...'
                : 'Queueing All...'
              : activeScheduledFor
                ? `Schedule All (${playlist.entries.length})`
                : `Download All (${playlist.entries.length})`}
          </button>
        </div>
      </div>
    </section>
  );
}
