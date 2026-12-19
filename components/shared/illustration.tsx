/**
 * One of the nine ink illustrations, in the current theme's colours.
 *
 * Decorative by default: the heading beside an illustration always carries the
 * meaning, so announcing the picture too would just make a screen reader say
 * everything twice. Pass `alt` on the rare occasion the picture IS the message.
 *
 * Width and height are required so the box is reserved before the image
 * arrives — no layout shift, which is most of the Lighthouse CLS score.
 */

export type InkName =
  | 'capture'
  | 'plan'
  | 'shutdown'
  | 'calendar'
  | 'reminders'
  | 'offline'
  | 'welcome'
  | 'inbox-empty'
  | 'today-empty';

export function Illustration({
  name,
  width,
  height,
  alt,
  className = '',
}: {
  name: InkName;
  width: number;
  height: number;
  alt?: string;
  className?: string;
}) {
  return (
    <div
      className={`ink ink-${name} ${className}`}
      style={{ width, height, flex: 'none' }}
      {...(alt ? { role: 'img', 'aria-label': alt } : { 'aria-hidden': true })}
    />
  );
}
