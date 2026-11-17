import { useState } from 'react';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Feedback';
import { Spinner } from '../ui/Spinner';
import { resolveMediaUrl } from '../../lib/api';

/**
 * Manages the photos already saved on a vehicle: choose the cover, reorder,
 * delete.
 *
 * Reordering uses explicit left/right buttons rather than drag-and-drop. Drag
 * is pleasant with a mouse and close to unusable with a keyboard or on a
 * touch screen, and the arrows work everywhere; HTML5 drag is also offered on
 * top for anyone who reaches for it.
 *
 * Each action calls the API and the parent re-renders from the response, so
 * the displayed order is always the server's, never an optimistic guess that
 * could drift from it.
 */
export function GalleryManager({ images = [], onSetPrimary, onDelete, onReorder, busy = false }) {
  const [pendingId, setPendingId] = useState(null);
  const [dragIndex, setDragIndex] = useState(null);
  const [confirmId, setConfirmId] = useState(null);

  async function run(id, action) {
    setPendingId(id);
    try {
      await action();
    } finally {
      setPendingId(null);
      setConfirmId(null);
    }
  }

  /** Moves one photo and sends the whole new order, which is what the API wants. */
  function move(index, direction) {
    const target = index + direction;
    if (target < 0 || target >= images.length) return;

    const order = images.map((image) => image.id);
    [order[index], order[target]] = [order[target], order[index]];
    run(images[index].id, () => onReorder(order));
  }

  function handleDrop(event, dropIndex) {
    event.preventDefault();
    if (dragIndex === null || dragIndex === dropIndex) {
      setDragIndex(null);
      return;
    }

    const order = images.map((image) => image.id);
    const [moved] = order.splice(dragIndex, 1);
    order.splice(dropIndex, 0, moved);
    setDragIndex(null);
    run(images[dragIndex].id, () => onReorder(order));
  }

  if (!images.length) {
    return (
      <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-500 ring-1 ring-inset ring-slate-200">
        This vehicle has no photos yet. Add some above.
      </p>
    );
  }

  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {images.map((image, index) => {
        const working = pendingId === image.id || busy;

        return (
          <li
            key={image.id}
            draggable={!working}
            onDragStart={() => setDragIndex(index)}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => handleDrop(event, index)}
            className={[
              'group relative overflow-hidden rounded-lg bg-slate-100 ring-1 transition',
              image.isPrimary ? 'ring-2 ring-brand-500' : 'ring-slate-200',
              dragIndex === index ? 'opacity-50' : '',
            ].join(' ')}
          >
            <div className="aspect-[4/3] w-full">
              <img
                src={resolveMediaUrl(image.url)}
                alt={image.isPrimary ? 'Cover photo' : `Photo ${index + 1}`}
                loading="lazy"
                className="h-full w-full object-cover"
              />
            </div>

            {working ? (
              <div className="absolute inset-0 flex items-center justify-center bg-white/70">
                <Spinner className="h-5 w-5 text-brand-600" />
              </div>
            ) : null}

            {image.isPrimary ? (
              <span className="absolute left-1.5 top-1.5">
                <Badge tone="brand">Cover</Badge>
              </span>
            ) : null}

            <div className="flex items-center justify-between gap-1 px-1.5 py-1.5">
              <div className="flex gap-0.5">
                <IconButton
                  label="Move left"
                  disabled={index === 0 || working}
                  onClick={() => move(index, -1)}
                >
                  <svg viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5">
                    <path d="M12.5 4.5 7 10l5.5 5.5 1.1-1.1L9.2 10l4.4-4.4-1.1-1.1Z" />
                  </svg>
                </IconButton>

                <IconButton
                  label="Move right"
                  disabled={index === images.length - 1 || working}
                  onClick={() => move(index, 1)}
                >
                  <svg viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5">
                    <path d="M7.5 4.5 6.4 5.6 10.8 10l-4.4 4.4 1.1 1.1L13 10 7.5 4.5Z" />
                  </svg>
                </IconButton>
              </div>

              <div className="flex gap-0.5">
                {!image.isPrimary ? (
                  <IconButton
                    label="Make this the cover photo"
                    disabled={working}
                    onClick={() => run(image.id, () => onSetPrimary(image.id))}
                  >
                    <svg viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5">
                      <path d="M10 2.5l2.3 4.7 5.2.8-3.8 3.6.9 5.2-4.6-2.5-4.6 2.5.9-5.2L2.5 8l5.2-.8L10 2.5Z" />
                    </svg>
                  </IconButton>
                ) : null}

                {confirmId === image.id ? (
                  <Button
                    size="sm"
                    variant="danger"
                    className="px-1.5 py-0.5 text-[10px]"
                    disabled={working}
                    onClick={() => run(image.id, () => onDelete(image.id))}
                  >
                    Sure?
                  </Button>
                ) : (
                  <IconButton
                    label="Delete this photo"
                    disabled={working}
                    danger
                    onClick={() => setConfirmId(image.id)}
                  >
                    <svg viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5">
                      <path d="M7.5 2.5h5l.5 1h3v1.5h-13V3.5h3l.5-1ZM4.5 6h11l-.8 10.1a1.5 1.5 0 0 1-1.5 1.4H6.8a1.5 1.5 0 0 1-1.5-1.4L4.5 6Z" />
                    </svg>
                  </IconButton>
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function IconButton({ label, children, danger = false, ...rest }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={[
        'rounded p-1 transition disabled:cursor-not-allowed disabled:opacity-30',
        danger
          ? 'text-slate-400 hover:bg-red-50 hover:text-red-600'
          : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700',
      ].join(' ')}
      {...rest}
    >
      {children}
    </button>
  );
}
