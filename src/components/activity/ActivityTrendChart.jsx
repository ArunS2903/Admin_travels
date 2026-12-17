import { useId, useMemo, useState } from 'react';
import { CHART_SERIES } from '../../lib/constants';
import { formatNumber } from '../../lib/format';

/**
 * Daily active customers against daily new registrations.
 *
 * Why these two series and not four
 * ---------------------------------
 * Both are counts of *people*, so they share one y-axis honestly. Sign-ins and
 * bookings are counts of *events* - one customer can produce eight of them in a
 * day - and plotting those on the same axis would make a single busy customer
 * look like a crowd. They are in the tooltip instead, where they read as
 * context for the day rather than as a comparable quantity.
 *
 * The chart is drawn as inline SVG for the same reason the revenue chart is:
 * no charting dependency, and the marks can follow the panel's own palette.
 */

const VIEW_WIDTH = 760;
const VIEW_HEIGHT = 240;
const PADDING = { top: 18, right: 16, bottom: 28, left: 40 };

const PLOT_WIDTH = VIEW_WIDTH - PADDING.left - PADDING.right;
const PLOT_HEIGHT = VIEW_HEIGHT - PADDING.top - PADDING.bottom;

const SERIES = [
  { key: 'activeCustomers', label: 'Active customers', color: CHART_SERIES.ACTIVE },
  { key: 'signups', label: 'New registrations', color: CHART_SERIES.SIGNUPS },
];

/**
 * A "nice" axis maximum: the next 1 / 2 / 5 x 10^n above the data.
 *
 * Without it the top gridline carries a value like 17, and a reader comparing
 * two days has to do arithmetic against an arbitrary number. A minimum of 4
 * keeps a quiet week from rendering as a full-height spike off a single event.
 */
function niceMax(value) {
  const max = Math.max(value, 4);
  const magnitude = 10 ** Math.floor(Math.log10(max));
  const normalized = max / magnitude;
  const step = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return step * magnitude;
}

export function ActivityTrendChart({ series = [], loading = false, days = 30 }) {
  const uid = useId().replace(/:/g, '');
  const [hovered, setHovered] = useState(null);

  const geometry = useMemo(() => {
    if (!series.length) return null;

    const peak = series.reduce(
      (max, point) => Math.max(max, point.activeCustomers || 0, point.signups || 0),
      0
    );
    const axisMax = niceMax(peak);

    // A single data point has no span to divide, so it is centred.
    const stepX = series.length > 1 ? PLOT_WIDTH / (series.length - 1) : 0;
    const xAt = (index) =>
      series.length > 1 ? PADDING.left + index * stepX : PADDING.left + PLOT_WIDTH / 2;
    const yAt = (value) => PADDING.top + PLOT_HEIGHT - (Math.max(0, value) / axisMax) * PLOT_HEIGHT;

    const lines = SERIES.map((spec) => {
      const points = series.map((point, index) => ({
        x: xAt(index),
        y: yAt(point[spec.key] || 0),
      }));

      return {
        ...spec,
        points,
        path: points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' '),
        area:
          `M ${points[0].x.toFixed(1)} ${(PADDING.top + PLOT_HEIGHT).toFixed(1)} ` +
          points.map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ') +
          ` L ${points[points.length - 1].x.toFixed(1)} ${(PADDING.top + PLOT_HEIGHT).toFixed(1)} Z`,
        total: series.reduce((sum, point) => sum + (point[spec.key] || 0), 0),
        last: series[series.length - 1][spec.key] || 0,
      };
    });

    // Four gridlines, labelled with whole numbers only: half a customer is not
    // a thing, and a 0.5 tick on a count axis is a category error.
    const ticks = [0, 0.25, 0.5, 0.75, 1]
      .map((fraction) => Math.round(axisMax * fraction))
      .filter((value, index, all) => all.indexOf(value) === index)
      .map((value) => ({ value, y: yAt(value) }));

    return { axisMax, lines, ticks, xAt, stepX };
  }, [series]);

  if (loading && !series.length) {
    return <div className="h-60 w-full animate-pulse rounded-xl bg-slate-100" />;
  }

  if (!geometry) {
    return (
      <p className="flex h-60 items-center justify-center text-sm text-slate-500">
        No activity has been recorded yet.
      </p>
    );
  }

  const { lines, ticks, xAt } = geometry;
  const hoveredPoint = hovered == null ? null : series[hovered];

  /**
   * Which x-labels to print. Every day's label would collide past about a
   * fortnight, so the list is thinned to roughly seven and the last day is
   * always kept - a chart whose right edge is unlabelled does not say when it
   * ends.
   */
  const labelEvery = Math.max(1, Math.ceil(series.length / 7));

  return (
    <div>
      {/* Legend. Two series, so identity is never carried by colour alone. */}
      <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-2">
        {lines.map((line) => (
          <span key={line.key} className="inline-flex items-center gap-2 text-xs text-slate-600">
            <span
              className="h-0.5 w-5 rounded-full"
              style={{ backgroundColor: line.color }}
              aria-hidden="true"
            />
            <span className="font-medium text-slate-700">{line.label}</span>
            <span className="text-slate-500">{formatNumber(line.total)} over {days} days</span>
          </span>
        ))}
      </div>

      <div className="relative">
        <svg
          viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
          className="w-full"
          role="img"
          aria-label={`Daily active customers and new registrations over the last ${days} days`}
          onMouseLeave={() => setHovered(null)}
        >
          <defs>
            {lines.map((line) => (
              <linearGradient key={line.key} id={`${uid}-${line.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={line.color} stopOpacity="0.18" />
                <stop offset="100%" stopColor={line.color} stopOpacity="0" />
              </linearGradient>
            ))}
          </defs>

          {/* Gridlines and the y-axis, kept recessive. */}
          {ticks.map((tick) => (
            <g key={tick.value}>
              <line
                x1={PADDING.left}
                y1={tick.y}
                x2={PADDING.left + PLOT_WIDTH}
                y2={tick.y}
                stroke="#E2E8F0"
                strokeWidth="1"
              />
              <text
                x={PADDING.left - 8}
                y={tick.y + 3.5}
                textAnchor="end"
                className="fill-slate-400"
                style={{ fontSize: '10px' }}
              >
                {tick.value}
              </text>
            </g>
          ))}

          {lines.map((line) => (
            <g key={line.key}>
              <path d={line.area} fill={`url(#${uid}-${line.key})`} />
              <path
                d={line.path}
                fill="none"
                stroke={line.color}
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </g>
          ))}

          {/* The hovered day: a crosshair plus a marker per series. */}
          {hovered != null ? (
            <g>
              <line
                x1={xAt(hovered)}
                y1={PADDING.top}
                x2={xAt(hovered)}
                y2={PADDING.top + PLOT_HEIGHT}
                stroke="#94A3B8"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              {lines.map((line) => (
                <circle
                  key={line.key}
                  cx={line.points[hovered].x}
                  cy={line.points[hovered].y}
                  r="4.5"
                  fill={line.color}
                  stroke="#FFFFFF"
                  strokeWidth="2"
                />
              ))}
            </g>
          ) : null}

          {/* Date labels, thinned to avoid collisions. */}
          {series.map((point, index) =>
            index % labelEvery === 0 || index === series.length - 1 ? (
              <text
                key={point.date}
                x={xAt(index)}
                y={VIEW_HEIGHT - 8}
                textAnchor={index === 0 ? 'start' : index === series.length - 1 ? 'end' : 'middle'}
                className="fill-slate-400"
                style={{ fontSize: '10px' }}
              >
                {point.label}
              </text>
            ) : null
          )}

          {/*
            Invisible hit bands, one per day, each wider than the marks it
            selects. Hovering a 2px line directly is not a realistic target
            with a mouse and impossible with a coarse pointer.
          */}
          {series.map((point, index) => {
            const width = PLOT_WIDTH / Math.max(1, series.length);
            return (
              <rect
                key={`hit-${point.date}`}
                x={xAt(index) - width / 2}
                y={PADDING.top}
                width={width}
                height={PLOT_HEIGHT}
                fill="transparent"
                onMouseEnter={() => setHovered(index)}
                onFocus={() => setHovered(index)}
                tabIndex={-1}
              />
            );
          })}
        </svg>

        {hoveredPoint ? (
          /*
            Clamped away from both edges. Centred on the day it describes, the
            tooltip would hang off the card on the first and last points, where
            a reader is most likely to hover - the chart's newest day is its
            right-hand edge.
          */
          <div
            className="pointer-events-none absolute top-0 z-10 w-48 -translate-x-1/2 rounded-xl border border-brand-100 bg-white p-3 text-xs shadow-lg"
            style={{
              left: `${Math.min(86, Math.max(14, (xAt(hovered) / VIEW_WIDTH) * 100)).toFixed(2)}%`,
            }}
            role="status"
          >
            <p className="font-semibold text-navy">{hoveredPoint.label}</p>
            <dl className="mt-1.5 space-y-1">
              {lines.map((line) => (
                <div key={line.key} className="flex items-center justify-between gap-2">
                  <dt className="flex items-center gap-1.5 text-slate-600">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: line.color }}
                      aria-hidden="true"
                    />
                    {line.label}
                  </dt>
                  <dd className="font-semibold text-navy">
                    {formatNumber(hoveredPoint[line.key] || 0)}
                  </dd>
                </div>
              ))}
              {/* Event counts, kept off the axis - see the note at the top. */}
              <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-1 text-slate-500">
                <dt>Sign-ins</dt>
                <dd>{formatNumber(hoveredPoint.logins || 0)}</dd>
              </div>
              <div className="flex items-center justify-between gap-2 text-slate-500">
                <dt>Bookings made</dt>
                <dd>{formatNumber(hoveredPoint.bookings || 0)}</dd>
              </div>
            </dl>
          </div>
        ) : null}
      </div>

      {/*
        The same numbers as a table, for a screen reader and for anyone who
        cannot separate the two lines by colour. Collapsed by default so it
        does not push the log table off the screen.
      */}
      <details className="mt-3">
        <summary className="cursor-pointer text-xs font-semibold text-brand-700 hover:underline">
          View as a table
        </summary>
        <div className="mt-2 max-h-64 overflow-auto rounded-lg border border-slate-200">
          <table className="min-w-full text-xs">
            <thead className="sticky top-0 bg-slate-50 text-left text-slate-500">
              <tr>
                <th className="px-3 py-2 font-semibold">Day</th>
                <th className="px-3 py-2 text-right font-semibold">Active customers</th>
                <th className="px-3 py-2 text-right font-semibold">New registrations</th>
                <th className="px-3 py-2 text-right font-semibold">Sign-ins</th>
                <th className="px-3 py-2 text-right font-semibold">Bookings</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {series.map((point) => (
                <tr key={point.date}>
                  <td className="px-3 py-1.5 text-slate-700">{point.label}</td>
                  <td className="px-3 py-1.5 text-right text-slate-700">
                    {formatNumber(point.activeCustomers || 0)}
                  </td>
                  <td className="px-3 py-1.5 text-right text-slate-700">
                    {formatNumber(point.signups || 0)}
                  </td>
                  <td className="px-3 py-1.5 text-right text-slate-500">
                    {formatNumber(point.logins || 0)}
                  </td>
                  <td className="px-3 py-1.5 text-right text-slate-500">
                    {formatNumber(point.bookings || 0)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
