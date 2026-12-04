'use client';

import { useId, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Icon, type IconName } from './icons';

export function Spinner({ className }: { className?: string }) {
  return (
    <svg className={cn('h-5 w-5 animate-spin', className)} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function SectionTitle({ children, id }: { children: ReactNode; id?: string }) {
  return <h2 id={id} className="mb-2 mt-1 px-1 text-sm font-semibold uppercase tracking-wide text-ink-muted">{children}</h2>;
}

export function IconBadge({ name, tone = 'primary', size = 'md' }: { name: IconName; tone?: 'primary' | 'success' | 'warning' | 'danger' | 'muted'; size?: 'md' | 'lg' }) {
  const tones = {
    primary: 'bg-primary/15 text-primary',
    success: 'bg-success/15 text-success',
    warning: 'bg-warning/15 text-warning',
    danger: 'bg-danger/15 text-danger',
    muted: 'bg-surface-3 text-ink-muted',
  };
  return (
    <span className={cn('inline-flex shrink-0 items-center justify-center rounded-2xl', tones[tone], size === 'lg' ? 'h-14 w-14' : 'h-11 w-11')}>
      <Icon name={name} size={size === 'lg' ? 28 : 22} />
    </span>
  );
}

export function Switch({ checked, onChange, label, description, icon }: {
  checked: boolean; onChange: (v: boolean) => void; label: string; description?: string; icon?: IconName;
}) {
  const id = useId();
  return (
    <div className="flex items-center gap-3 py-3">
      {icon && <IconBadge name={icon} tone="muted" />}
      <div className="min-w-0 flex-1">
        <p id={`${id}-l`} className="font-semibold">{label}</p>
        {description && <p id={`${id}-d`} className="text-sm text-ink-muted">{description}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={`${id}-l`}
        aria-describedby={description ? `${id}-d` : undefined}
        onClick={() => onChange(!checked)}
        className={cn('relative h-8 w-14 shrink-0 rounded-full transition-colors', checked ? 'bg-primary' : 'bg-surface-3')}
        style={{ border: 'var(--border-w) solid rgb(var(--line))' }}
      >
        <span className={cn('absolute top-1/2 h-6 w-6 -translate-y-1/2 rounded-full bg-white shadow transition-all', checked ? 'start-[calc(100%-1.75rem)]' : 'start-1')} />
      </button>
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: {
  value: T; options: Array<{ value: T; label: string }>; onChange: (v: T) => void; label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-1 rounded-2xl bg-surface-2 p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`, border: 'var(--border-w) solid rgb(var(--line))' }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button key={o.value} type="button" role="radio" aria-checked={on} onClick={() => onChange(o.value)}
            className={cn('min-h-[2.75rem] rounded-xl px-3 text-sm font-semibold transition', on ? 'bg-primary text-primary-on' : 'text-ink-muted')}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Slider({ label, value, min, max, step, onChange, format }: {
  label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; format?: (v: number) => string;
}) {
  const id = useId();
  return (
    <div className="py-3">
      <div className="mb-1 flex items-center justify-between">
        <label htmlFor={id} className="font-semibold">{label}</label>
        <span className="text-sm tabular-nums text-ink-muted" dir="ltr">{format ? format(value) : value}</span>
      </div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="h-8 w-full accent-primary" />
    </div>
  );
}

export function Notice({ tone, icon, children }: { tone: 'info' | 'warning' | 'danger' | 'success'; icon: IconName; children: ReactNode }) {
  const tones = {
    info: 'bg-primary/10 text-ink border-primary/40',
    warning: 'bg-warning/10 text-ink border-warning/50',
    danger: 'bg-danger/10 text-ink border-danger/50',
    success: 'bg-success/10 text-ink border-success/50',
  };
  const iconTone = { info: 'text-primary', warning: 'text-warning', danger: 'text-danger', success: 'text-success' };
  return (
    <div className={cn('flex gap-3 rounded-2xl border p-3.5 text-sm leading-relaxed', tones[tone])}>
      <Icon name={icon} size={20} className={cn('mt-0.5 shrink-0', iconTone[tone])} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
