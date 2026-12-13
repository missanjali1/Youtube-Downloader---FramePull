import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Image as ImageIcon,
  KeyRound,
  ListVideo,
  Loader2,
  SlidersHorizontal,
  Terminal,
} from 'lucide-react';
import type {
  AudioBitrateKbps,
  AudioContainer,
  AudioTrimSelection,
  ContainerFormat,
  DiskSpaceInfo,
  ExportPreset,
  FormatOption,
  MediaType,
  SubtitleDeliveryMode,
  SubtitleFormat,
  SubtitleSelection,
  ThumbnailDeliveryMode,
  ThumbnailFormat,
  ThumbnailSelection,
  VideoContainer,
  VideoMetadata,
} from '../types/media';
import {
  buildCliCommand,
  buildThumbnailDownloadUrl,
  formatBytes,
  formatDiskBytes,
  formatDuration,
  formatTimestampInput,
  formatViews,
  parseTimestampInput,
} from '../utils/formatters';
import { AUDIO_BITRATE_OPTIONS, formatPresetSpec } from '../utils/presets';
import { getNextOccurrenceOfHour, validateScheduledTimestamp } from '../utils/scheduler';
import { ThumbnailImage } from './ThumbnailImage';
import { TiltCard3D } from './TiltCard3D';
import { SubtitleSelector } from './SubtitleSelector';
import { ThumbnailOptionBar } from './ThumbnailOptionBar';
import { AudioTrimControl } from './AudioTrimControl';
import { ScheduleOptionBar } from './ScheduleOptionBar';

interface VideoWorkbenchProps {
  video: VideoMetadata;
  cookiesConfigured: boolean;
  rateLimitKbps: number | null;
  preferredOffPeakHour: number;
  diskSpace: DiskSpaceInfo | null;
  presets: ExportPreset[];
  onStartDownload: (params: {
    videoId: string;
    title: string;
    thumbnail: string;
    resolution: string;
    mediaType: MediaType;
    container: string;
    audioBitrateKbps?: number | null;
    formatId?: string | null;
    subtitles?: SubtitleSelection | null;
    thumbnailOption?: ThumbnailSelection | null;
    audioTrim?: AudioTrimSelection | null;
    scheduledFor?: number | null;
  }) => Promise<void>;
  onSwitchToPlaylist: (playlistId: string) => void;
  onOpenCookiesModal: () => void;
  onOpenPresetManager: (draft?: Omit<ExportPreset, 'id'>) => void;
}

const VIDEO_CONTAINERS: VideoContainer[] = ['mp4', 'mkv', 'webm'];
const AUDIO_CONTAINERS: AudioContainer[] = ['mp3', 'm4a', 'opus'];

export function VideoWorkbench({
  video,
  cookiesConfigured,
  rateLimitKbps,
  preferredOffPeakHour,
  diskSpace,
  presets,
  onStartDownload,
  onSwitchToPlaylist,
  onOpenCookiesModal,
  onOpenPresetManager,
}: VideoWorkbenchProps) {
  const [mediaType, setMediaType] = useState<MediaType>('video');
  const [videoContainer, setVideoContainer] = useState<VideoContainer>('mp4');
  const [audioContainer, setAudioContainer] = useState<AudioContainer>('mp3');
  const [audioBitrateKbps, setAudioBitrateKbps] = useState<AudioBitrateKbps>(320);
  const [selectedId, setSelectedId] = useState<string>(video.videoFormats[0]?.id ?? '');
  const [startingId, setStartingId] = useState<string | null>(null);
  const [runningPresetId, setRunningPresetId] = useState<string | null>(null);
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [copiedCli, setCopiedCli] = useState(false);

  const [subsEnabled, setSubsEnabled] = useState(false);
  const [subLangs, setSubLangs] = useState<string[]>(() =>
    video.subtitleTracks[0] ? [video.subtitleTracks[0].code] : ['en']
  );
  const [subFormat, setSubFormat] = useState<SubtitleFormat>('srt');
  const [subMode, setSubMode] = useState<SubtitleDeliveryMode>('with-media');

  const [thumbEnabled, setThumbEnabled] = useState(false);
  const [thumbFormat, setThumbFormat] = useState<ThumbnailFormat>('jpg');
  const [thumbMode, setThumbMode] = useState<ThumbnailDeliveryMode>('sidecar');

  const [trimEnabled, setTrimEnabled] = useState(false);
  const [trimStartText, setTrimStartText] = useState('0:00');
  const [trimEndText, setTrimEndText] = useState(() =>
    video.duration && video.duration > 0 ? formatTimestampInput(video.duration) : ''
  );

  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [scheduledFor, setScheduledFor] = useState<number | null>(() =>
    getNextOccurrenceOfHour(preferredOffPeakHour)
  );

  const activeFormats: FormatOption[] = useMemo(() => {
    if (mediaType === 'audio') return video.audioFormats;
    if (mediaType === 'video-only') return video.videoOnlyFormats;
    return video.videoFormats;
  }, [mediaType, video]);

  const selectedFormat = useMemo(() => {
    return activeFormats.find((f) => f.id === selectedId) ?? activeFormats[0];
  }, [activeFormats, selectedId]);

  const activeContainer = mediaType === 'audio'
    ? (selectedFormat?.ext === 'mp3' || selectedFormat?.ext === 'm4a' || selectedFormat?.ext === 'opus'
        ? selectedFormat.ext
        : audioContainer)
    : videoContainer;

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
    activeContainer !== 'webm' && activeSubtitles?.mode !== 'subtitles-only';

  const activeThumbnailOption: ThumbnailSelection | null = useMemo(() => {
    if (!thumbEnabled) return null;
    const effectiveMode: ThumbnailDeliveryMode =
      !allowThumbEmbed && thumbMode === 'embed' ? 'sidecar' : thumbMode;
    return {
      format: thumbFormat,
      mode: effectiveMode,
    };
  }, [thumbEnabled, thumbFormat, thumbMode, allowThumbEmbed]);

  const trimState = useMemo(() => {
    const startTrimmed = trimStartText.trim();
    const endTrimmed = trimEndText.trim();

    const parsedStart = startTrimmed === '' ? 0 : parseTimestampInput(startTrimmed);
    const parsedEnd = endTrimmed === '' ? null : parseTimestampInput(endTrimmed);

    if (mediaType !== 'audio' || !trimEnabled) {
      return {
        parsedStart,
        parsedEnd,
        error: null as string | null,
        selection: null as AudioTrimSelection | null,
      };
    }

    if (parsedStart === null) {
      return {
        parsedStart: null,
        parsedEnd,
        error: 'Enter a valid start timestamp (e.g. 0:30 or 1:05:10).',
        selection: null,
      };
    }

    if (endTrimmed !== '' && parsedEnd === null) {
      return {
        parsedStart,
        parsedEnd: null,
        error: 'Enter a valid end timestamp (e.g. 2:15) or leave blank for track end.',
        selection: null,
      };
    }

    const knownDur =
      typeof video.duration === 'number' && Number.isFinite(video.duration) && video.duration > 0
        ? video.duration
        : null;

    if (knownDur !== null && parsedStart >= knownDur) {
      return {
        parsedStart,
        parsedEnd,
        error: `Start timestamp must be before the track duration (${formatDuration(knownDur)}).`,
        selection: null,
      };
    }

    if (parsedEnd !== null) {
      if (parsedEnd <= parsedStart) {
        return {
          parsedStart,
          parsedEnd,
          error: 'End timestamp must be later than start timestamp.',
          selection: null,
        };
      }
      if (parsedEnd - parsedStart < 1) {
        return {
          parsedStart,
          parsedEnd,
          error: 'Trimmed clip must be at least 1 second long.',
          selection: null,
        };
      }
      if (knownDur !== null && parsedEnd > knownDur + 0.5) {
        return {
          parsedStart,
          parsedEnd,
          error: `End timestamp cannot exceed track duration (${formatDuration(knownDur)}).`,
          selection: null,
        };
      }
    }

    const coversEntireTrack =
      parsedStart === 0 && (parsedEnd === null || (knownDur !== null && parsedEnd >= knownDur));

    return {
      parsedStart,
      parsedEnd,
      error: null,
      selection: coversEntireTrack
        ? null
        : {
            startSeconds: parsedStart,
            endSeconds: parsedEnd !== null && knownDur !== null && parsedEnd >= knownDur ? null : parsedEnd,
          },
    };
  }, [mediaType, trimEnabled, trimStartText, trimEndText, video.duration]);

  const activeAudioTrim = trimState.selection;
  const trimError = trimState.error;
  const scheduleError = scheduleEnabled ? validateScheduledTimestamp(scheduledFor) : null;
  const activeScheduledFor = scheduleEnabled && !scheduleError ? scheduledFor : null;

  const handleModeChange = (nextMode: MediaType) => {
    setMediaType(nextMode);
    setActivePresetId(null);
    const nextList =
      nextMode === 'audio'
        ? video.audioFormats
        : nextMode === 'video-only'
          ? video.videoOnlyFormats
          : video.videoFormats;
    if (nextList[0]) {
      setSelectedId(nextList[0].id);
    }
  };

  const handleResetTrim = () => {
    setTrimStartText('0:00');
    setTrimEndText(video.duration && video.duration > 0 ? formatTimestampInput(video.duration) : '');
  };

  const resolveFormatForPreset = (preset: ExportPreset): FormatOption | undefined => {
    const list =
      preset.mediaType === 'audio'
        ? video.audioFormats
        : preset.mediaType === 'video-only'
          ? video.videoOnlyFormats
          : video.videoFormats;
    if (list.length === 0) return undefined;
    if (preset.mediaType === 'audio') {
      return list.find((f) => f.ext === preset.container) ?? list[0];
    }
    if (preset.resolution === 'best') return list[0];
    const exact = list.find((f) => f.resolution === preset.resolution);
    if (exact) return exact;
    const targetHeight = Number.parseInt(preset.resolution, 10);
    if (Number.isFinite(targetHeight)) {
      const belowOrEqual = list.find((f) => (f.height ?? 0) <= targetHeight);
      if (belowOrEqual) return belowOrEqual;
    }
    return list[0];
  };

  const applyPresetToWorkbench = (preset: ExportPreset): FormatOption | undefined => {
    setActivePresetId(preset.id);
    setMediaType(preset.mediaType);
    if (preset.mediaType === 'audio') {
      setAudioContainer(
        preset.container === 'mp3' || preset.container === 'm4a' || preset.container === 'opus'
          ? preset.container
          : 'mp3'
      );
    } else {
      setVideoContainer(
        preset.container === 'mp4' || preset.container === 'mkv' || preset.container === 'webm'
          ? preset.container
          : 'mp4'
      );
    }
    setAudioBitrateKbps(preset.audioBitrateKbps);

    const matchedFormat = resolveFormatForPreset(preset);
    if (matchedFormat) {
      setSelectedId(matchedFormat.id);
    }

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

    return matchedFormat;
  };

  const handleOneClickPresetDownload = async (preset: ExportPreset) => {
    if (scheduleError) return;
    const matchedFormat = applyPresetToWorkbench(preset);
    setRunningPresetId(preset.id);
    try {
      const effectiveSubtitles: SubtitleSelection | null =
        preset.subtitles && preset.subtitles.langs.length > 0
          ? {
              langs: preset.subtitles.langs,
              format: preset.subtitles.format,
              mode:
                preset.mediaType === 'audio' && preset.subtitles.mode === 'embed'
                  ? 'with-media'
                  : preset.subtitles.mode,
            }
          : null;

      const presetAllowThumbEmbed =
        preset.container !== 'webm' && effectiveSubtitles?.mode !== 'subtitles-only';

      const effectiveThumbnail: ThumbnailSelection | null = preset.thumbnailOption
        ? {
            format: preset.thumbnailOption.format,
            mode:
              !presetAllowThumbEmbed && preset.thumbnailOption.mode === 'embed'
                ? 'sidecar'
                : preset.thumbnailOption.mode,
          }
        : null;

      await onStartDownload({
        videoId: video.id,
        title: video.title,
        thumbnail: video.fallbackThumbnail || video.thumbnail,
        resolution: preset.mediaType === 'audio' ? 'best' : matchedFormat?.resolution || preset.resolution,
        mediaType: preset.mediaType,
        container: preset.container,
        audioBitrateKbps: preset.mediaType === 'audio' ? preset.audioBitrateKbps : null,
        formatId: preset.mediaType === 'audio' ? null : matchedFormat?.formatId ?? null,
        subtitles: effectiveSubtitles,
        thumbnailOption: effectiveThumbnail,
        audioTrim: preset.mediaType === 'audio' && !trimError ? activeAudioTrim : null,
        scheduledFor: activeScheduledFor,
      });
    } finally {
      setRunningPresetId(null);
    }
  };

  const handleSaveCurrentAsPreset = () => {
    const currentResolution =
      mediaType === 'audio' ? 'best' : selectedFormat?.resolution || '1080';
    const suggestedName =
      mediaType === 'audio'
        ? `${activeContainer.toUpperCase()} ${audioBitrateKbps}k${activeSubtitles ? ' + Subs' : ''}`
        : `${currentResolution === 'best' ? 'Best' : `${currentResolution}p`} ${activeContainer.toUpperCase()}${activeSubtitles ? ' + Subs' : ''}`;

    onOpenPresetManager({
      name: suggestedName,
      mediaType,
      resolution: currentResolution,
      container: activeContainer as ContainerFormat,
      audioBitrateKbps,
      subtitles: activeSubtitles ? { ...activeSubtitles, langs: [...activeSubtitles.langs] } : null,
      thumbnailOption: activeThumbnailOption ? { ...activeThumbnailOption } : null,
    });
  };

  const triggerDownload = async (fmt: FormatOption, overrideSubs?: SubtitleSelection | null) => {
    if ((mediaType === 'audio' && trimError) || scheduleError) return;
    setStartingId(fmt.id);
    const targetContainer =
      mediaType === 'audio'
        ? (fmt.ext === 'mp3' || fmt.ext === 'm4a' || fmt.ext === 'opus' ? fmt.ext : audioContainer)
        : videoContainer;

    try {
      await onStartDownload({
        videoId: video.id,
        title: video.title,
        thumbnail: video.fallbackThumbnail || video.thumbnail,
        resolution: fmt.resolution,
        mediaType,
        container: targetContainer,
        audioBitrateKbps: mediaType === 'audio' ? audioBitrateKbps : null,
        formatId: fmt.formatId,
        subtitles: overrideSubs !== undefined ? overrideSubs : activeSubtitles,
        thumbnailOption: activeThumbnailOption,
        audioTrim: mediaType === 'audio' ? activeAudioTrim : null,
        scheduledFor: activeScheduledFor,
      });
    } finally {
      setStartingId(null);
    }
  };

  const cliCommand = useMemo(() => {
    return buildCliCommand({
      url: video.url,
      mediaType,
      resolution: selectedFormat?.resolution || '2160',
      container: activeContainer,
      audioBitrateKbps: mediaType === 'audio' ? audioBitrateKbps : null,
      isPlaylist: false,
      rateLimitKbps,
      subtitles: activeSubtitles,
      thumbnailOption: activeThumbnailOption,
      audioTrim: mediaType === 'audio' ? activeAudioTrim : null,
    });
  }, [
    video.url,
    mediaType,
    selectedFormat,
    activeContainer,
    audioBitrateKbps,
    rateLimitKbps,
    activeSubtitles,
    activeThumbnailOption,
    activeAudioTrim,
  ]);

  const handleCopyCli = async () => {
    try {
      await navigator.clipboard.writeText(cliCommand);
      setCopiedCli(true);
      setTimeout(() => setCopiedCli(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const viewsText = formatViews(video.viewCount);

  return (
    <section className="border-t border-neutral-200 dark:border-neutral-800 pt-8">
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-start">
        {/* Left column: 3D Tilt Video preview & clean unboxed metadata */}
        <div className="lg:col-span-5 space-y-4">
          <TiltCard3D className="surface-3d overflow-hidden rounded-xl" maxTiltDeg={5} liftPx={8}>
            <ThumbnailImage
              src={video.thumbnail}
              fallbackSrc={video.fallbackThumbnail}
              alt={video.title}
              durationLabel={formatDuration(video.duration)}
              resolutionLabel={video.maxResolutionLabel}
            />
          </TiltCard3D>

          <div className="space-y-2.5 pt-1">
            <h2 className="font-display text-xl font-bold leading-snug tracking-tight text-neutral-900 dark:text-neutral-50 [text-wrap:balance]">
              {video.title}
            </h2>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-neutral-600 dark:text-neutral-400">
              <span className="font-medium text-neutral-900 dark:text-neutral-200">{video.channel}</span>
              {viewsText && (
                <>
                  <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">·</span>
                  <span className="font-mono text-xs tabular-nums">{viewsText}</span>
                </>
              )}
              {video.uploadDate && (
                <>
                  <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">·</span>
                  <span className="text-xs">{video.uploadDate}</span>
                </>
              )}
              {video.duration ? (
                <>
                  <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">·</span>
                  <span className="font-mono text-xs tabular-nums">{formatDuration(video.duration)}</span>
                </>
              ) : null}
            </div>

            {video.description && (
              <p className="line-clamp-3 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
                {video.description}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-4 pt-2 text-xs font-medium">
              <a
                href={video.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 transition-colors"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open on YouTube
              </a>

              {video.linkedPlaylistId && (
                <button
                  type="button"
                  onClick={() => onSwitchToPlaylist(video.linkedPlaylistId!)}
                  className="inline-flex items-center gap-1.5 text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 transition-colors whitespace-nowrap"
                >
                  <ListVideo className="h-3.5 w-3.5" />
                  Load full playlist instead
                </button>
              )}
            </div>

            {/* Direct High-Resolution Thumbnail Extraction */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-neutral-200 dark:border-neutral-800 pt-3.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-600 dark:text-neutral-400">
                <ImageIcon className="h-3.5 w-3.5 text-neutral-500 dark:text-neutral-400 shrink-0" />
                <span>Extract HD Thumbnail</span>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={buildThumbnailDownloadUrl(video.id, 'jpg', video.title)}
                  download
                  className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-3 py-1.5 font-mono text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  .JPG
                </a>
                <a
                  href={buildThumbnailDownloadUrl(video.id, 'webp', video.title)}
                  download
                  className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-3 py-1.5 font-mono text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  .WEBP
                </a>
              </div>
            </div>
          </div>

          {video.requiresCookiesOnServer && !cookiesConfigured && (
            <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/25 p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-amber-900 dark:text-amber-300">
                  Cloud IP verification notice
                </span>
                <button
                  type="button"
                  onClick={onOpenCookiesModal}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-amber-900 underline underline-offset-2 hover:text-amber-700 dark:text-amber-300 dark:hover:text-amber-200 whitespace-nowrap"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Add cookies.txt
                </button>
              </div>
              <p className="text-xs leading-relaxed text-amber-800 dark:text-amber-200/85">
                YouTube requested bot verification for this server IP, so exact file sizes are estimated. Add a Netscape{' '}
                <span className="font-mono">cookies.txt</span> file for direct browser downloads, or copy the{' '}
                <span className="font-mono">yt-dlp</span> command below to run locally.
              </p>
            </div>
          )}
        </div>

        {/* Right column: Resolution & Format Matrix */}
        <div className="lg:col-span-7 space-y-5">
          {/* Saved Export Presets (One-Click Download & Apply) */}
          {presets.length > 0 && (
            <div className="surface-3d rounded-xl px-4 py-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-neutral-500 dark:text-neutral-400 shrink-0" />
                  <span className="text-xs font-semibold text-neutral-900 dark:text-neutral-100 whitespace-nowrap">
                    Export Presets
                  </span>
                  <span aria-hidden="true" className="hidden sm:inline text-neutral-300 dark:text-neutral-700">·</span>
                  <span className="hidden sm:inline text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                    Select to apply or click icon for 1-click download
                  </span>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={handleSaveCurrentAsPreset}
                    className="inline-flex items-center gap-1 text-xs font-medium text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 transition-colors whitespace-nowrap"
                  >
                    <BookmarkPlus className="h-3.5 w-3.5" />
                    Save current
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenPresetManager()}
                    className="text-xs font-medium text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 transition-colors whitespace-nowrap"
                  >
                    Manage
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {presets.map((preset) => {
                  const isActive = activePresetId === preset.id;
                  const isRunning = runningPresetId === preset.id;
                  const spec = formatPresetSpec(preset);
                  return (
                    <div
                      key={preset.id}
                      className={`inline-flex items-stretch overflow-hidden rounded-lg border transition-colors ${
                        isActive
                          ? 'border-red-600/60 bg-red-50/50 dark:bg-red-950/25'
                          : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900'
                      }`}
                    >
                      <button
                        type="button"
                        title={`Apply preset: ${spec}`}
                        onClick={() => applyPresetToWorkbench(preset)}
                        className="px-2.5 py-1.5 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800/80 transition-colors whitespace-nowrap"
                      >
                        {preset.name}
                      </button>
                      <button
                        type="button"
                        disabled={runningPresetId !== null || startingId !== null}
                        title={`One-click download with ${preset.name} (${spec})`}
                        aria-label={`Download immediately using ${preset.name}`}
                        onClick={() => handleOneClickPresetDownload(preset)}
                        className="inline-flex items-center justify-center border-l border-neutral-200 dark:border-neutral-800 px-2 text-neutral-600 hover:bg-red-600 hover:text-white dark:text-neutral-300 dark:hover:bg-red-600 dark:hover:text-white disabled:opacity-50 transition-colors"
                      >
                        {isRunning ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Download className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Controls Row */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Segmented Mode Control */}
            <div
              role="tablist"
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
                  role="tab"
                  aria-selected={mediaType === tab.id}
                  onClick={() => handleModeChange(tab.id)}
                  className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 ${
                    mediaType === tab.id
                      ? 'segment-3d-active text-neutral-900 dark:text-white'
                      : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Container & Audio Bitrate Selectors */}
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                  Container
                </span>
                <div className="tray-3d inline-flex items-center gap-1 rounded-lg p-1">
                  {(mediaType === 'audio' ? AUDIO_CONTAINERS : VIDEO_CONTAINERS).map((ext) => {
                    const isActive = activeContainer === ext;
                    return (
                      <button
                        key={ext}
                        type="button"
                        onClick={() => {
                          setActivePresetId(null);
                          if (mediaType === 'audio') {
                            setAudioContainer(ext as AudioContainer);
                            const match = video.audioFormats.find((f) => f.ext === ext);
                            if (match) setSelectedId(match.id);
                          } else {
                            setVideoContainer(ext as VideoContainer);
                          }
                        }}
                        className={`rounded-md px-2.5 py-1.5 font-mono text-xs font-medium uppercase transition-colors whitespace-nowrap shrink-0 ${
                          isActive
                            ? 'segment-3d-active text-neutral-900 dark:text-white'
                            : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                        }`}
                      >
                        {ext}
                      </button>
                    );
                  })}
                </div>
              </div>

              {mediaType === 'audio' && (
                <select
                  aria-label="Audio bitrate"
                  value={audioBitrateKbps}
                  onChange={(e) => {
                    setAudioBitrateKbps(Number(e.target.value) as AudioBitrateKbps);
                    setActivePresetId(null);
                  }}
                  className="input-3d-well h-9 rounded-lg px-2.5 font-mono text-xs font-medium tabular-nums text-neutral-900 dark:text-neutral-100 focus:border-red-600 focus:outline-none"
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

          {/* High-Density Format Table */}
          <div className="surface-3d overflow-hidden rounded-xl">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/60 text-xs font-medium text-neutral-500 dark:text-neutral-400">
                    <th className="py-3 pl-4 pr-3 font-medium">Quality</th>
                    <th className="px-3 py-3 font-medium">Streams</th>
                    <th className="px-3 py-3 text-right font-medium">Size</th>
                    <th className="py-3 pl-3 pr-4 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
                  {activeFormats.map((fmt) => {
                    const isSelected = selectedFormat?.id === fmt.id;
                    const isBusy = startingId === fmt.id;
                    return (
                      <tr
                        key={fmt.id}
                        onClick={() => setSelectedId(fmt.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-red-50/50 dark:bg-red-950/20'
                            : 'hover:bg-neutral-50 dark:hover:bg-neutral-900/50'
                        }`}
                      >
                        <td className="py-3 pl-4 pr-3">
                          <div className="flex items-center gap-3">
                            <span
                              aria-hidden="true"
                              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                                isSelected
                                  ? 'border-red-600 bg-red-600'
                                  : 'border-neutral-300 dark:border-neutral-700'
                              }`}
                            >
                              {isSelected && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                            </span>
                            <div>
                              <div className="font-medium text-neutral-900 dark:text-neutral-100 whitespace-nowrap">
                                {fmt.label}
                                {fmt.hdr ? ' · HDR' : ''}
                              </div>
                              <div className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
                                {fmt.width && fmt.height ? `${fmt.width}×${fmt.height}` : fmt.tbr ? `${fmt.tbr} kbps` : 'Adaptive'}
                                {fmt.fps ? ` · ${fmt.fps} fps` : ''}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="px-3 py-3">
                          <div className="font-mono text-xs text-neutral-600 dark:text-neutral-400 whitespace-nowrap">
                            {[fmt.vcodec, fmt.acodec].filter(Boolean).join(' + ') || 'Auto'}
                            {' / '}
                            <span className="uppercase">{mediaType === 'audio' ? fmt.ext : videoContainer}</span>
                          </div>
                          {fmt.requiresMerge && (
                            <div className="text-[11px] text-neutral-400 dark:text-neutral-500">
                              FFmpeg muxed
                            </div>
                          )}
                        </td>

                        <td className="px-3 py-3 text-right font-mono text-xs text-neutral-700 dark:text-neutral-300 tabular-nums whitespace-nowrap">
                          {formatBytes(fmt.filesize)}
                        </td>

                        <td className="py-3 pl-3 pr-4 text-right">
                          <button
                            type="button"
                            disabled={isBusy || Boolean(mediaType === 'audio' && trimError) || Boolean(scheduleError)}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedId(fmt.id);
                              triggerDownload(fmt);
                            }}
                            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 ${
                              isSelected
                                ? 'bg-red-600 text-white hover:bg-red-700 disabled:opacity-60'
                                : 'border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-60'
                            }`}
                          >
                            {activeScheduledFor ? (
                              <Clock className="h-3.5 w-3.5" />
                            ) : (
                              <Download className="h-3.5 w-3.5" />
                            )}
                            {isBusy
                              ? activeScheduledFor
                                ? 'Scheduling...'
                                : 'Starting...'
                              : activeScheduledFor
                                ? 'Schedule'
                                : 'Download'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Audio Start/End Timestamp Trimmer */}
          <AudioTrimControl
            isAudioMode={mediaType === 'audio'}
            duration={video.duration}
            enabled={trimEnabled}
            startText={trimStartText}
            endText={trimEndText}
            parsedStart={trimState.parsedStart}
            parsedEnd={trimState.parsedEnd}
            error={trimError}
            onSwitchToAudioAndEnable={() => {
              handleModeChange('audio');
              setTrimEnabled(true);
            }}
            onToggleEnabled={setTrimEnabled}
            onChangeStartText={setTrimStartText}
            onChangeEndText={setTrimEndText}
            onScrubStart={(sec) => setTrimStartText(formatTimestampInput(sec))}
            onScrubEnd={(sec) => setTrimEndText(formatTimestampInput(sec))}
            onReset={handleResetTrim}
          />

          {/* Multi-Language Subtitle Selector */}
          <SubtitleSelector
            tracks={video.subtitleTracks || []}
            estimated={video.subtitlesEstimated}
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

          {/* High-Resolution Thumbnail Attachment */}
          <ThumbnailOptionBar
            enabled={thumbEnabled}
            format={thumbFormat}
            mode={thumbMode}
            allowEmbed={allowThumbEmbed}
            onToggleEnabled={setThumbEnabled}
            onChangeFormat={setThumbFormat}
            onChangeMode={setThumbMode}
          />

          {/* Off-Peak Download Scheduler */}
          <ScheduleOptionBar
            enabled={scheduleEnabled}
            scheduledFor={scheduledFor}
            preferredOffPeakHour={preferredOffPeakHour}
            contextHint="Ideal for heavy 4K 2160p streams and FFmpeg muxing—queued on the server to run automatically during off-peak hours."
            onToggleEnabled={setScheduleEnabled}
            onChangeScheduledFor={setScheduledFor}
          />

          {/* Pre-download Low Disk Space Warning for 4K / Large Streams */}
          {diskSpace &&
            (diskSpace.level !== 'ok' ||
              Boolean(
                selectedFormat?.filesize && selectedFormat.filesize * 2 > diskSpace.availableBytes
              )) && (
              <div
                role="alert"
                className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed ${
                  diskSpace.level === 'critical'
                    ? 'border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/25 text-red-800 dark:text-red-300'
                    : 'border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/25 text-amber-800 dark:text-amber-200/90'
                }`}
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  <span className="font-mono font-semibold tabular-nums">
                    {formatDiskBytes(diskSpace.availableBytes)}
                  </span>{' '}
                  free on temporary storage.{' '}
                  {selectedFormat && (selectedFormat.resolution === '2160' || selectedFormat.resolution === '4320')
                    ? '4K FFmpeg muxing can require several gigabytes of temporary headroom—consider clearing finished jobs in Queue or choosing 1080p.'
                    : 'Remove completed jobs in the Queue if a large download runs low on space.'}
                </span>
              </div>
            )}

          {/* Primary Action & CLI Command Bar */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pt-1">
            <div className="flex items-center gap-2 min-w-0 flex-1 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 px-3 py-2">
              <Terminal className="h-4 w-4 shrink-0 text-neutral-400" />
              <code className="truncate font-mono text-xs text-neutral-600 dark:text-neutral-300">
                {cliCommand}
              </code>
              <button
                type="button"
                onClick={handleCopyCli}
                className="ml-auto inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-200/70 dark:text-neutral-300 dark:hover:bg-neutral-800 transition-colors whitespace-nowrap shrink-0"
              >
                {copiedCli ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedCli ? 'Copied' : 'Copy CLI'}
              </button>
            </div>

            {selectedFormat && (
              <button
                type="button"
                disabled={startingId !== null || Boolean(mediaType === 'audio' && trimError) || Boolean(scheduleError)}
                onClick={() => triggerDownload(selectedFormat)}
                className="btn-3d-primary inline-flex items-center justify-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
              >
                {activeScheduledFor ? <Clock className="h-4 w-4" /> : <Download className="h-4 w-4" />}
                {(() => {
                  const verb = activeScheduledFor ? 'Schedule' : 'Download';
                  const extras: string[] = [];
                  if (activeSubtitles && activeSubtitles.mode !== 'subtitles-only') {
                    extras.push(activeSubtitles.format.toUpperCase());
                  }
                  if (activeThumbnailOption) {
                    extras.push(activeThumbnailOption.format.toUpperCase());
                  }
                  if (activeSubtitles?.mode === 'subtitles-only') {
                    const base = `${verb} ${activeSubtitles.langs.length} ${activeSubtitles.format.toUpperCase()} Subtitle${activeSubtitles.langs.length === 1 ? '' : 's'}`;
                    return activeThumbnailOption
                      ? `${base} + ${activeThumbnailOption.format.toUpperCase()}`
                      : base;
                  }
                  const trimLabel =
                    mediaType === 'audio' && activeAudioTrim
                      ? ` (${formatTimestampInput(activeAudioTrim.startSeconds)}–${
                          activeAudioTrim.endSeconds !== null
                            ? formatTimestampInput(activeAudioTrim.endSeconds)
                            : 'end'
                        })`
                      : '';
                  const base =
                    mediaType === 'audio'
                      ? `${verb} ${activeContainer.toUpperCase()}${trimLabel}`
                      : `${verb} ${selectedFormat.label.split(' ')[0]} ${activeContainer.toUpperCase()}`;
                  return extras.length > 0 ? `${base} + ${extras.join(' & ')}` : base;
                })()}
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
