'use client';

import { useState } from 'react';
import { useApp } from '@/lib/app-context';
import { runDeepHealth } from '@/lib/ai/client';
import * as tts from '@/lib/speech/tts';
import { Icon } from '@/components/icons';
import { IconBadge, Notice, Segmented, Slider, Spinner, Switch } from '@/components/ui';
import type { DeepHealthResponse } from '@/types';

export default function SettingsPage() {
  const { t, lang, settings, update, setLanguage, reset, install, installable } = useApp();
  const [testing, setTesting] = useState(false);
  const [health, setHealth] = useState<DeepHealthResponse | null>(null);
  const [resetDone, setResetDone] = useState(false);

  const testAI = async () => {
    setTesting(true);
    setHealth(null);
    setHealth(await runDeepHealth(settings.security.accessCode));
    setTesting(false);
  };

  const group = 'card px-4 py-3 divide-y divide-line';
  const title = 'mb-2 mt-5 px-1 text-sm font-semibold text-ink-muted';

  return (
    <div>
      <h1 className="sr-only">{t.settings.title}</h1>

      <h2 className={title} style={{ marginTop: 0 }}>{t.settings.language}</h2>
      <div className="card p-4">
        <p className="mb-2 text-sm text-ink-muted">{t.settings.languageDesc}</p>
        <Segmented<'ar' | 'en'> label={t.settings.language} value={lang} onChange={setLanguage} options={[{ value: 'ar', label: 'العربية' }, { value: 'en', label: 'English' }]} />
      </div>

      <h2 className={title}>{t.settings.accessibility}</h2>
      <div className={group}>
        <Switch icon="contrast" label={t.settings.highContrast} description={t.settings.highContrastDesc} checked={settings.interface.highContrast} onChange={(v) => update({ interface: { highContrast: v } })} />
        <Switch icon="text-size" label={t.settings.largeText} description={t.settings.largeTextDesc} checked={settings.interface.largeText} onChange={(v) => update({ interface: { largeText: v } })} />
      </div>

      <h2 className={title}>{t.settings.voice}</h2>
      <div className="card px-4 py-1">
        <Slider label={t.settings.speed} value={settings.speech.rate} min={0.6} max={1.6} step={0.1} onChange={(v) => update({ speech: { rate: v } })} format={(v) => `${v.toFixed(1)}x`} />
        <button type="button" onClick={() => tts.speak(t.settings.testPhrase, settings.speech, { interrupt: true, force: true })} className="btn btn-secondary mb-3 w-full"><Icon name="volume" size={20} />{t.settings.testVoice}</button>
      </div>

      <h2 className={title}>{t.settings.ai}</h2>
      <div className="card space-y-3 p-4">
        <button type="button" onClick={testAI} disabled={testing} className="btn btn-primary w-full">
          {testing ? <Spinner /> : <Icon name="cloud" size={20} />}
          {testing ? t.settings.aiTesting : t.settings.aiTest}
        </button>
        {health && (
          <div role="status">
            {health.ok ? (
              <Notice tone="success" icon="check-circle"><p className="font-bold">{t.settings.aiOk}</p><p className="text-xs text-ink-muted" dir="ltr">{health.model} · {((health.latencyMs ?? 0) / 1000).toFixed(1)}s</p></Notice>
            ) : (
              <Notice tone="danger" icon="x-circle">
                <p className="font-bold">{t.settings.aiFail}</p>
                <p className="text-xs" dir="ltr">{health.code === 'AI_NOT_CONFIGURED' ? t.settings.aiNotConfigured : health.error}</p>
              </Notice>
            )}
          </div>
        )}
        <div>
          <label htmlFor="access" className="mb-1 block text-sm font-semibold">{t.settings.accessCode}</label>
          <input id="access" type="password" dir="ltr" autoComplete="off" className="input" value={settings.security.accessCode} onChange={(e) => update({ security: { accessCode: e.target.value } })} />
          <p className="mt-1 text-xs text-ink-muted">{t.settings.accessCodeDesc}</p>
        </div>
        <Slider label={t.settings.quality} value={Math.round(settings.image.quality * 100)} min={50} max={95} step={5} onChange={(v) => update({ image: { quality: v / 100 } })} format={(v) => `${v}%`} />
      </div>

      <h2 className={title}>{t.settings.live}</h2>
      <div className="card px-4 py-1">
        <Slider label={t.settings.interval} value={settings.monitoring.intervalMs / 1000} min={1} max={10} step={0.5} onChange={(v) => update({ monitoring: { intervalMs: v * 1000 } })} format={(v) => `${v}s`} />
        <div className="border-t border-line"><Switch label={t.settings.suppress} checked={settings.monitoring.suppressDuplicates} onChange={(v) => update({ monitoring: { suppressDuplicates: v } })} /></div>
      </div>

      <h2 className={title}>{t.settings.app}</h2>
      <div className={group}>
        <div className="flex items-center gap-3 py-3">
          <IconBadge name="download" tone="muted" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{t.settings.install}</p>
            <p className="text-sm text-ink-muted">{installable ? t.settings.installDesc : t.settings.installed}</p>
          </div>
          {installable && <button type="button" onClick={install} className="btn btn-primary btn-sm">{t.settings.install}</button>}
        </div>
        <Switch icon="spark" label={t.settings.demo} description={t.settings.demoDesc} checked={settings.dev.mockMode} onChange={(v) => update({ dev: { mockMode: v } })} />
      </div>

      <div className="mt-5 space-y-2">
        <button type="button" onClick={() => { reset(); setResetDone(true); }} className="btn btn-secondary w-full"><Icon name="refresh" size={20} />{t.settings.reset}</button>
        {resetDone && <p role="status" className="text-center text-sm text-success">{t.settings.resetDone}</p>}
        <p className="pt-2 text-center text-xs text-ink-muted" dir="ltr">{t.settings.version} 2.0.0</p>
      </div>
    </div>
  );
}
