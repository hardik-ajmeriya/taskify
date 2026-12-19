'use client';

import { useProfileState } from '@/hooks/use-profile';
import { AvatarField } from '@/components/settings/avatar-field';
import { useToast } from '@/components/shared/toast';
import { ThemeToggle } from '@/components/shared/theme-toggle';
import { formatDuration, formatMinutes } from '@/lib/time';

/**
 * Settings, which is where the profiles row finally becomes visible.
 *
 * Every control writes Dexie first and the server second, so it responds
 * immediately and a change made with no connection is not lost.
 */
export function SettingsScreen({ email, userId }: { email: string | null; userId: string }) {
  const toast = useToast();
  const { prefs, update, saving, error } = useProfileState(toast);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto px-5 pt-11 pb-6">
      <header className="flex items-baseline justify-between gap-3">
        <h1
          className="m-0"
          style={{
            fontSize: 'var(--text-title)',
            lineHeight: 1.1,
            letterSpacing: '-0.01em',
            fontWeight: 700,
          }}
        >
          Settings
        </h1>
        <span aria-live="polite" style={{ fontSize: 'var(--text-small)', color: 'var(--muted)' }}>
          {saving ? 'Saving…' : ''}
        </span>
      </header>

      {error ? (
        <p role="alert" className="m-0" style={{ fontSize: 'var(--text-meta)', color: 'var(--on-tint)' }}>
          {error}
        </p>
      ) : null}

      <Section
        title="You"
        note="The name Today greets you by, and the picture on your avatar."
      >
        <AvatarField
          userId={userId}
          name={prefs.displayName}
          avatarUrl={prefs.avatarUrl}
          onName={(displayName) => void update({ displayName }, 'Your name')}
          onAvatar={(avatarUrl) => void update({ avatarUrl }, avatarUrl ? 'Picture' : 'Picture removed')}
        />
      </Section>

      <Section title="Theme" note="Colours, corners and type all change.">
        <ThemeToggle value={prefs.theme} onChange={(theme) => void update({ theme }, 'Theme')} />
      </Section>

      <Section
        title="Your day"
        note="The window Taskify plans inside. Free time, suggestions and pushing the day are all measured against it."
      >
        <TimeField label="Starts" value={prefs.workStartMin} onChange={(v) => void update({ workStartMin: v }, 'Start of your day')} />
        <TimeField label="Ends" value={prefs.workEndMin} onChange={(v) => void update({ workEndMin: v }, 'End of your day')} />
        <p className="m-0" style={{ fontSize: 'var(--text-small)', color: 'var(--muted)' }}>
          {formatDuration(Math.max(0, prefs.workEndMin - prefs.workStartMin))} a day
        </p>
      </Section>

      <Section
        title="Break"
        note="Time Taskify will not plan into. Suggestions skip it, pushing the day will not land a task on it, and it draws as a dashed block on the strip."
      >
        <div className="flex flex-wrap gap-2">
          {[0, 30, 45, 60].map((min) => (
            <Chip
              key={min}
              active={prefs.breakLengthMin === min}
              onClick={() => void update({ breakLengthMin: min }, 'Break')}
            >
              {min === 0 ? 'None' : formatDuration(min)}
            </Chip>
          ))}
        </div>
        {prefs.breakLengthMin > 0 ? (
          <TimeField
            label="Starts"
            value={prefs.breakStartMin}
            onChange={(v) => void update({ breakStartMin: v }, 'Break')}
          />
        ) : null}
      </Section>

      <Section title="Reminders" note="One a day each. No streaks, no nagging.">
        <TimeField label="Plan" value={prefs.planAtMin} onChange={(v) => void update({ planAtMin: v }, 'Plan reminder')} />
        <TimeField label="Shutdown" value={prefs.shutdownAtMin} onChange={(v) => void update({ shutdownAtMin: v }, 'Shutdown reminder')} />
        <p className="m-0" style={{ fontSize: 'var(--text-small)', color: 'var(--muted)' }}>
          Times are in {prefs.tz}. The notifications themselves arrive in a later release — these
          values are what the scheduler will read.
        </p>
      </Section>

      <Section title="New tasks" note="What a task gets when you do not type a length.">
        <div className="flex flex-wrap gap-2">
          {[15, 30, 45, 60].map((min) => (
            <Chip
              key={min}
              active={prefs.defaultLengthMin === min}
              onClick={() => void update({ defaultLengthMin: min }, 'Default length')}
            >
              {formatDuration(min)}
            </Chip>
          ))}
        </div>
      </Section>

      <Section title="Clock">
        <div className="flex gap-2">
          <Chip active={prefs.hour12} onClick={() => void update({ hour12: true }, 'Clock')}>
            {formatMinutes(780, true)}
          </Chip>
          <Chip active={!prefs.hour12} onClick={() => void update({ hour12: false }, 'Clock')}>
            {formatMinutes(780, false)}
          </Chip>
        </div>
      </Section>

      <Section
        title="Account"
        note="Signing out leaves this device’s copy in place. Signing in as someone else clears it, so two accounts never share a phone’s tasks."
      >
        <p className="m-0" style={{ fontSize: 'var(--text-block)' }}>{email ?? 'Not signed in'}</p>
        <form action="/api/auth/sign-out" method="post">
          <button
            type="submit"
            className="px-5"
            style={{
              minHeight: 44,
              borderRadius: 'var(--radius-pill)',
              border: '1px solid var(--border)',
              background: 'var(--surface)',
              color: 'var(--ink)',
              fontSize: 'var(--text-block)',
              fontWeight: 600,
            }}
          >
            Sign out
          </button>
        </form>
      </Section>
    </div>
  );
}

function Section({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2.5">
      <h2 className="m-0" style={{ fontSize: 'var(--text-meta)', color: 'var(--muted)', fontWeight: 600 }}>
        {title}
      </h2>
      {children}
      {note ? (
        <p className="m-0" style={{ fontSize: 'var(--text-small)', color: 'var(--muted)' }}>
          {note}
        </p>
      ) : null}
    </section>
  );
}

function TimeField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (minutes: number) => void;
}) {
  const id = `time-${label.toLowerCase()}`;
  return (
    <div className="flex items-center gap-3">
      <label htmlFor={id} className="shrink-0" style={{ width: 80, fontSize: 'var(--text-block)' }}>
        {label}
      </label>
      <input
        id={id}
        type="time"
        value={`${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`}
        onChange={(e) => {
          const v = e.target.value;
          if (!v) return;
          const [h, m] = v.split(':').map(Number) as [number, number];
          onChange(h * 60 + m);
        }}
        className="px-3"
        style={{
          minHeight: 44,
          borderRadius: 'var(--radius-control)',
          border: '1px solid var(--border)',
          background: 'var(--surface)',
          color: 'var(--ink)',
          fontSize: 'var(--text-block)',
        }}
      />
    </div>
  );
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className="px-4"
      style={{
        minHeight: 44,
        borderRadius: 'var(--radius-pill)',
        border: `1px solid ${active ? 'var(--accent)' : 'var(--border)'}`,
        background: active ? 'var(--accent)' : 'var(--surface)',
        color: active ? 'var(--on-accent)' : 'var(--ink)',
        fontSize: 'var(--text-block)',
        fontWeight: 600,
      }}
    >
      {children}
    </button>
  );
}
