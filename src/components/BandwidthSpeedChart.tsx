import { useMemo, useState } from 'react';
import { Activity, RotateCcw } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { BandwidthSample } from '../types/media';
import { formatBandwidthLimit, formatTransferSpeed } from '../utils/formatters';

interface BandwidthSpeedChartProps {
  samples: BandwidthSample[];
  rateLimitKbps: number | null;
  darkMode: boolean;
  activeDownloadingCount: number;
  onClearHistory: () => void;
}

type TimeWindowSec = 30 | 60 | 120;

const WINDOW_OPTIONS: Array<{ value: TimeWindowSec; label: string }> = [
  { value: 30, label: '30s' },
  { value: 60, label: '60s' },
  { value: 120, label: '2m' },
];

interface ChartPoint {
  timestamp: number;
  label: string;
  mbps: number;
  bytesPerSec: number;
  activeDownloads: number;
  capMbps: number | null;
}

function formatClockLabel(ts: number): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

function formatYAxisTick(mbps: number, useKbps: boolean): string {
  if (mbps <= 0) return '0';
  if (useKbps) {
    return `${Math.round(mbps * 1024)} KB/s`;
  }
  return mbps >= 10 ? `${mbps.toFixed(0)} MB/s` : `${mbps.toFixed(1)} MB/s`;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: ChartPoint }>;
  rateLimitKbps: number | null;
}

function SpeedTooltip({ active, payload, rateLimitKbps }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0].payload;
  const capBytesPerSec = rateLimitKbps ? rateLimitKbps * 1024 : null;
  const utilizationPct =
    capBytesPerSec && capBytesPerSec > 0
      ? Math.min(999, Math.round((point.bytesPerSec / capBytesPerSec) * 100))
      : null;

  return (
    <div className="surface-3d rounded-lg px-3 py-2 text-xs space-y-1">
      <div className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
        {point.label}
      </div>
      <div className="flex items-baseline justify-between gap-4">
        <span className="text-neutral-600 dark:text-neutral-300">Throughput</span>
        <span className="font-mono font-semibold text-neutral-900 dark:text-neutral-50 tabular-nums">
          {formatTransferSpeed(point.bytesPerSec)}
        </span>
      </div>
      <div className="flex items-baseline justify-between gap-4">
        <span className="text-neutral-600 dark:text-neutral-300">Streams</span>
        <span className="font-mono text-neutral-800 dark:text-neutral-200 tabular-nums">
          {point.activeDownloads}
        </span>
      </div>
      {utilizationPct !== null && (
        <div className="flex items-baseline justify-between gap-4 border-t border-neutral-100 dark:border-neutral-800 pt-1">
          <span className="text-neutral-600 dark:text-neutral-300">Cap usage</span>
          <span className="font-mono font-medium text-amber-700 dark:text-amber-400 tabular-nums">
            {utilizationPct}%
          </span>
        </div>
      )}
    </div>
  );
}

export function BandwidthSpeedChart({
  samples,
  rateLimitKbps,
  darkMode,
  activeDownloadingCount,
  onClearHistory,
}: BandwidthSpeedChartProps) {
  const [windowSec, setWindowSec] = useState<TimeWindowSec>(60);

  const capMbps = rateLimitKbps !== null ? Number((rateLimitKbps / 1024).toFixed(3)) : null;

  const chartData: ChartPoint[] = useMemo(() => {
    const sliced = samples.slice(-windowSec);
    if (sliced.length >= windowSec) {
      return sliced;
    }

    const latestTs = sliced.length > 0 ? sliced[0].timestamp : Date.now();
    const missing = windowSec - sliced.length;
    const padded: ChartPoint[] = [];
    for (let i = missing; i > 0; i--) {
      const ts = latestTs - i * 1000;
      padded.push({
        timestamp: ts,
        label: formatClockLabel(ts),
        mbps: 0,
        bytesPerSec: 0,
        activeDownloads: 0,
        capMbps,
      });
    }
    return [...padded, ...sliced];
  }, [samples, windowSec, capMbps]);

  const metrics = useMemo(() => {
    const visible = samples.slice(-windowSec);
    const latest = visible[visible.length - 1];
    const currentBytes = latest ? latest.bytesPerSec : 0;
    let peakBytes = 0;
    let activeSum = 0;
    let activeSamples = 0;

    for (const s of visible) {
      if (s.bytesPerSec > peakBytes) peakBytes = s.bytesPerSec;
      if (s.bytesPerSec > 0) {
        activeSum += s.bytesPerSec;
        activeSamples++;
      }
    }

    const avgBytes = activeSamples > 0 ? activeSum / activeSamples : 0;
    const capBytes = rateLimitKbps ? rateLimitKbps * 1024 : null;
    const capUsagePct =
      capBytes && capBytes > 0 ? Math.min(100, Math.round((currentBytes / capBytes) * 100)) : null;

    return {
      currentBytes,
      peakBytes,
      avgBytes,
      capUsagePct,
      hasData: peakBytes > 0,
    };
  }, [samples, windowSec, rateLimitKbps]);

  const { yMax, useKbps, showCapLine } = useMemo(() => {
    const peakMbps = metrics.peakBytes / (1024 * 1024);
    const shouldScaleToCap =
      capMbps !== null &&
      (peakMbps === 0 ? capMbps <= 25 : capMbps <= Math.max(peakMbps * 3, 25));
    const highest = Math.max(peakMbps, shouldScaleToCap && capMbps !== null ? capMbps : 0, 0.5);
    const headroom = highest * 1.2;
    let rounded: number;
    if (headroom <= 1) {
      rounded = Math.ceil(headroom * 4) / 4;
    } else if (headroom <= 5) {
      rounded = Math.ceil(headroom * 2) / 2;
    } else if (headroom <= 20) {
      rounded = Math.ceil(headroom / 2) * 2;
    } else {
      rounded = Math.ceil(headroom / 5) * 5;
    }
    const finalYMax = Math.max(0.5, rounded);
    return {
      yMax: finalYMax,
      useKbps: finalYMax < 1.25,
      showCapLine: capMbps !== null && capMbps <= finalYMax,
    };
  }, [metrics.peakBytes, capMbps]);

  const gridStroke = darkMode ? '#1F2937' : '#E5E7EB';
  const tickFill = darkMode ? '#9CA3AF' : '#6B7280';
  const capStroke = darkMode ? '#F59E0B' : '#D97706';

  return (
    <div className="surface-3d rounded-xl p-4 sm:p-5 space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 min-w-0">
          <Activity className="h-4 w-4 text-neutral-500 dark:text-neutral-400 shrink-0" />
          <h3 className="font-display text-sm font-bold text-neutral-900 dark:text-neutral-100 whitespace-nowrap">
            Real-Time Bandwidth
          </h3>
          <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">·</span>
          <span className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
            {activeDownloadingCount > 0
              ? `Streaming ${activeDownloadingCount} active download${activeDownloadingCount === 1 ? '' : 's'}`
              : 'Idle · waiting for active transfers'}
          </span>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <div
            role="group"
            aria-label="Graph timeframe"
            className="tray-3d inline-flex items-center gap-1 rounded-lg p-1"
          >
            {WINDOW_OPTIONS.map((opt) => {
              const active = windowSec === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setWindowSec(opt.value)}
                  className={`rounded-md px-2.5 py-1 font-mono text-xs font-medium tabular-nums transition-all whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 ${
                    active
                      ? 'segment-3d-active text-neutral-900 dark:text-white'
                      : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {metrics.hasData && (
            <button
              type="button"
              onClick={onClearHistory}
              title="Reset speed graph"
              className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 dark:border-neutral-800 px-2.5 py-1.5 text-xs font-medium text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3 w-3" />
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Clean Unboxed KPI Metrics Strip */}
      <div className="grid grid-cols-2 gap-4 border-y border-neutral-100 dark:border-neutral-800/80 py-3 sm:grid-cols-4">
        <div className="space-y-0.5">
          <div className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
            Current speed
          </div>
          <div
            className={`font-mono text-base font-bold tabular-nums ${
              metrics.currentBytes > 0
                ? 'text-red-600 dark:text-red-400'
                : 'text-neutral-900 dark:text-neutral-100'
            }`}
          >
            {formatTransferSpeed(metrics.currentBytes)}
          </div>
        </div>

        <div className="space-y-0.5">
          <div className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
            Peak ({windowSec === 120 ? '2m' : `${windowSec}s`})
          </div>
          <div className="font-mono text-base font-bold text-neutral-900 dark:text-neutral-100 tabular-nums">
            {formatTransferSpeed(metrics.peakBytes)}
          </div>
        </div>

        <div className="space-y-0.5">
          <div className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
            Active average
          </div>
          <div className="font-mono text-base font-bold text-neutral-900 dark:text-neutral-100 tabular-nums">
            {formatTransferSpeed(metrics.avgBytes)}
          </div>
        </div>

        <div className="space-y-0.5">
          <div className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
            {rateLimitKbps !== null ? 'Throttle utilization' : 'Active streams'}
          </div>
          <div className="font-mono text-base font-bold text-neutral-900 dark:text-neutral-100 tabular-nums">
            {rateLimitKbps !== null
              ? `${metrics.capUsagePct ?? 0}% of ${formatBandwidthLimit(rateLimitKbps)}`
              : `${activeDownloadingCount} downloading`}
          </div>
        </div>
      </div>

      {/* Recharts Real-Time Area Chart */}
      <div className="h-[210px] w-full" aria-label="Real-time download speed graph">
        <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={180}>
          <AreaChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="framepullSpeedFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#DC2626" stopOpacity={darkMode ? 0.28 : 0.18} />
                <stop offset="95%" stopColor="#DC2626" stopOpacity={0.01} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
            <XAxis
              dataKey="label"
              tick={{ fill: tickFill, fontSize: 11, fontFamily: 'var(--font-mono)' }}
              tickLine={false}
              axisLine={{ stroke: gridStroke }}
              minTickGap={42}
            />
            <YAxis
              domain={[0, yMax]}
              width={66}
              tick={{ fill: tickFill, fontSize: 11, fontFamily: 'var(--font-mono)' }}
              tickLine={false}
              axisLine={false}
              tickFormatter={(val: number) => formatYAxisTick(val, useKbps)}
            />
            <Tooltip
              content={<SpeedTooltip rateLimitKbps={rateLimitKbps} />}
              cursor={{ stroke: darkMode ? '#4B5563' : '#9CA3AF', strokeDasharray: '3 3' }}
            />
            {showCapLine && capMbps !== null && (
              <ReferenceLine
                y={capMbps}
                stroke={capStroke}
                strokeDasharray="4 4"
                strokeWidth={1.5}
                label={{
                  value: `Cap ${formatBandwidthLimit(rateLimitKbps)}`,
                  position: 'insideTopRight',
                  fill: capStroke,
                  fontSize: 11,
                  fontFamily: 'var(--font-mono)',
                }}
              />
            )}
            <Area
              type="monotone"
              dataKey="mbps"
              stroke="#DC2626"
              strokeWidth={2}
              fill="url(#framepullSpeedFill)"
              isAnimationActive={false}
              activeDot={{ r: 4, stroke: '#DC2626', strokeWidth: 2, fill: darkMode ? '#0B0F17' : '#FFFFFF' }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      {/* Quiet Legend / Context Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-500 dark:text-neutral-400">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-0.5 w-3.5 bg-red-600 inline-block" />
            Aggregate throughput
          </span>
          {rateLimitKbps !== null && (
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="h-0.5 w-3.5 border-t border-dashed border-amber-600 dark:border-amber-400 inline-block" />
              Active speed cap ({formatBandwidthLimit(rateLimitKbps)})
            </span>
          )}
        </div>
        <span className="font-mono tabular-nums">1s sampling · up to 2m history</span>
      </div>
    </div>
  );
}
