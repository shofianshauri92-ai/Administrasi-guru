import React from 'react';
import { ArrowRight } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export interface TooltipPayloadItem {
  name?: string;
  value?: number | string;
  color?: string;
  dataKey?: string | number;
  payload?: Record<string, unknown>;
}

interface DashboardChartTooltipProps {
  active?: boolean;
  label?: string;
  payload?: TooltipPayloadItem[];
  labelPrefix?: string;
  valueSuffix?: string;
  formatLabel?: (label: string, firstPayload?: Record<string, unknown>) => string;
}

export const SvgColorSwatch: React.FC<{ color: string; className?: string }> = ({
  color,
  className = 'h-2.5 w-2.5 shrink-0',
}) => (
  <svg viewBox="0 0 10 10" aria-hidden="true" className={className}>
    <rect x="0" y="0" width="10" height="10" rx="2" fill={color} />
  </svg>
);

export const SvgProgressBar: React.FC<{
  percent: number;
  fillColor: string;
  trackColor: string;
  markerPercent?: number;
  markerColor?: string;
  label: string;
  className?: string;
}> = ({
  percent,
  fillColor,
  trackColor,
  markerPercent,
  markerColor = '#FBBF24',
  label,
  className = 'h-1.5 w-full',
}) => {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
  const fillWidth = Math.round(clamped * 10);
  const markerX =
    markerPercent !== undefined
      ? Math.max(4, Math.min(996, Math.round(markerPercent * 10)))
      : null;

  return (
    <svg
      viewBox="0 0 1000 10"
      preserveAspectRatio="none"
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
      className={`block overflow-hidden rounded-xs ${className}`}
    >
      <rect x="0" y="0" width="1000" height="10" fill={trackColor} />
      {fillWidth > 0 && <rect x="0" y="0" width={fillWidth} height="10" fill={fillColor} />}
      {markerX !== null && (
        <rect x={markerX - 4} y="0" width="8" height="10" fill={markerColor} />
      )}
    </svg>
  );
};

export interface StackedSegment {
  key: string;
  value: number;
  color: string;
  label: string;
}

export const SvgStackedBar: React.FC<{
  segments: StackedSegment[];
  trackColor?: string;
  ariaLabel: string;
  className?: string;
}> = ({ segments, trackColor = '#E2E8F0', ariaLabel, className = 'h-2.5 w-full' }) => {
  const total = segments.reduce((sum, s) => sum + Math.max(0, s.value), 0);
  const rects: Array<{ key: string; x: number; width: number; color: string }> = [];

  if (total > 0) {
    let cursor = 0;
    const nonZero = segments.filter((s) => s.value > 0);
    const gap = nonZero.length > 1 ? 6 : 0;
    const usable = 1000 - gap * (nonZero.length - 1);

    nonZero.forEach((seg, idx) => {
      const rawWidth =
        idx === nonZero.length - 1
          ? Math.max(0, 1000 - cursor)
          : Math.max(4, Math.round((seg.value / total) * usable));
      rects.push({ key: seg.key, x: cursor, width: rawWidth, color: seg.color });
      cursor += rawWidth + gap;
    });
  }

  return (
    <svg
      viewBox="0 0 1000 10"
      preserveAspectRatio="none"
      role="img"
      aria-label={ariaLabel}
      className={`block overflow-hidden rounded-xs ${className}`}
    >
      <rect x="0" y="0" width="1000" height="10" fill={trackColor} />
      {rects.map((r) => (
        <rect key={r.key} x={r.x} y="0" width={r.width} height="10" fill={r.color} />
      ))}
    </svg>
  );
};

export const DashboardChartTooltip: React.FC<DashboardChartTooltipProps> = ({
  active,
  label,
  payload,
  labelPrefix = '',
  valueSuffix = '',
  formatLabel,
}) => {
  if (!active || !payload || payload.length === 0) return null;

  const firstRaw = payload[0]?.payload;
  const heading =
    label !== undefined && label !== ''
      ? formatLabel
        ? formatLabel(String(label), firstRaw)
        : `${labelPrefix}${label}`
      : String(payload[0]?.name ?? '');

  return (
    <div className="min-w-[164px] rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-lg shadow-[#0F2744]/10">
      {heading && (
        <p className="border-b border-slate-100 pb-1.5 font-semibold text-[#0F2744]">{heading}</p>
      )}
      <ul className="mt-1.5 space-y-1">
        {payload.map((entry, idx) => {
          const swatchColor =
            entry.color ||
            (typeof entry.payload?.color === 'string' ? entry.payload.color : '#0F2744');
          const numericVal =
            typeof entry.value === 'number'
              ? Number.isInteger(entry.value)
                ? entry.value.toLocaleString('id-ID')
                : entry.value.toFixed(1)
              : String(entry.value ?? '-');
          return (
            <li key={`${String(entry.dataKey ?? entry.name ?? idx)}-${idx}`} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-2 text-slate-600">
                <SvgColorSwatch color={swatchColor} className="h-2 w-2 shrink-0" />
                <span>{entry.name}</span>
              </span>
              <span className="font-mono font-semibold tabular-nums text-[#0F2744]">
                {numericVal}
                {valueSuffix}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

interface ChartEmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export const ChartEmptyState: React.FC<ChartEmptyStateProps> = ({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
}) => (
  <div className="flex h-full min-h-[220px] flex-col items-center justify-center rounded-xl bg-slate-50/80 px-6 py-8 text-center">
    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white text-slate-400 ring-1 ring-slate-200">
      <Icon className="h-5 w-5" />
    </div>
    <p className="mt-3 text-xs font-semibold text-[#0F2744]">{title}</p>
    <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-500">{description}</p>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="mt-3.5 inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-white px-3 text-xs font-semibold text-[#2563EB] ring-1 ring-slate-200 transition-colors hover:bg-blue-50 hover:ring-blue-200 whitespace-nowrap"
      >
        <span>{actionLabel}</span>
        <ArrowRight className="h-3.5 w-3.5" />
      </button>
    )}
  </div>
);
