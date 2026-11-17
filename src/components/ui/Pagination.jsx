import { Button } from './Button';

/**
 * The pager every list page uses, driving the `{ page, limit, total, hasMore }`
 * envelope the backend's `paginated()` helper returns.
 *
 * With one page of results it collapses to a plain count rather than rendering
 * two disabled buttons: controls that can never do anything are noise, but the
 * total still has to be visible or a short list looks truncated.
 */
export function Pagination({ page, limit, total, hasMore, onPage, busy }) {
  const from = total === 0 ? 0 : (page - 1) * limit + 1;
  const to = Math.min(page * limit, total);
  const lastPage = Math.max(1, Math.ceil(total / limit));

  if (total <= limit) {
    return (
      <div className="border-t border-slate-100 px-5 py-3 text-sm text-slate-500">
        {total} result{total === 1 ? '' : 's'}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-3">
      <p className="text-sm text-slate-500">
        Showing <span className="font-medium text-slate-700">{from}</span>-
        <span className="font-medium text-slate-700">{to}</span> of{' '}
        <span className="font-medium text-slate-700">{total}</span>
      </p>

      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="secondary"
          disabled={page <= 1 || busy}
          onClick={() => onPage(page - 1)}
        >
          Previous
        </Button>
        <span className="text-sm text-slate-500">
          Page {page} of {lastPage}
        </span>
        <Button
          size="sm"
          variant="secondary"
          disabled={!hasMore || busy}
          onClick={() => onPage(page + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  );
}
