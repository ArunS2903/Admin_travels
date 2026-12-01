import { useEffect } from 'react';
import { Spinner } from '../ui/Spinner';

/**
 * Modal triggered by the Dashboard's Page Print / Export button.
 *
 * Lets the operator choose between a print-ready PDF document and an editable
 * Excel (.xlsx) workbook for the currently active dashboard filter.
 */
export function ExportPrintModal({
  open,
  onClose,
  onSelectPdf,
  onSelectExcel,
  busyFormat = null,
  error = null,
  periodLabel = 'All time',
}) {
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !busyFormat) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busyFormat, onClose]);

  if (!open) return null;

  const isBusy = Boolean(busyFormat);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px] print:hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-print-modal-title"
      onClick={() => {
        if (!isBusy) onClose();
      }}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-slate-200 animate-fade-in"
        onClick={(event) => event.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 bg-gradient-to-r from-indigo-600 via-violet-600 to-purple-600 px-6 py-5 text-white">
          <div>
            <h2 id="export-print-modal-title" className="text-xl font-bold tracking-tight">
              Export / Print
            </h2>
            <p className="mt-0.5 text-sm text-indigo-100">Choose a format to continue</p>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isBusy}
            aria-label="Close Export / Print dialog"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/20 text-white transition hover:bg-white/30 disabled:opacity-50"
          >
            <svg viewBox="0 0 20 20" fill="currentColor" className="h-5 w-5" aria-hidden="true">
              <path d="M6.3 5.2 5.2 6.3 8.9 10l-3.7 3.7 1.1 1.1L10 11.1l3.7 3.7 1.1-1.1L11.1 10l3.7-3.7-1.1-1.1L10 8.9 6.3 5.2Z" />
            </svg>
          </button>
        </div>

        {/* Body */}
        <div className="p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3.5 py-2 text-xs text-slate-600 ring-1 ring-slate-200/80">
            <span>
              Report period: <strong className="font-semibold text-slate-900">{periodLabel}</strong>
            </span>
            <span className="text-slate-400">Revenue &amp; booking breakdown</span>
          </div>

          {error ? (
            <div
              className="mb-4 rounded-lg bg-red-50 px-3.5 py-2.5 text-sm text-red-700 ring-1 ring-red-200"
              role="alert"
            >
              {error.message || 'Could not generate the report. Please try again.'}
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* PDF Card */}
            <button
              type="button"
              onClick={onSelectPdf}
              disabled={isBusy}
              className="group flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-red-300 hover:bg-red-50/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-red-600 text-white shadow-sm transition group-hover:scale-105">
                {busyFormat === 'pdf' ? (
                  <Spinner className="h-5 w-5 text-white" label="Preparing PDF" />
                ) : (
                  <IconPdfFile className="h-6 w-6" />
                )}
              </span>

              <span className="min-w-0">
                <span className="block text-base font-bold text-slate-900">PDF</span>
                <span className="mt-0.5 block text-sm text-slate-500">
                  {busyFormat === 'pdf' ? 'Preparing print view...' : 'Print-ready document'}
                </span>
              </span>
            </button>

            {/* Excel Card */}
            <button
              type="button"
              onClick={onSelectExcel}
              disabled={isBusy}
              className="group flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-emerald-300 hover:bg-emerald-50/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-700 text-white shadow-sm transition group-hover:scale-105">
                {busyFormat === 'excel' ? (
                  <Spinner className="h-5 w-5 text-white" label="Generating Excel" />
                ) : (
                  <IconExcelFile className="h-6 w-6" />
                )}
              </span>

              <span className="min-w-0">
                <span className="block text-base font-bold text-slate-900">Excel</span>
                <span className="mt-0.5 block text-sm text-slate-500">
                  {busyFormat === 'excel' ? 'Generating spreadsheet...' : 'Editable spreadsheet'}
                </span>
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function IconPdfFile({ className }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M7 3.5h6.5L18 8v12.5a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-16a1 1 0 0 1 1-1Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path d="M13 3.5V8h4.5" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <path
        d="M8.8 16.5c.6-1.5 1.8-4.5 2.7-6.3.7 1.6 2.1 4.1 3.7 5.2-1.8-.1-4.8.4-6.4 1.1Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconExcelFile({ className }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M7 3.5h6.5L18 8v12.5a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-16a1 1 0 0 1 1-1Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path d="M13 3.5V8h4.5" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <path
        d="m9.5 12.5 5 5m0-5-5 5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}
