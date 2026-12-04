'use client';

// Admin: alturas do minicampo (PC e telemóvel), das estatísticas e largura da coluna do PC.
// Pré-visualização com um jogo ao vivo real, que muda enquanto se escreve; Guardar aplica a todos.
import * as React from 'react';
import { Loader2, RotateCcw, Save } from 'lucide-react';
import { GeniusFrame } from '../../components/sports/GeniusFrame';
import { loadSiteConfig, type SiteConfig } from '../../lib/site-config';

type Key = 'trackerDesktopWidthPx' | 'pitchDesktopHeightPx' | 'pitchMobileHeightPx' | 'statsHeightPx';
const FIELDS: { key: Key; label: string; hint: string; min: number; max: number }[] = [
  { key: 'pitchDesktopHeightPx', label: 'Minicampo no PC — altura', hint: 'ao lado do boletim', min: 160, max: 900 },
  { key: 'trackerDesktopWidthPx', label: 'Minicampo no PC — largura da coluna', hint: 'padrão 360', min: 240, max: 900 },
  { key: 'pitchMobileHeightPx', label: 'Minicampo no telemóvel — altura', hint: 'aba Minicampo', min: 160, max: 900 },
  { key: 'statsHeightPx', label: 'Estatísticas — altura', hint: 'padrão 520', min: 200, max: 1400 },
];

type LiveGame = { id: string; home: string; away: string; sport: string };

export function WidgetSizesCard() {
  const [form, setForm] = React.useState<Record<Key, string>>({ trackerDesktopWidthPx: '', pitchDesktopHeightPx: '', pitchMobileHeightPx: '', statsHeightPx: '' });
  const [loaded, setLoaded] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [msg, setMsg] = React.useState<{ ok: boolean; text: string } | null>(null);
  const [games, setGames] = React.useState<LiveGame[]>([]);
  const [gameId, setGameId] = React.useState('');

  React.useEffect(() => {
    loadSiteConfig(true).then((c: SiteConfig) => {
      setForm((f) => Object.fromEntries(Object.keys(f).map((k) => [k, c[k as Key] != null ? String(c[k as Key]) : ''])) as Record<Key, string>);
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
      const body = Object.fromEntries(FIELDS.map((f) => [f.key, num(f.key)]));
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

  return (
    <section className="max-w-5xl space-y-4 rounded-xl border border-bet62-border bg-bet62-surface p-5">
      <div>
        <h2 className="text-base font-bold">Minicampo e estatísticas: tamanhos</h2>
        <p className="mt-1 text-sm text-white/55">Em pixels. Deixa vazio para o tamanho automático. A pré-visualização muda enquanto escreves; carrega em Guardar para aplicar no site.</p>
      </div>

      {!loaded ? (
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
        {msg && <p className={msg.ok ? 'text-sm text-emerald-400' : 'text-sm text-red-300'}>{msg.text}</p>}
      </div>

      <div className="space-y-3 rounded-lg border border-bet62-border bg-bet62-bg p-3">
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
                <GeniusFrame id={gameId} kind="PITCH_TRACKER" heightPx={num('pitchDesktopHeightPx')} />
              </div>
            </div>
            <div>
              <p className="mb-1 text-[11px] text-white/50">Telemóvel (390px)</p>
              <div className="overflow-hidden rounded border border-bet62-border" style={{ width: 390 }}>
                <GeniusFrame id={gameId} kind="PITCH_TRACKER" heightPx={num('pitchMobileHeightPx')} />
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
      </div>
    </section>
  );
}
