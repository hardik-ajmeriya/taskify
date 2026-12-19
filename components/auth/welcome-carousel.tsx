'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, m } from 'motion/react';
import { Illustration, type InkName } from '@/components/shared/illustration';
import { transition } from '@/lib/motion/presets';

/**
 * The three cards before sign-in. Copy is the canvas's, word for word.
 *
 * Deliberately BEFORE login, as in the canvas: showing what the app does
 * costs the visitor nothing, and asking for an email before they know is how
 * you lose them on the first screen.
 */
const SLIDES: Array<{ ink: InkName; title: string; body: string }> = [
  {
    ink: 'capture',
    title: 'Catch every task',
    body: 'Type it the way you think, like “Call client 4pm 30m”. Taskify sorts out the time.',
  },
  {
    ink: 'plan',
    title: 'Plan in two minutes',
    body: 'Pick what matters, see if it fits, and drop it on your day.',
  },
  {
    ink: 'shutdown',
    title: 'Close the day calmly',
    body: 'See what you finished and move the rest to tomorrow in one tap.',
  },
];

export function WelcomeCarousel() {
  const router = useRouter();
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const last = index === SLIDES.length - 1;
  const slide = SLIDES[index]!;

  function go(next: number) {
    if (next < 0 || next >= SLIDES.length) return;
    setDirection(next > index ? 1 : -1);
    setIndex(next);
  }

  return (
    <main
      className="mx-auto flex min-h-dvh w-full max-w-[420px] flex-col px-6"
      style={{ paddingTop: 'max(44px, env(safe-area-inset-top))', paddingBottom: 24 }}
    >
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => router.push('/login')}
          style={{
            minHeight: 44,
            background: 'none',
            color: 'var(--muted)',
            fontSize: 'var(--text-block)',
            fontWeight: 600,
          }}
        >
          Skip
        </button>
      </div>

      <div
        className="relative flex flex-1 items-center justify-center overflow-hidden"
        /* Horizontal drag moves between cards; the buttons do the same thing
           for anyone who does not think to swipe. */
      >
        <AnimatePresence mode="wait" custom={direction}>
          <m.section
            key={index}
            custom={direction}
            initial={{ opacity: 0, x: direction * 24 }}
            animate={{ opacity: 1, x: 0, transition: transition.base }}
            exit={{ opacity: 0, x: direction * -24, transition: transition.fast }}
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.12}
            onDragEnd={(_, info) => {
              if (info.offset.x < -60) go(index + 1);
              else if (info.offset.x > 60) go(index - 1);
            }}
            className="flex flex-col items-center gap-7 text-center"
          >
            <Illustration name={slide.ink} width={220} height={220} />
            <div className="flex flex-col gap-2.5">
              <h1 className="m-0" style={{ fontSize: 30, lineHeight: 1.15, fontWeight: 700 }}>
                {slide.title}
              </h1>
              <p
                className="m-0"
                style={{ fontSize: 'var(--text-body)', lineHeight: 1.5, color: 'var(--muted)' }}
              >
                {slide.body}
              </p>
            </div>
          </m.section>
        </AnimatePresence>
      </div>

      <div className="flex flex-col gap-5">
        <div className="flex justify-center gap-2" role="tablist" aria-label="Slides">
          {SLIDES.map((s, i) => (
            <button
              key={s.ink}
              role="tab"
              aria-selected={i === index}
              aria-label={s.title}
              onClick={() => go(i)}
              style={{
                width: i === index ? 20 : 8,
                height: 8,
                minHeight: 8,
                borderRadius: 4,
                background: i === index ? 'var(--accent)' : 'var(--border)',
                transition: 'width .24s cubic-bezier(.2,0,0,1)',
              }}
            />
          ))}
        </div>

        <button
          type="button"
          onClick={() => (last ? router.push('/login') : go(index + 1))}
          style={{
            minHeight: 52,
            borderRadius: 'var(--radius-pill)',
            background: 'var(--accent)',
            color: 'var(--on-accent)',
            fontSize: 'var(--text-block)',
            fontWeight: 600,
          }}
        >
          {last ? 'Get started' : 'Next'}
        </button>
      </div>
    </main>
  );
}
