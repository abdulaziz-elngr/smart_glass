'use client';

import { useEffect, useState } from 'react';
import { useApp } from '@/lib/app-context';
import { Icon } from '@/components/icons';
import { IconBadge, Notice, Spinner, Switch } from '@/components/ui';
import { cn } from '@/lib/utils';
import type { ErrorCode } from '@/lib/errors';

export default function CameraPage() {
  const { t, settings, update, esp32 } = useApp();
  const [guideOpen, setGuideOpen] = useState(false);
  const [name, setName] = useState(settings.esp32.deviceName);

  useEffect(() => { setName(settings.esp32.deviceName); }, [settings.esp32.deviceName]);

  // Live preview only while this tab is open.
  const { setPreviewEnabled } = esp32;
  useEffect(() => () => setPreviewEnabled(false), [setPreviewEnabled]);

  const status = esp32.status;
  const connected = status === 'connected';
  const busy = status === 'connecting';
  const hasDevice = !!esp32.deviceName;
  const errorCode = esp32.lastErrorCode as ErrorCode | null;
  const errorText = errorCode && errorCode in t.errors ? t.errors[errorCode] : null;

  const rows: Array<[string, string | null]> = [
    [t.cam.device, esp32.deviceName],
    [t.cam.firmware, typeof esp32.info?.fw === 'string' ? esp32.info.fw : null],
    [t.cam.resolution, typeof esp32.info?.framesize === 'string' ? esp32.info.framesize : null],
    [t.cam.latency, esp32.latencyMs !== null ? `${esp32.latencyMs} ms` : null],
    [t.cam.frameSize, esp32.lastFrameBytes !== null ? `${Math.round(esp32.lastFrameBytes / 1024)} KB` : null],
  ];

  const saveName = () => {
    const v = name.trim();
    if (v) update({ esp32: { deviceName: v } });
  };

  return (
    <div className="space-y-4">
      {/* Connection status */}
      <section className="card p-4" aria-labelledby="cam-status">
        <div className="flex items-center gap-3">
          <IconBadge name={connected ? 'bluetooth' : 'bluetooth-off'} tone={connected ? 'success' : busy ? 'primary' : 'danger'} size="lg" />
          <div className="min-w-0 flex-1" role="status" aria-live="polite">
            <h2 id="cam-status" className="text-lg font-bold">{esp32.isMock ? t.conn.demo : t.cam.statusTitle[status]}</h2>
            <p className="truncate text-sm text-ink-muted" dir="ltr">{esp32.deviceName ?? t.cam.noDevice}</p>
          </div>
        </div>

        {connected && (
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            {rows.filter(([, v]) => v).map(([k, v]) => (
              <div key={k} className="min-w-0">
                <dt className="text-xs text-ink-muted">{k}</dt>
                <dd className="truncate font-semibold" dir="ltr">{v}</dd>
              </div>
            ))}
          </dl>
        )}

        {!esp32.isMock && esp32.supported && (
          <div className="mt-4 space-y-2">
            <button
              type="button"
              onClick={() => (connected ? esp32.disconnect() : esp32.connect())}
              disabled={busy}
              className={cn('btn w-full', connected ? 'btn-secondary' : 'btn-primary')}
            >
              {busy ? <Spinner /> : <Icon name={connected ? 'bluetooth-off' : 'bluetooth'} size={20} />}
              {busy ? t.cam.connecting : connected ? t.cam.disconnect : hasDevice ? t.cam.connect : t.cam.pair}
            </button>
            {(hasDevice || connected) && (
              <button type="button" onClick={() => esp32.pairNew()} disabled={busy} className="btn btn-secondary w-full">
                <Icon name="search" size={20} />
                {t.cam.pairOther}
              </button>
            )}
          </div>
        )}
      </section>

      {/* Problems */}
      {!esp32.isMock && !esp32.supported && <Notice tone="danger" icon="x-circle"><p className="mb-1 font-bold">{t.cam.unsupportedTitle}</p>{t.cam.unsupported}</Notice>}
      {!esp32.isMock && esp32.supported && !connected && !busy && errorText && <Notice tone="warning" icon="x-circle">{errorText}{esp32.lastErrorDetail && <span dir="ltr" className="mt-1 block break-words text-xs opacity-80">{esp32.lastErrorDetail}</span>}</Notice>}
      {!esp32.isMock && esp32.supported && !connected && !busy && !errorText && (
        <Notice tone="info" icon="info">{hasDevice ? t.cam.hintReconnect : t.cam.hintFirst}</Notice>
      )}

      {/* Preview */}
      {!esp32.isMock && (
        <section className="card overflow-hidden" aria-labelledby="prev-title">
          <div className="px-4 pt-4">
            <h2 id="prev-title" className="mb-1 text-base font-bold">{t.cam.previewTitle}</h2>
            <Switch checked={esp32.previewEnabled} onChange={esp32.setPreviewEnabled} label={t.cam.previewLive} />
            <p className="mt-1 text-xs text-ink-muted">{t.cam.previewSlow}</p>
          </div>
          <div className="mt-3 aspect-[4/3] w-full bg-surface-2">
            {esp32.frameUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={esp32.frameUrl} alt="" className="h-full w-full object-contain" />
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-ink-muted"><Icon name="image" size={40} strokeWidth={1.5} /><p className="text-sm">{t.cam.previewEmpty}</p></div>
            )}
          </div>
          <div className="p-4">
            <button type="button" disabled={!connected} onClick={() => esp32.capture().catch(() => undefined)} className="btn btn-secondary w-full"><Icon name="camera" size={20} />{t.cam.previewShoot}</button>
          </div>
        </section>
      )}

      {/* Device name filter */}
      {!esp32.isMock && (
        <section className="card p-4" aria-labelledby="man-title">
          <h2 id="man-title" className="mb-1 text-base font-bold">{t.cam.nameTitle}</h2>
          <p className="mb-3 text-sm text-ink-muted">{t.cam.nameDesc}</p>
          <label htmlFor="cam-name" className="mb-1 block text-sm font-semibold">{t.cam.nameLabel}</label>
          <input id="cam-name" dir="ltr" className="input" value={name} onChange={(e) => setName(e.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
          <button type="button" onClick={saveName} disabled={!name.trim() || name.trim() === settings.esp32.deviceName} className="btn btn-primary mt-4 w-full">{t.cam.nameSave}</button>
        </section>
      )}

      {/* Setup guide */}
      <section className="card p-4" aria-labelledby="guide-title">
        <button type="button" onClick={() => setGuideOpen((v) => !v)} aria-expanded={guideOpen} className="flex min-h-[2.75rem] w-full items-center gap-3 text-start">
          <IconBadge name="bluetooth" tone="muted" />
          <h2 id="guide-title" className="flex-1 text-base font-bold">{t.cam.guideTitle}</h2>
          <Icon name="chevron-down" size={20} className={cn('transition-transform', guideOpen && 'rotate-180')} />
        </button>
        {guideOpen && (
          <ol className="mt-3 space-y-3">
            {t.cam.guide.map((s, i) => (
              <li key={i} className="flex gap-3 text-sm leading-relaxed">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">{i + 1}</span>
                <span className="pt-0.5">{s}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
