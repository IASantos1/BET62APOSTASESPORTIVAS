import { isEventFinished } from '../lifecycle';
import { applyDeltas, applyDictionaries, emptyDictionaries, oddsStale, rebuildFromSnapshots, versionsOf, type BetbyEvent, type BetbyFeed, type BetbyOutcome } from '../betby-core';

// O feed da BETBY também no servidor (o Railway é aceite pela BETBY): ao vivo a cada 1 s, pré-jogo
// a cada 60 s, para validar as apostas no momento em que são feitas — odd atual, seleção suspensa
// (lances perigosos, VAR…), golo entretanto. O navegador mostra as odds; quem aceita é o servidor.

const base = () => (process.env.NEXT_PUBLIC_BETBY_BASE_URL || 'https://demoapi.betby.com').replace(/\/$/, '');
const brand = () => process.env.NEXT_PUBLIC_BETBY_BRAND_ID || '1653815133341880320';
const locale = () => process.env.NEXT_PUBLIC_BETBY_LOCALE || 'en-GB';

const EVERY_MS: Record<BetbyFeed, number> = { live: 1_000, prematch: 60_000 };
/** O feed conta como fiável enquanto a última leitura boa tiver menos do que isto. */
const HEALTHY_MS: Record<BetbyFeed, number> = { live: 20_000, prematch: 240_000 };

interface FeedState {
  store: Map<string, BetbyEvent>;
  applied: Set<string>;
  okAt: number;
  fullAt: number;
  error: string | null;
  busy: boolean;
}

const g = globalThis as unknown as { __bbFeeds?: Record<BetbyFeed, FeedState>; __bbFeedTimers?: boolean };
const feeds = (g.__bbFeeds ??= {
  live: { store: new Map(), applied: new Set(), okAt: 0, fullAt: 0, error: null, busy: false },
  prematch: { store: new Map(), applied: new Set(), okAt: 0, fullAt: 0, error: null, busy: false },
});

const gg = globalThis as unknown as { __bbGone?: Map<string, { event: BetbyEvent; at: number }> };
const gone = (gg.__bbGone ??= new Map());

/** O jogo no feed do servidor (ao vivo, depois pré-jogo) ou, se saiu do ao vivo há pouco, o último estado visto. */
export function feedEvent(id: string): { event: BetbyEvent; where: 'live' | 'prematch' | 'gone'; at: number } | null {
  for (const feed of ['live', 'prematch'] as BetbyFeed[]) {
    const ev = feeds[feed].store.get(id);
    if (ev && feedHealthy(feed)) return { event: ev, where: feed, at: feeds[feed].okAt };
  }
  const g2 = gone.get(id);
  return g2 ? { event: g2.event, where: 'gone', at: g2.at } : null;
}

/**
 * Pré-jogo leve: lê as páginas do feed uma a uma e guarda só os jogos pedidos (sem montar o quadro
 * inteiro de ~15 MB). Serve para confirmar as odds de bilhetes de pré-jogo sem o painel aberto.
 */
export async function prematchEvents(ids: Set<string>): Promise<Map<string, BetbyEvent>> {
  const out = new Map<string, BetbyEvent>();
  if (!ids.size) return out;
  const url = (v: string | number) => `${base()}/api/v4/prematch/brand/${brand()}/${locale()}/${v}`;
  const index = await getJson(url(0));
  const take = (payload: Record<string, unknown>) => {
    const events = payload?.events as Record<string, Record<string, unknown> | null> | undefined;
    if (!events || typeof events !== 'object') return;
    for (const id of ids) {
      const raw = events[id];
      if (!raw) continue;
      const markets: BetbyEvent['markets'] = {};
      for (const [m, variants] of Object.entries((raw.markets ?? {}) as Record<string, Record<string, Record<string, unknown> | null> | null>)) {
        if (!variants) continue;
        const clean: Record<string, Record<string, BetbyOutcome>> = {};
        for (const [v, o] of Object.entries(variants)) if (o) clean[v] = o as Record<string, BetbyOutcome>;
        if (Object.keys(clean).length) markets[m] = clean;
      }
      out.set(id, { id, state: raw.state as BetbyEvent['state'], score: raw.score as BetbyEvent['score'], markets });
    }
  };
  take(index);
  for (const v of versionsOf(index)) {
    if (out.size === ids.size) break;
    const page = await getJson(url(v)).catch(() => null);
    if (page) take(page);
    await new Promise((r) => setImmediate(r));
  }
  return out;
}

async function getJson(url: string) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 10_000);
  try {
    const r = await fetch(url, { headers: { accept: 'application/json' }, cache: 'no-store', signal: ctl.signal });
    const text = await r.text();
    if (!r.ok) throw new Error(`HTTP ${r.status} ${text.slice(0, 80)}`);
    return JSON.parse(text) as Record<string, unknown>;
  } finally {
    clearTimeout(t);
  }
}

/** Uma leitura (o índice e as versões novas; todas a cada 60 s), como no navegador. */
export async function syncFeed(feed: BetbyFeed) {
  const s = feeds[feed];
  if (s.busy) return;
  s.busy = true;
  try {
    const url = (v: string | number) => `${base()}/api/v4/${feed}/brand/${brand()}/${locale()}/${v}`;
    const dict = emptyDictionaries();
    const index = await getJson(url(0));
    applyDictionaries(dict, index);
    applyDeltas(s.store, index);
    const versions = versionsOf(index);
    // Fotografias (ver rebuildFromSnapshots): versões novas → o quadro é refeito com elas todas.
    const same = versions.length === s.applied.size && versions.every((v) => s.applied.has(v));
    let ok = true;
    if (!same) {
      const pages: (Record<string, unknown> | null)[] = new Array(versions.length).fill(null);
      let i = 0;
      await Promise.all(
        Array.from({ length: Math.min(6, versions.length) }, async () => {
          while (i < versions.length) {
            const k = i++;
            pages[k] = await getJson(url(versions[k])).catch(() => null);
          }
        }),
      );
      ok = pages.every(Boolean);
      if (ok) {
        // Cede o processador entre versões (o pré-jogo tem milhares de jogos): o resto do servidor
        // continua a responder enquanto o quadro é refeito.
        await new Promise((r) => setImmediate(r));
        const next = rebuildFromSnapshots(s.store, pages as Record<string, unknown>[], undefined, Date.now(), feed === 'live');
        // Jogos que saem do feed ao vivo ficam guardados 6 h com o último estado: a liquidação usa-os
        // quando a BETBY tira o jogo do feed no mesmo instante em que o dá por terminado.
        if (feed === 'live') {
          const now = Date.now();
          for (const [id, ev] of s.store) if (!next.has(id)) gone.set(id, { event: ev, at: now });
          for (const [id, x] of gone) if (now - x.at > 6 * 3600_000 || next.has(id)) gone.delete(id);
        }
        s.store = next;
        await new Promise((r) => setImmediate(r));
        s.applied = new Set(versions);
      }
    }
    s.okAt = Date.now();
    s.error = ok ? null : 'algumas versões falharam';
  } catch (e) {
    s.error = (e as Error).message;
  } finally {
    s.busy = false;
  }
}

/** Feeds lidos pelo servidor. O pré-jogo (milhares de jogos, ~15 MB) pesa demasiado para o servidor
 * (bloqueios de meio segundo e centenas de MB): só com BETBY_SERVER_PREMATCH=on. As odds de pré-jogo
 * são confirmadas pela liquidação automática (a BETBY aceita a aposta espelho). */
export const SERVER_FEEDS: BetbyFeed[] = process.env.BETBY_SERVER_PREMATCH === 'on' ? ['live', 'prematch'] : ['live'];

export function startBetbyFeeds() {
  if (g.__bbFeedTimers) return;
  g.__bbFeedTimers = true;
  for (const feed of SERVER_FEEDS) {
    const tick = async () => {
      await syncFeed(feed).catch(() => undefined);
      setTimeout(tick, EVERY_MS[feed]).unref?.();
    };
    setTimeout(tick, feed === 'live' ? 2_000 : 5_000).unref?.();
  }
}

export const feedHealthy = (feed: BetbyFeed) => Date.now() - feeds[feed].okAt < HEALTHY_MS[feed];
export function feedStatus() {
  return Object.fromEntries((['live', 'prematch'] as BetbyFeed[]).map((f) => [f, { enabled: SERVER_FEEDS.includes(f), events: feeds[f].store.size, okAt: feeds[f].okAt ? new Date(feeds[f].okAt).toISOString() : null, healthy: feedHealthy(f), error: feeds[f].error }]));
}

export type LegCheck =
  | { ok: true; price: number }
  | { ok: false; reason: 'suspended' | 'closed' | 'finished'; message: string }
  | { ok: null }; // o servidor não sabe (feed parado / jogo fora do feed): fica a confirmação normal

/** A seleção agora, no feed do servidor: odd atual, suspensa, mercado fechado, jogo acabado. */
export function checkLeg(eventId: string, marketId: string, variant: string, outcomeId: string, live: boolean): LegCheck {
  const order: BetbyFeed[] = live ? ['live', 'prematch'] : ['prematch', 'live'];
  for (const feed of order) {
    if (!feedHealthy(feed)) continue;
    const ev = feeds[feed].store.get(eventId);
    if (!ev) continue;
    if (isEventFinished(ev.state)) return { ok: false, reason: 'finished', message: 'jogo terminado' };
    if (feed === 'live' && oddsStale(ev)) return { ok: false, reason: 'suspended', message: 'odds suspensas (golo)' };
    const o = ev.markets[marketId]?.[variant]?.[outcomeId];
    if (!o) return { ok: false, reason: 'closed', message: 'mercado suspenso ou fechado' };
    const k = Number(o.k);
    if (o.b === 1 || !(k > 1)) return { ok: false, reason: 'suspended', message: 'odd suspensa' };
    return { ok: true, price: k };
  }
  return { ok: null };
}
