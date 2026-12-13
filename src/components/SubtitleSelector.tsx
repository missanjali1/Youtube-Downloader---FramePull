import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Search, Subtitles } from 'lucide-react';
import type {
  SubtitleDeliveryMode,
  SubtitleFormat,
  SubtitleTrack,
} from '../types/media';

interface SubtitleSelectorProps {
  tracks: SubtitleTrack[];
  estimated?: boolean;
  allowEmbed: boolean;
  enabled: boolean;
  selectedLangs: string[];
  format: SubtitleFormat;
  mode: SubtitleDeliveryMode;
  onToggleEnabled: (next: boolean) => void;
  onChangeLangs: (next: string[]) => void;
  onChangeFormat: (next: SubtitleFormat) => void;
  onChangeMode: (next: SubtitleDeliveryMode) => void;
}

const MAX_LANGS = 12;

export function SubtitleSelector({
  tracks,
  estimated = false,
  allowEmbed,
  enabled,
  selectedLangs,
  format,
  mode,
  onToggleEnabled,
  onChangeLangs,
  onChangeFormat,
  onChangeMode,
}: SubtitleSelectorProps) {
  const [expanded, setExpanded] = useState(false);
  const [search, setSearch] = useState('');

  const filteredTracks = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return tracks;
    return tracks.filter(
      (t) => t.name.toLowerCase().includes(q) || t.code.toLowerCase().includes(q)
    );
  }, [tracks, search]);

  const selectedNames = useMemo(() => {
    const byCode = new Map(tracks.map((t) => [t.code, t.name]));
    return selectedLangs.map((code) => byCode.get(code) || code.toUpperCase());
  }, [tracks, selectedLangs]);

  const handleToggleMaster = (next: boolean) => {
    onToggleEnabled(next);
    if (next) {
      setExpanded(true);
      if (selectedLangs.length === 0 && tracks[0]) {
        onChangeLangs([tracks[0].code]);
      }
    }
  };

  const toggleLang = (code: string) => {
    if (selectedLangs.includes(code)) {
      onChangeLangs(selectedLangs.filter((c) => c !== code));
    } else if (selectedLangs.length < MAX_LANGS) {
      onChangeLangs([...selectedLangs, code]);
    }
  };

  const effectiveMode: SubtitleDeliveryMode =
    !allowEmbed && mode === 'embed' ? 'with-media' : mode;

  const summaryText =
    enabled && selectedLangs.length > 0
      ? `${
          selectedNames.length <= 3
            ? selectedNames.join(', ')
            : `${selectedNames.slice(0, 2).join(', ')} +${selectedNames.length - 2} more`
        } · ${format.toUpperCase()}${
          effectiveMode === 'subtitles-only'
            ? ' only'
            : effectiveMode === 'embed'
              ? ' embedded'
              : ' sidecar'
        }`
      : 'Off';

  return (
    <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => handleToggleMaster(e.target.checked)}
            className="h-4 w-4 rounded border-neutral-300 dark:border-neutral-700 accent-red-600 cursor-pointer"
          />
          <Subtitles className="h-4 w-4 text-neutral-500 dark:text-neutral-400 shrink-0" />
          <span className="text-xs font-semibold text-neutral-900 dark:text-neutral-100 whitespace-nowrap">
            Subtitle Tracks
          </span>
          <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">·</span>
          <span className="text-xs text-neutral-600 dark:text-neutral-400 truncate max-w-[260px] sm:max-w-[380px]">
            {summaryText}
          </span>
        </label>

        <button
          type="button"
          onClick={() => {
            if (!enabled) {
              handleToggleMaster(true);
            } else {
              setExpanded((prev) => !prev);
            }
          }}
          className="inline-flex items-center gap-1 text-xs font-medium text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 transition-colors whitespace-nowrap shrink-0"
        >
          {enabled && expanded ? (
            <>
              Hide options
              <ChevronUp className="h-3.5 w-3.5" />
            </>
          ) : (
            <>
              Configure languages
              <ChevronDown className="h-3.5 w-3.5" />
            </>
          )}
        </button>
      </div>

      {/* Expandable Controls */}
      {enabled && expanded && (
        <div className="border-t border-neutral-200 dark:border-neutral-800 px-4 py-4 space-y-4">
          {/* Format & Delivery Row */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                Format
              </span>
              <div
                role="group"
                aria-label="Subtitle format"
                className="inline-flex items-center gap-1 rounded-lg bg-neutral-100 dark:bg-neutral-900 p-1 border border-neutral-200/80 dark:border-neutral-800"
              >
                {(['srt', 'vtt'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    aria-pressed={format === fmt}
                    onClick={() => onChangeFormat(fmt)}
                    className={`rounded-md px-3 py-1 font-mono text-xs font-medium uppercase transition-colors whitespace-nowrap shrink-0 ${
                      format === fmt
                        ? 'bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white shadow-xs'
                        : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                    }`}
                  >
                    .{fmt}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                Delivery
              </span>
              <div
                role="group"
                aria-label="Subtitle delivery mode"
                className="inline-flex items-center gap-1 rounded-lg bg-neutral-100 dark:bg-neutral-900 p-1 border border-neutral-200/80 dark:border-neutral-800"
              >
                <button
                  type="button"
                  aria-pressed={effectiveMode === 'with-media'}
                  onClick={() => onChangeMode('with-media')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    effectiveMode === 'with-media'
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
                    Embed in video
                  </button>
                )}
                <button
                  type="button"
                  aria-pressed={effectiveMode === 'subtitles-only'}
                  onClick={() => onChangeMode('subtitles-only')}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    effectiveMode === 'subtitles-only'
                      ? 'bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white shadow-xs'
                      : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                  }`}
                >
                  Subtitles only
                </button>
              </div>
            </div>
          </div>

          {/* Search & Language Selection Header */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative flex-1 min-w-[180px] max-w-xs">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter languages (e.g. English, es, ja)..."
                className="h-8 w-full rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 pl-8 pr-2.5 text-xs text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:border-red-600 focus:bg-white dark:focus:bg-neutral-950 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-3 text-xs text-neutral-500 dark:text-neutral-400">
              <span className="font-mono tabular-nums">
                {selectedLangs.length}/{MAX_LANGS} selected
              </span>
              {selectedLangs.length > 0 && (
                <button
                  type="button"
                  onClick={() => onChangeLangs([])}
                  className="font-medium text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 transition-colors"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Multi-Language Checklist Grid */}
          <div className="grid max-h-44 grid-cols-2 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-3">
            {filteredTracks.length === 0 ? (
              <p className="col-span-full py-4 text-center text-xs text-neutral-500 dark:text-neutral-400">
                No languages match "{search}".
              </p>
            ) : (
              filteredTracks.map((track) => {
                const checked = selectedLangs.includes(track.code);
                const disabled = !checked && selectedLangs.length >= MAX_LANGS;
                return (
                  <label
                    key={track.code}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs transition-colors ${
                      checked
                        ? 'border-red-600/50 bg-red-50/50 dark:bg-red-950/20 text-neutral-900 dark:text-neutral-100'
                        : 'border-neutral-200/80 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/40 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100/70 dark:hover:bg-neutral-900'
                    } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={disabled}
                        onChange={() => toggleLang(track.code)}
                        className="h-3.5 w-3.5 shrink-0 rounded border-neutral-300 dark:border-neutral-700 accent-red-600"
                      />
                      <span className="truncate font-medium">{track.name}</span>
                    </span>
                    <span className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400 shrink-0">
                      {track.code}
                      {track.autoGenerated ? ' · auto' : ''}
                    </span>
                  </label>
                );
              })
            )}
          </div>

          {estimated && (
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
              Showing standard YouTube caption languages. Available manual or auto-generated tracks matching your
              selection will be converted to <span className="font-mono uppercase">.{format}</span>.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
