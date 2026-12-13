import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ClipboardPaste,
  Download,
  Gauge,
  KeyRound,
  Loader2,
  Moon,
  Sun,
  X,
} from 'lucide-react';
import type {
  DownloadJob,
  HistoryItem,
  InspectResult,
  MediaType,
  PlaylistEntry,
  ServerCapabilities,
  SubtitleSelection,
} from './types/media';
import { formatBandwidthLimit } from './utils/formatters';
import { VideoWorkbench } from './components/VideoWorkbench';
import { PlaylistWorkbench } from './components/PlaylistWorkbench';
import { DownloadQueue } from './components/DownloadQueue';
import { HistoryView } from './components/HistoryView';
import { CookiesModal } from './components/CookiesModal';
import { FormatsReference } from './components/FormatsReference';

type ActiveSection = 'downloader' | 'queue' | 'history' | 'formats';

const HISTORY_STORAGE_KEY = 'framepull_history_v1';
const THEME_STORAGE_KEY = 'framepull_theme_v1';
const RATE_LIMIT_STORAGE_KEY = 'framepull_rate_limit_v1';

const SAMPLE_VIDEO_URL = 'https://www.youtube.com/watch?v=aqz-KE-bpKQ';
const SAMPLE_PLAYLIST_URL = 'https://www.youtube.com/playlist?list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf';

function loadInitialRateLimit(): number | null {
  try {
    const raw = localStorage.getItem(RATE_LIMIT_STORAGE_KEY);
    if (!raw) return null;
    const n = Number(raw);
    if (Number.isFinite(n) && n >= 64 && n <= 204800) return Math.round(n);
  } catch {
    // ignore
  }
  return null;
}

function loadInitialHistory(): HistoryItem[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 60) : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [section, setSection] = useState<ActiveSection>('downloader');
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
    } catch {
      // ignore
    }
    return false;
  });

  const [urlInput, setUrlInput] = useState('');
  const [inspecting, setInspecting] = useState(false);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [inspectResult, setInspectResult] = useState<InspectResult | null>(null);

  const [jobs, setJobs] = useState<DownloadJob[]>([]);
  const [autoSave, setAutoSave] = useState(true);
  const [rateLimitKbps, setRateLimitKbps] = useState<number | null>(loadInitialRateLimit);
  const [history, setHistory] = useState<HistoryItem[]>(loadInitialHistory);
  const [capabilities, setCapabilities] = useState<ServerCapabilities | null>(null);
  const [cookiesModalOpen, setCookiesModalOpen] = useState(false);
  const [toast, setToast] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);

  const urlInputRef = useRef<HTMLInputElement | null>(null);
  const autoSavedIdsRef = useRef<Set<string>>(new Set());
  const loggedHistoryIdsRef = useRef<Set<string>>(new Set());
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((text: string, kind: 'info' | 'error' = 'info') => {
    setToast({ text, kind });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4000);
  }, []);

  // Persist bandwidth limit
  useEffect(() => {
    try {
      if (rateLimitKbps === null) {
        localStorage.removeItem(RATE_LIMIT_STORAGE_KEY);
      } else {
        localStorage.setItem(RATE_LIMIT_STORAGE_KEY, String(rateLimitKbps));
      }
    } catch {
      // ignore
    }
  }, [rateLimitKbps]);

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem(THEME_STORAGE_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [darkMode]);

  // Persist history
  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history.slice(0, 60)));
    } catch {
      // ignore
    }
  }, [history]);

  const fetchCapabilities = useCallback(async () => {
    try {
      const res = await fetch('/api/capabilities');
      if (res.ok) {
        const data = (await res.json()) as ServerCapabilities;
        setCapabilities(data);
      }
    } catch {
      // ignore
    }
  }, []);

  const fetchJobs = useCallback(async () => {
    try {
      const res = await fetch('/api/jobs');
      if (!res.ok) return;
      const data = (await res.json()) as { jobs: DownloadJob[] };
      setJobs(data.jobs || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    fetchCapabilities();
    fetchJobs();
  }, [fetchCapabilities, fetchJobs]);

  const triggerFileSave = useCallback((job: DownloadJob) => {
    const link = document.createElement('a');
    link.href = `/api/jobs/${encodeURIComponent(job.id)}/file`;
    link.download = job.fileName || 'download';
    document.body.appendChild(link);
    link.click();
    link.remove();
  }, []);

  // Poll jobs while any job is active
  const hasActiveJobs = jobs.some(
    (j) =>
      j.status === 'queued' ||
      j.status === 'downloading' ||
      j.status === 'merging' ||
      j.status === 'packaging'
  );

  useEffect(() => {
    if (!hasActiveJobs) return;
    const interval = window.setInterval(() => {
      fetchJobs();
    }, 1000);
    return () => window.clearInterval(interval);
  }, [hasActiveJobs, fetchJobs]);

  // Handle newly ready jobs (auto-save + history log)
  useEffect(() => {
    for (const job of jobs) {
      if (job.status === 'ready') {
        if (!loggedHistoryIdsRef.current.has(job.id)) {
          loggedHistoryIdsRef.current.add(job.id);
          const sourceUrl = job.videoId
            ? `https://www.youtube.com/watch?v=${job.videoId}`
            : inspectResult?.url || 'https://www.youtube.com';
          setHistory((prev) => [
            {
              id: job.id,
              title: job.title,
              url: sourceUrl,
              thumbnail: job.thumbnail,
              resolution: job.resolution,
              mediaType: job.mediaType,
              container: job.container,
              fileSize: job.fileSize,
              kind: job.kind,
              timestamp: Date.now(),
            },
            ...prev.filter((h) => h.id !== job.id),
          ].slice(0, 60));
        }

        if (autoSave && !autoSavedIdsRef.current.has(job.id)) {
          autoSavedIdsRef.current.add(job.id);
          triggerFileSave(job);
        }
      }
    }
  }, [jobs, autoSave, triggerFileSave, inspectResult]);

  const inspectUrl = useCallback(
    async (targetUrl: string, mode: 'auto' | 'video' | 'playlist' = 'auto') => {
      const cleaned = targetUrl.trim();
      if (!cleaned) {
        setInspectError('Paste a YouTube video or playlist URL to inspect.');
        urlInputRef.current?.focus();
        return;
      }

      setSection('downloader');
      setUrlInput(cleaned);
      setInspecting(true);
      setInspectError(null);

      try {
        const res = await fetch('/api/inspect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: cleaned, mode }),
        });
        const data = (await res.json()) as InspectResult & { error?: string };
        if (!res.ok) {
          setInspectResult(null);
          setInspectError(data.error || 'Could not inspect that YouTube URL.');
          return;
        }
        setInspectResult(data);
      } catch {
        setInspectError('Unable to reach the FramePull server. Please try again.');
      } finally {
        setInspecting(false);
      }
    },
    []
  );

  const handlePasteFromClipboard = async () => {
    setSection('downloader');
    try {
      const text = await navigator.clipboard.readText();
      if (text && text.trim()) {
        setUrlInput(text.trim());
        inspectUrl(text.trim(), 'auto');
        return;
      }
    } catch {
      // Clipboard permission may be restricted inside iframes; focus input cleanly
    }
    urlInputRef.current?.focus();
    urlInputRef.current?.select();
    showToast('Press Ctrl+V (or Cmd+V) in the URL bar to paste a YouTube link.');
  };

  const handleStartSingleDownload = async (params: {
    videoId: string;
    title: string;
    thumbnail: string;
    resolution: string;
    mediaType: MediaType;
    container: string;
    formatId?: string | null;
    subtitles?: SubtitleSelection | null;
  }) => {
    try {
      const res = await fetch('/api/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...params, rateLimitKbps }),
      });
      const data = (await res.json()) as DownloadJob & { error?: string };
      if (!res.ok) {
        showToast(data.error || 'Could not start download.', 'error');
        return;
      }
      setJobs((prev) => [data, ...prev.filter((j) => j.id !== data.id)]);
      showToast(`Added "${params.title}" to the download queue.`);
    } catch {
      showToast('Network error starting download.', 'error');
    }
  };

  const handleStartBatchQueue = async (
    entries: PlaylistEntry[],
    opts: {
      resolution: string;
      mediaType: MediaType;
      container: string;
      subtitles?: SubtitleSelection | null;
    }
  ) => {
    const batch = entries.slice(0, 4);
    let started = 0;
    for (const entry of batch) {
      try {
        const res = await fetch('/api/jobs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            videoId: entry.id,
            title: entry.title,
            thumbnail: entry.fallbackThumbnail || entry.thumbnail,
            resolution: opts.resolution,
            mediaType: opts.mediaType,
            container: opts.container,
            subtitles: opts.subtitles ?? null,
            rateLimitKbps,
          }),
        });
        if (res.ok) {
          const job = (await res.json()) as DownloadJob;
          setJobs((prev) => [job, ...prev.filter((j) => j.id !== job.id)]);
          started++;
        }
      } catch {
        // continue
      }
    }

    if (started > 0) {
      setSection('queue');
      if (entries.length > 4) {
        showToast(`Queued the first ${started} videos (concurrent limit is 4). Use Download as ZIP for up to 25.`);
      } else {
        showToast(`Queued ${started} video${started === 1 ? '' : 's'} for download.`);
      }
    } else {
      showToast('Download queue is currently full. Wait for active jobs to finish.', 'error');
    }
  };

  const handleStartPlaylistZip = async (params: {
    playlistTitle: string;
    items: Array<{ videoId: string; title: string }>;
    resolution: string;
    mediaType: 'video' | 'audio';
    container: string;
    subtitles?: SubtitleSelection | null;
  }) => {
    try {
      const res = await fetch('/api/playlist-zip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...params, rateLimitKbps }),
      });
      const data = (await res.json()) as DownloadJob & { error?: string };
      if (!res.ok) {
        showToast(data.error || 'Could not start playlist ZIP job.', 'error');
        return;
      }
      setJobs((prev) => [data, ...prev.filter((j) => j.id !== data.id)]);
      setSection('queue');
      showToast(`Started ZIP archive for ${params.items.length} videos.`);
    } catch {
      showToast('Network error starting playlist ZIP.', 'error');
    }
  };

  const handleCancelJob = async (jobId: string) => {
    setJobs((prev) => prev.filter((j) => j.id !== jobId));
    try {
      await fetch(`/api/jobs/${encodeURIComponent(jobId)}`, { method: 'DELETE' });
    } catch {
      // ignore
    }
  };

  const activeJobsCount = jobs.filter(
    (j) =>
      j.status === 'queued' ||
      j.status === 'downloading' ||
      j.status === 'merging' ||
      j.status === 'packaging'
  ).length;
  const readyJobs = jobs.filter((j) => j.status === 'ready');
  const latestJob = jobs[0] || null;

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFB] text-[#111827] dark:bg-[#0B0F17] dark:text-[#F3F4F6]">
      {/* Strictly 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-neutral-200 dark:border-neutral-800 bg-[#FAFAFB]/95 dark:bg-[#0B0F17]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Single-element Brand Wordmark */}
          <button
            type="button"
            onClick={() => setSection('downloader')}
            className="font-display text-xl font-bold tracking-tight text-neutral-900 dark:text-white whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-red-600"
          >
            FramePull
          </button>

          {/* Zone 2: 4 Clean Single-Line Text Navigation Links */}
          <nav
            aria-label="Primary navigation"
            className="flex items-center gap-5 sm:gap-7 text-sm font-medium overflow-x-auto"
          >
            {(
              [
                { id: 'downloader', label: 'Downloader' },
                { id: 'queue', label: activeJobsCount > 0 ? `Queue (${activeJobsCount})` : 'Queue' },
                { id: 'history', label: 'History' },
                { id: 'formats', label: 'Formats' },
              ] as const
            ).map((item) => {
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`relative py-1 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-red-600 ${
                    active
                      ? 'text-neutral-900 dark:text-white underline decoration-red-600 decoration-2 underline-offset-[10px]'
                      : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Action Button */}
          <div className="hidden sm:flex items-center shrink-0">
            <button
              type="button"
              onClick={handlePasteFromClipboard}
              className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-900 dark:bg-white px-4 py-2 text-xs font-semibold text-white dark:text-neutral-950 hover:bg-neutral-800 dark:hover:bg-neutral-200 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
            >
              <ClipboardPaste className="h-3.5 w-3.5" />
              Paste URL
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
        {/* Workspace Utility Row (below header, keeps Top Bar clean) */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-neutral-500 dark:text-neutral-400">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span>Supports up to 4K 2160p60</span>
            <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">·</span>
            <span>Full playlists &amp; ZIP bundles</span>
            {capabilities?.ffmpeg && (
              <>
                <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">·</span>
                <span>FFmpeg muxing ready</span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => setSection('queue')}
              className="inline-flex items-center gap-1.5 font-medium text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 transition-colors whitespace-nowrap"
            >
              <Gauge className="h-3.5 w-3.5" />
              <span>
                Speed limit:{' '}
                <span className="font-mono tabular-nums text-neutral-900 dark:text-neutral-200">
                  {formatBandwidthLimit(rateLimitKbps)}
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => setCookiesModalOpen(true)}
              className="inline-flex items-center gap-1.5 font-medium text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 transition-colors whitespace-nowrap"
            >
              <KeyRound className="h-3.5 w-3.5" />
              {capabilities?.cookiesConfigured ? 'Cookies active' : 'Cookies settings'}
            </button>

            <button
              type="button"
              onClick={() => setDarkMode((prev) => !prev)}
              aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex items-center gap-1.5 font-medium text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 transition-colors whitespace-nowrap"
            >
              {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              {darkMode ? 'Light' : 'Dark'}
            </button>
          </div>
        </div>

        {/* Toast Feedback */}
        {toast && (
          <div
            role="status"
            className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-xs font-medium ${
              toast.kind === 'error'
                ? 'border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-300'
                : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-200'
            }`}
          >
            <div className="flex items-center gap-2">
              {toast.kind === 'error' ? (
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              )}
              <span>{toast.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss message"
              className="p-0.5 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* DOWNLOADER VIEW */}
        {section === 'downloader' && (
          <div className="space-y-8">
            {/* Hero URL Command Stage */}
            <section className="space-y-5">
              <div className="max-w-3xl space-y-2">
                <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-neutral-900 dark:text-white [text-wrap:balance]">
                  Download YouTube videos and playlists in full resolution
                </h1>
                <p className="text-sm sm:text-base text-neutral-600 dark:text-neutral-400">
                  Paste any video, Short, or playlist link to inspect streams up to 4K 60fps, extract high-bitrate
                  audio, or bundle selected playlist tracks into a ZIP archive.
                </p>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  inspectUrl(urlInput, 'auto');
                }}
                className="flex flex-col gap-3 sm:flex-row"
              >
                <div className="relative flex-1">
                  <label htmlFor="youtube-url-input" className="sr-only">
                    YouTube video or playlist URL
                  </label>
                  <input
                    id="youtube-url-input"
                    ref={urlInputRef}
                    type="url"
                    value={urlInput}
                    onChange={(e) => {
                      setUrlInput(e.target.value);
                      if (inspectError) setInspectError(null);
                    }}
                    placeholder="https://www.youtube.com/watch?v=... or playlist?list=..."
                    className="h-12 w-full rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 pl-4 pr-10 text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:border-red-600 focus:outline-none focus:ring-2 focus:ring-red-600/15 transition-colors"
                  />
                  {urlInput && (
                    <button
                      type="button"
                      onClick={() => {
                        setUrlInput('');
                        setInspectError(null);
                        urlInputRef.current?.focus();
                      }}
                      aria-label="Clear URL"
                      className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={inspecting}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-red-600 px-6 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
                >
                  {inspecting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Analyzing...
                    </>
                  ) : (
                    <>
                      Analyze URL
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              </form>

              {/* Quick Sample Triggers */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-neutral-500 dark:text-neutral-400">
                <span>Try a live example:</span>
                <button
                  type="button"
                  onClick={() => inspectUrl(SAMPLE_VIDEO_URL, 'video')}
                  className="font-medium text-neutral-700 underline decoration-neutral-300 dark:decoration-neutral-700 underline-offset-4 hover:text-red-600 dark:text-neutral-300 dark:hover:text-red-400 transition-colors whitespace-nowrap"
                >
                  Big Buck Bunny (4K 60fps Video)
                </button>
                <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">·</span>
                <button
                  type="button"
                  onClick={() => inspectUrl(SAMPLE_PLAYLIST_URL, 'playlist')}
                  className="font-medium text-neutral-700 underline decoration-neutral-300 dark:decoration-neutral-700 underline-offset-4 hover:text-red-600 dark:text-neutral-300 dark:hover:text-red-400 transition-colors whitespace-nowrap"
                >
                  MIT Select Lectures (Playlist)
                </button>
              </div>

              {inspectError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-4 text-sm text-red-800 dark:text-red-300"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                  <span>{inspectError}</span>
                </div>
              )}
            </section>

            {/* Compact Active Job Strip when on Downloader tab */}
            {latestJob && (activeJobsCount > 0 || readyJobs.length > 0) && (
              <div className="flex flex-col gap-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3 min-w-0">
                  {activeJobsCount > 0 ? (
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin text-red-600" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  )}
                  <div className="min-w-0 text-xs">
                    <span className="font-semibold text-neutral-900 dark:text-neutral-100 truncate block sm:inline">
                      {latestJob.title}
                    </span>
                    <span className="hidden sm:inline mx-2 text-neutral-300 dark:text-neutral-700">·</span>
                    <span className="text-neutral-600 dark:text-neutral-400">
                      {latestJob.phaseText}
                      {latestJob.status === 'downloading' ? ` (${latestJob.progress}%)` : ''}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {latestJob.status === 'ready' && (
                    <button
                      type="button"
                      onClick={() => triggerFileSave(latestJob)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 transition-colors whitespace-nowrap"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Save File
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSection('queue')}
                    className="rounded-lg border border-neutral-200 dark:border-neutral-700 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800 transition-colors whitespace-nowrap"
                  >
                    Open Queue ({jobs.length})
                  </button>
                </div>
              </div>
            )}

            {/* Loading Skeleton */}
            {inspecting && (
              <section className="border-t border-neutral-200 dark:border-neutral-800 pt-8">
                <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
                  <div className="lg:col-span-5 space-y-4">
                    <div className="aspect-video w-full animate-pulse rounded-xl bg-neutral-200 dark:bg-neutral-800" />
                    <div className="h-6 w-4/5 animate-pulse rounded bg-neutral-200 dark:bg-neutral-800" />
                    <div className="h-4 w-2/3 animate-pulse rounded bg-neutral-200 dark:bg-neutral-800" />
                  </div>
                  <div className="lg:col-span-7 space-y-3">
                    <div className="h-10 w-64 animate-pulse rounded-lg bg-neutral-200 dark:bg-neutral-800" />
                    <div className="h-64 w-full animate-pulse rounded-xl bg-neutral-200 dark:bg-neutral-800" />
                  </div>
                </div>
              </section>
            )}

            {/* Inspection Result */}
            {!inspecting && inspectResult?.type === 'video' && (
              <VideoWorkbench
                key={inspectResult.id}
                video={inspectResult}
                cookiesConfigured={Boolean(capabilities?.cookiesConfigured)}
                rateLimitKbps={rateLimitKbps}
                onStartDownload={handleStartSingleDownload}
                onSwitchToPlaylist={(playlistId) =>
                  inspectUrl(`https://www.youtube.com/playlist?list=${playlistId}`, 'playlist')
                }
                onOpenCookiesModal={() => setCookiesModalOpen(true)}
              />
            )}

            {!inspecting && inspectResult?.type === 'playlist' && (
              <PlaylistWorkbench
                key={inspectResult.id}
                playlist={inspectResult}
                rateLimitKbps={rateLimitKbps}
                onStartSingleDownload={handleStartSingleDownload}
                onStartBatchQueue={handleStartBatchQueue}
                onStartPlaylistZip={handleStartPlaylistZip}
                onInspectVideo={(videoId) =>
                  inspectUrl(`https://www.youtube.com/watch?v=${videoId}`, 'video')
                }
              />
            )}

            {/* Empty State Guidance */}
            {!inspecting && !inspectResult && (
              <section className="border-t border-neutral-200 dark:border-neutral-800 pt-8">
                <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
                  <div className="space-y-1.5">
                    <h2 className="font-display text-base font-bold text-neutral-900 dark:text-neutral-100">
                      01. High-Resolution Adaptive Muxing
                    </h2>
                    <p className="text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
                      Pulls separate 1080p, 1440p QHD, and 2160p 4K video tracks alongside the highest-bitrate audio
                      stream and merges them cleanly with FFmpeg.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <h2 className="font-display text-base font-bold text-neutral-900 dark:text-neutral-100">
                      02. Full Playlist Range &amp; ZIP Export
                    </h2>
                    <p className="text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
                      Filter large playlists by keyword, pick exact index ranges, choose a unified quality target, and
                      queue items individually or export a single ZIP archive.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <h2 className="font-display text-base font-bold text-neutral-900 dark:text-neutral-100">
                      03. Lossless Containers &amp; Audio
                    </h2>
                    <p className="text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
                      Output MP4, MKV, or WEBM video files, or extract clean MP3 320 kbps, M4A, and Opus audio tracks
                      for podcasts, lectures, and music playlists.
                    </p>
                  </div>
                </div>
              </section>
            )}
          </div>
        )}

        {/* QUEUE VIEW */}
        {section === 'queue' && (
          <DownloadQueue
            jobs={jobs}
            autoSave={autoSave}
            rateLimitKbps={rateLimitKbps}
            onChangeRateLimit={(nextKbps) => {
              setRateLimitKbps(nextKbps);
              showToast(
                nextKbps === null
                  ? 'Download speed limit set to Unlimited.'
                  : `Download speed limit set to ${formatBandwidthLimit(nextKbps)}.`
              );
            }}
            onToggleAutoSave={setAutoSave}
            onCancelJob={handleCancelJob}
            onSaveFile={triggerFileSave}
            onOpenCookiesModal={() => setCookiesModalOpen(true)}
            onGoToDownloader={() => setSection('downloader')}
          />
        )}

        {/* HISTORY VIEW */}
        {section === 'history' && (
          <HistoryView
            items={history}
            onReinspect={(url) => inspectUrl(url, 'auto')}
            onClearHistory={() => {
              setHistory([]);
              showToast('Download history cleared.');
            }}
            onGoToDownloader={() => setSection('downloader')}
          />
        )}

        {/* FORMATS REFERENCE VIEW */}
        {section === 'formats' && <FormatsReference />}
      </main>

      {/* Quiet Minimal Footer */}
      <footer className="border-t border-neutral-200 dark:border-neutral-800 py-5">
        <div className="mx-auto flex max-w-[1280px] flex-col gap-2 px-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8 text-xs text-neutral-500 dark:text-neutral-400">
          <span>FramePull — Personal YouTube video &amp; playlist downloader</span>
          <span>Download content only where you have permission or applicable rights.</span>
        </div>
      </footer>

      <CookiesModal
        open={cookiesModalOpen}
        capabilities={capabilities}
        onClose={() => setCookiesModalOpen(false)}
        onUpdated={async () => {
          await fetchCapabilities();
          if (inspectResult?.url) {
            inspectUrl(inspectResult.url, inspectResult.type);
          }
        }}
      />
    </div>
  );
}
