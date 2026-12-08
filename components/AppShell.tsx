'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { useApp } from '@/lib/app-context';
import { cn } from '@/lib/utils';
import { Icon, type IconName } from './icons';

function Logo() {
  return (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
      <Icon name="glasses" size={24} />
    </span>
  );
}

export function ConnectionPill() {
  const { t, esp32 } = useApp();
  const status = esp32.status;
  const label = esp32.isMock ? t.conn.demo : t.conn[status];
  const tone = esp32.isMock ? 'text-warning bg-warning/10' : status === 'connected' ? 'text-success bg-success/10' : status === 'connecting' ? 'text-primary bg-primary/10' : 'text-danger bg-danger/10';
  return (
    <Link
      href="/camera"
      role="status"
      aria-label={`${t.nav.camera}: ${label}`}
      className={cn('flex min-h-[2.5rem] items-center gap-1.5 rounded-full px-3 text-xs font-semibold', tone)}
    >
      <Icon name={esp32.source === 'phone' ? 'camera' : status === 'connected' || status === 'connecting' || esp32.isMock ? 'bluetooth' : 'bluetooth-off'} size={16} />
      <span>{label}</span>
    </Link>
  );
}

export default function AppShell({ children }: { children: ReactNode }) {
  const { t, isLoaded, isOnline } = useApp();
  const pathname = usePathname();

  if (!isLoaded) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 text-primary" role="status" aria-label="Loading">
        <Logo />
        <span className="h-1.5 w-28 overflow-hidden rounded-full bg-surface-3"><span className="block h-full w-1/2 animate-pulse rounded-full bg-primary" /></span>
      </div>
    );
  }

  const items: Array<{ href: string; label: string; icon: IconName }> = [
    { href: '/dashboard', label: t.nav.assistant, icon: 'spark' },
    { href: '/camera', label: t.nav.camera, icon: 'camera' },
    { href: '/settings', label: t.nav.settings, icon: 'sliders' },
  ];

  return (
    <div className="min-h-dvh">
      <a href="#main" className="skip-link">{t.skip}</a>

      <header className="sticky top-0 z-30 bg-bg/85 backdrop-blur-md" style={{ borderBottom: 'var(--border-w) solid rgb(var(--line))', paddingTop: 'env(safe-area-inset-top)' }}>
        <div className="mx-auto flex h-16 w-full max-w-md items-center gap-3 px-4">
          <Logo />
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-bold leading-tight">{t.appTitle}</p>
            <p className="truncate text-xs text-ink-muted">{t.appSubtitle}</p>
          </div>
          <ConnectionPill />
        </div>
        {!isOnline && (
          <div role="alert" className="flex items-center justify-center gap-2 bg-warning px-4 py-2 text-center text-sm font-semibold text-warning-on">
            <Icon name="cloud-off" size={18} />
            {t.offlineBanner}
          </div>
        )}
      </header>

      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-md px-4 pt-4 outline-none" style={{ paddingBottom: 'calc(6.5rem + env(safe-area-inset-bottom))' }}>
        {children}
      </main>

      <nav aria-label={t.nav.label} className="fixed inset-x-0 bottom-0 z-30 bg-surface/95 shadow-nav backdrop-blur-md" style={{ borderTop: 'var(--border-w) solid rgb(var(--line))', paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <ul className="mx-auto grid max-w-md grid-cols-3">
          {items.map((it) => {
            const active = pathname === it.href;
            return (
              <li key={it.href}>
                <Link href={it.href} aria-current={active ? 'page' : undefined}
                  className={cn('flex min-h-[4.25rem] flex-col items-center justify-center gap-1 text-xs font-semibold transition-colors', active ? 'text-primary' : 'text-ink-muted')}>
                  <span className={cn('flex h-8 w-16 items-center justify-center rounded-full transition-colors', active && 'bg-primary/15')}>
                    <Icon name={it.icon} size={22} />
                  </span>
                  {it.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
