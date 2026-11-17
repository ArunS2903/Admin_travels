import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from '../ui/Feedback';
import { formatBytes } from '../../lib/vehicleConstants';

/**
 * Photo picker for the vehicle form, enforcing the same limits the server does:
 * at most `maxImages` in total, JPG/PNG/WEBP only, and `maxBytes` each.
 *
 * Checking here is a courtesy, not a security boundary - the server re-checks
 * everything, including the file's magic bytes, which a browser cannot be
 * trusted to report. The point is to tell the operator *before* they wait for a
 * 12 MB upload to be refused.
 *
 * `existingCount` lets the component account for photos already on the vehicle,
 * so the remaining-slots maths is right when editing rather than creating.
 */
export function ImageUploader({
  files,
  onChange,
  existingCount = 0,
  maxImages = 5,
  maxBytes = 5 * 1024 * 1024,
  allowedMimeTypes = ['image/jpeg', 'image/png', 'image/webp'],
  disabled = false,
}) {
  const inputRef = useRef(null);
  const [errors, setErrors] = useState([]);
  const [dragging, setDragging] = useState(false);

  const remaining = Math.max(0, maxImages - existingCount - files.length);
  const full = remaining === 0;

  /**
   * Object URLs for the previews. They are revoked when the file list changes
   * or the component unmounts - without that, every re-pick leaks a blob for
   * the lifetime of the page.
   */
  const [previews, setPreviews] = useState([]);

  useEffect(() => {
    const urls = files.map((file) => URL.createObjectURL(file));
    setPreviews(urls);
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, [files]);

  const accept = useCallback(
    (incoming) => {
      const candidates = Array.from(incoming || []);
      if (!candidates.length) return;

      const problems = [];
      const accepted = [];

      for (const file of candidates) {
        if (!allowedMimeTypes.includes(file.type)) {
          problems.push(`"${file.name}" is not a JPG, PNG or WEBP image.`);
          continue;
        }

        if (file.size > maxBytes) {
          problems.push(
            `"${file.name}" is ${formatBytes(file.size)} - the limit is ${formatBytes(maxBytes)}.`
          );
          continue;
        }

        // Same name and size as one already picked: almost certainly a
        // double-pick rather than two different photos.
        const duplicate = files.some(
          (existing) => existing.name === file.name && existing.size === file.size
        );
        if (duplicate) {
          problems.push(`"${file.name}" has already been added.`);
          continue;
        }

        accepted.push(file);
      }

      // Trim to the slots actually left, and say so rather than silently
      // dropping the overflow.
      const room = Math.max(0, maxImages - existingCount - files.length);
      const taken = accepted.slice(0, room);
      const rejected = accepted.length - taken.length;

      if (rejected > 0) {
        problems.push(
          room === 0
            ? `You already have the maximum of ${maxImages} photos.`
            : `Only ${room} more photo${room === 1 ? '' : 's'} can be added, so ${rejected} ${
                rejected === 1 ? 'was' : 'were'
              } skipped.`
        );
      }

      setErrors(problems);
      if (taken.length) onChange([...files, ...taken]);
    },
    [allowedMimeTypes, existingCount, files, maxBytes, maxImages, onChange]
  );

  function removeAt(index) {
    setErrors([]);
    onChange(files.filter((_, position) => position !== index));
  }

  function handleDrop(event) {
    event.preventDefault();
    setDragging(false);
    if (disabled || full) return;
    accept(event.dataTransfer?.files);
  }

  return (
    <div>
      <div
        onDragOver={(event) => {
          event.preventDefault();
          if (!disabled && !full) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={[
          'rounded-xl border-2 border-dashed p-6 text-center transition',
          dragging ? 'border-brand-500 bg-brand-50' : 'border-slate-300 bg-slate-50',
          disabled || full ? 'opacity-60' : '',
        ].join(' ')}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={allowedMimeTypes.join(',')}
          disabled={disabled || full}
          onChange={(event) => {
            accept(event.target.files);
            // Reset, so picking the same file again still fires a change.
            event.target.value = '';
          }}
          className="sr-only"
          id="vehicle-images"
        />

        <svg
          viewBox="0 0 24 24"
          fill="none"
          className="mx-auto h-9 w-9 text-slate-400"
          aria-hidden="true"
        >
          <path
            d="M4 16.5V6.5A1.5 1.5 0 0 1 5.5 5h13A1.5 1.5 0 0 1 20 6.5v11A1.5 1.5 0 0 1 18.5 19h-13A1.5 1.5 0 0 1 4 17.5Zm0 0 4.6-4.6a1.5 1.5 0 0 1 2.1 0l3.3 3.3m0 0 1.9-1.9a1.5 1.5 0 0 1 2.1 0L20 15"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="15.5" cy="9" r="1.2" fill="currentColor" />
        </svg>

        <p className="mt-3 text-sm text-slate-600">
          {full ? (
            <span className="font-medium">
              You have the maximum of {maxImages} photos.
            </span>
          ) : (
            <>
              <label
                htmlFor="vehicle-images"
                className="cursor-pointer font-semibold text-brand-700 underline-offset-2 hover:underline"
              >
                Choose photos
              </label>{' '}
              or drag them here
            </>
          )}
        </p>

        <p className="mt-1 text-xs text-slate-500">
          JPG, PNG or WEBP &middot; up to {formatBytes(maxBytes)} each &middot;{' '}
          {existingCount + files.length} of {maxImages} used
          {remaining > 0 ? ` (${remaining} left)` : ''}
        </p>
      </div>

      {errors.length ? (
        <Alert tone="warning" className="mt-3" onDismiss={() => setErrors([])}>
          <ul className="space-y-0.5">
            {errors.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        </Alert>
      ) : null}

      {files.length ? (
        <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {files.map((file, index) => (
            <li
              key={`${file.name}-${file.size}-${index}`}
              className="group relative overflow-hidden rounded-lg bg-slate-100 ring-1 ring-slate-200"
            >
              <div className="aspect-[4/3] w-full">
                {previews[index] ? (
                  <img
                    src={previews[index]}
                    // The filename is the only description available here.
                    alt={file.name}
                    className="h-full w-full object-cover"
                  />
                ) : null}
              </div>

              {existingCount === 0 && index === 0 ? (
                <span className="absolute left-1.5 top-1.5 rounded bg-brand-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                  Cover
                </span>
              ) : null}

              <button
                type="button"
                onClick={() => removeAt(index)}
                disabled={disabled}
                aria-label={`Remove ${file.name}`}
                className="absolute right-1.5 top-1.5 rounded-full bg-slate-900/70 p-1 text-white opacity-0 transition group-hover:opacity-100 focus-visible:opacity-100"
              >
                <svg viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5">
                  <path d="M6.3 5.2 5.2 6.3 8.9 10l-3.7 3.7 1.1 1.1L10 11.1l3.7 3.7 1.1-1.1L11.1 10l3.7-3.7-1.1-1.1L10 8.9 6.3 5.2Z" />
                </svg>
              </button>

              <p className="truncate px-2 py-1.5 text-[11px] text-slate-500" title={file.name}>
                {formatBytes(file.size)}
              </p>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
