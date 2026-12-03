'use client';

// O quadro público lê os jogos da DATA.BET (pelo servidor, /api/databet): odds, mercados, logos de
// equipa, placar e estatísticas vêm todos deste provedor. O minicampo próprio é alimentado a partir
// do mesmo feed.
import * as React from 'react';
import { useDatabetFeed } from './databet';
import { isBigTeam, sportRank, type SportKey } from './sports/catalog';

/** Seleção no formato usado em todo o site: odd (k) e bloqueio (b = 1). */
export interface BoardOutcome {
  k?: string;
  b?: number;
}
/** mercado → variante → seleção → odd. Variante "" sem especificadores (1X2, vencedor…). */
export type BoardMarkets = Record<string, Record<string, Record<string, BoardOutcome>>>;

/** `raw` do jogo (estado numérico, placar e quando as odds mudaram) — para o ciclo de vida e o placar. */
export interface BoardRaw {
  id: string;
  desc?: {
    scheduled?: number;
    type?: string;
    sport?: string;
    category?: string;
    tournament?: string;
    competitors?: { id: string; name: string }[];
  };
  state?: {
    status?: number;
    clock?: { match_time?: string; stopped?: boolean; timestamp?: number };
  };
  score?: {
    home_score?: string | number;
    away_score?: string | number;
    /** Parciais (tempos, sets, períodos) — usados pelo ciclo de vida (futebol). */
    period_scores?: { number: number; home_score?: string | number; away_score?: string | number }[];
    [key: string]: unknown;
  };
  /** Quando chegaram odds novas deste jogo (ms). */
  marketsAt?: number;
  /** Quando o placar mudou pela última vez (ms). */
  scoreChangedAt?: number;
}

/** Item de widget/transmissão de um jogo (minicampo, estatísticas, broadcasts). */
export interface BoardSideItem {
  id: string;
  type: string;
  event_id?: number | string;
  url?: string;
}

export interface BoardEvent {
  id: string;
  status: 'live' | 'scheduled';
  sport: SportKey;
  sportName: string;
  /** "England. Premier League" */
  competition: string;
  country: string;
  league: string;
  tier: number;
  home: string;
  away: string;
  /** Retratos fornecidos pelo fornecedor (logótipos de equipa/jogador). */
  homePhoto?: string;
  awayPhoto?: string;
  /** Emblema oficial da competição enviado pela DATA.BET. */
  tournamentPhoto?: string;
  startTime: number | null;
  clock?: string;
  /** Relógio parado (intervalo, paragem)? */
  clockStopped?: boolean;
  /** Momento (ms) a que o `clock` se refere, quando o fornecedor o envia. */
  clockAt?: number;
  score?: { home: string; away: string };
  /** Pontos correntes do game no ténis (15/30/40/AD), separados dos sets. */
  gameScore?: { home: string; away: string };
  /** Ao vivo: cartões, cantos… ({ home, away } por estatística). */
  statistics?: Record<string, { home: number; away: number }>;
  /** Parciais (tempos, sets, períodos). */
  periods?: { number: number; home_score: number; away_score: number }[];
  markets: BoardMarkets;
  /** Id do desporto no fornecedor (para o minicampo). */
  sportId?: string;
  /** O evento tal como o fornecedor o entrega (explorador do admin, ciclo de vida). */
  raw?: BoardRaw;
  /** De onde vem o jogo. */
  source?: 'databet';
  /** Nomes dos mercados/seleções do fornecedor. */
  marketNames?: Record<string, string>;
  outcomeNames?: Record<string, string>;
  /** Total de mercados do jogo (o quadro só traz os principais). */
  marketCount?: number;
  /** A liga passou nas regras do catálogo. */
  leagueKnown?: boolean;
}

export interface LeagueNode {
  sport: SportKey;
  country: string;
  competition: string;
  label: string;
  count: number;
  live: number;
}

export interface BetPick {
  key: string;
  eventId: string;
  marketId: string;
  variant: string;
  outcomeId: string;
  match: string;
  marketName: string;
  label: string;
  odds: number;
  sport: SportKey;
  startTime: number | null;
}

export interface Acca {
  legs: BetPick[];
  odds: number;
  big: boolean;
  lastStart: number | null;
}

export interface Builder {
  eventId: string;
  match: string;
  competition: string;
  startTime: number | null;
  legs: BetPick[];
  odds: number;
}

/** Modo de odds ativo (agora só DATA.BET). */
export type OddsMode = 'databet';

interface BoardState {
  events: BoardEvent[];
  leagues: LeagueNode[];
  loading: boolean;
  error: string | null;
  updatedAt: Date | null;
  /** Widgets por jogo (minicampo e estatísticas), por id de evento. */
  widgets: Map<string, BoardSideItem[]>;
  /** Transmissões por jogo, por id de evento. */
  broadcasts: Map<string, BoardSideItem[]>;
  /** Fonte de odds em uso. */
  mode: OddsMode;
  /** Fonte de odds escolhida no admin. */
  chosenMode: OddsMode;
  reload: () => void;
}

const BoardContext = React.createContext<BoardState | null>(null);

// Odds que mudaram na última leitura (seta verde a subir / vermelha a descer, como no outro projeto).
export interface OddMove {
  dir: 'up' | 'down';
  at: number;
}
const MovesContext = React.createContext<Map<string, OddMove>>(new Map());
const MOVE_SHOW_MS = 8000;

/** Mudança recente desta odd (chave `${evento}|${mercado}|${variante}|${seleção}`), ou null. */
export function useOddMove(key: string): OddMove | null {
  const m = React.useContext(MovesContext).get(key);
  return m && Date.now() - m.at < MOVE_SHOW_MS ? m : null;
}

function useOddMoves(events: BoardEvent[]) {
  const prev = React.useRef(new Map<string, number>());
  const moves = React.useRef(new Map<string, OddMove>());
  const [snapshot, setSnapshot] = React.useState(() => new Map<string, OddMove>());
  React.useEffect(() => {
    const now = Date.now();
    const seen = new Map<string, number>();
    let changed = false;
    for (const e of events) {
      for (const [m, variants] of Object.entries(e.markets)) {
        for (const [v, outcomes] of Object.entries(variants)) {
          for (const [o, x] of Object.entries(outcomes)) {
            const k = Number(x.k);
            if (!(k > 1)) continue;
            const key = `${e.id}|${m}|${v}|${o}`;
            seen.set(key, k);
            const before = prev.current.get(key);
            if (before !== undefined && before !== k) {
              moves.current.set(key, { dir: k > before ? 'up' : 'down', at: now });
              changed = true;
            }
          }
        }
      }
    }
    prev.current = seen;
    for (const [k, mv] of moves.current) if (now - mv.at > MOVE_SHOW_MS) {
      moves.current.delete(k);
      changed = true;
    }
    if (changed) setSnapshot(new Map(moves.current));
  }, [events]);
  return snapshot;
}

// Mercados principais (ids canónicos do site): 1 = 1X2; 186/219/340/406 = vencedor (com prolongamento).
export const MAIN_MARKETS: { id: string; name: string; labels: Record<string, string> }[] = [
  { id: '1', name: 'Resultado final', labels: { '1': '1', '2': 'X', '3': '2' } },
  { id: '186', name: 'Vencedor', labels: { '4': '1', '5': '2' } },
  { id: '219', name: 'Vencedor (incl. prolongamento)', labels: { '4': '1', '5': '2' } },
  { id: '340', name: 'Vencedor', labels: { '4': '1', '5': '2' } },
  { id: '406', name: 'Vencedor (incl. prolongamento)', labels: { '4': '1', '5': '2' } },
];

export interface MainOdd {
  label: string;
  outcomeId: string;
  marketId: string;
  odds: number;
  blocked: boolean;
}

export function mainOddsOf(e: BoardEvent): MainOdd[] {
  let fallback: MainOdd[] = [];
  for (const m of MAIN_MARKETS) {
    const outcomes = e.markets[m.id]?.[''];
    if (!outcomes) continue;
    const rows = Object.keys(m.labels)
      .filter((o) => outcomes[o])
      .map((o) => {
        const odds = Number(outcomes[o].k) || 0;
        return { label: m.labels[o], outcomeId: o, marketId: m.id, odds, blocked: outcomes[o].b === 1 || odds <= 1 };
      });
    if (!rows.length) continue;
    if (!fallback.length) fallback = rows;
    if (rows.some((row) => !row.blocked)) return rows;
  }
  return fallback;
}

function hasActiveSelection(variants: BoardMarkets[string]) {
  return Object.values(variants).some((outcomes) =>
    Object.values(outcomes).some((outcome) => outcome.b !== 1 && Number(outcome.k) > 1),
  );
}

/** Em futebol ao vivo, encaminha para o jogo se o 1X2 estiver fechado, incompleto ou sem valor. */
export function shouldShowBetNow(e: BoardEvent) {
  if (e.status !== 'live' || e.sport !== 'futebol') return false;

  const outcomes = e.markets['1']?.[''] ?? {};
  const main = ['1', '2', '3']
    .map((id) => outcomes[id])
    .filter((outcome): outcome is NonNullable<typeof outcome> => Boolean(outcome));
  const active = main.filter((outcome) => outcome.b !== 1 && Number(outcome.k) > 1);
  const mainUnavailable = active.length < 3 || active.some((outcome) => Number(outcome.k) <= 1.05);
  if (!mainUnavailable) return false;

  return Object.entries(e.markets).some(([marketId, variants]) => marketId !== '1' && hasActiveSelection(variants));
}

export const matchName = (e: Pick<BoardEvent, 'home' | 'away'>) => `${e.home} - ${e.away}`;

export function pickOf(e: BoardEvent, marketId: string, variant: string, outcomeId: string, marketName: string, label: string): BetPick | null {
  const o = e.markets[marketId]?.[variant]?.[outcomeId];
  const odds = Number(o?.k);
  if (!o || o.b === 1 || !odds || odds <= 1) return null;
  return {
    key: `${e.id}|${marketId}|${variant}|${outcomeId}`,
    eventId: e.id,
    marketId,
    variant,
    outcomeId,
    match: matchName(e),
    marketName,
    label,
    odds,
    sport: e.sport,
    startTime: e.startTime,
  };
}

/** Tolerância entre o placar e as odds novas (o fornecedor pode mandá-los em atualizações separadas). */
const SCORE_ODDS_GRACE_MS = 3_000;

/** Ao vivo: odds de antes do último golo (o placar mudou e não chegaram odds novas) → suspensas. */
function oddsStale(raw: Pick<BoardRaw, 'marketsAt' | 'scoreChangedAt'>) {
  return !!raw.scoreChangedAt && (!raw.marketsAt || raw.marketsAt < raw.scoreChangedAt - SCORE_ODDS_GRACE_MS);
}

export function suspendIfStale(markets: BoardMarkets, raw: BoardRaw): BoardMarkets {
  if (!oddsStale(raw)) return markets;
  const out: BoardMarkets = {};
  for (const [m, variants] of Object.entries(markets)) {
    out[m] = {};
    for (const [v, outcomes] of Object.entries(variants)) {
      out[m][v] = Object.fromEntries(Object.entries(outcomes).map(([o, x]) => [o, { ...x, b: 1 }]));
    }
  }
  return out;
}

/** Em destaque primeiro as grandes ligas (tier), depois os que começam mais cedo. */
export const byPriority = (a: BoardEvent, b: BoardEvent) => a.tier - b.tier || (a.startTime ?? 0) - (b.startTime ?? 0);

const EMPTY_SIDE: Map<string, BoardSideItem[]> = new Map();

export function BoardProvider({ children }: { children: React.ReactNode }) {
  // A DATA.BET é a única fonte: o servidor lê o sportsbook e devolve os jogos já convertidos.
  const feed = useDatabetFeed(5_000);

  const value = React.useMemo<BoardState>(() => {
    const events = [...feed.events].sort((a, b) => sportRank(a.sport) - sportRank(b.sport) || byPriority(a, b));
    const leagueMap = new Map<string, LeagueNode>();
    for (const e of events) {
      const k = `${e.sport}|${e.competition}`;
      const node = leagueMap.get(k) ?? { sport: e.sport, country: e.country, competition: e.competition, label: e.league, count: 0, live: 0 };
      node.count += 1;
      if (e.status === 'live') node.live += 1;
      leagueMap.set(k, node);
    }
    return {
      events,
      leagues: [...leagueMap.values()],
      loading: !feed.ready,
      error: feed.error,
      updatedAt: feed.updatedAt ? new Date(feed.updatedAt) : null,
      widgets: EMPTY_SIDE,
      broadcasts: EMPTY_SIDE,
      mode: 'databet',
      chosenMode: 'databet',
      reload: feed.reload,
    };
  }, [feed.events, feed.error, feed.updatedAt, feed.ready, feed.reload]);

  const moves = useOddMoves(value.events);
  return (
    <BoardContext.Provider value={value}>
      <MovesContext.Provider value={moves}>{children}</MovesContext.Provider>
    </BoardContext.Provider>
  );
}

export function useBoard() {
  const ctx = React.useContext(BoardContext);
  if (!ctx) throw new Error('useBoard fora do BoardProvider');
  return ctx;
}

// ---------- apostas prontas (como no outro projeto) ----------

const FIVE = 5;
const DAY = 86_400_000;

/**
 * "Apostas vencedoras": múltiplas de 5 favoritos de jogos diferentes (resultado final / vencedor),
 * odds de 1.15 a 1.95 (um grande clube a vencer a partir de 1.08). Na página inicial (`top`), por
 * prioridade: grandes clubes, grandes ligas, segundas ligas conhecidas; as outras nunca. Cada cartão é
 * de um só desporto e cada jogo entra num só cartão; no máximo 6 cartões.
 */
export function drawAccas(events: BoardEvent[], { top = false } = {}): Acca[] {
  const now = Date.now();
  const pool = events
    .filter((e) => e.status === 'scheduled' && e.startTime && e.startTime > now + 10 * 60_000 && e.startTime < now + 4 * DAY)
    .map((e) => {
      const odds = mainOddsOf(e).filter((o) => o.label !== 'X' && !o.blocked);
      const bigSide = (o: MainOdd) => e.sport === 'futebol' && (o.label === '1' ? isBigTeam(e.home) : isBigTeam(e.away));
      const best = odds.filter((o) => o.odds >= (top && bigSide(o) ? 1.08 : 1.15) && o.odds <= 1.95).sort((a, b) => a.odds - b.odds)[0];
      if (!best) return null;
      const rank = !top ? 0 : bigSide(best) ? 3 : e.tier === 1 ? 2 : e.tier === 2 ? 1 : 0;
      if (top && !rank) return null;
      const market = MAIN_MARKETS.find((m) => m.id === best.marketId)!;
      const team = best.label === '1' ? e.home : e.away;
      const pick = pickOf(e, best.marketId, '', best.outcomeId, market.name, team);
      return pick ? { pick, rank, sport: e.sport, start: e.startTime! } : null;
    })
    .filter((x): x is NonNullable<typeof x> => !!x)
    .sort((a, b) => b.rank - a.rank || a.start - b.start);
  const cards: Acca[] = [];
  const sports = [...new Set(pool.map((p) => p.sport))].sort((a, b) => sportRank(a) - sportRank(b));
  for (const sport of sports) {
    const list = pool.filter((p) => p.sport === sport);
    while (cards.length < 6 && list.length >= FIVE) {
      const legs = list.splice(0, FIVE);
      cards.push({
        legs: legs.map((l) => l.pick),
        odds: Math.round(legs.reduce((p, l) => p * l.pick.odds, 1) * 100) / 100,
        big: top && legs.some((l) => l.rank === 3),
        lastStart: Math.max(...legs.map((l) => l.start)),
      });
    }
  }
  return cards;
}

const BUILDER_FACTOR = 0.9;

/**
 * "Construa o seu ganho": um jogo de futebol, três seleções no mesmo jogo: o resultado final, mais um
 * mercado (dupla hipótese que cobre o resultado, ou ambas marcam) e golos mais/menos de 2.5.
 * Preço: o produto das odds (a dupla hipótese que cobre o resultado conta 1.00) × 0.9 pela correlação.
 */
export function drawBuilders(events: BoardEvent[], max = 6): Builder[] {
  const now = Date.now();
  const out: Builder[] = [];
  const pool = events
    .filter((e) => e.sport === 'futebol' && e.status === 'scheduled' && e.startTime && e.startTime > now + 10 * 60_000)
    .sort(byPriority);
  for (const e of pool) {
    if (out.length >= max) break;
    const result = mainOddsOf(e).filter((o) => o.marketId === '1' && o.label !== 'X' && !o.blocked).sort((a, b) => a.odds - b.odds)[0];
    if (!result || result.odds > 2.6) continue;
    const resultPick = pickOf(e, '1', '', result.outcomeId, 'Resultado final', result.label === '1' ? e.home : e.away);
    const over = pickOf(e, '18', 'total=2.5', '12', 'Total de golos', 'Mais de 2.5');
    const under = pickOf(e, '18', 'total=2.5', '13', 'Total de golos', 'Menos de 2.5');
    const goals = over && under ? (over.odds <= under.odds ? over : under) : over ?? under;
    if (!resultPick || !goals) continue;
    const bttsYes = pickOf(e, '29', '', '74', 'Ambas as equipas marcam', 'Sim');
    const bttsNo = pickOf(e, '29', '', '76', 'Ambas as equipas marcam', 'Não');
    const dc = pickOf(e, '10', '', result.label === '1' ? '9' : '11', 'Dupla hipótese', result.label === '1' ? '1X' : 'X2');
    const second = goals.outcomeId === '12' ? bttsYes ?? dc : bttsNo ?? dc;
    if (!second) continue;
    const legs = [resultPick, second, goals];
    const odds = legs.reduce((p, l) => p * (l.marketId === '10' ? 1 : l.odds), 1) * BUILDER_FACTOR;
    out.push({ eventId: e.id, match: matchName(e), competition: e.league, startTime: e.startTime, legs, odds: Math.round(odds * 100) / 100 });
  }
  return out;
}

/** Destaques: futebol das grandes ligas primeiro, depois o melhor jogo de cada outro desporto. */
export function pickHighlights(events: BoardEvent[], limit = 12): BoardEvent[] {
  const out: BoardEvent[] = [];
  const add = (e?: BoardEvent) => {
    if (e && out.length < limit && !out.includes(e)) out.push(e);
  };
  const pool = [...events].sort(byPriority);
  const football = pool.filter((e) => e.sport === 'futebol');
  const bigFootball = football.filter((e) => e.tier <= 2);
  (bigFootball.length ? bigFootball : football.slice(0, 3)).forEach(add);
  const others = [...new Set(pool.map((e) => e.sport))].filter((s) => s !== 'futebol').sort((a, b) => sportRank(a) - sportRank(b));
  for (const sp of others) add(pool.find((e) => e.sport === sp));
  pool.filter((e) => e.tier <= 2).forEach(add);
  return out;
}
