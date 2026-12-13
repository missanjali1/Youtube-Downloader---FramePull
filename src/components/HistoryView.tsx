import { useMemo, useState } from 'react';
import { ArrowUpRight, Search, Trash2 } from 'lucide-react';
import type { HistoryItem } from '../types/media';
import { formatBytes, formatRelativeTime, formatResolutionTag } from '../utils/formatters';
import { ThumbnailImage } from './ThumbnailImage';

interface HistoryViewProps {
  items: HistoryItem[];
  onReinspect: (url: string) => void;
  onClearHistory: () => void;
  onGoToDownloader: () => void;
}

export function HistoryView({
  items,
  onReinspect,
  onClearHistory,
  onGoToDownloader,
}: HistoryViewProps) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.container.toLowerCase().includes(q) ||
        item.resolution.toLowerCase().includes(q)
    );
  }, [items, query]);

  return (
    <section className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-neutral-200 dark:border-neutral-800 pb-5">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-neutral-900 dark:text-neutral-50">
            Download History
          </h2>
          <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
            <span className="font-mono tabular-nums">{items.length}</span> saved{' '}
            {items.length === 1 ? 'entry' : 'entries'} stored locally in this browser
          </p>
        </div>

        {items.length > 0 && (
          <div className="flex items-center gap-3">
            <div className="relative w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search history..."
                className="h-9 w-full rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 pl-8 pr-3 text-xs text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:border-red-600 focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-xs font-medium text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100 transition-colors whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear all
            </button>
          </div>
        )}
      </div>

      {items.length === 0 ? (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 py-16 px-6 text-center space-y-3">
          <p className="font-display text-lg font-semibold text-neutral-900 dark:text-neutral-100">
            No downloads recorded yet
          </p>
          <p className="mx-auto max-w-md text-sm text-neutral-500 dark:text-neutral-400">
            Videos and playlist archives you download will be logged here for quick re-inspection.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={onGoToDownloader}
              className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 transition-colors"
            >
              Analyze a URL
            </button>
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/60 text-xs font-medium text-neutral-500 dark:text-neutral-400">
                  <th className="py-3 pl-4 pr-3 font-medium">Media</th>
                  <th className="px-3 py-3 font-medium">Format</th>
                  <th className="px-3 py-3 text-right font-medium">Size</th>
                  <th className="px-3 py-3 text-right font-medium">Saved</th>
                  <th className="py-3 pl-3 pr-4 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
                {filtered.map((item) => (
                  <tr key={item.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-900/40 transition-colors">
                    <td className="py-3 pl-4 pr-3">
                      <div className="flex items-center gap-3 min-w-[240px]">
                        <div className="w-20 shrink-0 overflow-hidden rounded-md border border-neutral-200/70 dark:border-neutral-800">
                          <ThumbnailImage src={item.thumbnail} alt={item.title} compact />
                        </div>
                        <span className="line-clamp-1 font-medium text-neutral-900 dark:text-neutral-100">
                          {item.title}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-xs text-neutral-600 dark:text-neutral-400 whitespace-nowrap">
                      <span>{formatResolutionTag(item.resolution, item.mediaType)}</span>
                      <span aria-hidden="true" className="mx-1.5 text-neutral-300 dark:text-neutral-700">/</span>
                      <span className="font-mono uppercase">{item.kind === 'zip' ? 'ZIP' : item.container}</span>
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs text-neutral-700 dark:text-neutral-300 tabular-nums whitespace-nowrap">
                      {formatBytes(item.fileSize)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-xs text-neutral-500 dark:text-neutral-400 tabular-nums whitespace-nowrap">
                      {formatRelativeTime(item.timestamp)}
                    </td>
                    <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onReinspect(item.url)}
                        className="inline-flex items-center gap-1 rounded-md border border-neutral-200 dark:border-neutral-700 px-2.5 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800 transition-colors"
                      >
                        Re-open
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
