'use client';

// Admin: descobrir como o DATA.BET entrega o minicampo, a transmissão e as estatísticas de um jogo.
// 1) Servidor: corre cada pedido (token do evento, widgets disponíveis, transmissão, ligações Genius,
//    esquema GraphQL) e mostra a resposta crua. 2) Navegador: monta os widgets oficiais e regista
//    todos os eventos que emitem (carregado, sem conteúdo, autenticação recusada…).
import * as React from 'react';
import { CheckCircle2, Copy, Loader2, Play, Radar, ScanSearch, XCircle } from 'lucide-react';
import { DataBetWidget } from '../../components/sports/DataBetWidget';
import { cn } from '../../lib/utils';

type LiveEvent = { id: string; title: string; sport: string | null; availableWidgets: string[] };
type Step = { name: string; ok: boolean; ms: number; data?: unknown; error?: string };
type Result = { id: string; demo: boolean; label: string; endpoints: Record<string, string>; hasToken: boolean; steps: Step[] };
type ScanRow = { id: string; title: string; sport: string | null; availableWidgets: string[]; token: boolean; widgets: string[] | null; streams: number | null; blocked: boolean | null; paywall: string | null; pitch: boolean | null; error?: string };
type Scan = { total: number; withStream: number; withPitch: number; rows: ScanRow[] };
type LogLine = { at: string; widget: string; event: string; detail: unknown };

const BROWSER_WIDGETS: { key: string; label: string; type: 'genius' | 'stream'; geniusWidget?: string }[] = [
  { key: 'pitch', label: 'Minicampo (pitchTracker)', type: 'genius', geniusWidget: 'pitchTracker' },
  { key: 'stats', label: 'Estatísticas (teamStats)', type: 'genius', geniusWidget: 'teamStats' },
  { key: 'stream', label: 'Transmissão (stream)', type: 'stream' },
];

const pretty = (v: unknown) => JSON.stringify(v, null, 2);

export function WidgetDiscoverCard() {
  const [events, setEvents] = React.useState<LiveEvent[] | null>(null);
  const [listError, setListError] = React.useState<string | null>(null);
  const [id, setId] = React.useState('');
  const [running, setRunning] = React.useState(false);
  const [result, setResult] = React.useState<Result | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [browserToken, setBrowserToken] = React.useState<string | null>(null);
  const [shown, setShown] = React.useState<Record<string, boolean>>({});
  const [log, setLog] = React.useState<LogLine[]>([]);
  const [scanning, setScanning] = React.useState(false);
  const [scan, setScan] = React.useState<Scan | null>(null);
  const [scanError, setScanError] = React.useState<string | null>(null);

  const runScan = async () => {
    setScanning(true);
    setScanError(null);
    setScan(null);
    try {
      const r = await fetch('/api/admin/databet-widgets?scan=1', { cache: 'no-store' });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
      if (d.enabled === false) throw new Error('DATA.BET desligado no servidor.');
      setScan(d);
    } catch (e) {
      setScanError((e as Error).message);
    } finally {
      setScanning(false);
    }
  };

  React.useEffect(() => {
    fetch('/api/admin/databet-widgets', { cache: 'no-store' })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
        if (d.enabled === false) throw new Error('DATA.BET desligado no servidor.');
        setEvents(d.events);
        if (d.events[0]) setId(d.events[0].id);
      })
      .catch((e) => setListError((e as Error).message));
  }, []);

  const run = async () => {
    if (!id.trim()) return;
    setRunning(true);
    setError(null);
    setResult(null);
    setBrowserToken(null);
    setShown({});
    setLog([]);
    try {
      const r = await fetch(`/api/admin/databet-widgets?id=${encodeURIComponent(id.trim())}`, { cache: 'no-store' });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
      setResult(d);
      // O token do teste no navegador vem da mesma rota pública que o site usa.
      const t = await fetch(`/api/databet/widget?id=${encodeURIComponent(id.trim())}&what=token`, { cache: 'no-store' }).then((x) => x.json()).catch(() => null);
      setBrowserToken(typeof t?.token === 'string' ? t.token : null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRunning(false);
    }
  };

  const onState = React.useCallback(
    (widget: string) => (event: string, detail: unknown) =>
      setLog((l) => [...l.slice(-199), { at: new Date().toLocaleTimeString('pt-PT'), widget, event, detail }]),
    [],
  );
  const handlers = React.useMemo(() => Object.fromEntries(BROWSER_WIDGETS.map((w) => [w.key, onState(w.label)])), [onState]);

  const copyAll = () => {
    void navigator.clipboard?.writeText(pretty({ result, browserLog: log }));
  };

  return (
    <section className="max-w-5xl space-y-4 rounded-xl border border-bet62-border bg-bet62-surface p-5">
      <div>
        <h2 className="flex items-center gap-2 text-base font-bold"><Radar size={18} /> Widgets DATA.BET: minicampo, transmissão e estatísticas</h2>
        <p className="mt-1 text-sm text-white/55">
          Escolhe um jogo ao vivo e carrega em Descobrir. O servidor experimenta cada rota do DATA.BET e mostra a resposta crua; depois podes montar cada widget aqui e ver os eventos que ele emite.
        </p>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {events && events.length > 0 ? (
          <select value={id} onChange={(e) => setId(e.target.value)} className="min-w-0 flex-1 rounded-lg border border-bet62-border bg-bet62-bg px-3 py-2 text-sm">
            {events.map((e) => (
              <option key={e.id} value={e.id}>
                {e.title}{e.availableWidgets.length ? ` · ${e.availableWidgets.join(', ')}` : ' · sem widgets'}
              </option>
            ))}
          </select>
        ) : (
          <input value={id} onChange={(e) => setId(e.target.value)} placeholder="ID do jogo DATA.BET" className="min-w-0 flex-1 rounded-lg border border-bet62-border bg-bet62-bg px-3 py-2 text-sm" />
        )}
        <button onClick={() => void run()} disabled={running || !id.trim()} className="inline-flex items-center justify-center gap-2 rounded-lg bg-bet62-primary px-4 py-2 text-sm font-bold text-onbrand disabled:opacity-50">
          {running ? <Loader2 size={16} className="animate-spin" /> : <Radar size={16} />} Descobrir
        </button>
        <button onClick={() => void runScan()} disabled={scanning} className="inline-flex items-center justify-center gap-2 rounded-lg border border-bet62-border px-4 py-2 text-sm font-bold disabled:opacity-50">
          {scanning ? <Loader2 size={16} className="animate-spin" /> : <ScanSearch size={16} />} Procurar em todos os jogos ao vivo
        </button>
      </div>
      {scanning && <p className="flex items-center gap-2 text-xs text-white/50"><Loader2 size={14} className="animate-spin" /> A verificar cada jogo ao vivo (pode demorar um minuto)…</p>}
      {scanError && <p className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{scanError}</p>}
      {scan && (
        <div className="space-y-2">
          <p className="text-sm">
            <b>{scan.total}</b> jogos ao vivo · <b className={scan.withStream ? 'text-emerald-400' : 'text-amber-400'}>{scan.withStream}</b> com transmissão ·{' '}
            <b className={scan.withPitch ? 'text-emerald-400' : 'text-amber-400'}>{scan.withPitch}</b> com minicampo
            <button onClick={() => void navigator.clipboard?.writeText(pretty(scan))} className="ml-3 inline-flex items-center gap-1 rounded border border-bet62-border px-2 py-0.5 text-xs font-bold text-white/80"><Copy size={12} /> Copiar</button>
          </p>
          <div className="max-h-[28rem] overflow-auto rounded-lg border border-bet62-border">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-bet62-surface text-white/50">
                <tr><th className="p-2">Jogo</th><th className="p-2">Transmissão</th><th className="p-2">Minicampo</th><th className="p-2">Widgets</th><th className="p-2"></th></tr>
              </thead>
              <tbody>
                {scan.rows.map((r) => (
                  <tr key={r.id} className="border-t border-bet62-border align-top">
                    <td className="p-2">
                      <p className="font-semibold">{r.title}</p>
                      <p className="text-white/40">{r.sport ?? ''}</p>
                      {r.error && <p className="mt-1 break-all text-amber-400">{r.error}</p>}
                    </td>
                    <td className="p-2">
                      {!r.token ? <span className="text-white/40">sem token</span> : r.streams ? <span className="font-bold text-emerald-400">{r.streams} ligação(ões)</span> : <span className="text-white/50">não</span>}
                      {r.blocked && <p className="text-amber-400">bloqueada</p>}
                      {r.paywall && <p className="text-amber-400">pede {r.paywall === 'LOGIN' ? 'sessão do jogador' : r.paywall}</p>}
                    </td>
                    <td className="p-2">{r.pitch ? <span className="font-bold text-emerald-400">sim</span> : <span className="text-white/50">{r.pitch === false ? 'não' : '—'}</span>}</td>
                    <td className="p-2 text-white/60">{[...new Set([...(r.widgets ?? []), ...r.availableWidgets])].join(', ') || '—'}</td>
                    <td className="p-2">
                      <button onClick={() => { setId(r.id); }} className="whitespace-nowrap rounded border border-bet62-border px-2 py-1 font-bold text-white/80">Escolher</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-white/45">“Escolher” põe o jogo na caixa acima; depois carrega em Descobrir para ver as respostas completas e testar os widgets.</p>
        </div>
      )}
      {!events && !listError && <p className="flex items-center gap-2 text-xs text-white/50"><Loader2 size={14} className="animate-spin" /> A carregar jogos ao vivo…</p>}
      {events && events.length === 0 && <p className="text-xs text-white/50">Sem jogos ao vivo agora. Podes colar o ID de um jogo.</p>}
      {listError && <p className="text-xs text-amber-400">{listError}</p>}
      {error && <p className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}

      {result && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-white/60">
            <span className="rounded bg-bet62-bg px-2 py-1">Conta: {result.demo ? 'demo' : 'própria'} ({result.label})</span>
            <span className="rounded bg-bet62-bg px-2 py-1">Token do jogo: {result.hasToken ? 'sim' : 'não'}</span>
            {Object.entries(result.endpoints).map(([k, v]) => <span key={k} className="break-all rounded bg-bet62-bg px-2 py-1 font-mono">{k}: {v}</span>)}
            <button onClick={copyAll} className="ml-auto inline-flex items-center gap-1 rounded border border-bet62-border px-2 py-1 font-bold text-white/80"><Copy size={12} /> Copiar tudo</button>
          </div>
          {result.steps.map((s) => (
            <details key={s.name} className="rounded-lg border border-bet62-border bg-bet62-bg">
              <summary className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm">
                {s.ok ? <CheckCircle2 size={15} className="shrink-0 text-emerald-400" /> : <XCircle size={15} className="shrink-0 text-amber-400" />}
                <span className="min-w-0 flex-1 truncate font-mono text-xs">{s.name}</span>
                <span className="text-[11px] text-white/40">{s.ms} ms</span>
              </summary>
              <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-all border-t border-bet62-border p-3 text-[11px] text-white/75">{s.ok ? pretty(s.data) : s.error}</pre>
            </details>
          ))}

          <div className="space-y-3 rounded-lg border border-bet62-border bg-bet62-bg p-3">
            <p className="text-sm font-bold">Teste no navegador (widgets oficiais)</p>
            {!browserToken ? (
              <p className="text-xs text-amber-400">O site não recebeu token para este jogo — os widgets não podem ser montados.</p>
            ) : (
              <>
                <div className="flex flex-wrap gap-2">
                  {BROWSER_WIDGETS.map((w) => (
                    <button
                      key={w.key}
                      onClick={() => setShown((x) => ({ ...x, [w.key]: !x[w.key] }))}
                      className={cn('inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-bold', shown[w.key] ? 'border-bet62-primary bg-bet62-primary/20 text-bet62-primary' : 'border-bet62-border text-white/70')}
                    >
                      <Play size={12} /> {w.label}
                    </button>
                  ))}
                </div>
                <div className="grid gap-3 lg:grid-cols-2">
                  {BROWSER_WIDGETS.filter((w) => shown[w.key]).map((w) => (
                    <div key={w.key}>
                      <p className="mb-1 text-[11px] font-semibold text-white/50">{w.label}</p>
                      <DataBetWidget token={browserToken} type={w.type} geniusWidget={w.geniusWidget} onState={handlers[w.key]} className="overflow-hidden rounded-lg border border-bet62-border p-1" />
                    </div>
                  ))}
                </div>
                <div>
                  <p className="mb-1 text-[11px] font-semibold text-white/50">Eventos dos widgets ({log.length})</p>
                  <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-all rounded border border-bet62-border p-2 text-[11px] text-white/75">
                    {log.length ? log.map((l) => `${l.at}  ${l.widget}  ${l.event}  ${JSON.stringify(l.detail)}`).join('\n') : 'Liga um widget para ver os eventos.'}
                  </pre>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
