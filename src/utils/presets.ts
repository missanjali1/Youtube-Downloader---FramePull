import type { AudioBitrateKbps, ContainerFormat, ExportPreset, MediaType } from '../types/media';
import { formatResolutionTag, formatSubtitleSummary, formatThumbnailSummary } from './formatters';

export const PRESETS_STORAGE_KEY = 'framepull_export_presets_v1';
export const AUDIO_BITRATE_OPTIONS: AudioBitrateKbps[] = [96, 128, 192, 256, 320];

export const DEFAULT_EXPORT_PRESETS: ExportPreset[] = [
  {
    id: 'preset-4k-archive',
    name: '4K Archive + EN Subs',
    mediaType: 'video',
    resolution: '2160',
    container: 'mp4',
    audioBitrateKbps: 320,
    subtitles: { langs: ['en'], format: 'srt', mode: 'with-media' },
    thumbnailOption: null,
    builtIn: true,
  },
  {
    id: 'preset-1080p-mp4',
    name: '1080p Universal MP4',
    mediaType: 'video',
    resolution: '1080',
    container: 'mp4',
    audioBitrateKbps: 192,
    subtitles: null,
    thumbnailOption: null,
    builtIn: true,
  },
  {
    id: 'preset-podcast-mp3',
    name: 'Podcast MP3 192k',
    mediaType: 'audio',
    resolution: 'best',
    container: 'mp3',
    audioBitrateKbps: 192,
    subtitles: null,
    thumbnailOption: null,
    builtIn: true,
  },
  {
    id: 'preset-hifi-audio',
    name: 'Hi-Fi MP3 320k + Cover',
    mediaType: 'audio',
    resolution: 'best',
    container: 'mp3',
    audioBitrateKbps: 320,
    subtitles: null,
    thumbnailOption: { format: 'jpg', mode: 'embed' },
    builtIn: true,
  },
];

const VALID_MEDIA_TYPES = new Set<MediaType>(['video', 'audio', 'video-only']);
const VALID_VIDEO_CONTAINERS = new Set<ContainerFormat>(['mp4', 'mkv', 'webm']);
const VALID_AUDIO_CONTAINERS = new Set<ContainerFormat>(['mp3', 'm4a', 'opus']);
const VALID_RESOLUTIONS = new Set(['best', '4320', '2160', '1440', '1080', '720', '480', '360']);
const VALID_BITRATES = new Set<AudioBitrateKbps>(AUDIO_BITRATE_OPTIONS);

function sanitizeLoadedPreset(raw: unknown): ExportPreset | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<ExportPreset>;
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 64) : '';
  const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 60) : '';
  if (!id || !name) return null;

  const mediaType: MediaType =
    obj.mediaType && VALID_MEDIA_TYPES.has(obj.mediaType) ? obj.mediaType : 'video';
  const resolution =
    typeof obj.resolution === 'string' && VALID_RESOLUTIONS.has(obj.resolution)
      ? obj.resolution
      : mediaType === 'audio'
        ? 'best'
        : '1080';

  const container: ContainerFormat =
    mediaType === 'audio'
      ? obj.container && VALID_AUDIO_CONTAINERS.has(obj.container)
        ? obj.container
        : 'mp3'
      : obj.container && VALID_VIDEO_CONTAINERS.has(obj.container)
        ? obj.container
        : 'mp4';

  const audioBitrateKbps: AudioBitrateKbps =
    obj.audioBitrateKbps && VALID_BITRATES.has(obj.audioBitrateKbps)
      ? obj.audioBitrateKbps
      : 320;

  let subtitles = obj.subtitles ?? null;
  if (subtitles && typeof subtitles === 'object') {
    const langs = Array.isArray(subtitles.langs)
      ? subtitles.langs.filter((l): l is string => typeof l === 'string' && l.trim().length > 0).slice(0, 12)
      : [];
    const format = subtitles.format === 'vtt' ? 'vtt' : 'srt';
    let mode: 'with-media' | 'embed' | 'subtitles-only' =
      subtitles.mode === 'embed' || subtitles.mode === 'subtitles-only'
        ? subtitles.mode
        : 'with-media';
    if (mediaType === 'audio' && mode === 'embed') mode = 'with-media';
    subtitles = langs.length > 0 ? { langs, format, mode } : null;
  } else {
    subtitles = null;
  }

  let thumbnailOption = obj.thumbnailOption ?? null;
  if (thumbnailOption && typeof thumbnailOption === 'object') {
    const format = thumbnailOption.format === 'webp' ? 'webp' : 'jpg';
    const allowEmbed = container !== 'webm' && subtitles?.mode !== 'subtitles-only';
    const mode = thumbnailOption.mode === 'embed' && allowEmbed ? 'embed' : 'sidecar';
    thumbnailOption = { format, mode };
  } else {
    thumbnailOption = null;
  }

  return {
    id,
    name,
    mediaType,
    resolution,
    container,
    audioBitrateKbps,
    subtitles,
    thumbnailOption,
    builtIn: Boolean(obj.builtIn),
  };
}

export function loadInitialPresets(): ExportPreset[] {
  try {
    const raw = localStorage.getItem(PRESETS_STORAGE_KEY);
    if (!raw) return DEFAULT_EXPORT_PRESETS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_EXPORT_PRESETS;
    const cleaned = parsed
      .map(sanitizeLoadedPreset)
      .filter((p): p is ExportPreset => p !== null)
      .slice(0, 24);
    return cleaned.length > 0 ? cleaned : DEFAULT_EXPORT_PRESETS;
  } catch {
    return DEFAULT_EXPORT_PRESETS;
  }
}

export function savePresetsToStorage(presets: ExportPreset[]): void {
  try {
    localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(presets.slice(0, 24)));
  } catch {
    // ignore storage quota errors
  }
}

export function formatPresetSpec(preset: ExportPreset): string {
  const parts: string[] = [];
  if (preset.subtitles?.mode === 'subtitles-only') {
    const subText = formatSubtitleSummary(preset.subtitles);
    if (subText) parts.push(subText);
  } else if (preset.mediaType === 'audio') {
    parts.push(preset.container.toUpperCase());
    parts.push(`${preset.audioBitrateKbps} kbps`);
  } else {
    parts.push(formatResolutionTag(preset.resolution, preset.mediaType));
    parts.push(preset.container.toUpperCase());
    if (preset.mediaType === 'video-only') {
      parts.push('No audio');
    }
  }

  if (preset.subtitles && preset.subtitles.mode !== 'subtitles-only') {
    const subText = formatSubtitleSummary(preset.subtitles);
    if (subText) parts.push(subText);
  }
  const thumbText = formatThumbnailSummary(preset.thumbnailOption);
  if (thumbText) parts.push(thumbText);

  return parts.join(' · ');
}
