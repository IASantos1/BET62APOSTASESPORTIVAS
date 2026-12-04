// Leitura de dados do DATA.BET para as rotas /api/databet: jogos (cartões), um jogo com todos os
// mercados, árvore de desportos/ligas (categorizer) e widgets (minicampo, estatísticas, transmissão).
// Tudo passa pelo servidor — o token nunca chega ao navegador.
import { sportsbook, widgetEventId, widgetsSafe } from './client';
import { hasCredentials } from './config';
import { toBoardEvent, type DatabetBoardEvent } from './map';
import { QUERY_CATEGORIZER, QUERY_EVENT_INFO, QUERY_EVENT_LIST, QUERY_GENIUS_WIDGET, QUERY_SPORT_EVENT, QUERY_STREAM_INFO, QUERY_WIDGET_TOKEN } from './queries';
import type { DatabetCategorizerItem, DatabetEventInfo, DatabetSportEvent, DatabetSportEventList, DatabetStreamInfo } from './types';
import type { SportKey } from '../../sports/catalog';

const PAGE = 200;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const iso = (ms: number) => new Date(ms).toISOString();

export const databetEnabled = () => hasCredentials();

export interface DatabetListQuery {
  /** true só ao vivo · false só próximos · null ambos. */
  live?: boolean | null;
  /** Desporto no nosso modelo (futebol, tenis…); filtrado após a conversão. */
  sport?: SportKey | null;
  /** Horas de pré-jogo a mostrar (1–720). */
  hours?: number;
  limit?: number;
}

async function fetchList(matchStatuses: string[], dateFrom: string | null, dateTo: string | null, limit: number): Promise<DatabetSportEvent[]> {
  const out: DatabetSportEvent[] = [];
  let offset = 0;
  while (out.length < limit && offset < 2_000) {
    const page = await sportsbook<{ sportEventListByFilters: DatabetSportEventList }>(QUERY_EVENT_LIST, {
      matchStatuses,
      sportSlugs: null,
      dateFrom,
      dateTo,
      limit: Math.min(PAGE, limit - out.length),
      offset,
      order: dateFrom === null ? 'RANK_LIVE_PAGE' : 'RANK_DEFAULT',
    })
      .then((d) => d.sportEventListByFilters)
      .catch(() => null);
    if (!page?.sportEvents?.length) break;
    out.push(...page.sportEvents);
    offset += page.sportEvents.length;
  }
  return out;
}

/** Jogos para o site (ao vivo e/ou próximos), já no modelo BoardEvent. */
export async function listEvents({ live = null, sport = null, hours = 72, limit = 500 }: DatabetListQuery = {}): Promise<DatabetBoardEvent[]> {
  const now = Date.now();
  const max = clamp(Math.floor(limit) || 500, 1, 2_000);
  const h = clamp(Math.floor(hours) || 72, 1, 720);
  const pages: Promise<DatabetSportEvent[]>[] = [];
  if (live !== false) pages.push(fetchList(['LIVE', 'SUSPENDED'], null, null, max));
  if (live !== true) pages.push(fetchList(['NOT_STARTED', 'DELAYED'], iso(now), iso(now + h * 3_600_000), max));
  const raw = (await Promise.all(pages)).flat();
  const seen = new Set<string>();
  const out: DatabetBoardEvent[] = [];
  for (const ev of raw) {
    if (seen.has(ev.id)) continue;
    seen.add(ev.id);
    const board = toBoardEvent(ev);
    if (board && (!sport || board.sport === sport)) out.push(board);
    if (out.length >= max) break;
  }
  return out;
}

/** Um jogo com todos os mercados (página do jogo). */
export async function eventDetail(id: string): Promise<DatabetBoardEvent | null> {
  const data = await sportsbook<{ sportEvent: DatabetSportEvent | null }>(QUERY_SPORT_EVENT, { id }).catch(() => null);
  return data?.sportEvent ? toBoardEvent(data.sportEvent) : null;
}

/** Token JWT para autenticar os widgets do evento (minicampo, estatísticas, transmissão). */
export async function widgetToken(id: string): Promise<string | null> {
  const data = await sportsbook<{ widgetToken: string | null }>(QUERY_WIDGET_TOKEN, { id }).catch(() => null);
  return data?.widgetToken ?? null;
}

/** Widgets disponíveis para o evento (degradação graciosa: null se bloqueado). */
export async function eventWidgets(id: string): Promise<DatabetEventInfo | null> {
  const token = await widgetToken(id);
  if (!token) return null;
  const data = await widgetsSafe<{ GetEventInfo: DatabetEventInfo }>(QUERY_EVENT_INFO, {}, token);
  return data?.GetEventInfo ?? null;
}

/** Transmissão ao vivo do evento (null quando indisponível/bloqueada). */
export async function streamInfo(id: string): Promise<DatabetStreamInfo | null> {
  const token = await widgetToken(id);
  if (!token) return null;
  const data = await widgetsSafe<{ getStreamInfo: DatabetStreamInfo }>(QUERY_STREAM_INFO, { id: widgetEventId(id), locale: 'pt' }, token);
  return data?.getStreamInfo ?? null;
}

export const GENIUS_WIDGETS = ['PITCH_TRACKER', 'TEAM_STATS', 'LINEUPS', 'PLAY_BY_PLAY'] as const;
export type GeniusKind = (typeof GENIUS_WIDGETS)[number];

/**
 * Ligação Genius (betgenius) do evento: minicampo (PITCH_TRACKER), estatísticas (TEAM_STATS),
 * alinhamentos (LINEUPS) ou lance a lance (PLAY_BY_PLAY). A página mostra-a num iframe.
 * O ID vai sem o prefixo do sportsbook; com o prefixo o serviço responde "access denied".
 */
export async function geniusWidget(id: string, widget: GeniusKind = 'PITCH_TRACKER', theme = 'DARK'): Promise<string | null> {
  const token = await widgetToken(id);
  if (!token) return null;
  const data = await widgetsSafe<{ getGeniusWidget: { link: string } }>(QUERY_GENIUS_WIDGET, { id: widgetEventId(id), theme, layout: 'STANDALONE', widget }, token);
  return data?.getGeniusWidget?.link || null;
}

/** Árvore de desportos/torneios com contagens (Desporto, Ao Vivo). */
export async function categorizer({ live = null, withChildren = false }: { live?: boolean | null; withChildren?: boolean } = {}): Promise<DatabetCategorizerItem[]> {
  const matchStatuses = live === true ? ['LIVE'] : live === false ? ['NOT_STARTED'] : null;
  const data = await sportsbook<{ categorizer: DatabetCategorizerItem[] }>(QUERY_CATEGORIZER, {
    matchStatuses,
    sportSlugs: null,
    categoryTree: ['TREE_TYPE_SPORT'],
    expand: { countLiveEventsBySport: true, countPreMatchEventsBySport: true, countMatchEventsBySport: true, countOutrightEventsBySport: true },
    withChildren,
  }).catch(() => null);
  return data?.categorizer ?? [];
}
