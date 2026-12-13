import { useRef, useState } from 'react';
import { CheckCircle2, KeyRound, Trash2, Upload, X } from 'lucide-react';
import type { ServerCapabilities } from '../types/media';

interface CookiesModalProps {
  open: boolean;
  capabilities: ServerCapabilities | null;
  onClose: () => void;
  onUpdated: () => Promise<void>;
}

export function CookiesModal({ open, capabilities, onClose, onUpdated }: CookiesModalProps) {
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 400_000) {
      setError('File is too large. Export a standard Netscape cookies.txt file under 400 KB.');
      return;
    }
    const text = await file.text();
    setContent(text);
    setError(null);
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetch('/api/cookies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      });
      const data = (await res.json()) as { error?: string; lineCount?: number };
      if (!res.ok) {
        setError(data.error || 'Could not save cookies.');
        return;
      }
      setContent('');
      setSuccessMsg(`Loaded ${data.lineCount ?? 0} cookie entries for this server session.`);
      await onUpdated();
    } catch {
      setError('Network error while uploading cookies.');
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await fetch('/api/cookies', { method: 'DELETE' });
      setSuccessMsg('Session cookies cleared.');
      await onUpdated();
    } catch {
      setError('Could not clear session cookies.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cookies-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-6 space-y-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h3
              id="cookies-modal-title"
              className="font-display text-lg font-bold text-neutral-900 dark:text-neutral-50"
            >
              YouTube Session Cookies
            </h3>
            <p className="text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
              Optional. Provide a Netscape-format <span className="font-mono">cookies.txt</span> file if YouTube asks
              this server IP to confirm you are not a bot, or to access age-gated videos.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:hover:bg-neutral-800 dark:hover:text-neutral-100 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {capabilities?.cookiesConfigured && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 px-3.5 py-2.5 text-xs">
            <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>
                Active ({capabilities.cookieSource === 'env' ? 'Environment variable' : 'Session file'} ·{' '}
                <span className="font-mono tabular-nums">{capabilities.cookieLineCount}</span> entries)
              </span>
            </div>
            {capabilities.cookieSource === 'session' && (
              <button
                type="button"
                disabled={saving}
                onClick={handleClear}
                className="inline-flex items-center gap-1 font-semibold text-emerald-900 hover:text-red-700 dark:text-emerald-300 dark:hover:text-red-400 transition-colors whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear
              </button>
            )}
          </div>
        )}

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <label htmlFor="cookies-textarea" className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
              Paste Netscape cookies.txt or choose a file
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,text/plain"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-md border border-neutral-200 dark:border-neutral-700 px-2.5 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800 transition-colors"
            >
              <Upload className="h-3.5 w-3.5" />
              Load .txt file
            </button>
          </div>

          <textarea
            id="cookies-textarea"
            rows={6}
            value={content}
            onChange={(e) => {
              setContent(e.target.value);
              setError(null);
            }}
            placeholder={'# Netscape HTTP Cookie File\n.youtube.com\tTRUE\t/\tTRUE\t1799999999\tPREF\t...'}
            className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 p-3 font-mono text-xs text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:border-red-600 focus:bg-white dark:focus:bg-neutral-950 focus:outline-none"
          />

          <p className="text-[11px] leading-relaxed text-neutral-500 dark:text-neutral-400">
            Stored strictly in private server temporary storage (<span className="font-mono">0600</span>) for yt-dlp
            requests only, never exposed back to the browser, and removable anytime.
          </p>
        </div>

        {error && (
          <p className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-3 py-2 text-xs text-red-700 dark:text-red-400">
            {error}
          </p>
        )}

        {successMsg && (
          <p className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-400">
            {successMsg}
          </p>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-neutral-200 dark:border-neutral-800 px-4 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800 transition-colors"
          >
            Close
          </button>
          <button
            type="button"
            disabled={saving || !content.trim()}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50 transition-colors"
          >
            <KeyRound className="h-3.5 w-3.5" />
            {saving ? 'Saving...' : 'Save Session Cookies'}
          </button>
        </div>
      </div>
    </div>
  );
}
