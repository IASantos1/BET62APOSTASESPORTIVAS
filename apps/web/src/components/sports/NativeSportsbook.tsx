'use client';

import * as React from 'react';
import { Activity, CalendarDays, ChevronLeft, ChevronRight, Loader2, RefreshCw, Search, Trophy } from 'lucide-react';
import { useAuthStore } from '../../stores/auth.store';

const API = 'https://api.softbet.io/api/v1/sportsbook';
type AnyRecord = Record<string, any>;
type SportEvent = AnyRecord & { id: string };
type Sport = { id: string | number; name: string; icon?: string };
type Selection = { id: string; name: string; market: string; eventId: string; eventName: string; price: number; active: boolean; live: boolean };

function rec(value: unknown): AnyRecord { return value && typeof value === 'object' && !Array.isArray(value) ? value as AnyRecord : {}; }
function text(value: unknown, fallback = '') { return typeof value === 'string' || typeof value === 'number' ? String(value) : fallback; }
function rows(value: unknown): any[] { return Array.isArray(value) ? value : Array.isArray(rec(value).items) ? rec(value).items : []; }
class SoftbetFeedError extends Error { constructor(message: string, readonly status: number) { super(message); } }
function eventId(event: AnyRecord) { return text(event.id || event.event_id); }
function isLive(event: AnyRecord) { return event.live === true || event.is_live === true || Number(event.s) === 1 || event.status === 'live' || event.status === 'in_play'; }
function eventTitle(event: AnyRecord) {
  const home = text(rec(event.h || event.home).n || rec(event.h || event.home).name);
  const away = text(rec(event.a || event.away).n || rec(event.a || event.away).name);
  return home && away ? `${home} — ${away}` : text(event.nm || event.name || event.title, 'Evento desportivo');
}
function uniqueEvents(value: unknown): SportEvent[] {
  const found = new Map<string, SportEvent>();
  const visit = (item: unknown, depth = 0) => {
    if (depth > 5 || !item || typeof item !== 'object') return;
    if (Array.isArray(item)) { item.forEach((child) => visit(child, depth + 1)); return; }
    const obj = item as AnyRecord;
    if (eventId(obj) && (obj.h || obj.home || obj.a || obj.away || obj.nm)) found.set(eventId(obj), obj as SportEvent);
    for (const [key, child] of Object.entries(obj)) if (['items', 'home', 'events', 'live', 'upcoming', 'highlights', 'matches', 'fixtures', 'featured', 'featured_matches', 'top_events', 'sports', 'tournaments', 'competitions'].includes(key)) visit(child, depth + 1);
  };
  visit(value);
  return [...found.values()];
}
function asSelection(raw: any, event: AnyRecord, market: AnyRecord = {}): Selection | null {
  const tuple = Array.isArray(raw) ? raw : null;
  const selection = rec(raw);
  const id = text(selection.id || selection.selection_id || (tuple ? tuple[0] : ''));
  const price = Number(selection.p ?? selection.price ?? selection.o ?? (tuple ? tuple[2] : NaN));
  if (!id || !Number.isFinite(price) || price <= 1) return null;
  const eid = eventId(event);
  const marketKey = text(market.k || market.key || market.id);
  let fullId = id;
  if (!fullId.startsWith(`${eid}:`)) {
    if (marketKey && !fullId.startsWith(`${marketKey}:`)) fullId = `${marketKey}:${fullId}`;
    fullId = `${eid}:${fullId}`;
  }
  const active = Number(selection.a ?? selection.active ?? (tuple ? tuple[3] : 1)) === 1;
  return { id: fullId, name: text(selection.n || selection.name || (tuple ? tuple[1] : '')), market: text(market.n || market.name || 'Resultado'), eventId: eid, eventName: eventTitle(event), price, active, live: isLive(event) };
}
function mainSelections(event: AnyRecord): Selection[] {
  const main = rec(event.mm || event.main_market);
  return rows(main.s || main.selections).map((s) => asSelection(s, event, main)).filter((s): s is Selection => !!s);
}
function score(event: AnyRecord) {
  const raw = event.sc || event.score || event.scores;
  if (typeof raw === 'string' || typeof raw === 'number') return text(raw);
  if (Array.isArray(raw)) return raw.map((x) => text(x)).join(' - ');
  const obj = rec(raw);
  const home = text(obj.h ?? obj.home ?? rec(event.h).sc);
  const away = text(obj.a ?? obj.away ?? rec(event.a).sc);
  return home || away ? `${home} - ${away}` : '';
}
function kickoff(event: AnyRecord) {
  const raw = event.st ?? event.start_time ?? event.starts_at ?? event.kickoff_at ?? event.date;
  const value = Number(raw);
  const date = Number.isFinite(value) ? new Date(value < 10_000_000_000 ? value * 1000 : value) : new Date(text(raw || ''));
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('pt-PT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}
function sportName(event: AnyRecord) { return text(event.spn || event.sport_name || rec(event.sport).name, 'Desporto'); }
function tournament(event: AnyRecord) { return text(event.ton || event.tournament_name || rec(event.tournament).name || event.league, ''); }

async function createToken(authenticated: boolean): Promise<string> {
  const response = await fetch(authenticated ? '/api/sportsbook/session' : '/api/sportsbook/guest-session', { method: 'POST', credentials: 'include', cache: 'no-store' });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || !body.session_token) throw new Error(body.error || 'Não foi possível iniciar a sessão Softbet.');
  return body.session_token as string;
}
async function feed<T>(token: string, path: string, body?: unknown, idempotencyKey?: string): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
  });
  const envelope = await response.json().catch(() => null);
  if (!response.ok || !envelope?.ok) throw new SoftbetFeedError(envelope?.error?.message || `Softbet respondeu ${response.status}.`, response.status);
  return envelope.data as T;
}

function Scoreboard({ event }: { event: AnyRecord }) {
  const home = rec(event.h || event.home);
  const away = rec(event.a || event.away);
  const stats = rec(event.media).live_stats || event.live_stats || {};
  const scoreText = score(event);
  return <div className="rounded-xl border border-bet62-border bg-bet62-surface p-5">
    <div className="flex items-center justify-between gap-3 text-center">
      <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold text-white">{text(home.n || home.name, eventTitle(event).split(' — ')[0])}</p></div>
      <div className="shrink-0 rounded-lg bg-black/20 px-4 py-2"><p className="text-xl font-black tabular-nums text-white">{scoreText || 'vs'}</p><p className="mt-1 text-[10px] uppercase tracking-widest text-white/55">{isLive(event) ? text(event.period || event.pn || event.clock, 'Ao vivo') : kickoff(event)}</p></div>
      <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold text-white">{text(away.n || away.name, eventTitle(event).split(' — ')[1] || '')}</p></div>
    </div>
    {(stats.corners || stats.yellow_cards || stats.red_cards) && <div className="mt-4 flex justify-center gap-4 text-xs text-white/65">
      {stats.corners && <span>Cantos {text(stats.corners[0])}–{text(stats.corners[1])}</span>}{stats.yellow_cards && <span>Amarelos {text(stats.yellow_cards[0])}–{text(stats.yellow_cards[1])}</span>}{stats.red_cards && <span>Vermelhos {text(stats.red_cards[0])}–{text(stats.red_cards[1])}</span>}
    </div>}
  </div>;
}

function Odds({ event, selections, onPick, compact = false }: { event: AnyRecord; selections: Selection[]; onPick: (selection: Selection) => void; compact?: boolean }) {
  const choices = selections.length ? selections : mainSelections(event);
  if (!choices.length) return <p className="py-3 text-xs text-white/40">Odds indisponíveis neste momento.</p>;
  return <div className={`grid gap-2 ${choices.length === 2 ? 'grid-cols-2' : 'grid-cols-3'}`}>
    {choices.map((choice) => <button key={choice.id} type="button" disabled={!choice.active} onClick={() => onPick(choice)} className="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-bet62-border bg-white/[0.03] px-3 py-2 text-left transition hover:border-bet62-primary hover:bg-bet62-primary/10 disabled:cursor-not-allowed disabled:opacity-40">
      <span className="truncate text-xs text-white/65">{choice.name || '—'}</span><span className="shrink-0 text-sm font-black tabular-nums text-bet62-primary">{choice.active ? choice.price.toFixed(2) : '—'}</span>
    </button>)}
  </div>;
}

export function NativeSportsbook({ initialView = 'all' }: { initialView?: 'all' | 'live' | 'bets' }) {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const [token, setToken] = React.useState('');
  const [nav, setNav] = React.useState<AnyRecord>({});
  const [events, setEvents] = React.useState<SportEvent[]>([]);
  const [selectedSport, setSelectedSport] = React.useState('');
  const [selectedEvent, setSelectedEvent] = React.useState<AnyRecord | null>(null);
  const [detailMarkets, setDetailMarkets] = React.useState<AnyRecord[]>([]);
  const [slip, setSlip] = React.useState<Selection | null>(null);
  const [stake, setStake] = React.useState('');
  const [notice, setNotice] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');
  const [search, setSearch] = React.useState('');
  const [history, setHistory] = React.useState<AnyRecord[]>([]);
  const [tab, setTab] = React.useState(initialView);
  const pendingAttempt = React.useRef<{ key: string; identity: string } | null>(null);

  const loadHome = React.useCallback(async (currentToken = token) => {
    if (!currentToken) return;
    const [homeData, navData, liveData] = await Promise.all([
      feed<AnyRecord>(currentToken, '/home'),
      feed<AnyRecord>(currentToken, '/nav'),
      feed<AnyRecord>(currentToken, '/live').catch(() => ({})),
    ]);
    setNav(rec(navData));
    let list = uniqueEvents([homeData, liveData]);
    if (!list.length) list = uniqueEvents(navData);
    setEvents(list);
  }, [token]);

  const loadBets = React.useCallback(async (currentToken = token) => {
    if (!currentToken || !isAuthenticated) { setHistory([]); return; }
    try { setHistory(rows(await feed<unknown>(currentToken, '/bets?limit=30'))); } catch { setHistory([]); }
  }, [isAuthenticated, token]);

  React.useEffect(() => {
    let active = true;
    setLoading(true); setError(''); setSelectedEvent(null); setDetailMarkets([]);
    void createToken(isAuthenticated).then(async (fresh) => {
      if (!active) return;
      setToken(fresh);
      if (initialView === 'bets') await loadBets(fresh);
      else await loadHome(fresh);
      if (active) setLoading(false);
    }).catch((e) => { if (active) { setError(e instanceof Error ? e.message : 'Erro ao ligar à Softbet.'); setLoading(false); } });
    const renew = window.setInterval(() => { if (active) void createToken(isAuthenticated).then((fresh) => { if (active) setToken(fresh); }).catch(() => undefined); }, isAuthenticated ? 45 * 60_000 : 4 * 60_000);
    return () => { active = false; window.clearInterval(renew); };
  // The callbacks accept the freshly minted token explicitly; keeping this effect
  // tied to identity/view changes avoids minting a new token after setToken().
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, initialView]);

  React.useEffect(() => {
    if (!token || initialView === 'bets') return;
    const timer = window.setInterval(() => { void loadHome(token).catch(() => undefined); }, 30_000);
    return () => window.clearInterval(timer);
  }, [token, initialView, loadHome]);

  React.useEffect(() => {
    if (!token || !selectedSport || initialView === 'bets') return;
    let active = true;
    const params = new URLSearchParams({ sp: selectedSport });
    if (tab === 'live') params.set('live', '1');
    void feed<AnyRecord>(token, `/events?${params}`).then((payload) => {
      if (!active) return;
      const byId = new Map(events.map((event) => [eventId(event), event]));
      uniqueEvents(payload).forEach((event) => byId.set(eventId(event), event));
      setEvents([...byId.values()]);
    }).catch(() => undefined);
    return () => { active = false; };
    // events are intentionally not a dependency: the selected sport request is a one-time merge.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, selectedSport, tab, initialView]);

  React.useEffect(() => {
    if (!token || !selectedEvent) return;
    const id = eventId(selectedEvent);
    const refresh = async () => {
      try {
        const detail = rec(await feed<AnyRecord>(token, `/events/${encodeURIComponent(id)}`));
        const event = rec(detail.event || detail);
        setSelectedEvent(event); setDetailMarkets(rows(detail.markets || event.markets));
      } catch { /* Retain the last valid event data during a brief feed interruption. */ }
    };
    const timer = window.setInterval(() => { void refresh(); }, 10_000);
    return () => window.clearInterval(timer);
  }, [token, selectedEvent?.id]);

  const sports: Sport[] = React.useMemo(() => rows(nav.sports).map((item) => ({ id: item.id, name: text(item.name || item.n || item.label, `Desporto ${item.id}`), icon: text(item.icon) })).filter((s) => s.id !== undefined), [nav]);
  const displayed = React.useMemo(() => events.filter((event) => {
    if (tab === 'live' && !isLive(event)) return false;
    if (tab === 'all' && isLive(event)) return true;
    if (selectedSport && text(event.sp ?? event.sport_id ?? rec(event.sport).id) !== selectedSport) return false;
    if (search && !eventTitle(event).toLowerCase().includes(search.toLowerCase()) && !tournament(event).toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  }), [events, search, selectedSport, tab]);

  const openEvent = async (event: AnyRecord) => {
    setSelectedEvent(event); setDetailMarkets(rows(event.markets)); setNotice('');
    if (!token) return;
    try {
      const detail = rec(await feed<AnyRecord>(token, `/events/${encodeURIComponent(eventId(event))}`));
      setSelectedEvent(rec(detail.event || detail)); setDetailMarkets(rows(detail.markets || rec(detail.event).markets));
    } catch (e) { setNotice(e instanceof Error ? e.message : 'Não foi possível abrir o evento.'); }
  };

  const pick = (selection: Selection) => {
    if (pendingAttempt.current) { setNotice('A confirmação anterior ainda pode estar a ser processada. Reenvie o mesmo boletim primeiro.'); return; }
    if (!isAuthenticated) { window.location.assign(`/login?next=${encodeURIComponent('/desporto')}`); return; }
    setSlip(selection); setStake(''); setNotice('');
  };

  const placeBet = async () => {
    if (!token || !slip || !isAuthenticated) return;
    const amount = Number(stake.replace(',', '.'));
    if (!Number.isFinite(amount) || amount <= 0) { setNotice('Insira um valor de aposta válido.'); return; }
    setBusy(true); setNotice('A validar limites e odds atuais…');
    const selection = { id: slip.id, price: slip.price };
    const identity = `${slip.id}:${slip.price}:${amount.toFixed(2)}`;
    const retrying = pendingAttempt.current?.identity === identity;
    const key = retrying ? pendingAttempt.current!.key : crypto.randomUUID();
    let submitStarted = false;
    try {
      const limits = rec(await feed<AnyRecord>(token, '/bet-limits', { bets: [{ selections: [selection] }] }));
      const result = rows(limits.results)[0] || rec(limits.results)[0];
      const min = Number(result?.min_stake ?? limits.min_stake ?? 0);
      const max = Number(result?.max_stake ?? limits.max_stake ?? 0);
      if (result?.available === false) throw new Error(text(result.reason || result.code, 'Esta seleção não está disponível.'));
      if (min && amount < min) throw new Error(`O valor mínimo para esta aposta é ${min.toFixed(2)} €.`);
      if (max && amount > max) throw new Error(`O valor máximo para esta aposta é ${max.toFixed(2)} €.`);
      setNotice('A confirmar a aposta…');
      pendingAttempt.current = { key, identity };
      submitStarted = true;
      const placed = rec(await feed<AnyRecord>(token, '/bets', { bets: [{ selections: [selection], stake: amount.toFixed(2) }], odds_policy: 'none' }, key));
      pendingAttempt.current = null;
      const outcome = rows(placed.results)[0] || rec(placed.results)[0];
      if (!outcome?.ok) throw new Error(text(outcome?.message || outcome?.code, 'A Softbet não aceitou a aposta.'));
      setNotice('Aposta aceite.'); setSlip(null); setStake(''); await useAuthStore.getState().refresh();
      if (tab === 'bets') await loadBets();
    } catch (e) {
      if ((!retrying || submitStarted) && !(e instanceof TypeError) && !(e instanceof SoftbetFeedError && e.status >= 500)) pendingAttempt.current = null;
      setNotice(e instanceof TypeError ? 'Não recebemos a confirmação. Tente novamente com o mesmo boletim para evitar duplicar a aposta.' : e instanceof Error ? e.message : 'Falha ao confirmar a aposta.');
    }
    finally { setBusy(false); }
  };

  const detailEvent = selectedEvent ? rec(selectedEvent.event || selectedEvent) : null;
  const allMarkets = detailMarkets.length ? detailMarkets : rows(detailEvent?.markets);

  return <main className="mx-auto min-h-[70vh] max-w-[1500px] px-3 py-4 sm:px-5 lg:px-8">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div><p className="text-[11px] font-bold uppercase tracking-[.2em] text-bet62-primary">BET62 · SPORTS</p><h1 className="mt-1 text-2xl font-black text-white">{tab === 'bets' ? 'As minhas apostas' : 'Desporto'}</h1></div>
      <div className="flex items-center gap-2">
        <button onClick={() => { setTab('all'); setSelectedEvent(null); }} className={`rounded-lg px-3 py-2 text-sm font-bold ${tab !== 'live' && tab !== 'bets' ? 'bg-bet62-primary text-white' : 'bg-white/5 text-white/65'}`}><Trophy size={15} className="mr-1 inline" /> Todos</button>
        <button onClick={() => { setTab('live'); setSelectedEvent(null); }} className={`rounded-lg px-3 py-2 text-sm font-bold ${tab === 'live' ? 'bg-red-600 text-white' : 'bg-white/5 text-white/65'}`}><Activity size={15} className="mr-1 inline" /> Ao vivo</button>
        {isAuthenticated && <button onClick={() => { setTab('bets'); setSelectedEvent(null); void loadBets(); }} className={`rounded-lg px-3 py-2 text-sm font-bold ${tab === 'bets' ? 'bg-bet62-primary text-white' : 'bg-white/5 text-white/65'}`}>Minhas apostas</button>}
      </div>
    </div>

    {error && <div className="mb-4 rounded-xl border border-amber-400/30 bg-amber-400/10 p-4 text-sm text-amber-100">{error}<p className="mt-1 text-xs text-white/55">Confirme na Softbet a origem autorizada, IP da API e estado do sportsbook.</p></div>}
    {notice && <div className="mb-4 rounded-xl border border-bet62-border bg-bet62-surface px-4 py-3 text-sm text-white/80">{notice}</div>}

    {loading ? <div className="flex min-h-64 items-center justify-center gap-2 text-sm text-white/60"><Loader2 className="animate-spin" size={18} /> A ligar ao feed da Softbet…</div> : tab === 'bets' ? <div className="space-y-3">{history.length ? history.map((bet, i) => <article key={text(bet.bet_id || bet.id, String(i))} className="rounded-xl border border-bet62-border bg-bet62-surface p-4"><div className="flex items-center justify-between gap-3"><p className="font-bold text-white">{text(bet.event_name || bet.title || bet.bet_type, 'Aposta')}</p><span className="text-xs text-white/50">{text(bet.status || bet.bet_status)}</span></div><p className="mt-2 text-xs text-white/55">{text(bet.stake)} {text(bet.currency, 'EUR')} · {text(bet.created_at)}</p></article>) : <div className="rounded-xl border border-bet62-border bg-bet62-surface p-8 text-center text-sm text-white/55">Ainda não há apostas para apresentar.</div>}</div> : <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
      <section className="min-w-0">
        {selectedEvent && detailEvent ? <>
          <button onClick={() => setSelectedEvent(null)} className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-bet62-primary"><ChevronLeft size={17} /> Voltar aos eventos</button>
          <Scoreboard event={detailEvent} />
          <div className="mt-4 rounded-xl border border-bet62-border bg-bet62-surface p-4"><div className="mb-4"><p className="text-xs text-white/50">{sportName(detailEvent)}{tournament(detailEvent) ? ` · ${tournament(detailEvent)}` : ''}</p><h2 className="mt-1 text-lg font-black text-white">{eventTitle(detailEvent)}</h2></div>
            {allMarkets.length ? <div className="space-y-4">{allMarkets.map((market, i) => <div key={text(market.k || market.id, String(i))}><h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-white/55">{text(market.n || market.name, 'Mercado')}</h3><Odds event={detailEvent} selections={rows(market.s || market.selections).map((s) => asSelection(s, detailEvent, market)).filter((s): s is Selection => !!s)} onPick={pick} /></div>)}</div> : <p className="text-sm text-white/45">A Softbet ainda não publicou mercados para este evento.</p>}
          </div>
        </> : <>
          <div className="mb-3 flex flex-wrap gap-2">{sports.map((sport) => <button key={sport.id} onClick={() => setSelectedSport(selectedSport === String(sport.id) ? '' : String(sport.id))} className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${selectedSport === String(sport.id) ? 'border-bet62-primary bg-bet62-primary/15 text-white' : 'border-bet62-border bg-white/[0.03] text-white/65'}`}>{sport.name}</button>)}</div>
          <label className="mb-3 flex items-center gap-2 rounded-xl border border-bet62-border bg-bet62-surface px-3"><Search size={16} className="text-white/40" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Pesquisar equipa ou competição" className="h-10 w-full bg-transparent text-sm text-white outline-none placeholder:text-white/35" /></label>
          <div className="space-y-3">{displayed.map((event) => <article key={eventId(event)} className="rounded-xl border border-bet62-border bg-bet62-surface p-3 sm:p-4">
            <button onClick={() => void openEvent(event)} className="mb-3 flex w-full items-start justify-between gap-3 text-left"><div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-wider text-white/45">{sportName(event)}{tournament(event) ? ` · ${tournament(event)}` : ''}</p><h2 className="mt-1 truncate text-sm font-bold text-white">{eventTitle(event)}</h2><p className="mt-1 text-xs text-white/45">{isLive(event) ? <span className="font-bold text-red-400">● AO VIVO {score(event) ? `· ${score(event)}` : ''} {text(event.clock || event.period)}</span> : <span className="inline-flex items-center gap-1"><CalendarDays size={12} /> {kickoff(event)}</span>}</p></div><ChevronRight size={17} className="mt-1 shrink-0 text-white/40" /></button>
            <Odds event={event} selections={mainSelections(event)} onPick={pick} compact />
          </article>)}
            {!displayed.length && <div className="rounded-xl border border-bet62-border bg-bet62-surface p-8 text-center text-sm text-white/50">{error ? 'Não foi possível carregar os eventos.' : tab === 'live' ? 'Não há eventos ao vivo disponíveis neste momento.' : 'Não há eventos disponíveis neste momento.'}</div>}
          </div>
        </>}
      </section>

      <aside className="h-fit rounded-xl border border-bet62-border bg-bet62-surface p-4 lg:sticky lg:top-20">
        <div className="flex items-center justify-between"><h2 className="font-black text-white">Boletim</h2><button onClick={() => void loadHome().catch((e) => setError(e instanceof Error ? e.message : 'Erro ao atualizar eventos.'))} aria-label="Atualizar eventos" className="rounded-lg p-2 text-white/50 hover:bg-white/5"><RefreshCw size={15} /></button></div>
        {slip ? <div className="mt-4 space-y-3"><div className="rounded-lg bg-white/[0.04] p-3"><p className="text-[10px] uppercase tracking-wider text-white/45">{slip.eventName}</p><p className="mt-1 text-sm font-bold text-white">{slip.name}</p><p className="mt-1 text-xs text-white/50">{slip.market} · <strong className="text-bet62-primary">{slip.price.toFixed(2)}</strong></p><button disabled={!!pendingAttempt.current} onClick={() => setSlip(null)} className="mt-2 text-xs text-white/40 underline disabled:opacity-30">Remover</button></div>
          <label className="block text-xs text-white/55">Aposta (€)<input disabled={!!pendingAttempt.current} value={stake} onChange={(e) => setStake(e.target.value)} inputMode="decimal" placeholder="0,00" className="mt-1 h-11 w-full rounded-lg border border-bet62-border bg-black/20 px-3 text-base font-bold text-white outline-none focus:border-bet62-primary disabled:opacity-50" /></label>
          <p className="text-xs text-white/45">Retorno potencial: {Number(stake.replace(',', '.') || 0) > 0 ? (Number(stake.replace(',', '.')) * slip.price).toFixed(2) : '—'} €</p>
          <button disabled={busy || !stake} onClick={() => void placeBet()} className="w-full rounded-lg bg-bet62-primary px-4 py-3 text-sm font-black text-white disabled:cursor-not-allowed disabled:opacity-40">{busy ? 'A confirmar…' : pendingAttempt.current ? 'Tentar novamente' : 'Fazer aposta'}</button>
          {!isAuthenticated && <p className="text-xs text-white/45">Inicia sessão para apostar.</p>}
        </div> : <p className="mt-4 rounded-lg border border-dashed border-bet62-border p-4 text-center text-xs text-white/45">Seleciona uma odd para adicioná-la ao boletim.</p>}
        <div className="mt-4 flex items-center gap-2 border-t border-bet62-border pt-3 text-[10px] text-white/35"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Odds e disponibilidade fornecidas pela Softbet</div>
      </aside>
    </div>}
  </main>;
}
