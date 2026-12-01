import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Feedback';

function toLocalYmd(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toLocalYm(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function currentMonthValue() {
  return toLocalYm(new Date());
}

export function previousMonthValue() {
  const now = new Date();
  return toLocalYm(new Date(now.getFullYear(), now.getMonth() - 1, 1));
}

export function todayYmdValue() {
  return toLocalYmd(new Date());
}

export function daysAgoYmdValue(days) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return toLocalYmd(d);
}

const INPUT_CLASS =
  'rounded-lg border-0 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm ' +
  'ring-1 ring-inset ring-slate-300 focus:ring-2 focus:ring-inset focus:ring-brand-600';

/**
 * Filter bar for switching the Dashboard between All time, Monthly revenue,
 * and Date / Date-range revenue reports.
 */
export function DashboardFilterBar({
  mode,
  month,
  from,
  to,
  periodLabel,
  loading,
  onChangeFilter,
  onReset,
}) {
  const dateRangeInvalid = mode === 'date' && Boolean(from && to && from > to);

  const tabs = [
    { id: 'all', label: 'All time' },
    { id: 'monthly', label: 'Monthly' },
    { id: 'date', label: 'Date / Range' },
  ];

  function handleModeSelect(nextMode) {
    if (nextMode === mode) return;
    if (nextMode === 'all') {
      onReset();
      return;
    }
    if (nextMode === 'monthly') {
      onChangeFilter({
        mode: 'monthly',
        month: month || currentMonthValue(),
        from: '',
        to: '',
      });
      return;
    }
    const today = todayYmdValue();
    onChangeFilter({
      mode: 'date',
      month: '',
      from: from || today,
      to: to || today,
    });
  }

  return (
    <Card className="mb-6 print:hidden">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        {/* Left: Mode selector + active period controls */}
        <div className="flex flex-wrap items-center gap-3">
          <div
            className="inline-flex rounded-lg bg-slate-100 p-1 ring-1 ring-slate-200/80"
            role="tablist"
            aria-label="Revenue report filter mode"
          >
            {tabs.map((tab) => {
              const active = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleModeSelect(tab.id)}
                  className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${
                    active
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {mode === 'monthly' ? (
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="dashboard-month-filter" className="text-xs font-medium text-slate-500">
                Month
              </label>
              <input
                id="dashboard-month-filter"
                type="month"
                value={month || currentMonthValue()}
                onChange={(event) =>
                  onChangeFilter({
                    mode: 'monthly',
                    month: event.target.value || currentMonthValue(),
                    from: '',
                    to: '',
                  })
                }
                className={INPUT_CLASS}
              />
              <button
                type="button"
                onClick={() =>
                  onChangeFilter({ mode: 'monthly', month: currentMonthValue(), from: '', to: '' })
                }
                className="rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200 transition hover:bg-slate-50"
              >
                This month
              </button>
              <button
                type="button"
                onClick={() =>
                  onChangeFilter({ mode: 'monthly', month: previousMonthValue(), from: '', to: '' })
                }
                className="rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200 transition hover:bg-slate-50"
              >
                Last month
              </button>
            </div>
          ) : null}

          {mode === 'date' ? (
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="dashboard-from-date" className="text-xs font-medium text-slate-500">
                From
              </label>
              <input
                id="dashboard-from-date"
                type="date"
                value={from || ''}
                max={to || undefined}
                onChange={(event) =>
                  onChangeFilter({
                    mode: 'date',
                    month: '',
                    from: event.target.value,
                    to: to || event.target.value,
                  })
                }
                className={INPUT_CLASS}
              />

              <label htmlFor="dashboard-to-date" className="text-xs font-medium text-slate-500">
                To
              </label>
              <input
                id="dashboard-to-date"
                type="date"
                value={to || ''}
                min={from || undefined}
                onChange={(event) =>
                  onChangeFilter({
                    mode: 'date',
                    month: '',
                    from: from || event.target.value,
                    to: event.target.value,
                  })
                }
                className={INPUT_CLASS}
              />

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const today = todayYmdValue();
                    onChangeFilter({ mode: 'date', month: '', from: today, to: today });
                  }}
                  className="rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200 transition hover:bg-slate-50"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeFilter({
                      mode: 'date',
                      month: '',
                      from: daysAgoYmdValue(6),
                      to: todayYmdValue(),
                    })
                  }
                  className="rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200 transition hover:bg-slate-50"
                >
                  Last 7 days
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeFilter({
                      mode: 'date',
                      month: '',
                      from: daysAgoYmdValue(29),
                      to: todayYmdValue(),
                    })
                  }
                  className="rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200 transition hover:bg-slate-50"
                >
                  Last 30 days
                </button>
              </div>
            </div>
          ) : null}
        </div>

        {/* Right: Active period status + reset */}
        <div className="flex flex-wrap items-center gap-2.5">
          <Badge tone={mode === 'all' ? 'slate' : 'brand'}>
            {loading ? 'Updating…' : `Showing: ${periodLabel || 'All time'}`}
          </Badge>

          {mode !== 'all' ? (
            <Button variant="ghost" size="sm" onClick={onReset}>
              Clear filter
            </Button>
          ) : null}
        </div>
      </div>

      {dateRangeInvalid ? (
        <p className="mt-2.5 text-xs font-medium text-red-600" role="alert">
          End date must be on or after start date.
        </p>
      ) : null}
    </Card>
  );
}
