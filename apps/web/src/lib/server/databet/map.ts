// Converte um evento da DATA.BET no modelo que o site já usa (o mesmo de BoardEvent) e produz um
// `raw` compatível com o núcleo do feed (estado numérico, placar, descritor) para o ciclo de vida,
// o placar e o minicampo continuarem a funcionar sem alterações no resto do código.
import { SPORT_BY_KEY, classifyLeague, sportKeyOf, type SportKey } from '../../sports/catalog';
import { logoUrl } from './config';
import { mapMarkets, type DatabetMarkets } from './markets';
import type { DatabetEventStatus, DatabetSportEvent } from './types';

/** Estado numérico no formato do núcleo antigo (0 não começou · 1 ao vivo · 2 suspenso · 3 terminado…). */
const STATE_CODE: Record<DatabetEventStatus, number> = {
  NOT_STARTED: 0,
  LIVE: 1,
  SUSPENDED: 2,
  ENDED: 3,
  CLOSED: 4,
  CANCELLED: 5,
  DELAYED: 6,
  ABANDONED: 9,
  UNKNOWN: 0,
};

export interface DatabetRawScore {
  home_score?: string | number;
  away_score?: string | number;
  [key: string]: unknown;
}

/** `raw` compatível com BetbyEvent (o navegador usa-o para o placar, o minicampo e as odds suspensas). */
export interface DatabetRaw {
  id: string;
  desc?: { scheduled?: number; type?: string; sport?: string; category?: string; tournament?: string; competitors?: { id: string; name: string }[] };
  state?: { status?: number; clock?: { match_time?: string; stopped?: boolean; timestamp?: number } };
  score?: DatabetRawScore;
  marketsAt?: number;
  scoreChangedAt?: number;
}

export interface DatabetBoardEvent {
  id: string;
  status: 'live' | 'scheduled';
  sport: SportKey;
  sportName: string;
  competition: string;
  country: string;
  league: string;
  tier: number;
  home: string;
  away: string;
  homePhoto?: string;
  awayPhoto?: string;
  tournamentPhoto?: string;
  startTime: number | null;
  clock?: string;
  clockStopped?: boolean;
  clockAt?: number;
  score?: { home: string; away: string };
  gameScore?: { home: string; away: string };
  statistics?: Record<string, { home: number; away: number }>;
  periods?: { number: number; home_score: number; away_score: number }[];
  markets: DatabetMarkets;
  sportId?: string;
  source?: 'databet';
  raw: DatabetRaw;
  marketNames?: Record<string, string>;
  outcomeNames?: Record<string, string>;
  marketCount?: number;
  leagueKnown?: boolean;
}

/** "Argentina. Copa Argentina" → ['Argentina', 'Copa Argentina']. */
function splitCompetition(name: string): [string, string] {
  const i = name.indexOf('. ');
  return i > 0 ? [name.slice(0, i), name.slice(i + 2)] : ['', name];
}

/** "2:1" → { home: '2', away: '1' } (o placar da DATA.BET é uma string). */
function parseScore(score?: string | null): { home: string; away: string } | undefined {
  if (!score) return undefined;
  const m = /^\s*(-?\d+)\s*:\s*(-?\d+)\s*$/.exec(score);
  return m ? { home: m[1], away: m[2] } : undefined;
}

/** Um evento da DATA.BET → BoardEvent do site (null se o desporto/liga não são mostrados). */
export function toBoardEvent(ev: DatabetSportEvent): DatabetBoardEvent | null {
  const f = ev.fixture;
  const sport = sportKeyOf(f.sport);
  if (!sport) return null;
  const home = f.competitors.find((c) => c.homeAway === 'HOME') ?? f.competitors[0];
  const away = f.competitors.find((c) => c.homeAway === 'AWAY') ?? f.competitors.find((c) => c !== home);
  if (!home || !away) return null;
  const live = f.status === 'LIVE' || f.status === 'SUSPENDED';
  const [category, tournament] = splitCompetition(f.tournament?.name ?? '');
  const league = classifyLeague(sport, category, tournament, live && sport === 'futebol');
  if (!league) return null;
  const mapped = mapMarkets(ev.markets ?? [], Boolean(ev.betStop || ev.disabled));
  const score = parseScore(f.score);
  const startTime = Date.parse(f.startTime) || null;
  const marketsAt = ev.updatedAt ? Date.parse(ev.updatedAt) || undefined : undefined;
  const raw: DatabetRaw = {
    id: ev.id,
    desc: {
      scheduled: startTime ? Math.floor(startTime / 1000) : undefined,
      sport: f.sport.id,
      category,
      tournament,
      competitors: f.competitors.map((c) => ({ id: c.id, name: c.name })),
    },
    state: { status: STATE_CODE[f.status] ?? 0 },
    score: score ? { home_score: score.home, away_score: score.away } : undefined,
    marketsAt,
    scoreChangedAt: marketsAt,
  };
  return {
    id: ev.id,
    status: live ? 'live' : 'scheduled',
    sport,
    sportName: SPORT_BY_KEY[sport].name,
    competition: league.fullName,
    country: league.country,
    league: league.label,
    tier: league.tier,
    home: home.name,
    away: away.name,
    homePhoto: logoUrl(home.logoPath),
    awayPhoto: logoUrl(away.logoPath),
    tournamentPhoto: logoUrl(f.tournament?.logoPath),
    startTime,
    score: live ? score : undefined,
    markets: mapped.markets,
    sportId: f.sport.id,
    raw,
    source: 'databet',
    marketNames: mapped.marketNames,
    outcomeNames: mapped.outcomeNames,
    marketCount: ev.marketsCount ?? mapped.marketCount,
    leagueKnown: true,
  };
}
