'use client';

// Admin: alturas do minicampo (PC e telemóvel), das estatísticas e largura da coluna do PC.
// Pré-visualização com um jogo ao vivo real, que muda enquanto se escreve; Guardar aplica a todos.
import * as React from 'react';
import { Loader2, RotateCcw, Save } from 'lucide-react';
import { GeniusFrame } from '../../components/sports/GeniusFrame';
import { loadSiteConfig, type SiteConfig } from '../../lib/site-config';

type PxKey = 'trackerDesktopWidthPx' | 'pitchDesktopHeightPx' | 'pitchMobileHeightPx' | 'statsHeightPx';
type PctKey = 'pitchScalePct' | 'pitchVisiblePct' | 'pitchCropTopPct';
type Key = PxKey | PctKey;
const FIELDS: { key: PxKey; label: string; hint: string; min: number; max: number }[] = [
  { key: 'pitchDesktopHeightPx', label: 'Minicampo no PC — altura', hint: 'ao lado do boletim', min: 160, max: 900 },
  { key: 'trackerDesktopWidthPx', label: 'Minicampo no PC — largura da coluna', hint: 'padrão 360', min: 240, max: 900 },
  { key: 'pitchMobileHeightPx', label: 'Minicampo no telemóvel — altura', hint: 'aba Minicampo', min: 160, max: 900 },
  { key: 'statsHeightPx', label: 'Estatísticas — altura', hint: 'padrão 520', min: 200, max: 1400 },
];

// Modo percentagem (como na régua): zoom do campo, cortar em baixo e cortar em cima.
const SLIDERS: { key: PctKey; label: string; min: number; max: number; def: number }[] = [
  { key: 'pitchScalePct', label: 'Tamanho do campo', min: 50, max: 200, def: 100 },
  { key: 'pitchVisiblePct', label: 'Cortar em baixo (altura visível)', min: 30, max: 100, def: 100 },
  { key: 'pitchCropTopPct', label: 'Cortar em cima (subir)', min: 0, max: 60, def: 0 },
];
const ALL_KEYS: Key[] = ['trackerDesktopWidthPx', 'pitchDesktopHeightPx', 'pitchMobileHeightPx', 'statsHeightPx', 'pitchScalePct', 'pitchVisiblePct', 'pitchCropTopPct'];

type LiveGame = { id: string; home: string; away: string; sport: string };

export function WidgetSizesCard() {
  const [form, setForm] = React.useState<Record<Key, string>>(Object.fromEntries(ALL_KEYS.map((k) => [k, ''])) as Record<Key, string>);
  const [mode, setMode] = React.useState<'pct' | 'px'>('pct');
  const [preview, setPreview] = React.useState(false);
  const [loaded, setLoaded] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [msg, setMsg] = React.useState<{ ok: boolean; text: string } | null>(null);
  const [games, setGames] = React.useState<LiveGame[]>([]);
  const [gameId, setGameId] = React.useState('');

  React.useEffect(() => {
    loadSiteConfig(true).then((c: SiteConfig) => {
      setForm(Object.fromEntries(ALL_KEYS.map((k) => [k, c[k] != null ? String(c[k]) : ''])) as Record<Key, string>);
      if (ALL_KEYS.slice(0, 4).some((k) => c[k] != null) && !SLIDERS.some((f) => c[f.key] != null)) setMode('px');
      setLoaded(true);
    });
    // Jogos ao vivo com minicampo Genius (futebol, basquetebol, ténis) para a pré-visualização.
    fetch('/api/databet/events?live=1', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d: { events?: (LiveGame & { status: string })[] }) => {
        const live = (d.events ?? []).filter((e) => e.status === 'live' && ['futebol', 'basquetebol', 'tenis'].includes(e.sport));
        setGames(live);
        if (live[0]) setGameId(live[0].id);
      })
      .catch(() => setGames([]));
  }, []);

  const num = (k: Key) => {
    const n = Number(form[k]);
    return form[k].trim() && Number.isInteger(n) ? n : null;
  };

  const save = async () => {
    setSaving(true);
    setMsg(null);
    try {
      // Valores iguais ao padrão (100/100/0) guardam-se como vazio.
      const body = Object.fromEntries(ALL_KEYS.map((k) => {
        const v = num(k);
        const sl = SLIDERS.find((f) => f.key === k);
        return [k, sl && v === sl.def ? null : v];
      }));
      const r = await fetch('/api/config', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
      await loadSiteConfig(true);
      setMsg({ ok: true, text: 'Guardado. Os visitantes veem as novas medidas ao abrir ou recarregar a página.' });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setSaving(false);
    }
  };

  const deskW = num('trackerDesktopWidthPx') ?? 360;
  const pct = (k: PctKey) => num(k) ?? SLIDERS.find((f) => f.key === k)!.def;
  const crop = { scalePct: pct('pitchScalePct'), visiblePct: pct('pitchVisiblePct'), cropTopPct: pct('pitchCropTopPct') };

  return (
    <section className="max-w-5xl space-y-4 rounded-xl border border-bet62-border bg-bet62-surface p-5">
      <div>
        <h2 className="text-base font-bold">Minicampo e estatísticas: tamanhos</h2>
        <p className="mt-1 text-sm text-white/55">Escolhe o modo. A pré-visualização muda enquanto ajustas; carrega em Guardar para aplicar no site.</p>
        <div className="mt-3 inline-flex rounded-lg border border-bet62-border p-0.5 text-sm">
          {([['pct', 'Percentagem (cortar)'], ['px', 'Pixels']] as const).map(([m, l]) => (
            <button key={m} type="button" onClick={() => setMode(m)} className={`rounded-md px-3 py-1.5 font-bold ${mode === m ? 'bg-bet62-primary text-onbrand' : 'text-white/60'}`}>{l}</button>
          ))}
        </div>
      </div>

      {!loaded ? (
        <p className="flex items-center gap-2 text-sm text-white/50"><Loader2 size={16} className="animate-spin" /> A carregar…</p>
      ) : mode === 'pct' ? (
        <div className="space-y-5">
          {SLIDERS.map((f) => (
            <label key={f.key} className="block text-sm">
              <span className="text-white/80">{f.label}: <b className="text-white">{pct(f.key)}%</b></span>
              <input
                type="range"
                min={f.min}
                max={f.max}
                value={pct(f.key)}
                onChange={(e) => setForm((x) => ({ ...x, [f.key]: e.target.value }))}
                className="mt-2 block w-full accent-sky-400"
              />
            </label>
          ))}
          <button type="button" onClick={() => setForm((x) => ({ ...x, pitchScalePct: '', pitchVisiblePct: '', pitchCropTopPct: '' }))} className="inline-flex items-center gap-1 text-xs text-white/60">
            <RotateCcw size={12} /> Repor 100% / 100% / 0%
          </button>
          <p className="text-xs text-white/45">Vale para o minicampo no PC e no telemóvel, por cima das alturas do modo Pixels.</p>
        </div>
      ) : !loaded ? (
        <p className="flex items-center gap-2 text-sm text-white/50"><Loader2 size={16} className="animate-spin" /> A carregar…</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {FIELDS.map((f) => (
            <label key={f.key} className="block text-sm">
              <span className="text-white/75">{f.label}</span>
              <span className="ml-1 text-xs text-white/40">({f.hint}; {f.min}–{f.max})</span>
              <div className="mt-1 flex gap-2">
                <input
                  type="number"
                  inputMode="numeric"
                  min={f.min}
                  max={f.max}
                  value={form[f.key]}
                  placeholder="automático"
                  onChange={(e) => setForm((x) => ({ ...x, [f.key]: e.target.value }))}
                  className="min-w-0 flex-1 rounded-lg border border-bet62-border bg-bet62-bg px-3 py-2"
                />
                <button type="button" title="Automático" onClick={() => setForm((x) => ({ ...x, [f.key]: '' }))} className="rounded-lg border border-bet62-border px-2 text-white/60">
                  <RotateCcw size={14} />
                </button>
              </div>
            </label>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button onClick={() => void save()} disabled={saving || !loaded} className="inline-flex items-center gap-2 rounded-lg bg-bet62-primary px-4 py-2 text-sm font-bold text-onbrand disabled:opacity-50">
          {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Guardar
        </button>
        <button type="button" onClick={() => setPreview((v) => !v)} className="rounded-lg border border-bet62-border px-4 py-2 text-sm font-bold">
          {preview ? 'Esconder pré-visualização' : 'Pré-visualizar com um jogo ao vivo'}
        </button>
        {msg && <p className={msg.ok ? 'text-sm text-emerald-400' : 'text-sm text-red-300'}>{msg.text}</p>}
      </div>

      {preview && <div className="space-y-3 rounded-lg border border-bet62-border bg-bet62-bg p-3">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-bold">Pré-visualização</p>
          {games.length > 0 ? (
            <select value={gameId} onChange={(e) => setGameId(e.target.value)} className="min-w-0 flex-1 rounded-lg border border-bet62-border bg-bet62-surface px-2 py-1 text-xs">
              {games.map((g) => <option key={g.id} value={g.id}>{g.sport} · {g.home} vs {g.away}</option>)}
            </select>
          ) : (
            <span className="text-xs text-white/50">Sem jogos ao vivo de futebol, basquetebol ou ténis agora.</span>
          )}
        </div>
        {gameId && (
          <div className="flex flex-wrap items-start gap-4 overflow-x-auto">
            <div>
              <p className="mb-1 text-[11px] text-white/50">PC — ao lado do boletim ({deskW}px)</p>
              <div className="overflow-hidden rounded border border-bet62-border" style={{ width: deskW }}>
                <GeniusFrame id={gameId} kind="PITCH_TRACKER" heightPx={num('pitchDesktopHeightPx')} crop={crop} />
              </div>
            </div>
            <div>
              <p className="mb-1 text-[11px] text-white/50">Telemóvel (390px)</p>
              <div className="overflow-hidden rounded border border-bet62-border" style={{ width: 'min(390px, 100%)' }}>
                <GeniusFrame id={gameId} kind="PITCH_TRACKER" heightPx={num('pitchMobileHeightPx')} crop={crop} />
              </div>
            </div>
            <div className="w-full">
              <p className="mb-1 text-[11px] text-white/50">Estatísticas</p>
              <div className="max-w-2xl overflow-hidden rounded border border-bet62-border">
                <GeniusFrame id={gameId} kind="TEAM_STATS" heightPx={num('statsHeightPx')} />
              </div>
            </div>
          </div>
        )}
      </div>}
    </section>
  );
}
