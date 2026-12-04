'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { AIMode } from '@/types';
import { useApp } from '@/lib/app-context';
import { modeLabel, priorityLabel } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Icon, type IconName } from './icons';
import { IconBadge, Notice, Segmented, Spinner } from './ui';

// ---------------- Status + last frame ----------------
export function StatusCard() {
  const { t, assistant, speech, esp32 } = useApp();
  const busy = assistant.status === 'capturing' || assistant.status === 'analyzing';
  const label = assistant.status === 'error' && assistant.lastError ? assistant.lastError
    : busy ? t.status[assistant.status as 'capturing' | 'analyzing']
    : speech.speaking ? t.status.speaking : t.status.idle;
  const active = busy || speech.speaking || assistant.isMonitoring;
  const tone = assistant.status === 'error' ? 'text-danger' : 'text-primary';

  return (
    <section className="card overflow-hidden" aria-label={t.home.lastFrame}>
      <div className="relative aspect-[16/10] w-full bg-surface-2">
        {esp32.frameUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={esp32.frameUrl} alt="" className="h-full w-full object-contain" />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-ink-muted">
            <Icon name="image" size={40} strokeWidth={1.5} />
            <p className="text-sm">{t.home.noFrame}</p>
          </div>
        )}
        {busy && (
          <div className="absolute inset-0 flex items-center justify-center bg-bg/50 backdrop-blur-[2px]">
            <Spinner className="h-10 w-10 text-primary" />
          </div>
        )}
      </div>
      <div className="flex items-center gap-3 p-4" role="status" aria-live="polite">
        <span className="relative flex h-3 w-3 shrink-0">
          {active && <span className={cn('absolute inline-flex h-full w-full animate-ring rounded-full bg-current', tone)} />}
          <span className={cn('relative inline-flex h-3 w-3 rounded-full', assistant.status === 'error' ? 'bg-danger' : active ? 'bg-primary' : 'bg-ink-muted')} />
        </span>
        <p className="min-w-0 flex-1 text-base font-semibold">{label}</p>
        {esp32.status !== 'connected' && !esp32.isMock && (
          <Link href="/camera" className="btn btn-secondary btn-sm shrink-0">{t.home.goCamera}</Link>
        )}
      </div>
    </section>
  );
}

// ---------------- Quick actions ----------------
const ACTIONS: Array<{ mode: AIMode; icon: IconName; tone: 'primary' | 'success' | 'warning' }> = [
  { mode: 'scene', icon: 'eye', tone: 'primary' },
  { mode: 'ocr', icon: 'scan-text', tone: 'primary' },
  { mode: 'currency', icon: 'banknote', tone: 'success' },
  { mode: 'obstacle', icon: 'alert', tone: 'warning' },
];

export function ActionGrid() {
  const { t, assistant } = useApp();
  return (
    <section aria-labelledby="actions-title">
      <h2 id="actions-title" className="sr-only">{t.home.quickActions}</h2>
      <div className="grid grid-cols-2 gap-3">
        {ACTIONS.map(({ mode, icon, tone }) => {
          const busy = assistant.activeMode === mode && assistant.status !== 'idle';
          return (
            <button key={mode} type="button" onClick={() => assistant.runOnce(mode)} aria-busy={busy}
              className="card relative flex min-h-[8.5rem] flex-col items-start justify-between gap-3 p-4 text-start transition active:scale-[0.98]">
              <IconBadge name={icon} tone={tone} />
              <span>
                <span className="block text-base font-bold leading-snug">{t.modes[mode].title}</span>
                <span className="block text-xs text-ink-muted">{t.modes[mode].hint}</span>
              </span>
              {busy && <Spinner className="absolute end-4 top-4 text-primary" />}
            </button>
          );
        })}
      </div>
    </section>
  );
}

// ---------------- Live guidance ----------------
export function LiveCard() {
  const { t, settings, update, assistant } = useApp();
  const live = assistant.isMonitoring;
  const liveMode: 'obstacle' | 'scene' = settings.ai.mode === 'scene' ? 'scene' : 'obstacle';
  return (
    <section className={cn('card p-4', live && 'border-primary/60')} aria-labelledby="live-title">
      <div className="mb-3 flex items-center gap-3">
        <IconBadge name="bolt" tone={live ? 'success' : 'primary'} />
        <div className="min-w-0 flex-1">
          <h2 id="live-title" className="text-base font-bold">{t.home.liveTitle}</h2>
          <p className="text-sm text-ink-muted">{t.home.liveDesc}</p>
        </div>
        {live && <span className="chip text-success">{t.home.liveRunning}</span>}
      </div>
      {!live && (
        <div className="mb-3">
          <Segmented<'obstacle' | 'scene'>
            label={t.home.liveKind}
            value={liveMode}
            onChange={(v) => update({ ai: { mode: v } })}
            options={[{ value: 'obstacle', label: t.home.liveObstacle }, { value: 'scene', label: t.home.liveScene }]}
          />
        </div>
      )}
      <button type="button" onClick={() => (live ? assistant.stopMonitoring() : assistant.startMonitoring())}
        className={cn('btn btn-lg w-full', live ? 'btn-danger' : 'btn-primary')}>
        <Icon name={live ? 'stop' : 'play'} size={22} filled />
        {live ? t.home.liveStop : t.home.liveStart}
      </button>
    </section>
  );
}

// ---------------- Latest result ----------------
const PRIORITY_STYLE = {
  critical: { bar: 'border-danger', bg: 'bg-danger/10', text: 'text-danger', icon: 'alert' as IconName },
  warning: { bar: 'border-warning', bg: 'bg-warning/10', text: 'text-warning', icon: 'alert' as IconName },
  normal: { bar: 'border-primary', bg: 'bg-primary/10', text: 'text-primary', icon: 'info' as IconName },
  info: { bar: 'border-primary', bg: 'bg-primary/10', text: 'text-primary', icon: 'info' as IconName },
};

export function ResultCard() {
  const { t, lang, assistant, speech } = useApp();
  const r = assistant.lastResult;
  if (!r) {
    return (
      <section className="card flex flex-col items-center gap-2 p-6 text-center text-ink-muted" aria-label={t.home.resultTitle}>
        <Icon name="volume" size={30} strokeWidth={1.5} />
        <p className="text-sm">{t.home.resultEmpty}</p>
      </section>
    );
  }
  const st = PRIORITY_STYLE[r.priority];
  return (
    <section className={cn('card animate-fade-in border-s-4 p-4', st.bar, st.bg)} aria-label={t.home.resultTitle}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className={cn('chip', st.text)}><Icon name={st.icon} size={14} />{priorityLabel(r.priority, lang)}</span>
        <span className="chip">{modeLabel(r.mode, lang)}</span>
        <span className="chip tabular-nums">{t.home.confidence} {Math.round(r.confidence * 100)}%</span>
      </div>
      <p className="text-xl font-semibold leading-relaxed">{r.text}</p>
      {r.objects && r.objects.length > 0 && (
        <div className="mt-3">
          <p className="mb-1 text-xs text-ink-muted">{t.home.objects}</p>
          <ul className="flex flex-wrap gap-1.5">{r.objects.map((o, i) => <li key={`${o}-${i}`} className="chip">{o}</li>)}</ul>
        </div>
      )}
      <div className="mt-4 flex gap-2">
        <button type="button" onClick={assistant.repeatLast} className="btn btn-secondary btn-sm flex-1"><Icon name="replay" size={18} />{t.home.repeat}</button>
        <button type="button" onClick={assistant.stopSpeaking} disabled={!speech.speaking} className="btn btn-secondary btn-sm flex-1"><Icon name="volume-off" size={18} />{t.home.stopVoice}</button>
      </div>
      {typeof r.latencyMs === 'number' && r.latencyMs > 0 && (
        <p className="mt-3 text-xs text-ink-muted tabular-nums" dir="ltr">{r.model} · {(r.latencyMs / 1000).toFixed(1)}{t.home.seconds}</p>
      )}
    </section>
  );
}

// ---------------- Voice commands ----------------
export function VoiceCard() {
  const { t, voice } = useApp();
  const [open, setOpen] = useState(false);
  const stateText = !voice.supported ? t.voice.unsupported : voice.status === 'denied' ? t.voice.denied : voice.listening ? t.voice.listening : t.voice.off;
  return (
    <section className="card p-4" aria-labelledby="voice-title">
      <div className="mb-3 flex items-center gap-3">
        <IconBadge name={voice.listening ? 'mic' : 'mic-off'} tone={voice.listening ? 'success' : 'muted'} />
        <div className="min-w-0 flex-1">
          <h2 id="voice-title" className="text-base font-bold">{t.voice.title}</h2>
          <p className="text-sm text-ink-muted" role="status">{stateText}</p>
        </div>
      </div>
      <button type="button" disabled={!voice.supported} onClick={voice.toggle} aria-pressed={voice.listening}
        className={cn('btn w-full', voice.listening ? 'btn-secondary' : 'btn-primary')}>
        <Icon name={voice.listening ? 'mic-off' : 'mic'} size={20} />
        {voice.listening ? t.voice.stop : t.voice.start}
      </button>
      {voice.lastCommand && <p className="mt-2 text-sm text-ink-muted">{t.voice.last}: <span className="font-semibold text-ink">{voice.lastCommand}</span></p>}
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
        className="mt-3 flex min-h-[2.75rem] w-full items-center justify-between text-sm font-semibold text-primary">
        {t.voice.examples}
        <Icon name="chevron-down" size={18} className={cn('transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <ul className="mt-1 divide-y divide-line text-sm">
          {t.voice.list.map((c) => (
            <li key={c.say} className="flex items-center justify-between gap-3 py-2">
              <span className="font-semibold">&quot;{c.say}&quot;</span>
              <span className="text-ink-muted">{c.does}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function Disclaimer() {
  const { t } = useApp();
  return <Notice tone="warning" icon="shield">{t.home.disclaimer}</Notice>;
}
