import { useEffect, useState } from 'react';
import { Film } from 'lucide-react';
import { proxyThumbnailUrl } from '../utils/formatters';

interface ThumbnailImageProps {
  src: string;
  fallbackSrc?: string;
  alt: string;
  durationLabel?: string | null;
  resolutionLabel?: string | null;
  className?: string;
  compact?: boolean;
}

export function ThumbnailImage({
  src,
  fallbackSrc,
  alt,
  durationLabel,
  resolutionLabel,
  className = '',
  compact = false,
}: ThumbnailImageProps) {
  const [stage, setStage] = useState<'primary' | 'fallback' | 'empty'>('primary');

  useEffect(() => {
    setStage('primary');
  }, [src, fallbackSrc]);

  const activeUrl =
    stage === 'primary'
      ? proxyThumbnailUrl(src)
      : stage === 'fallback' && fallbackSrc
        ? proxyThumbnailUrl(fallbackSrc)
        : '';

  const handleError = () => {
    if (stage === 'primary' && fallbackSrc && fallbackSrc !== src) {
      setStage('fallback');
    } else {
      setStage('empty');
    }
  };

  return (
    <div
      className={`relative aspect-video w-full overflow-hidden bg-neutral-100 dark:bg-neutral-900 ${className}`}
    >
      {stage !== 'empty' && activeUrl ? (
        <img
          src={activeUrl}
          alt={alt}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={handleError}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-neutral-100 to-neutral-200 dark:from-neutral-900 dark:to-neutral-800 px-3 text-center">
          <Film className={`${compact ? 'h-4 w-4' : 'h-7 w-7'} text-neutral-400 dark:text-neutral-500`} />
          {!compact && (
            <span className="line-clamp-2 max-w-[240px] text-xs font-medium text-neutral-500 dark:text-neutral-400">
              {alt}
            </span>
          )}
        </div>
      )}

      {(durationLabel && durationLabel !== '—') || resolutionLabel ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-black/80 via-black/45 to-transparent px-3 pb-2 pt-7 text-white">
          <span className="font-mono text-[11px] font-medium tracking-tight text-white/95 tabular-nums">
            {resolutionLabel || ''}
          </span>
          {durationLabel && durationLabel !== '—' && (
            <span className="font-mono text-xs font-semibold tracking-tight text-white tabular-nums">
              {durationLabel}
            </span>
          )}
        </div>
      ) : null}
    </div>
  );
}
