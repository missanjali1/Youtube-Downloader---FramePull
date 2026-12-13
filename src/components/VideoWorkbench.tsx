import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  ListVideo,
  Terminal,
} from 'lucide-react';
import type {
  AudioContainer,
  FormatOption,
  MediaType,
  SubtitleDeliveryMode,
  SubtitleFormat,
  SubtitleSelection,
  VideoContainer,
  VideoMetadata,
} from '../types/media';
import {
  buildCliCommand,
  formatBytes,
  formatDuration,
  formatViews,
} from '../utils/formatters';
import { ThumbnailImage } from './ThumbnailImage';
import { SubtitleSelector } from './SubtitleSelector';

interface VideoWorkbenchProps {
  video: VideoMetadata;
  cookiesConfigured: boolean;
  rateLimitKbps: number | null;
  onStartDownload: (params: {
    videoId: string;
    title: string;
    thumbnail: string;
    resolution: string;
    mediaType: MediaType;
    container: string;
    formatId?: string | null;
    subtitles?: SubtitleSelection | null;
  }) => Promise<void>;
  onSwitchToPlaylist: (playlistId: string) => void;
  onOpenCookiesModal: () => void;
}

const VIDEO_CONTAINERS: VideoContainer[] = ['mp4', 'mkv', 'webm'];
const AUDIO_CONTAINERS: AudioContainer[] = ['mp3', 'm4a', 'opus'];

export function VideoWorkbench({
  video,
  cookiesConfigured,
  rateLimitKbps,
  onStartDownload,
  onSwitchToPlaylist,
  onOpenCookiesModal,
}: VideoWorkbenchProps) {
  const [mediaType, setMediaType] = useState<MediaType>('video');
  const [videoContainer, setVideoContainer] = useState<VideoContainer>('mp4');
  const [audioContainer, setAudioContainer] = useState<AudioContainer>('mp3');
  const [selectedId, setSelectedId] = useState<string>(video.videoFormats[0]?.id ?? '');
  const [startingId, setStartingId] = useState<string | null>(null);
  const [copiedCli, setCopiedCli] = useState(false);

  const [subsEnabled, setSubsEnabled] = useState(false);
  const [subLangs, setSubLangs] = useState<string[]>(() =>
    video.subtitleTracks[0] ? [video.subtitleTracks[0].code] : ['en']
  );
  const [subFormat, setSubFormat] = useState<SubtitleFormat>('srt');
  const [subMode, setSubMode] = useState<SubtitleDeliveryMode>('with-media');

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

  const handleModeChange = (nextMode: MediaType) => {
    setMediaType(nextMode);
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

  const triggerDownload = async (fmt: FormatOption, overrideSubs?: SubtitleSelection | null) => {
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
        formatId: fmt.formatId,
        subtitles: overrideSubs !== undefined ? overrideSubs : activeSubtitles,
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
      isPlaylist: false,
      rateLimitKbps,
      subtitles: activeSubtitles,
    });
  }, [video.url, mediaType, selectedFormat, activeContainer, rateLimitKbps, activeSubtitles]);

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
        {/* Left column: Video preview & clean unboxed metadata */}
        <div className="lg:col-span-5 space-y-4">
          <div className="overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
            <ThumbnailImage
              src={video.thumbnail}
              fallbackSrc={video.fallbackThumbnail}
              alt={video.title}
              durationLabel={formatDuration(video.duration)}
              resolutionLabel={video.maxResolutionLabel}
            />
          </div>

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
          {/* Controls Row */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Segmented Mode Control */}
            <div
              role="tablist"
              aria-label="Stream mode"
              className="inline-flex items-center gap-1 rounded-lg bg-neutral-100 dark:bg-neutral-900 p-1 border border-neutral-200/80 dark:border-neutral-800"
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
                      ? 'bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white shadow-xs'
                      : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Container Selector */}
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                Container
              </span>
              <div className="inline-flex items-center gap-1 rounded-lg bg-neutral-100 dark:bg-neutral-900 p-1 border border-neutral-200/80 dark:border-neutral-800">
                {(mediaType === 'audio' ? AUDIO_CONTAINERS : VIDEO_CONTAINERS).map((ext) => {
                  const isActive = activeContainer === ext;
                  return (
                    <button
                      key={ext}
                      type="button"
                      onClick={() => {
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
                          ? 'bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white shadow-xs'
                          : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                      }`}
                    >
                      {ext}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* High-Density Format Table */}
          <div className="overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950">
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
                            disabled={isBusy}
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
                            <Download className="h-3.5 w-3.5" />
                            {isBusy ? 'Starting...' : 'Download'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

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
                disabled={startingId !== null}
                onClick={() => triggerDownload(selectedFormat)}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-red-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
              >
                <Download className="h-4 w-4" />
                {activeSubtitles?.mode === 'subtitles-only'
                  ? `Download ${activeSubtitles.langs.length} ${activeSubtitles.format.toUpperCase()} Subtitle${activeSubtitles.langs.length === 1 ? '' : 's'}`
                  : activeSubtitles
                    ? `Download ${selectedFormat.label.split(' ')[0]} ${activeContainer.toUpperCase()} + ${activeSubtitles.format.toUpperCase()}`
                    : `Download ${selectedFormat.label.split(' ')[0]} ${activeContainer.toUpperCase()}`}
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
