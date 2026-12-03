// Feed da DATA.BET lido pelo servidor: ao vivo a cada 5 s, pré-jogo a cada 60 s, para validar as
// apostas no momento em que são feitas — odd atual, seleção suspensa (lance perigoso, VAR, golo),
// jogo terminado. O navegador mostra as odds; quem aceita é o servidor. O token vive só aqui.
import { isEventFinished } from '../../lifecycle';
import { sportsbook } from './client';
import { QUERY_EVENT_LIST, QUERY_SPORT_EVENT } from './queries';
import { toBoardEvent, type DatabetBoardEvent } from './map';
import type { DatabetSportEvent, DatabetSportEventList } from './types';

export type DatabetFeed = 'live' | 'prematch';

const EVERY_MS: Record<DatabetFeed, number> = { live: 5_000, prematch: 60_000 };
/** O feed conta como fiável enquanto a última leitura boa tiver menos do que isto. */
const HEALTHY_MS: Record<DatabetFeed, number> = { live: 30_000, prematch: 300_000 };
const PAGE = 200;
const STATUSES: Record<DatabetFeed, string[]> = {
  live: ['LIVE', 'SUSPENDED'],
  prematch: ['NOT_STARTED', 'DELAYED'],
};

interface FeedState {
  store: Map<string, DatabetBoardEvent>;
  okAt: number;
  error: string | null;
  busy: boolean;
}

const g = globalThis as unknown as { __dbFeeds?: Record<DatabetFeed, FeedState>; __dbFeedTimers?: boolean };
const feeds = (g.__dbFeeds ??= {
  live: { store: new Map(), okAt: 0, error: null, busy: false },
  prematch: { store: new Map(), okAt: 0, error: null, busy: false },
});

/**
 * Feeds lidos pelo servidor. O pré-jogo pode ser grande; só com DATABET_SERVER_PREMATCH=on. As odds
 * de pré-jogo são sempre confirmadas ao apostar (checkLeg lê o evento diretamente).
 */
export const SERVER_FEEDS: DatabetFeed[] = process.env.DATABET_SERVER_PREMATCH === 'on' ? ['live', 'prematch'] : ['live'];

async function fetchPage(feed: DatabetFeed, offset: number): Promise<DatabetSportEventList | null> {
  const now = Date.now();
  const vars =
    feed === 'live'
      ? { matchStatuses: STATUSES.live, sportSlugs: null, dateFrom: null, dateTo: null, limit: PAGE, offset, order: 'RANK_LIVE_PAGE' }
      : { matchStatuses: STATUSES.prematch, sportSlugs: null, dateFrom: new Date(now).toISOString(), dateTo: new Date(now + 72 * 3600_000).toISOString(), limit: PAGE, offset, order: 'RANK_DEFAULT' };
  try {
    const data = await sportsbook<{ sportEventListByFilters: DatabetSportEventList }>(QUERY_EVENT_LIST, vars);
    return data.sportEventListByFilters ?? null;
  } catch {
    return null;
  }
}

/** Uma leitura completa do feed (todas as páginas). Só substitui o estado quando a leitura corre bem. */
export async function syncFeed(feed: DatabetFeed) {
  const s = feeds[feed];
  if (s.busy) return;
  s.busy = true;
  try {
    const store = new Map<string, DatabetBoardEvent>();
    let offset = 0;
    let total = Infinity;
    let ok = true;
    while (offset < total && offset < 2_000) {
      const page = await fetchPage(feed, offset);
      if (!page) {
        ok = false;
        break;
      }
      total = page.count ?? 0;
      for (const raw of page.sportEvents ?? []) {
        const ev = toBoardEvent(raw);
        if (ev) store.set(ev.id, ev);
      }
      if (!page.sportEvents?.length) break;
      offset += page.sportEvents.length;
    }
    // Só uma leitura completa conta como boa: uma falha não pode marcar o feed como saudável.
    if (ok) {
      s.store = store;
      s.okAt = Date.now();
    }
    s.error = ok ? null : 'leitura incompleta';
  } catch (e) {
    s.error = (e as Error).message;
  } finally {
    s.busy = false;
  }
}

export function startDatabetFeeds() {
  if (g.__dbFeedTimers) return;
  g.__dbFeedTimers = true;
  for (const feed of SERVER_FEEDS) {
    const tick = async () => {
      await syncFeed(feed).catch(() => undefined);
      setTimeout(tick, EVERY_MS[feed]).unref?.();
    };
    setTimeout(tick, feed === 'live' ? 2_000 : 4_000).unref?.();
  }
}

export const feedHealthy = (feed: DatabetFeed) => Date.now() - feeds[feed].okAt < HEALTHY_MS[feed];

export function feedStatus() {
  return Object.fromEntries(
    (['live', 'prematch'] as DatabetFeed[]).map((f) => [
      f,
      { enabled: SERVER_FEEDS.includes(f), events: feeds[f].store.size, okAt: feeds[f].okAt ? new Date(feeds[f].okAt).toISOString() : null, healthy: feedHealthy(f), error: feeds[f].error },
    ]),
  );
}

export type LegCheck =
  | { ok: true; price: number }
  | { ok: false; reason: 'suspended' | 'closed' | 'finished'; message: string }
  | { ok: 'unknown' }; // o servidor não sabe (feed parado, jogo fora): fica a confirmação normal

/** A seleção agora, no feed do servidor: odd atual, suspensa, mercado fechado, jogo acabado. */
function legFromEvent(ev: DatabetBoardEvent, marketId: string, variant: string, outcomeId: string): LegCheck {
  if (isEventFinished(ev.raw.state)) return { ok: false, reason: 'finished', message: 'jogo terminado' };
  const o = ev.markets?.[marketId]?.[variant]?.[outcomeId];
  if (!o) return { ok: false, reason: 'closed', message: 'mercado suspenso ou fechado' };
  const k = Number(o.k);
  if (o.b === 1 || !(k > 1)) return { ok: false, reason: 'suspended', message: 'odd suspensa' };
  return { ok: true, price: k };
}

/** Um evento com todos os mercados, lido agora ao DATA.BET (a lista só traz os principais). */
async function fetchEvent(id: string): Promise<DatabetBoardEvent | null> {
  try {
    const data = await sportsbook<{ sportEvent: DatabetSportEvent | null }>(QUERY_SPORT_EVENT, { id });
    return data.sportEvent ? toBoardEvent(data.sportEvent) : null;
  } catch {
    return null;
  }
}

/**
 * A seleção agora, no feed do servidor: usa a lista em cache quando aí estão o evento e o mercado
 * (rápido); caso contrário lê o evento ao DATA.BET (todos os mercados). Sem resposta, fica a
 * confirmação normal (ok: 'unknown').
 */
export async function checkLeg(eventId: string, marketId: string, variant: string, outcomeId: string, live: boolean): Promise<LegCheck> {
  const order: DatabetFeed[] = live ? ['live', 'prematch'] : ['prematch', 'live'];
  for (const feed of order) {
    if (!feedHealthy(feed)) continue;
    const ev = feeds[feed].store.get(eventId);
    if (!ev) continue;
    if (ev.markets?.[marketId]?.[variant]?.[outcomeId]) return legFromEvent(ev, marketId, variant, outcomeId);
  }
  const fresh = await fetchEvent(eventId);
  if (fresh) return legFromEvent(fresh, marketId, variant, outcomeId);
  return { ok: 'unknown' };
}
