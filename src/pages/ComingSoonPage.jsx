import { Card, PageHeader } from '../components/ui/Card';

/**
 * Stands in for a module that is routed and reachable but not built yet.
 *
 * It says what the page will do and what still has to be decided, rather than
 * pretending to be empty data - an operator who lands here should be able to
 * tell "not built yet" from "nothing to show".
 */
export function ComingSoonPage({ title, description, planned = [], blockedOn = null }) {
  return (
    <>
      <PageHeader title={title} description={description} />

      <Card>
        <div className="flex items-start gap-4">
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600"
            aria-hidden="true"
          >
            <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5">
              <path
                d="M12 7v5l3 2"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.8" />
            </svg>
          </span>

          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900">Not built yet</h2>
            <p className="mt-1 text-sm text-slate-600">
              The route and the navigation are in place. This module is next.
            </p>

            {planned.length ? (
              <>
                <p className="mt-5 text-xs font-semibold uppercase tracking-wide text-slate-400">
                  What it will do
                </p>
                <ul className="mt-2 space-y-1.5">
                  {planned.map((item) => (
                    <li key={item} className="flex items-start gap-2 text-sm text-slate-600">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-300" />
                      {item}
                    </li>
                  ))}
                </ul>
              </>
            ) : null}

            {blockedOn ? (
              <div className="mt-5 rounded-lg bg-amber-50 p-3.5 text-sm text-amber-900 ring-1 ring-inset ring-amber-200">
                <p className="font-semibold">Needs a decision first</p>
                <p className="mt-0.5">{blockedOn}</p>
              </div>
            ) : null}
          </div>
        </div>
      </Card>
    </>
  );
}

export function NotFoundPage() {
  return (
    <>
      <PageHeader title="Page not found" description="That address does not match any page here." />
      <Card>
        <p className="text-sm text-slate-600">
          Check the link, or pick a page from the sidebar.
        </p>
      </Card>
    </>
  );
}
