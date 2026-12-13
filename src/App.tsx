import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardPaste,
  Clock,
  Download,
  Gauge,
  HardDrive,
  Keyboard,
  KeyRound,
  ListPlus,
  Loader2,
  Moon,
  Play,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react';
import type {
  AudioTrimSelection,
  BandwidthSample,
  DownloadJob,
  ExportPreset,
  HistoryItem,
  InspectResult,
  MediaType,
  PlaylistEntry,
  ServerCapabilities,
  SubtitleSelection,
  ThumbnailSelection,
} from './types/media';
import { formatBandwidthLimit, formatDiskBytes, parseSpeedToBytesPerSec } from './utils/formatters';
import {
  DEFAULT_EXPORT_PRESETS,
  loadInitialPresets,
  savePresetsToStorage,
} from './utils/presets';
import {
  formatHourLabel,
  formatScheduledDateTime,
  loadPreferredOffPeakHour,
  savePreferredOffPeakHour,
} from './utils/scheduler';
import { VideoWorkbench } from './components/VideoWorkbench';
import { PlaylistWorkbench } from './components/PlaylistWorkbench';
import { DownloadQueue } from './components/DownloadQueue';
import { HistoryView } from './components/HistoryView';
import { CookiesModal } from './components/CookiesModal';
import { BulkImportModal } from './components/BulkImportModal';
import { PresetManagerModal } from './components/PresetManagerModal';
import { KeyboardShortcutsModal } from './components/KeyboardShortcutsModal';
import { FormatsReference } from './components/FormatsReference';
import { SpatialDeckStage } from './components/SpatialDeckStage';
import { TiltCard3D } from './components/TiltCard3D';

type ActiveSection = 'downloader' | 'queue' | 'history' | 'formats';

const HISTORY_STORAGE_KEY = 'framepull_history_v1';
const THEME_STORAGE_KEY = 'framepull_theme_v1';
const RATE_LIMIT_STORAGE_KEY = 'framepull_rate_limit_v1';
const AUTOSAVE_STORAGE_KEY = 'framepull_autosave_v1';
const BLOB_DOWNLOAD_MAX_BYTES = 250 * 1024 * 1024; // 250 MB safe in-memory Blob verification cap

const SAMPLE_VIDEO_URL = 'https://www.youtube.com/watch?v=aqz-KE-bpKQ';
const SAMPLE_PLAYLIST_URL = 'https://www.youtube.com/playlist?list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf';

function loadInitialAutoSave(): boolean {
  try {
    const raw = localStorage.getItem(AUTOSAVE_STORAGE_KEY);
    if (raw === 'false') return false;
    if (raw === 'true') return true;
  } catch {
    // ignore
  }
  return true;
}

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
  const [speedHistory, setSpeedHistory] = useState<BandwidthSample[]>([]);
  const [autoSave, setAutoSave] = useState<boolean>(loadInitialAutoSave);
  const [savingJobIds, setSavingJobIds] = useState<Set<string>>(() => new Set());
  const [savedJobIds, setSavedJobIds] = useState<Set<string>>(() => new Set());
  const [rateLimitKbps, setRateLimitKbps] = useState<number | null>(loadInitialRateLimit);
  const [preferredOffPeakHour, setPreferredOffPeakHour] = useState<number>(loadPreferredOffPeakHour);
  const [presets, setPresets] = useState<ExportPreset[]>(loadInitialPresets);
  const [history, setHistory] = useState<HistoryItem[]>(loadInitialHistory);
  const [capabilities, setCapabilities] = useState<ServerCapabilities | null>(null);
  const [cookiesModalOpen, setCookiesModalOpen] = useState(false);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [presetManagerOpen, setPresetManagerOpen] = useState(false);
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);
  const [presetDraft, setPresetDraft] = useState<Omit<ExportPreset, 'id'> | null>(null);
  const [toast, setToast] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);

  const urlInputRef = useRef<HTMLInputElement | null>(null);
  const autoSavedIdsRef = useRef<Set<string>>(new Set());
  const savingIdsRef = useRef<Set<string>>(new Set());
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

  // Persist preferred off-peak start hour
  useEffect(() => {
    savePreferredOffPeakHour(preferredOffPeakHour);
  }, [preferredOffPeakHour]);

  // Persist auto-save preference
  useEffect(() => {
    try {
      localStorage.setItem(AUTOSAVE_STORAGE_KEY, autoSave ? 'true' : 'false');
    } catch {
      // ignore
    }
  }, [autoSave]);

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

  // Persist custom export presets
  useEffect(() => {
    savePresetsToStorage(presets);
  }, [presets]);

  const openPresetManager = useCallback((draft?: Omit<ExportPreset, 'id'>) => {
    setPresetDraft(draft ?? null);
    setPresetManagerOpen(true);
  }, []);

  const handleSavePreset = useCallback(
    (saved: ExportPreset) => {
      setPresets((prev) => {
        const exists = prev.some((p) => p.id === saved.id);
        return exists ? prev.map((p) => (p.id === saved.id ? saved : p)) : [...prev, saved];
      });
      showToast(`Saved export preset "${saved.name}".`);
    },
    [showToast]
  );

  const handleDeletePreset = useCallback(
    (id: string) => {
      setPresets((prev) => {
        if (prev.length <= 1) return prev;
        return prev.filter((p) => p.id !== id);
      });
      showToast('Removed export preset.');
    },
    [showToast]
  );

  const handleRestoreDefaultPresets = useCallback(() => {
    setPresets(DEFAULT_EXPORT_PRESETS);
    showToast('Restored default export presets.');
  }, [showToast]);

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

  const triggerFileSave = useCallback(
    async (job: DownloadJob, opts?: { isAuto?: boolean }) => {
      if (savingIdsRef.current.has(job.id)) return;
      savingIdsRef.current.add(job.id);
      setSavingJobIds((prev) => {
        const next = new Set(prev);
        next.add(job.id);
        return next;
      });

      const fileUrl = `/api/jobs/${encodeURIComponent(job.id)}/file`;
      const fileName = job.fileName || 'download';

      const clickDownloadLink = (href: string) => {
        const link = document.createElement('a');
        link.href = href;
        link.download = fileName;
        link.rel = 'noopener';
        document.body.appendChild(link);
        link.click();
        link.remove();
      };

      try {
        const useBlobVerification = !job.fileSize || job.fileSize <= BLOB_DOWNLOAD_MAX_BYTES;
        if (useBlobVerification) {
          const res = await fetch(fileUrl, {
            credentials: 'same-origin',
            cache: 'no-store',
          });
          const contentType = (res.headers.get('content-type') || '').toLowerCase();
          if (!res.ok || contentType.includes('text/html') || contentType.includes('application/json')) {
            throw new Error('Unexpected response while fetching media file.');
          }
          const blob = await res.blob();
          const expectedSize = typeof job.fileSize === 'number' && job.fileSize > 0 ? job.fileSize : null;
          if (blob.size === 0 || (expectedSize !== null && blob.size < Math.floor(expectedSize * 0.95))) {
            throw new Error('Downloaded file was incomplete.');
          }
          const objectUrl = URL.createObjectURL(blob);
          clickDownloadLink(objectUrl);
          window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
        } else {
          // For very large (>250 MB) 4K / ZIP files, verify headers via HEAD before streaming directly
          const headRes = await fetch(fileUrl, {
            method: 'HEAD',
            credentials: 'same-origin',
            cache: 'no-store',
          });
          const contentType = (headRes.headers.get('content-type') || '').toLowerCase();
          const contentLen = Number(headRes.headers.get('content-length') || '0');
          if (
            !headRes.ok ||
            contentType.includes('text/html') ||
            contentType.includes('application/json') ||
            contentLen <= 0
          ) {
            throw new Error('File stream verification failed.');
          }
          clickDownloadLink(fileUrl);
        }

        setSavedJobIds((prev) => {
          const next = new Set(prev);
          next.add(job.id);
          return next;
        });
      } catch {
        if (opts?.isAuto) {
          showToast(`"${job.title}" is ready — click Save File to download it to your device.`);
        } else {
          showToast('Could not download the file right now. Please click Save File again.', 'error');
        }
      } finally {
        savingIdsRef.current.delete(job.id);
        setSavingJobIds((prev) => {
          if (!prev.has(job.id)) return prev;
          const next = new Set(prev);
          next.delete(job.id);
          return next;
        });
      }
    },
    [showToast]
  );

  // Poll jobs while any job is active or scheduled
  const hasActiveJobs = jobs.some(
    (j) =>
      j.status === 'queued' ||
      j.status === 'downloading' ||
      j.status === 'merging' ||
      j.status === 'packaging'
  );
  const scheduledJobs = jobs.filter((j) => j.status === 'scheduled');
  const hasScheduledJobs = scheduledJobs.length > 0;
  const earliestScheduledFor = scheduledJobs.reduce<number | null>((min, job) => {
    if (typeof job.scheduledFor !== 'number') return min;
    return min === null || job.scheduledFor < min ? job.scheduledFor : min;
  }, null);

  const jobsRef = useRef<DownloadJob[]>([]);
  jobsRef.current = jobs;
  const rateLimitRef = useRef<number | null>(rateLimitKbps);
  rateLimitRef.current = rateLimitKbps;

  const appendBandwidthSample = useCallback((currentJobs: DownloadJob[]) => {
    let totalBytesPerSec = 0;
    let activeDownloads = 0;
    for (const job of currentJobs) {
      if (job.status === 'downloading') {
        activeDownloads++;
        const bps =
          typeof job.speedBytesPerSec === 'number' && Number.isFinite(job.speedBytesPerSec)
            ? job.speedBytesPerSec
            : parseSpeedToBytesPerSec(job.speed) ?? 0;
        totalBytesPerSec += Math.max(0, bps);
      }
    }
    const now = Date.now();
    const d = new Date(now);
    const label = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(
      d.getSeconds()
    ).padStart(2, '0')}`;
    const currentLimit = rateLimitRef.current;
    const sample: BandwidthSample = {
      timestamp: now,
      label,
      bytesPerSec: totalBytesPerSec,
      mbps: Number((totalBytesPerSec / (1024 * 1024)).toFixed(3)),
      activeDownloads,
      capMbps: currentLimit !== null ? Number((currentLimit / 1024).toFixed(3)) : null,
    };
    setSpeedHistory((prev) => [...prev.slice(-119), sample]);
  }, []);

  useEffect(() => {
    if (!hasActiveJobs) return;
    const interval = window.setInterval(() => {
      fetchJobs();
    }, 1000);
    return () => window.clearInterval(interval);
  }, [hasActiveJobs, fetchJobs]);

  // Light polling + exact wakeup sync while scheduled downloads are waiting for off-peak launch
  useEffect(() => {
    if (hasActiveJobs || !hasScheduledJobs) return;
    const interval = window.setInterval(() => {
      fetchJobs();
    }, 5000);
    let wakeupTimer: number | null = null;
    if (earliestScheduledFor !== null) {
      const delayMs = Math.max(800, earliestScheduledFor - Date.now() + 1200);
      if (delayMs <= 2_147_483_647) {
        wakeupTimer = window.setTimeout(() => {
          fetchJobs();
        }, delayMs);
      }
    }
    return () => {
      window.clearInterval(interval);
      if (wakeupTimer !== null) window.clearTimeout(wakeupTimer);
    };
  }, [hasActiveJobs, hasScheduledJobs, earliestScheduledFor, fetchJobs]);

  // Continuously sample real-time bandwidth every 1s when jobs are active or Queue view is open
  useEffect(() => {
    if (!hasActiveJobs && section !== 'queue') return;
    appendBandwidthSample(jobsRef.current);
    const interval = window.setInterval(() => {
      appendBandwidthSample(jobsRef.current);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [hasActiveJobs, section, appendBandwidthSample]);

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
          void triggerFileSave(job, { isAuto: true });
          fetchCapabilities();
        }
      }
    }
  }, [jobs, autoSave, triggerFileSave, inspectResult, fetchCapabilities]);

  // Refresh free disk space whenever opening Queue or Settings modal
  useEffect(() => {
    if (section === 'queue' || cookiesModalOpen) {
      fetchCapabilities();
    }
  }, [section, cookiesModalOpen, fetchCapabilities]);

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

  const handlePasteFromClipboard = useCallback(async () => {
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
    window.requestAnimationFrame(() => {
      urlInputRef.current?.focus();
      urlInputRef.current?.select();
    });
    showToast('Press Ctrl+V (or Cmd+V) in the URL bar to paste a YouTube link.');
  }, [inspectUrl, showToast]);

  const focusUrlBar = useCallback(() => {
    setSection('downloader');
    window.requestAnimationFrame(() => {
      urlInputRef.current?.focus();
      urlInputRef.current?.select();
    });
  }, []);

  // Global keyboard shortcuts for quick navigation and URL pasting
  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
      return target.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const otherModalOpen = cookiesModalOpen || bulkModalOpen || presetManagerOpen;
      const hasModifier = e.metaKey || e.ctrlKey;

      // Cmd/Ctrl + K -> focus URL bar (works anywhere when no other modal blocks it)
      if (hasModifier && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        if (otherModalOpen) return;
        e.preventDefault();
        setShortcutsModalOpen(false);
        focusUrlBar();
        return;
      }

      // Cmd/Ctrl + Shift + V -> paste clipboard URL & analyze immediately
      if (hasModifier && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'v') {
        if (otherModalOpen || isTypingTarget(e.target)) return;
        e.preventDefault();
        setShortcutsModalOpen(false);
        handlePasteFromClipboard();
        return;
      }

      if (hasModifier || e.altKey || isTypingTarget(e.target)) return;

      // '?' toggles shortcuts helper (even if currently open)
      if (e.key === '?') {
        if (otherModalOpen) return;
        e.preventDefault();
        setShortcutsModalOpen((prev) => !prev);
        return;
      }

      if (otherModalOpen || shortcutsModalOpen) return;

      const lower = e.key.toLowerCase();
      if (e.key === '/') {
        e.preventDefault();
        focusUrlBar();
      } else if (lower === 'v') {
        e.preventDefault();
        handlePasteFromClipboard();
      } else if (lower === 'b') {
        e.preventDefault();
        setBulkModalOpen(true);
      } else if (e.key === '1') {
        e.preventDefault();
        setSection('downloader');
      } else if (e.key === '2') {
        e.preventDefault();
        setSection('queue');
      } else if (e.key === '3') {
        e.preventDefault();
        setSection('history');
      } else if (e.key === '4') {
        e.preventDefault();
        setSection('formats');
      } else if (lower === 'p') {
        e.preventDefault();
        openPresetManager();
      } else if (e.key === ',') {
        e.preventDefault();
        setCookiesModalOpen(true);
      } else if (lower === 'd') {
        e.preventDefault();
        setDarkMode((prev) => !prev);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    cookiesModalOpen,
    bulkModalOpen,
    presetManagerOpen,
    shortcutsModalOpen,
    focusUrlBar,
    handlePasteFromClipboard,
    openPresetManager,
  ]);

  const handleStartSingleDownload = async (params: {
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
  }) => {
    try {
      const res = await fetch('/api/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...params, rateLimitKbps, scheduledFor: params.scheduledFor ?? null }),
      });
      const data = (await res.json()) as DownloadJob & { error?: string };
      if (!res.ok) {
        showToast(data.error || 'Could not start download.', 'error');
        return;
      }
      setJobs((prev) => [data, ...prev.filter((j) => j.id !== data.id)]);
      if (data.status === 'scheduled' && typeof data.scheduledFor === 'number') {
        setSection('queue');
        showToast(`Scheduled "${params.title}" for ${formatScheduledDateTime(data.scheduledFor)}.`);
      } else {
        showToast(`Added "${params.title}" to the download queue.`);
      }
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
      audioBitrateKbps?: number | null;
      subtitles?: SubtitleSelection | null;
      thumbnailOption?: ThumbnailSelection | null;
      scheduledFor?: number | null;
    }
  ) => {
    const batch = entries.slice(0, 200);
    if (batch.length === 0) return;

    try {
      const res = await fetch('/api/jobs/playlist-batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: batch.map((entry) => ({
            videoId: entry.id,
            title: entry.title,
          })),
          resolution: opts.resolution,
          mediaType: opts.mediaType,
          container: opts.container,
          audioBitrateKbps: opts.audioBitrateKbps ?? null,
          subtitles: opts.subtitles ?? null,
          thumbnailOption: opts.thumbnailOption ?? null,
          scheduledFor: opts.scheduledFor ?? null,
          rateLimitKbps,
        }),
      });
      const data = (await res.json()) as {
        jobs?: DownloadJob[];
        queuedCount?: number;
        trimmedByCapacity?: number;
        error?: string;
      };
      if (!res.ok || !Array.isArray(data.jobs)) {
        showToast(data.error || 'Could not queue playlist downloads.', 'error');
        return;
      }

      const created = data.jobs;
      const newIds = new Set(created.map((j) => j.id));
      setJobs((prev) => [...created.slice().reverse(), ...prev.filter((j) => !newIds.has(j.id))]);
      setSection('queue');

      const started = data.queuedCount ?? created.length;
      const trimmed = data.trimmedByCapacity ?? 0;
      const trimSuffix = trimmed > 0 ? ` (${trimmed} skipped due to queue capacity)` : '';
      if (typeof opts.scheduledFor === 'number') {
        const when = formatScheduledDateTime(opts.scheduledFor);
        showToast(`Scheduled ${started} video${started === 1 ? '' : 's'} for ${when}${trimSuffix}.`);
      } else {
        showToast(`Queued ${started} video${started === 1 ? '' : 's'} for download${trimSuffix}.`);
      }
    } catch {
      showToast('Network error queueing playlist downloads.', 'error');
    }
  };

  const handleStartPlaylistZip = async (params: {
    playlistTitle: string;
    items: Array<{ videoId: string; title: string }>;
    resolution: string;
    mediaType: 'video' | 'audio';
    container: string;
    audioBitrateKbps?: number | null;
    subtitles?: SubtitleSelection | null;
    thumbnailOption?: ThumbnailSelection | null;
    scheduledFor?: number | null;
  }) => {
    try {
      const res = await fetch('/api/playlist-zip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...params, rateLimitKbps, scheduledFor: params.scheduledFor ?? null }),
      });
      const data = (await res.json()) as DownloadJob & { error?: string };
      if (!res.ok) {
        showToast(data.error || 'Could not start playlist ZIP job.', 'error');
        return;
      }
      setJobs((prev) => [data, ...prev.filter((j) => j.id !== data.id)]);
      setSection('queue');
      if (data.status === 'scheduled' && typeof data.scheduledFor === 'number') {
        showToast(
          `Scheduled ZIP archive (${params.items.length} videos) for ${formatScheduledDateTime(data.scheduledFor)}.`
        );
      } else {
        showToast(`Started ZIP archive for ${params.items.length} videos.`);
      }
    } catch {
      showToast('Network error starting playlist ZIP.', 'error');
    }
  };

  const handleCancelJob = async (jobId: string) => {
    setJobs((prev) => prev.filter((j) => j.id !== jobId));
    try {
      await fetch(`/api/jobs/${encodeURIComponent(jobId)}`, { method: 'DELETE' });
      fetchCapabilities();
    } catch {
      // ignore
    }
  };

  const handleRunJobNow = async (jobId: string) => {
    try {
      const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/run-now`, {
        method: 'POST',
      });
      const data = (await res.json()) as DownloadJob & { error?: string };
      if (!res.ok) {
        showToast(data.error || 'Could not start scheduled download.', 'error');
        return;
      }
      setJobs((prev) => prev.map((j) => (j.id === data.id ? data : j)));
      showToast(`Started "${data.title}" immediately.`);
    } catch {
      showToast('Network error starting scheduled download.', 'error');
    }
  };

  const handleRescheduleJob = async (jobId: string, scheduledFor: number) => {
    try {
      const res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/schedule`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scheduledFor }),
      });
      const data = (await res.json()) as DownloadJob & { error?: string };
      if (!res.ok) {
        showToast(data.error || 'Could not reschedule download.', 'error');
        return;
      }
      setJobs((prev) => prev.map((j) => (j.id === data.id ? data : j)));
      if (typeof data.scheduledFor === 'number') {
        showToast(`Rescheduled "${data.title}" for ${formatScheduledDateTime(data.scheduledFor)}.`);
      }
    } catch {
      showToast('Network error rescheduling download.', 'error');
    }
  };

  const handleRunAllScheduledNow = async () => {
    const targets = jobs.filter((j) => j.status === 'scheduled');
    if (targets.length === 0) return;
    let started = 0;
    for (const job of targets) {
      try {
        const res = await fetch(`/api/jobs/${encodeURIComponent(job.id)}/run-now`, {
          method: 'POST',
        });
        if (res.ok) {
          const updated = (await res.json()) as DownloadJob;
          setJobs((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
          started++;
        }
      } catch {
        // continue
      }
    }
    if (started > 0) {
      showToast(`Started ${started} scheduled download${started === 1 ? '' : 's'} immediately.`);
    }
  };

  const activeJobsCount = jobs.filter(
    (j) =>
      j.status === 'queued' ||
      j.status === 'downloading' ||
      j.status === 'merging' ||
      j.status === 'packaging'
  ).length;
  const scheduledJobsCount = scheduledJobs.length;
  const pendingQueueCount = activeJobsCount + scheduledJobsCount;
  const activeDownloadingCount = jobs.filter((j) => j.status === 'downloading').length;
  const currentSpeedBytesPerSec =
    speedHistory.length > 0 ? speedHistory[speedHistory.length - 1].bytesPerSec : 0;
  const readyJobs = jobs.filter((j) => j.status === 'ready');
  const latestJob = jobs[0] || null;

  return (
    <div className="studio-3d-canvas min-h-screen flex flex-col text-[#111827] dark:text-[#F3F4F6]">
      {/* Strictly 3-zone Top Bar Contract */}
      <header className="header-3d sticky top-0 z-30 border-b border-neutral-200/80 dark:border-neutral-800">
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
                { id: 'queue', label: pendingQueueCount > 0 ? `Queue (${pendingQueueCount})` : 'Queue' },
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
              className="btn-3d-contrast inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white dark:text-neutral-950 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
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
            {capabilities?.diskSpace && (
              <button
                type="button"
                onClick={() => setSection('queue')}
                className={`inline-flex items-center gap-1.5 font-medium transition-colors whitespace-nowrap ${
                  capabilities.diskSpace.level === 'critical'
                    ? 'text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300'
                    : capabilities.diskSpace.level === 'low'
                      ? 'text-amber-700 hover:text-amber-800 dark:text-amber-400 dark:hover:text-amber-300'
                      : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100'
                }`}
              >
                {capabilities.diskSpace.level !== 'ok' ? (
                  <AlertTriangle className="h-3.5 w-3.5" />
                ) : (
                  <HardDrive className="h-3.5 w-3.5" />
                )}
                <span>
                  Free disk:{' '}
                  <span className="font-mono tabular-nums text-neutral-900 dark:text-neutral-200">
                    {formatDiskBytes(capabilities.diskSpace.availableBytes)}
                  </span>
                </span>
              </button>
            )}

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
              onClick={() => openPresetManager()}
              className="inline-flex items-center gap-1.5 font-medium text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 transition-colors whitespace-nowrap"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>
                Presets{' '}
                <span className="font-mono tabular-nums text-neutral-900 dark:text-neutral-200">
                  ({presets.length})
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => setCookiesModalOpen(true)}
              className="inline-flex items-center gap-1.5 font-medium text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 transition-colors whitespace-nowrap"
            >
              <KeyRound className="h-3.5 w-3.5" />
              {capabilities?.cookiesConfigured ? 'Settings · Cookies active' : 'Settings'}
            </button>

            <button
              type="button"
              onClick={() => setShortcutsModalOpen(true)}
              aria-label="Open keyboard shortcuts"
              className="inline-flex items-center gap-1.5 font-medium text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 transition-colors whitespace-nowrap"
            >
              <Keyboard className="h-3.5 w-3.5" />
              <span>Shortcuts</span>
              <kbd className="kbd-3d rounded border border-neutral-200 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-900 px-1 py-0.2 font-mono text-[10px] font-semibold text-neutral-600 dark:text-neutral-300">
                ?
              </kbd>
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
            {/* Hero URL Command Stage + Interactive 3D Media Deck */}
            <section className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-7 space-y-5">
                <div className="space-y-2.5">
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
                      className="input-3d-well h-12 w-full rounded-xl pl-4 pr-10 text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:border-red-600 focus:outline-none focus:ring-2 focus:ring-red-600/20 transition-colors"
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

                  <div className="flex items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setBulkModalOpen(true)}
                      className="btn-3d-neutral inline-flex h-12 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-neutral-800 dark:text-neutral-200 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
                    >
                      <ListPlus className="h-4 w-4" />
                      Bulk Import
                    </button>

                    <button
                      type="submit"
                      disabled={inspecting}
                      className="btn-3d-primary inline-flex h-12 flex-1 sm:flex-none items-center justify-center gap-2 rounded-xl px-6 text-sm font-semibold text-white disabled:opacity-60 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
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
                  </div>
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
              </div>

              <div className="lg:col-span-5">
                <SpatialDeckStage
                  darkMode={darkMode}
                  inspecting={inspecting}
                  activeDownloads={activeDownloadingCount}
                  currentSpeedBytesPerSec={currentSpeedBytesPerSec}
                  hasLoadedMedia={Boolean(inspectResult)}
                />
              </div>
            </section>

            {/* Compact Active / Scheduled Job Strip when on Downloader tab */}
            {latestJob && (activeJobsCount > 0 || scheduledJobsCount > 0 || readyJobs.length > 0) && (
              <div className="surface-3d flex flex-col gap-3 rounded-xl px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3 min-w-0">
                  {latestJob.status === 'scheduled' ? (
                    <Clock className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  ) : activeJobsCount > 0 ? (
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
                      {latestJob.status === 'scheduled' && typeof latestJob.scheduledFor === 'number'
                        ? `Scheduled for ${formatScheduledDateTime(latestJob.scheduledFor)}`
                        : latestJob.phaseText}
                      {latestJob.status === 'downloading' ? ` (${latestJob.progress}%)` : ''}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {latestJob.status === 'scheduled' && (
                    <button
                      type="button"
                      onClick={() => handleRunJobNow(latestJob.id)}
                      className="btn-3d-primary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap"
                    >
                      <Play className="h-3.5 w-3.5" />
                      Run Now
                    </button>
                  )}
                  {latestJob.status === 'ready' && (
                    <button
                      type="button"
                      disabled={savingJobIds.has(latestJob.id)}
                      onClick={() => void triggerFileSave(latestJob)}
                      className={`${
                        savedJobIds.has(latestJob.id) ? 'btn-3d-neutral text-neutral-800 dark:text-neutral-200' : 'btn-3d-primary text-white'
                      } inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-60 whitespace-nowrap`}
                    >
                      {savingJobIds.has(latestJob.id) ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                      {savingJobIds.has(latestJob.id)
                        ? 'Saving...'
                        : savedJobIds.has(latestJob.id)
                          ? 'Save Again'
                          : 'Save File'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSection('queue')}
                    className="btn-3d-neutral rounded-lg px-3 py-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-300 whitespace-nowrap"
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
                preferredOffPeakHour={preferredOffPeakHour}
                diskSpace={capabilities?.diskSpace ?? null}
                presets={presets}
                onStartDownload={handleStartSingleDownload}
                onSwitchToPlaylist={(playlistId) =>
                  inspectUrl(`https://www.youtube.com/playlist?list=${playlistId}`, 'playlist')
                }
                onOpenCookiesModal={() => setCookiesModalOpen(true)}
                onOpenPresetManager={openPresetManager}
              />
            )}

            {!inspecting && inspectResult?.type === 'playlist' && (
              <PlaylistWorkbench
                key={inspectResult.id}
                playlist={inspectResult}
                rateLimitKbps={rateLimitKbps}
                preferredOffPeakHour={preferredOffPeakHour}
                diskSpace={capabilities?.diskSpace ?? null}
                presets={presets}
                onStartSingleDownload={handleStartSingleDownload}
                onStartBatchQueue={handleStartBatchQueue}
                onStartPlaylistZip={handleStartPlaylistZip}
                onInspectVideo={(videoId) =>
                  inspectUrl(`https://www.youtube.com/watch?v=${videoId}`, 'video')
                }
                onOpenPresetManager={() => openPresetManager()}
              />
            )}

            {/* Empty State Guidance — Interactive 3D Tilt Cards */}
            {!inspecting && !inspectResult && (
              <section className="border-t border-neutral-200/80 dark:border-neutral-800 pt-8">
                <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
                  <TiltCard3D className="surface-3d rounded-xl p-5 space-y-2" maxTiltDeg={5} liftPx={6}>
                    <h2 className="font-display text-base font-bold text-neutral-900 dark:text-neutral-100">
                      01. High-Resolution Adaptive Muxing
                    </h2>
                    <p className="text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
                      Pulls separate 1080p, 1440p QHD, and 2160p 4K video tracks alongside the highest-bitrate audio
                      stream and merges them cleanly with FFmpeg.
                    </p>
                  </TiltCard3D>

                  <TiltCard3D className="surface-3d rounded-xl p-5 space-y-2" maxTiltDeg={5} liftPx={6}>
                    <h2 className="font-display text-base font-bold text-neutral-900 dark:text-neutral-100">
                      02. Full Playlist Range &amp; ZIP Export
                    </h2>
                    <p className="text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
                      Filter large playlists by keyword, pick exact index ranges, choose a unified quality target, and
                      queue items individually or export a single ZIP archive.
                    </p>
                  </TiltCard3D>

                  <TiltCard3D className="surface-3d rounded-xl p-5 space-y-2" maxTiltDeg={5} liftPx={6}>
                    <h2 className="font-display text-base font-bold text-neutral-900 dark:text-neutral-100">
                      03. Lossless Containers &amp; Audio
                    </h2>
                    <p className="text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
                      Output MP4, MKV, or WEBM video files, or extract clean MP3 320 kbps, M4A, and Opus audio tracks
                      for podcasts, lectures, and music playlists.
                    </p>
                  </TiltCard3D>
                </div>
              </section>
            )}
          </div>
        )}

        {/* QUEUE VIEW */}
        {section === 'queue' && (
          <DownloadQueue
            jobs={jobs}
            speedHistory={speedHistory}
            darkMode={darkMode}
            autoSave={autoSave}
            rateLimitKbps={rateLimitKbps}
            preferredOffPeakHour={preferredOffPeakHour}
            diskSpace={capabilities?.diskSpace ?? null}
            onRefreshDiskSpace={fetchCapabilities}
            onClearSpeedHistory={() => setSpeedHistory([])}
            onChangeRateLimit={(nextKbps) => {
              setRateLimitKbps(nextKbps);
              showToast(
                nextKbps === null
                  ? 'Download speed limit set to Unlimited.'
                  : `Download speed limit set to ${formatBandwidthLimit(nextKbps)}.`
              );
            }}
            onChangePreferredOffPeakHour={(hour) => {
              setPreferredOffPeakHour(hour);
              showToast(`Default off-peak schedule window set to ${formatHourLabel(hour)}.`);
            }}
            onToggleAutoSave={setAutoSave}
            onCancelJob={handleCancelJob}
            onRunJobNow={handleRunJobNow}
            onRescheduleJob={handleRescheduleJob}
            onRunAllScheduledNow={handleRunAllScheduledNow}
            savingJobIds={savingJobIds}
            savedJobIds={savedJobIds}
            onSaveFile={(job) => void triggerFileSave(job)}
            onOpenCookiesModal={() => setCookiesModalOpen(true)}
            onOpenBulkImport={() => setBulkModalOpen(true)}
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
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <button
              type="button"
              onClick={() => setShortcutsModalOpen(true)}
              className="inline-flex items-center gap-1.5 font-medium text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 transition-colors whitespace-nowrap"
            >
              <Keyboard className="h-3.5 w-3.5" />
              Keyboard shortcuts (?)
            </button>
            <span aria-hidden="true" className="hidden sm:inline text-neutral-300 dark:text-neutral-700">·</span>
            <span>Download content only where you have permission or applicable rights.</span>
          </div>
        </div>
      </footer>

      <CookiesModal
        open={cookiesModalOpen}
        capabilities={capabilities}
        onClose={() => setCookiesModalOpen(false)}
        onRefreshCapabilities={fetchCapabilities}
        onUpdated={async () => {
          await fetchCapabilities();
          if (inspectResult?.url) {
            inspectUrl(inspectResult.url, inspectResult.type);
          }
        }}
      />

      <BulkImportModal
        open={bulkModalOpen}
        rateLimitKbps={rateLimitKbps}
        preferredOffPeakHour={preferredOffPeakHour}
        presets={presets}
        onOpenPresetManager={() => {
          setBulkModalOpen(false);
          openPresetManager();
        }}
        onClose={() => setBulkModalOpen(false)}
        onQueued={(result) => {
          const newIds = new Set(result.jobs.map((j) => j.id));
          setJobs((prev) => [...result.jobs.slice().reverse(), ...prev.filter((j) => !newIds.has(j.id))]);
          setBulkModalOpen(false);
          setSection('queue');
          const skippedParts: string[] = [];
          if (result.duplicateCount > 0) skippedParts.push(`${result.duplicateCount} duplicate`);
          if (result.invalidCount > 0) skippedParts.push(`${result.invalidCount} invalid`);
          if (result.trimmedByCapacity > 0) skippedParts.push(`${result.trimmedByCapacity} over queue capacity`);
          const suffix = skippedParts.length > 0 ? ` (${skippedParts.join(', ')} skipped)` : '';
          if (typeof result.scheduledFor === 'number') {
            showToast(
              `Scheduled ${result.queuedCount} download${result.queuedCount === 1 ? '' : 's'} for ${formatScheduledDateTime(result.scheduledFor)}${suffix}.`
            );
          } else {
            showToast(`Queued ${result.queuedCount} download${result.queuedCount === 1 ? '' : 's'}${suffix}.`);
          }
        }}
      />

      <PresetManagerModal
        open={presetManagerOpen}
        presets={presets}
        initialDraft={presetDraft}
        onClose={() => {
          setPresetManagerOpen(false);
          setPresetDraft(null);
        }}
        onSavePreset={handleSavePreset}
        onDeletePreset={handleDeletePreset}
        onRestoreDefaults={handleRestoreDefaultPresets}
      />

      <KeyboardShortcutsModal
        open={shortcutsModalOpen}
        onClose={() => setShortcutsModalOpen(false)}
      />
    </div>
  );
}
