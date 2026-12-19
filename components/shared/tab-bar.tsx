'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/lib/db/dexie';

/**
 * Four tabs, 48px tall each, 11px labels — straight off the canvas.
 *
 * The Inbox badge reads Dexie, so it is correct offline and updates the moment
 * a task is filed, with no round trip. `setAppBadge` is attempted separately
 * and its absence is never surfaced: the count always renders here regardless.
 */

const TABS = [
  { href: '/today', label: 'Today', icon: CalendarIcon },
  { href: '/inbox', label: 'Inbox', icon: InboxIcon },
  { href: '/week', label: 'Week', icon: WeekIcon },
  { href: '/done', label: 'Done', icon: DoneIcon },
] as const;

export function TabBar() {
  const pathname = usePathname();
  const inboxCount = useLiveQuery(
    () => db.tasks.filter((t) => t.day === null && !t.deleted).count(),
    [],
    0,
  );

  return (
    <nav
      aria-label="Main"
      className="flex border-t border-border bg-bg px-2 pt-1"
      style={{ paddingBottom: 'max(20px, env(safe-area-inset-bottom))' }}
    >
      {TABS.map(({ href, label, icon: Icon }) => {
        const active = pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? 'page' : undefined}
            className="hoverable flex min-h-12 flex-1 flex-col items-center justify-center gap-1 no-underline"
            style={{
              color: active ? 'var(--accent)' : 'var(--muted)',
              fontSize: 'var(--text-tab)',
              fontWeight: active ? 600 : 500,
              borderRadius: 'var(--radius-control)',
            }}
          >
            <Icon />
            {label}
            {label === 'Inbox' && inboxCount > 0 ? (
              <span
                aria-label={`${inboxCount} tasks in Inbox`}
                className="absolute flex items-center justify-center rounded-full"
                style={{
                  zIndex: 1,
                  top: 4,
                  left: '56%',
                  minWidth: 16,
                  height: 16,
                  background: 'var(--ink)',
                  color: 'var(--bg)',
                  fontSize: 'var(--text-badge)',
                  fontWeight: 600,
                }}
              >
                {inboxCount}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}

const iconProps = {
  'aria-hidden': true,
  width: 22,
  height: 22,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.7,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

function CalendarIcon() {
  return (
    <svg {...iconProps}>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </svg>
  );
}

function InboxIcon() {
  return (
    <svg {...iconProps}>
      <path d="M3 13l3-8h12l3 8v6H3z" />
      <path d="M3 13h5l1 2h6l1-2h5" />
    </svg>
  );
}

function WeekIcon() {
  return (
    <svg {...iconProps}>
      <rect x="3" y="4" width="18" height="17" rx="2" />
      <path d="M3 9h18M9 9v12M15 9v12" />
    </svg>
  );
}

function DoneIcon() {
  return (
    <svg {...iconProps}>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 12l3 3 5-6" />
    </svg>
  );
}
