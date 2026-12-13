import { useEffect, useState } from 'react';
import {
  Copy,
  Pencil,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AudioBitrateKbps,
  ContainerFormat,
  ExportPreset,
  MediaType,
  SubtitleDeliveryMode,
  SubtitleFormat,
  SubtitleSelection,
  ThumbnailDeliveryMode,
  ThumbnailFormat,
  ThumbnailSelection,
} from '../types/media';
import { COMMON_SUBTITLE_TRACKS } from '../utils/formatters';
import { AUDIO_BITRATE_OPTIONS, formatPresetSpec } from '../utils/presets';
import { SubtitleSelector } from './SubtitleSelector';
import { ThumbnailOptionBar } from './ThumbnailOptionBar';

interface PresetManagerModalProps {
  open: boolean;
  presets: ExportPreset[];
  initialDraft?: Omit<ExportPreset, 'id'> | null;
  onClose: () => void;
  onSavePreset: (preset: ExportPreset) => void;
  onDeletePreset: (id: string) => void;
  onRestoreDefaults: () => void;
}

const VIDEO_RESOLUTION_OPTIONS = [
  { value: 'best', label: 'Best Available (Up to 4K)' },
  { value: '2160', label: '2160p 4K Ultra HD' },
  { value: '1440', label: '1440p QHD' },
  { value: '1080', label: '1080p Full HD' },
  { value: '720', label: '720p HD' },
  { value: '480', label: '480p SD' },
  { value: '360', label: '360p' },
];

const VIDEO_CONTAINERS: ContainerFormat[] = ['mp4', 'mkv', 'webm'];
const AUDIO_CONTAINERS: ContainerFormat[] = ['mp3', 'm4a', 'opus'];

const MAX_PRESETS = 24;

function generatePresetId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `preset-${crypto.randomUUID().slice(0, 12)}`;
  }
  return `preset-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function PresetManagerModal({
  open,
  presets,
  initialDraft = null,
  onClose,
  onSavePreset,
  onDeletePreset,
  onRestoreDefaults,
}: PresetManagerModalProps) {
  const [view, setView] = useState<'list' | 'editor'>('list');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [mediaType, setMediaType] = useState<MediaType>('video');
  const [resolution, setResolution] = useState('1080');
  const [container, setContainer] = useState<ContainerFormat>('mp4');
  const [audioBitrateKbps, setAudioBitrateKbps] = useState<AudioBitrateKbps>(320);

  const [subsEnabled, setSubsEnabled] = useState(false);
  const [subLangs, setSubLangs] = useState<string[]>(['en']);
  const [subFormat, setSubFormat] = useState<SubtitleFormat>('srt');
  const [subMode, setSubMode] = useState<SubtitleDeliveryMode>('with-media');

  const [thumbEnabled, setThumbEnabled] = useState(false);
  const [thumbFormat, setThumbFormat] = useState<ThumbnailFormat>('jpg');
  const [thumbMode, setThumbMode] = useState<ThumbnailDeliveryMode>('sidecar');

  const [formError, setFormError] = useState<string | null>(null);

  const loadIntoEditor = (draft: Omit<ExportPreset, 'id'>, id: string | null) => {
    setEditingId(id);
    setName(draft.name);
    setMediaType(draft.mediaType);
    setResolution(draft.resolution || (draft.mediaType === 'audio' ? 'best' : '1080'));
    setContainer(draft.container);
    setAudioBitrateKbps(draft.audioBitrateKbps || 320);

    if (draft.subtitles && draft.subtitles.langs.length > 0) {
      setSubsEnabled(true);
      setSubLangs(draft.subtitles.langs);
      setSubFormat(draft.subtitles.format);
      setSubMode(draft.subtitles.mode);
    } else {
      setSubsEnabled(false);
      setSubLangs(['en']);
      setSubFormat('srt');
      setSubMode('with-media');
    }

    if (draft.thumbnailOption) {
      setThumbEnabled(true);
      setThumbFormat(draft.thumbnailOption.format);
      setThumbMode(draft.thumbnailOption.mode);
    } else {
      setThumbEnabled(false);
      setThumbFormat('jpg');
      setThumbMode('sidecar');
    }

    setFormError(null);
    setView('editor');
  };

  useEffect(() => {
    if (!open) return;
    if (initialDraft) {
      loadIntoEditor(initialDraft, null);
    } else {
      setView('list');
      setEditingId(null);
      setFormError(null);
    }
  }, [open, initialDraft]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleOpenCreate = () => {
    loadIntoEditor(
      {
        name: '',
        mediaType: 'video',
        resolution: '1080',
        container: 'mp4',
        audioBitrateKbps: 192,
        subtitles: null,
        thumbnailOption: null,
      },
      null
    );
  };

  const handleDuplicate = (preset: ExportPreset) => {
    const baseName = preset.name.slice(0, 52).trim();
    loadIntoEditor(
      {
        name: `${baseName} (Copy)`,
        mediaType: preset.mediaType,
        resolution: preset.resolution,
        container: preset.container,
        audioBitrateKbps: preset.audioBitrateKbps,
        subtitles: preset.subtitles ? { ...preset.subtitles, langs: [...preset.subtitles.langs] } : null,
        thumbnailOption: preset.thumbnailOption ? { ...preset.thumbnailOption } : null,
      },
      null
    );
  };

  const handleModeChange = (nextMode: MediaType) => {
    setMediaType(nextMode);
    if (nextMode === 'audio') {
      if (!AUDIO_CONTAINERS.includes(container)) {
        setContainer('mp3');
      }
      if (subMode === 'embed') {
        setSubMode('with-media');
      }
    } else if (!VIDEO_CONTAINERS.includes(container)) {
      setContainer('mp4');
    }
  };

  const allowThumbEmbed =
    container !== 'webm' && !(subsEnabled && subLangs.length > 0 && subMode === 'subtitles-only');

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedName = name.trim();
    if (!cleanedName) {
      setFormError('Give this preset a short, memorable name.');
      return;
    }
    if (cleanedName.length > 60) {
      setFormError('Preset name must be 60 characters or fewer.');
      return;
    }
    if (!editingId && presets.length >= MAX_PRESETS) {
      setFormError(`You can save up to ${MAX_PRESETS} custom presets. Remove one before adding another.`);
      return;
    }

    const subtitles: SubtitleSelection | null =
      subsEnabled && subLangs.length > 0
        ? {
            langs: subLangs,
            format: subFormat,
            mode: mediaType === 'audio' && subMode === 'embed' ? 'with-media' : subMode,
          }
        : null;

    const thumbnailOption: ThumbnailSelection | null = thumbEnabled
      ? {
          format: thumbFormat,
          mode: !allowThumbEmbed && thumbMode === 'embed' ? 'sidecar' : thumbMode,
        }
      : null;

    const existing = editingId ? presets.find((p) => p.id === editingId) : null;
    const saved: ExportPreset = {
      id: editingId ?? generatePresetId(),
      name: cleanedName,
      mediaType,
      resolution: mediaType === 'audio' ? 'best' : resolution,
      container,
      audioBitrateKbps,
      subtitles,
      thumbnailOption,
      builtIn: existing?.builtIn ?? false,
    };

    onSavePreset(saved);
    setView('list');
    setEditingId(null);
    setFormError(null);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="preset-manager-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
      onClick={onClose}
    >
      <div
        className="surface-3d-modal w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-red-600 shrink-0" />
              <h3
                id="preset-manager-title"
                className="font-display text-lg font-bold text-neutral-900 dark:text-neutral-50"
              >
                {view === 'list'
                  ? 'Export Preset Manager'
                  : editingId
                    ? 'Edit Export Preset'
                    : 'New Export Preset'}
              </h3>
            </div>
            <p className="text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
              {view === 'list'
                ? 'Save your preferred video quality, format, audio bitrate, and subtitle settings for one-click downloads.'
                : 'Configure quality, container, bitrate, subtitles, and cover art to save as a reusable preset.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preset manager"
            className="rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:hover:bg-neutral-800 dark:hover:text-neutral-100 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {view === 'list' ? (
          <>
            {/* Top Action Row */}
            <div className="flex items-center justify-between gap-3 border-t border-neutral-200 dark:border-neutral-800 pt-4">
              <span className="text-xs text-neutral-500 dark:text-neutral-400">
                <span className="font-mono font-semibold text-neutral-900 dark:text-neutral-100 tabular-nums">
                  {presets.length}
                </span>{' '}
                saved {presets.length === 1 ? 'preset' : 'presets'}
                <span aria-hidden="true" className="mx-2 text-neutral-300 dark:text-neutral-700">·</span>
                Stored locally in this browser
              </span>

              <button
                type="button"
                disabled={presets.length >= MAX_PRESETS}
                onClick={handleOpenCreate}
                className="btn-3d-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
              >
                <Plus className="h-3.5 w-3.5" />
                New Preset
              </button>
            </div>

            {/* Clean Hairline Preset List (No Nested Cards) */}
            <div className="divide-y divide-neutral-200 dark:divide-neutral-800 border-t border-b border-neutral-200 dark:border-neutral-800">
              {presets.map((preset) => (
                <div
                  key={preset.id}
                  className="flex flex-col gap-2.5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 truncate">
                      {preset.name}
                    </div>
                    <div className="font-mono text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                      {formatPresetSpec(preset)}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => loadIntoEditor(preset, preset.id)}
                      className="inline-flex items-center gap-1 rounded-md border border-neutral-200 dark:border-neutral-800 px-2.5 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800 transition-colors whitespace-nowrap"
                    >
                      <Pencil className="h-3 w-3" />
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={presets.length >= MAX_PRESETS}
                      onClick={() => handleDuplicate(preset)}
                      title="Duplicate preset"
                      aria-label={`Duplicate ${preset.name}`}
                      className="inline-flex items-center justify-center rounded-md border border-neutral-200 dark:border-neutral-800 p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100 disabled:opacity-40 transition-colors"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={presets.length <= 1}
                      onClick={() => onDeletePreset(preset.id)}
                      title={presets.length <= 1 ? 'Keep at least one preset' : 'Delete preset'}
                      aria-label={`Delete ${preset.name}`}
                      className="inline-flex items-center justify-center rounded-md border border-neutral-200 dark:border-neutral-800 p-1.5 text-neutral-500 hover:bg-red-50 hover:text-red-600 dark:text-neutral-400 dark:hover:bg-red-950/30 dark:hover:text-red-400 disabled:opacity-35 transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={onRestoreDefaults}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 transition-colors whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Restore defaults
              </button>

              <button
                type="button"
                onClick={onClose}
                className="btn-3d-neutral rounded-lg px-4 py-2 text-xs font-semibold text-neutral-800 dark:text-neutral-200 whitespace-nowrap shrink-0"
              >
                Done
              </button>
            </div>
          </>
        ) : (
          <form onSubmit={handleSubmitForm} className="space-y-4 border-t border-neutral-200 dark:border-neutral-800 pt-4">
            {/* Preset Name */}
            <div className="space-y-1.5">
              <label
                htmlFor="preset-name-input"
                className="block text-xs font-semibold text-neutral-800 dark:text-neutral-200"
              >
                Preset Name
              </label>
              <input
                id="preset-name-input"
                type="text"
                maxLength={60}
                autoFocus
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="e.g. 4K Archival MKV + Dual Subs or Podcast MP3 128k"
                className="input-3d-well h-10 w-full rounded-lg px-3 text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none"
              />
            </div>

            {/* Stream Mode + Quality + Container */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-3">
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
                    aria-label="Video quality"
                    value={resolution}
                    onChange={(e) => setResolution(e.target.value)}
                    className="input-3d-well h-9 rounded-lg px-3 text-xs font-medium text-neutral-900 dark:text-neutral-100 focus:outline-none"
                  >
                    {VIDEO_RESOLUTION_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                )}

                <select
                  aria-label="Container format"
                  value={container}
                  onChange={(e) => setContainer(e.target.value as ContainerFormat)}
                  className="input-3d-well h-9 rounded-lg px-3 font-mono text-xs font-medium uppercase text-neutral-900 dark:text-neutral-100 focus:outline-none"
                >
                  {(mediaType === 'audio' ? AUDIO_CONTAINERS : VIDEO_CONTAINERS).map((ext) => (
                    <option key={ext} value={ext}>
                      {ext.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>

              {/* Audio Bitrate Preference */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="space-y-0.5">
                  <span className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                    Audio Bitrate
                  </span>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    {mediaType === 'audio'
                      ? 'Target transcoding bitrate for extracted audio tracks.'
                      : 'Saved with preset if switched to Audio Only extraction.'}
                  </p>
                </div>
                <div
                  role="group"
                  aria-label="Audio bitrate"
                  className="tray-3d inline-flex items-center gap-1 rounded-lg p-1"
                >
                  {AUDIO_BITRATE_OPTIONS.map((kbps) => (
                    <button
                      key={kbps}
                      type="button"
                      aria-pressed={audioBitrateKbps === kbps}
                      onClick={() => setAudioBitrateKbps(kbps)}
                      className={`rounded-md px-2.5 py-1 font-mono text-xs font-medium tabular-nums transition-all whitespace-nowrap shrink-0 ${
                        audioBitrateKbps === kbps
                          ? 'segment-3d-active text-neutral-900 dark:text-white'
                          : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                      }`}
                    >
                      {kbps}k
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Subtitle & Thumbnail Preferences */}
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
            </div>

            {formError && (
              <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                {formError}
              </p>
            )}

            {/* Form Footer */}
            <div className="flex items-center justify-end gap-2.5 border-t border-neutral-200 dark:border-neutral-800 pt-4">
              <button
                type="button"
                onClick={() => {
                  setView('list');
                  setEditingId(null);
                  setFormError(null);
                }}
                className="btn-3d-neutral rounded-lg px-4 py-2 text-xs font-semibold text-neutral-700 dark:text-neutral-200 whitespace-nowrap shrink-0"
              >
                Back to List
              </button>
              <button
                type="submit"
                className="btn-3d-primary rounded-lg px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
              >
                {editingId ? 'Save Changes' : 'Save Preset'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
