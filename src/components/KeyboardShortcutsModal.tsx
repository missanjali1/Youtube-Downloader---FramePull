import { useEffect, useMemo } from 'react';
import { Keyboard, X } from 'lucide-react';

interface KeyboardShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

interface ShortcutRow {
  label: string;
  combos: string[][];
}

interface ShortcutGroup {
  title: string;
  items: ShortcutRow[];
}

function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
}

function KeyCap({ label }: { label: string }) {
  return (
    <kbd className="kbd-3d inline-flex min-w-[1.6rem] items-center justify-center rounded-md px-1.5 py-0.5 font-mono text-[11px] font-semibold text-neutral-800 dark:text-neutral-200 whitespace-nowrap">
      {label}
    </kbd>
  );
}

export function KeyboardShortcutsModal({ open, onClose }: KeyboardShortcutsModalProps) {
  const modKey = useMemo(() => (isMacPlatform() ? '⌘' : 'Ctrl'), []);

  const groups: ShortcutGroup[] = useMemo(
    () => [
      {
        title: 'URL & Pasting',
        items: [
          {
            label: 'Paste URL from clipboard & analyze',
            combos: [[modKey, 'Shift', 'V'], ['V']],
          },
          {
            label: 'Focus YouTube URL bar',
            combos: [[modKey, 'K'], ['/']],
          },
          {
            label: 'Open Bulk URL Import',
            combos: [['B']],
          },
        ],
      },
      {
        title: 'Quick Navigation',
        items: [
          { label: 'Go to Downloader', combos: [['1']] },
          { label: 'Go to Download Queue', combos: [['2']] },
          { label: 'Go to History', combos: [['3']] },
          { label: 'Go to Formats Reference', combos: [['4']] },
        ],
      },
      {
        title: 'Tools & Workspace',
        items: [
          { label: 'Open Export Preset Manager', combos: [['P']] },
          { label: 'Open Settings & Cookies', combos: [[',']] },
          { label: 'Toggle Dark / Light theme', combos: [['D']] },
          { label: 'Toggle Keyboard Shortcuts guide', combos: [['?']] },
          { label: 'Close active modal', combos: [['Esc']] },
        ],
      },
    ],
    [modKey]
  );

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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
      onClick={onClose}
    >
      <div
        className="surface-3d-modal w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Keyboard className="h-4 w-4 text-red-600 shrink-0" />
              <h3
                id="shortcuts-modal-title"
                className="font-display text-lg font-bold text-neutral-900 dark:text-neutral-50"
              >
                Keyboard Shortcuts
              </h3>
            </div>
            <p className="text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
              Navigate between views, focus the URL bar, and paste YouTube links without leaving the keyboard.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close keyboard shortcuts"
            className="rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:hover:bg-neutral-800 dark:hover:text-neutral-100 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Shortcut Groups (Clean Hairline Rows) */}
        <div className="space-y-5 border-t border-neutral-200 dark:border-neutral-800 pt-4">
          {groups.map((group) => (
            <div key={group.title} className="space-y-2">
              <h4 className="font-display text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                {group.title}
              </h4>
              <div className="divide-y divide-neutral-100 dark:divide-neutral-800/80 border-t border-neutral-100 dark:border-neutral-800/80">
                {group.items.map((item) => (
                  <div
                    key={item.label}
                    className="flex items-center justify-between gap-4 py-2.5 text-xs"
                  >
                    <span className="text-neutral-700 dark:text-neutral-300">{item.label}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.combos.map((combo, comboIdx) => (
                        <span key={combo.join('+')} className="inline-flex items-center gap-1">
                          {comboIdx > 0 && (
                            <span className="px-0.5 text-[11px] text-neutral-400 dark:text-neutral-500">
                              or
                            </span>
                          )}
                          {combo.map((key, keyIdx) => (
                            <span key={`${key}-${keyIdx}`} className="inline-flex items-center gap-1">
                              {keyIdx > 0 && (
                                <span className="text-[10px] text-neutral-400 dark:text-neutral-600">+</span>
                              )}
                              <KeyCap label={key} />
                            </span>
                          ))}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-neutral-200 dark:border-neutral-800 pt-4">
          <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
            Single-key shortcuts pause automatically while typing in inputs.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="btn-3d-neutral rounded-lg px-4 py-2 text-xs font-semibold text-neutral-800 dark:text-neutral-200 whitespace-nowrap shrink-0"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
