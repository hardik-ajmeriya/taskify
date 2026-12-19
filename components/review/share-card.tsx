'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { m } from 'motion/react';
import type { WeekReview } from '@/lib/review';
import { formatWeekRange } from '@/lib/review';
import { formatDuration } from '@/lib/time';
import { sheet } from '@/lib/motion/presets';

/** The frames are drawn at 390 wide and exported at 1080 × 1350. */
const DESIGN_W = 390;
const SCALE = 1080 / DESIGN_W;
const EXPORT_W = 1080;
const EXPORT_H = 1350;
const DESIGN_H = EXPORT_H / SCALE;

/**
 * The share card.
 *
 * Drawn ONCE, on a canvas, and shown by scaling that same canvas down with
 * CSS. There is no second DOM version of the card: a preview built from
 * separate markup is a preview that drifts from the file people actually
 * post, and nobody notices until it is on Instagram.
 *
 * Colours and fonts are read from the live CSS custom properties, so the card
 * follows whichever theme is active without a second palette to keep in step.
 */
export function ShareCard({ review, onClose }: { review: WeekReview; onClose: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return;
    let cancelled = false;

    // Fonts must be resolved before the first stroke of text, or the canvas
    // silently falls back to a system face and the export looks nothing like
    // the app.
    void document.fonts.ready.then(() => {
      if (!cancelled) draw(canvas, review);
    });

    return () => {
      cancelled = true;
    };
  }, [review]);

  const toBlob = useCallback(
    () =>
      new Promise<Blob | null>((resolve) => {
        const canvas = canvasRef.current;
        if (canvas === null) return resolve(null);
        canvas.toBlob(resolve, 'image/png');
      }),
    [],
  );

  const share = useCallback(async () => {
    setBusy(true);
    setNote(null);
    try {
      const blob = await toBlob();
      if (blob === null) return setNote('Could not render the card.');
      const file = new File([blob], 'taskify-week.png', { type: 'image/png' });

      // canShare with the files is the only reliable test: several browsers
      // expose navigator.share and then reject a file payload.
      if (navigator.canShare?.({ files: [file] }) === true) {
        await navigator.share({ files: [file] });
        return;
      }
      download(blob);
      setNote('Saved to your downloads.');
    } catch (error) {
      // An AbortError is the user dismissing the share sheet. That is not a
      // failure and must not show one.
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setNote('Could not share that. The image is in your downloads instead.');
      const blob = await toBlob();
      if (blob !== null) download(blob);
    } finally {
      setBusy(false);
    }
  }, [toBlob]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Share your week"
      className="fixed inset-0 z-50 flex flex-col justify-end"
      style={{ background: 'color-mix(in srgb, var(--ink) 55%, transparent)' }}
    >
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0"
        style={{ background: 'transparent', border: 0 }}
      />

      <m.div
        variants={sheet}
        initial="hidden"
        animate="shown"
        exit="exit"
        className="relative mx-auto flex w-full max-w-[420px] flex-col gap-4 px-5 pt-5"
        style={{
          background: 'var(--bg)',
          borderTopLeftRadius: 'var(--radius-share)',
          borderTopRightRadius: 'var(--radius-share)',
          paddingBottom: 'max(24px, env(safe-area-inset-bottom))',
        }}
      >
        <canvas
          ref={canvasRef}
          width={EXPORT_W}
          height={EXPORT_H}
          aria-label={`Your week: ${review.percent}% of your plan done, ${formatDuration(review.doneMin)} of focused work`}
          className="w-full"
          style={{
            height: 'auto',
            borderRadius: 'var(--radius-share)',
            border: '1px solid var(--border)',
          }}
        />

        <div className="flex gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-5"
            style={{
              minHeight: 52,
              borderRadius: 'var(--radius-now-action)',
              border: '1px solid var(--border)',
              background: 'var(--surface)',
              color: 'var(--ink)',
              fontSize: 'var(--text-body)',
              fontWeight: 600,
            }}
          >
            Close
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void share()}
            className="flex-1"
            style={{
              minHeight: 52,
              borderRadius: 'var(--radius-now-action)',
              border: 0,
              background: 'var(--accent)',
              color: 'var(--on-accent)',
              fontSize: 'var(--text-body)',
              fontWeight: 600,
              opacity: busy ? 0.6 : 1,
            }}
          >
            {busy ? 'Preparing…' : 'Share image'}
          </button>
        </div>

        {note !== null ? (
          <p role="status" className="m-0 pb-1" style={{ fontSize: 'var(--text-meta)', color: 'var(--muted)' }}>
            {note}
          </p>
        ) : null}
      </m.div>
    </div>
  );
}

function download(blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'taskify-week.png';
  a.click();
  URL.revokeObjectURL(url);
}

// ------------------------------------------------------------- drawing ---

function draw(canvas: HTMLCanvasElement, review: WeekReview) {
  const ctx = canvas.getContext('2d');
  if (ctx === null) return;

  const css = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;

  const bg = v('--bg', '#111315');
  const ink = v('--ink', '#ECEDEE');
  const muted = v('--muted', '#9BA1A8');
  const accent = v('--accent', '#F2A93B');
  const surface = v('--surface', '#1B1E22');
  const border = v('--border', '#2A2E33');
  const heading = v('--font-heading', 'system-ui');
  const body = v('--font-body', 'system-ui');
  const headingWeight = v('--weight-heading', '600');

  ctx.resetTransform();
  ctx.scale(SCALE, SCALE); // everything below is in the frames' own units
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, DESIGN_W, DESIGN_H);

  const PAD_X = 28;
  const PAD_Y = 32;
  const right = DESIGN_W - PAD_X;

  // --- header -------------------------------------------------------------
  roundRect(ctx, PAD_X, PAD_Y, 36, 36, 9);
  ctx.fillStyle = accent;
  ctx.fill();

  ctx.fillStyle = v('--on-accent', '#111315');
  ctx.font = `700 20px ${heading}`;
  ctx.textAlign = 'center';
  ctx.fillText('T', PAD_X + 18, PAD_Y + 25);

  ctx.textAlign = 'left';
  ctx.fillStyle = ink;
  ctx.font = `${headingWeight} 17px ${heading}`;
  ctx.fillText('Taskify', PAD_X + 46, PAD_Y + 24);

  ctx.textAlign = 'right';
  ctx.fillStyle = muted;
  ctx.font = `400 13px ${body}`;
  ctx.fillText(shortRange(review), right, PAD_Y + 24);

  // --- headline -----------------------------------------------------------
  ctx.textAlign = 'left';
  ctx.fillStyle = ink;
  ctx.font = `${headingWeight} 38px ${heading}`;
  const title = `${review.percent}% of my plan, done.`;
  let y = PAD_Y + 36 + 16 + 12 + 34;
  for (const line of wrap(ctx, title, DESIGN_W - PAD_X * 2)) {
    ctx.fillText(line, PAD_X, y);
    y += 40; // 38px at line-height 1.05
  }

  ctx.fillStyle = muted;
  ctx.font = `400 16px ${body}`;
  ctx.fillText(`${formatDuration(review.doneMin)} of focused work this week.`, PAD_X, y + 12);

  // --- chart card, anchored to the bottom ---------------------------------
  const FOOT = 12;
  const CARD_H = 18 + 140 + 6 + 14 + 18;
  const cardY = DESIGN_H - PAD_Y - FOOT - 16 - CARD_H;

  roundRect(ctx, PAD_X, cardY, DESIGN_W - PAD_X * 2, CARD_H, 20);
  ctx.fillStyle = surface;
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = 1;
  ctx.stroke();

  const inner = DESIGN_W - PAD_X * 2 - 36;
  const colW = inner / 7;
  const peak = Math.max(1, ...review.days.map((d) => Math.max(d.plannedMin, d.doneMin)));
  const baseline = cardY + 18 + 140;

  review.days.forEach((d, i) => {
    const cx = PAD_X + 18 + colW * i + colW / 2;
    const plannedH = Math.round((d.plannedMin / peak) * 140);
    const doneH = Math.round((d.doneMin / peak) * 140);

    if (plannedH > 0) {
      roundRect(ctx, cx - 11.5, baseline - plannedH, 10, plannedH, 3);
      ctx.fillStyle = border;
      ctx.fill();
    }
    if (doneH > 0) {
      roundRect(ctx, cx + 1.5, baseline - doneH, 10, doneH, 3);
      ctx.fillStyle = accent;
      ctx.fill();
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = muted;
    ctx.font = `600 11px ${body}`;
    ctx.fillText(d.letter, cx, baseline + 17);
  });

  // --- footer -------------------------------------------------------------
  ctx.textAlign = 'center';
  ctx.fillStyle = muted;
  ctx.font = `400 12px ${body}`;
  ctx.fillText('Planned with Taskify', DESIGN_W / 2, DESIGN_H - PAD_Y);
}

function shortRange(review: WeekReview): string {
  // "14 to 20 December" is too long for the header at 13px; the frame shows
  // the abbreviated month.
  return formatWeekRange(review.weekStart, review.weekEnd).replace(
    /([A-Z][a-z]{2})[a-z]+$/,
    '$1',
  );
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line === '' ? word : `${line} ${word}`;
    if (ctx.measureText(next).width > maxWidth && line !== '') {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line !== '') lines.push(line);
  return lines;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
