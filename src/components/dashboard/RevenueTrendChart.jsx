import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { Card } from '../ui/Card';
import { api, toApiError, unwrap } from '../../lib/api';
import { formatMoney, formatNumber } from '../../lib/format';

const RANGE_OPTIONS = [
  { id: '90d', label: 'Last 3 months' },
  { id: '30d', label: 'Last 30 days' },
  { id: '7d', label: 'Last 7 days' },
  { id: '12m', label: 'Last 12 months' },
];

/**
 * Computes Fritsch-Carlson monotone cubic spline SVG path commands.
 * Unlike unconstrained Catmull-Rom splines, monotone interpolation produces
 * smooth curves that never dip below the zero baseline on flat valleys.
 */
function buildMonotoneSplinePath(points) {
  if (!points.length) return '';
  if (points.length === 1) return `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;

  const n = points.length;
  const dx = [];
  const dy = [];
  const slopes = [];

  for (let i = 0; i < n - 1; i += 1) {
    const deltaX = points[i + 1].x - points[i].x || 1;
    const deltaY = points[i + 1].y - points[i].y;
    dx.push(deltaX);
    dy.push(deltaY);
    slopes.push(deltaY / deltaX);
  }

  const tangents = new Array(n).fill(0);
  tangents[0] = slopes[0];
  tangents[n - 1] = slopes[n - 2];

  for (let i = 1; i < n - 1; i += 1) {
    if (slopes[i - 1] * slopes[i] <= 0) {
      tangents[i] = 0;
    } else {
      const w1 = 2 * dx[i] + dx[i - 1];
      const w2 = dx[i] + 2 * dx[i - 1];
      tangents[i] = (w1 + w2) / (w1 / slopes[i - 1] + w2 / slopes[i]);
    }
  }

  let d = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 0; i < n - 1; i += 1) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const h = dx[i] / 3;
    const c1x = p0.x + h;
    const c1y = p0.y + tangents[i] * h;
    const c2x = p1.x - h;
    const c2y = p1.y - tangents[i + 1] * h;
    d += ` C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
  }
  return d;
}

function formatCompactMoney(value, symbol = '₹') {
  const num = Number(value || 0);
  if (num >= 10000000) return `${symbol}${(num / 10000000).toFixed(1)}Cr`;
  if (num >= 100000) return `${symbol}${(num / 100000).toFixed(1)}L`;
  if (num >= 1000) return `${symbol}${(num / 1000).toFixed(num >= 10000 ? 0 : 1)}k`;
  return `${symbol}${Math.round(num)}`;
}

function TrendBadge({ growth, comparisonLabel }) {
  if (!growth) return null;
  const { percent, direction, isNew } = growth;

  if (direction === 'up') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200/80">
        <ArrowUpIcon className="h-3.5 w-3.5" />
        {isNew ? 'New growth' : `+${Math.abs(percent)}%`}
        {comparisonLabel ? <span className="font-normal text-emerald-600/90">{comparisonLabel}</span> : null}
      </span>
    );
  }

  if (direction === 'down') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700 ring-1 ring-rose-200/80">
        <ArrowDownIcon className="h-3.5 w-3.5" />
        -{Math.abs(percent)}%
        {comparisonLabel ? <span className="font-normal text-rose-600/90">{comparisonLabel}</span> : null}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
      0% {comparisonLabel || ''}
    </span>
  );
}

/**
 * Interactive smooth-area Revenue Graph + Highlights panel inspired by the
 * dashboard design, showing upward and downward revenue movements across
 * selectable time periods (`Last 7 days`, `Last 30 days`, `Last 3 months`, `Last 12 months`).
 */
export function RevenueTrendChart({ initialTrend, filter, currencySymbol = '₹' }) {
  const chartUid = useId().replace(/:/g, '');
  const isCustomFilter = filter?.mode === 'monthly' || filter?.mode === 'date';

  const [selectedRange, setSelectedRange] = useState(isCustomFilter ? 'custom' : '30d');
  const [trend, setTrend] = useState(initialTrend || null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [hoveredIndex, setHoveredIndex] = useState(null);

  // Keep synced when parent dashboard summary reloads (e.g. filter bar changed or refreshed).
  useEffect(() => {
    if (initialTrend) {
      setTrend(initialTrend);
      setSelectedRange(isCustomFilter ? 'custom' : initialTrend.range || '30d');
      setHoveredIndex(null);
      setError(null);
    }
  }, [initialTrend, isCustomFilter]);

  const fetchRange = useCallback(
    async (rangeId) => {
      setSelectedRange(rangeId);
      setHoveredIndex(null);
      setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams();
        if (rangeId === 'custom' && isCustomFilter) {
          qs.set('mode', filter.mode);
          if (filter.mode === 'monthly' && filter.month) qs.set('month', filter.month);
          if (filter.mode === 'date') {
            if (filter.from) qs.set('from', filter.from);
            if (filter.to) qs.set('to', filter.to);
          }
        } else {
          qs.set('range', rangeId);
        }
        const response = await api.get(`/admin/dashboard/revenue-trend?${qs.toString()}`);
        setTrend(unwrap(response));
      } catch (caught) {
        setError(toApiError(caught));
      } finally {
        setLoading(false);
      }
    },
    [filter, isCustomFilter]
  );

  const series = useMemo(() => trend?.series || [], [trend]);

  // SVG coordinate layout
  const width = 760;
  const height = 270;
  const padLeft = 56;
  const padRight = 18;
  const padTop = 22;
  const padBottom = 34;
  const plotWidth = width - padLeft - padRight;
  const plotHeight = height - padTop - padBottom;
  const baselineY = padTop + plotHeight;

  const chartGeometry = useMemo(() => {
    if (!series.length) {
      return {
        maxVal: 1000,
        yTicks: [0, 500, 1000],
        revenuePoints: [],
        collectedPoints: [],
        revenueLinePath: '',
        revenueAreaPath: '',
        collectedLinePath: '',
        collectedAreaPath: '',
        xLabelIndices: [],
      };
    }

    const rawMax = Math.max(
      ...series.map((p) => Math.max(p.revenue || 0, p.collected || 0)),
      0
    );
    // Add 18% headroom so peaks don't kiss the top edge.
    const maxVal = rawMax > 0 ? Math.ceil((rawMax * 1.18) / 10) * 10 : 1000;
    const yTicks = [0, Math.round(maxVal * 0.33), Math.round(maxVal * 0.66), maxVal];

    const stepX = series.length > 1 ? plotWidth / (series.length - 1) : 0;

    const toCoords = (accessor) =>
      series.map((point, idx) => {
        const val = Math.max(0, Number(accessor(point) || 0));
        const x = series.length === 1 ? padLeft + plotWidth / 2 : padLeft + idx * stepX;
        const y = baselineY - (val / maxVal) * plotHeight;
        return { x, y, value: val, point };
      });

    const revenuePoints = toCoords((p) => p.revenue);
    const collectedPoints = toCoords((p) => p.collected);

    const revenueLinePath = buildMonotoneSplinePath(revenuePoints);
    const collectedLinePath = buildMonotoneSplinePath(collectedPoints);

    const closeArea = (pts, linePath) => {
      if (!pts.length) return '';
      const first = pts[0];
      const last = pts[pts.length - 1];
      return `${linePath} L ${last.x.toFixed(2)} ${baselineY.toFixed(2)} L ${first.x.toFixed(2)} ${baselineY.toFixed(2)} Z`;
    };

    const maxLabels = 8;
    const xLabelIndices = [];
    if (series.length <= maxLabels) {
      for (let i = 0; i < series.length; i += 1) xLabelIndices.push(i);
    } else {
      const stride = Math.ceil((series.length - 1) / (maxLabels - 1));
      for (let i = 0; i < series.length; i += stride) xLabelIndices.push(i);
      if (xLabelIndices[xLabelIndices.length - 1] !== series.length - 1) {
        xLabelIndices.push(series.length - 1);
      }
    }

    return {
      maxVal,
      yTicks,
      revenuePoints,
      collectedPoints,
      revenueLinePath,
      revenueAreaPath: closeArea(revenuePoints, revenueLinePath),
      collectedLinePath,
      collectedAreaPath: closeArea(collectedPoints, collectedLinePath),
      xLabelIndices,
    };
  }, [series, plotWidth, plotHeight, baselineY]);

  const activePoint =
    hoveredIndex !== null && series[hoveredIndex] ? series[hoveredIndex] : null;
  const activeCoord =
    hoveredIndex !== null && chartGeometry.revenuePoints[hoveredIndex]
      ? chartGeometry.revenuePoints[hoveredIndex]
      : null;

  const handleSvgPointerMove = (event) => {
    if (!series.length) return;
    const svg = event.currentTarget;
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return;
    const relX = ((event.clientX - rect.left) / rect.width) * width;
    const clampedX = Math.max(padLeft, Math.min(width - padRight, relX));
    if (series.length === 1) {
      setHoveredIndex(0);
      return;
    }
    const ratio = (clampedX - padLeft) / plotWidth;
    const idx = Math.round(ratio * (series.length - 1));
    setHoveredIndex(Math.max(0, Math.min(series.length - 1, idx)));
  };

  const collectionRate =
    trend && trend.totalRevenue > 0
      ? Math.min(100, Math.round((trend.totalCollected / trend.totalRevenue) * 100))
      : 0;

  return (
    <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-12 print:hidden">
      {/* Left: Main Revenue Overview Smooth Area Chart */}
      <Card className="lg:col-span-8" padded={false}>
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 p-5 sm:p-6">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-base font-semibold text-navy">Revenue Overview</h2>
              {trend ? (
                <TrendBadge
                  growth={trend.growth}
                  comparisonLabel={trend.comparisonLabel}
                />
              ) : null}
            </div>
            <p className="mt-1 text-sm text-slate-500">
              {trend?.label ? `Revenue growth and declines · ${trend.label}` : 'Revenue trends over time'}
            </p>
          </div>

          {/* Time-period toggle matching screenshot layout */}
          <div
            className="inline-flex flex-wrap rounded-xl bg-slate-100 p-1 ring-1 ring-slate-200/80"
            role="tablist"
            aria-label="Revenue graph time period"
          >
            {isCustomFilter ? (
              <button
                type="button"
                role="tab"
                aria-selected={selectedRange === 'custom'}
                onClick={() => fetchRange('custom')}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                  selectedRange === 'custom'
                    ? 'bg-white text-navy shadow-sm'
                    : 'text-slate-600 hover:text-navy'
                }`}
              >
                Filtered
              </button>
            ) : null}
            {RANGE_OPTIONS.map((opt) => {
              const active = selectedRange === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => fetchRange(opt.id)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'bg-white text-navy shadow-sm'
                      : 'text-slate-600 hover:text-navy'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="relative px-4 pb-5 pt-4 sm:px-6">
          {error ? (
            <div className="rounded-xl bg-rose-50 p-4 text-sm text-rose-800">
              <p className="font-medium">Could not load revenue trend: {error.message}</p>
              <button
                type="button"
                onClick={() => fetchRange(selectedRange)}
                className="mt-2 font-semibold underline"
              >
                Try again
              </button>
            </div>
          ) : (
            <>
              {/* Legend + Interactive Hover Readout */}
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-4 text-slate-600">
                  <span className="inline-flex items-center gap-1.5 font-medium text-navy">
                    <span className="h-2.5 w-2.5 rounded-full bg-brand-600" />
                    Completed Revenue
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
                    Collected Payments
                  </span>
                </div>

                {activePoint ? (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg bg-brand-50/80 px-2.5 py-1 text-xs ring-1 ring-brand-100">
                    <span className="font-semibold text-navy">{activePoint.fullLabel}:</span>
                    <span className="font-bold text-brand-700">
                      {formatMoney(activePoint.revenue, currencySymbol)}
                    </span>
                    {activePoint.movement === 'up' ? (
                      <span className="inline-flex items-center gap-0.5 font-semibold text-emerald-700">
                        <ArrowUpIcon className="h-3 w-3" />+{formatMoney(activePoint.changeFromPrev, currencySymbol)}
                        {activePoint.changePercent && !activePoint.changePercent.isNew
                          ? ` (+${activePoint.changePercent.percent}%)`
                          : ''}
                      </span>
                    ) : activePoint.movement === 'down' ? (
                      <span className="inline-flex items-center gap-0.5 font-semibold text-rose-700">
                        <ArrowDownIcon className="h-3 w-3" />
                        -{formatMoney(Math.abs(activePoint.changeFromPrev), currencySymbol)}
                        {activePoint.changePercent
                          ? ` (${activePoint.changePercent.percent}%)`
                          : ''}
                      </span>
                    ) : (
                      <span className="text-slate-500">No change</span>
                    )}
                    <span className="text-slate-500">
                      · {formatNumber(activePoint.completedBookings)} trip
                      {activePoint.completedBookings === 1 ? '' : 's'}
                    </span>
                  </div>
                ) : (
                  <span className="text-slate-400">
                    Hover over the graph to inspect daily/monthly movements
                  </span>
                )}
              </div>

              <div className={`relative transition-opacity ${loading ? 'opacity-60' : 'opacity-100'}`}>
                <svg
                  viewBox={`0 0 ${width} ${height}`}
                  className="h-64 w-full select-none overflow-visible"
                  role="img"
                  aria-label="Revenue trend area chart"
                  onMouseMove={handleSvgPointerMove}
                  onMouseLeave={() => setHoveredIndex(null)}
                >
                  <defs>
                    <linearGradient id={`revGrad-${chartUid}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#1455B8" stopOpacity="0.32" />
                      <stop offset="75%" stopColor="#327FE0" stopOpacity="0.10" />
                      <stop offset="100%" stopColor="#327FE0" stopOpacity="0.01" />
                    </linearGradient>
                    <linearGradient id={`colGrad-${chartUid}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#94A3B8" stopOpacity="0.22" />
                      <stop offset="100%" stopColor="#94A3B8" stopOpacity="0.01" />
                    </linearGradient>
                  </defs>

                  {/* Subtle horizontal gridlines + Y labels */}
                  {chartGeometry.yTicks.map((tickVal) => {
                    const y = baselineY - (tickVal / chartGeometry.maxVal) * plotHeight;
                    return (
                      <g key={tickVal}>
                        <line
                          x1={padLeft}
                          y1={y}
                          x2={width - padRight}
                          y2={y}
                          stroke={tickVal === 0 ? '#CBD5E1' : '#E2E8F0'}
                          strokeDasharray={tickVal === 0 ? undefined : '4 4'}
                          strokeWidth="1"
                        />
                        <text
                          x={padLeft - 10}
                          y={y + 4}
                          textAnchor="end"
                          className="fill-slate-400 text-[11px]"
                        >
                          {formatCompactMoney(tickVal, currencySymbol)}
                        </text>
                      </g>
                    );
                  })}

                  {/* Secondary soft wave: Collected Payments */}
                  {chartGeometry.collectedAreaPath ? (
                    <>
                      <path
                        d={chartGeometry.collectedAreaPath}
                        fill={`url(#colGrad-${chartUid})`}
                      />
                      <path
                        d={chartGeometry.collectedLinePath}
                        fill="none"
                        stroke="#94A3B8"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeOpacity="0.65"
                      />
                    </>
                  ) : null}

                  {/* Primary wave: Completed Revenue */}
                  {chartGeometry.revenueAreaPath ? (
                    <>
                      <path
                        d={chartGeometry.revenueAreaPath}
                        fill={`url(#revGrad-${chartUid})`}
                      />
                      <path
                        d={chartGeometry.revenueLinePath}
                        fill="none"
                        stroke="#1455B8"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </>
                  ) : null}

                  {/* Directional points when series has <= 15 points (e.g. Last 7 days / 12 months) */}
                  {series.length <= 15 &&
                    chartGeometry.revenuePoints.map((pt, idx) => {
                      const isUp = pt.point.movement === 'up';
                      const isDown = pt.point.movement === 'down';
                      const fill = isUp ? '#10B981' : isDown ? '#E63946' : '#1455B8';
                      return (
                        <circle
                          key={pt.point.key}
                          cx={pt.x}
                          cy={pt.y}
                          r={hoveredIndex === idx ? 5.5 : 3.5}
                          fill={fill}
                          stroke="#FFFFFF"
                          strokeWidth="1.8"
                        />
                      );
                    })}

                  {/* Active hover hairline and point marker */}
                  {activeCoord ? (
                    <g>
                      <line
                        x1={activeCoord.x}
                        y1={padTop}
                        x2={activeCoord.x}
                        y2={baselineY}
                        stroke="#1455B8"
                        strokeWidth="1.2"
                        strokeDasharray="3 3"
                        strokeOpacity="0.6"
                      />
                      <circle
                        cx={activeCoord.x}
                        cy={activeCoord.y}
                        r="6"
                        fill={
                          activePoint.movement === 'up'
                            ? '#10B981'
                            : activePoint.movement === 'down'
                              ? '#E63946'
                              : '#1455B8'
                        }
                        stroke="#FFFFFF"
                        strokeWidth="2.2"
                      />
                    </g>
                  ) : null}

                  {/* X-axis labels */}
                  {chartGeometry.xLabelIndices.map((idx) => {
                    const pt = chartGeometry.revenuePoints[idx];
                    if (!pt) return null;
                    return (
                      <text
                        key={pt.point.key}
                        x={pt.x}
                        y={height - 8}
                        textAnchor="middle"
                        className="fill-slate-500 text-[11px]"
                      >
                        {pt.point.label}
                      </text>
                    );
                  })}
                </svg>

                {!loading && series.every((p) => p.revenue === 0 && p.collected === 0) ? (
                  <p className="mt-1 text-center text-xs text-slate-400">
                    No completed revenue recorded in this window yet — movements appear automatically as trips complete.
                  </p>
                ) : null}
              </div>
            </>
          )}
        </div>
      </Card>

      {/* Right: Period Highlights Panel (matching screenshot's right card) */}
      <Card className="flex flex-col justify-between lg:col-span-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Period Revenue
          </p>
          <div className="mt-1 flex flex-wrap items-baseline gap-2.5">
            <p className="text-3xl font-bold tracking-tight text-navy">
              {formatMoney(trend?.totalRevenue ?? 0, currencySymbol)}
            </p>
          </div>
          <div className="mt-2">
            <TrendBadge
              growth={trend?.growth}
              comparisonLabel={trend?.comparisonLabel}
            />
          </div>

          <div className="mt-5 border-t border-slate-100 pt-4">
            <h3 className="text-sm font-semibold text-navy">Highlights</h3>
            <dl className="mt-3 divide-y divide-slate-100 text-sm">
              <div className="flex items-center justify-between gap-2 py-2.5">
                <dt className="text-slate-500">Previous period</dt>
                <dd className="flex items-center gap-1.5 font-semibold text-navy">
                  {trend?.growth?.direction === 'up' ? (
                    <ArrowUpIcon className="h-3.5 w-3.5 text-emerald-600" />
                  ) : trend?.growth?.direction === 'down' ? (
                    <ArrowDownIcon className="h-3.5 w-3.5 text-rose-600" />
                  ) : null}
                  {formatMoney(trend?.previousPeriodRevenue ?? 0, currencySymbol)}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-2 py-2.5">
                <dt className="text-slate-500">
                  Peak ({trend?.peakPoint?.label || '--'})
                </dt>
                <dd className="flex items-center gap-1 font-semibold text-emerald-700">
                  <ArrowUpIcon className="h-3.5 w-3.5" />
                  {formatMoney(trend?.peakPoint?.revenue ?? 0, currencySymbol)}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-2 py-2.5">
                <dt className="text-slate-500">
                  Lowest ({trend?.lowPoint?.label || '--'})
                </dt>
                <dd className="flex items-center gap-1 font-semibold text-rose-700">
                  <ArrowDownIcon className="h-3.5 w-3.5" />
                  {formatMoney(trend?.lowPoint?.revenue ?? 0, currencySymbol)}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-2 py-2.5">
                <dt className="text-slate-500">
                  Avg per {trend?.granularity === 'monthly' ? 'month' : 'day'}
                </dt>
                <dd className="font-semibold text-navy">
                  {formatMoney(trend?.averageRevenue ?? 0, currencySymbol)}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-2 py-2.5">
                <dt className="text-slate-500">Trend movements</dt>
                <dd className="flex items-center gap-2 text-xs font-semibold">
                  <span className="inline-flex items-center gap-0.5 text-emerald-700">
                    <ArrowUpIcon className="h-3 w-3" />
                    {formatNumber(trend?.upPeriods ?? 0)} up
                  </span>
                  <span className="text-slate-300">·</span>
                  <span className="inline-flex items-center gap-0.5 text-rose-700">
                    <ArrowDownIcon className="h-3 w-3" />
                    {formatNumber(trend?.downPeriods ?? 0)} down
                  </span>
                </dd>
              </div>

              <div className="flex items-center justify-between gap-2 py-2.5">
                <dt className="text-slate-500">Verified collected</dt>
                <dd className="font-semibold text-navy">
                  {formatMoney(trend?.totalCollected ?? 0, currencySymbol)}{' '}
                  <span className="text-xs font-normal text-slate-400">({collectionRate}%)</span>
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </Card>
    </div>
  );
}

function ArrowUpIcon({ className = 'h-3.5 w-3.5' }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
      <path
        d="M3.5 11.5 11.5 3.5M11.5 3.5H6M11.5 3.5V9"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ArrowDownIcon({ className = 'h-3.5 w-3.5' }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
      <path
        d="M3.5 4.5 11.5 12.5M11.5 12.5H6M11.5 12.5V7"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
