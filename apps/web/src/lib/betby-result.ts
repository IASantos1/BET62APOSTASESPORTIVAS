// Estado e resultado de um jogo da BETBY (códigos Betradar), igual no navegador do admin e no servidor.
import type { BetbyEvent } from './betby-core';

export interface BetbyResult {
  eventId: string;
  status: 'live' | 'finished' | 'cancelled';
  matchStatus: number | null;
  home: number | null;
  away: number | null;
  periods: { number: number; home: number; away: number }[];
  clock: string | null;
}

export function resultOf(raw: BetbyEvent): BetbyResult {
  const ms = raw.state?.match_status ?? null;
  const st = raw.state?.status ?? null;
  const cancelled = ms === 70 || (ms !== null && ms >= 90 && ms < 100) || st === 5 || st === 9;
  const finished = !cancelled && ((ms !== null && ms >= 100) || st === 3 || st === 4);
  const num = (v: unknown) => (v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  return {
    eventId: raw.id,
    status: cancelled ? 'cancelled' : finished ? 'finished' : 'live',
    matchStatus: ms,
    home: num(raw.score?.home_score),
    away: num(raw.score?.away_score),
    periods: (raw.score?.period_scores ?? []).map((p) => ({ number: p.number, home: Number(p.home_score), away: Number(p.away_score) })),
    clock: raw.state?.clock?.match_time ?? null,
  };
}

/** Tolerância: a odd do bilhete pode estar até 2% acima da atual (a odd mexeu entre o clique e a leitura). */
export const ODDS_TOLERANCE = 1.02;
