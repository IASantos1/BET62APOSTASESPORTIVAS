// Diagnóstico dos widgets DATA.BET (minicampo, transmissão, estatísticas) para o admin.
// Corre cada passo no servidor e devolve a resposta crua (ou o erro), para se ver o que o fornecedor
// aceita para cada jogo: token do evento, widgets disponíveis, transmissão, ligações Genius e o
// esquema GraphQL (introspeção) dos dois serviços, filtrado pelo que interessa aos widgets.
import { databetConfig, brandedUrl } from './config';
import { sportsbook, widgets } from './client';
import { QUERY_EVENT_INFO, QUERY_EVENT_LIST, QUERY_GENIUS_WIDGET, QUERY_STREAM_INFO, QUERY_WIDGET_TOKEN } from './queries';
import type { DatabetSportEvent, DatabetSportEventList } from './types';

export interface Step {
  name: string;
  ok: boolean;
  ms: number;
  data?: unknown;
  error?: string;
}

async function step(name: string, fn: () => Promise<unknown>): Promise<Step> {
  const t = Date.now();
  try {
    return { name, ok: true, ms: Date.now() - t, data: await fn() };
  } catch (e) {
    return { name, ok: false, ms: Date.now() - t, error: (e as Error).message || String(e) };
  }
}

/** Jogos ao vivo (e os widgets que o sportsbook diz ter) para escolher no admin. */
export async function liveForWidgets() {
  const d = await sportsbook<{ sportEventListByFilters: DatabetSportEventList }>(QUERY_EVENT_LIST, {
    matchStatuses: ['LIVE'], sportSlugs: null, dateFrom: null, dateTo: null, limit: 60, offset: 0, order: 'RANK_LIVE_PAGE',
  });
  return (d.sportEventListByFilters?.sportEvents ?? []).map((e: DatabetSportEvent) => {
    const r = e as unknown as Record<string, unknown> & { fixture?: { title?: string; sportId?: string; competitors?: { name?: string }[] }; availableWidgets?: string[] | null };
    const comp = r.fixture?.competitors?.map((c) => c.name).filter(Boolean).join(' – ');
    return { id: e.id, title: r.fixture?.title || comp || e.id, sport: r.fixture?.sportId ?? null, availableWidgets: r.availableWidgets ?? [] };
  });
}

/** Decodifica o payload de um JWT (sem validar) — só para mostrar as permissões do token. */
function jwtClaims(token: string): unknown {
  const part = token.split('.')[1];
  if (!part) return null;
  try {
    return JSON.parse(Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
  } catch {
    return null;
  }
}

const TYPE_REF = 'kind name ofType { kind name ofType { kind name ofType { kind name } } }';
const INTROSPECT = `query Discover {
  __schema {
    queryType { fields { name description args { name type { ${TYPE_REF} } } type { ${TYPE_REF} } } }
    types { name kind enumValues { name } }
  }
}`;
const RELEVANT = /widget|stream|genius|stat|track|pitch|scoreboard|video|media|match|timeline|lineup|h2h|head/i;

function typeName(t: { kind?: string; name?: string | null; ofType?: unknown } | null | undefined): string {
  if (!t) return '?';
  if (t.kind === 'NON_NULL') return `${typeName(t.ofType as never)}!`;
  if (t.kind === 'LIST') return `[${typeName(t.ofType as never)}]`;
  return t.name ?? '?';
}

/** Lista as queries do serviço e os enums que interessam aos widgets (se a introspeção estiver aberta). */
async function introspect(run: () => Promise<unknown>) {
  const d = (await run()) as {
    __schema: {
      queryType: { fields: { name: string; description?: string; args: { name: string; type: never }[]; type: never }[] };
      types: { name: string; kind: string; enumValues: { name: string }[] | null }[];
    };
  };
  const fields = d.__schema.queryType.fields.map((f) => `${f.name}(${f.args.map((a) => `${a.name}: ${typeName(a.type)}`).join(', ')}): ${typeName(f.type)}`);
  const enums = Object.fromEntries(
    d.__schema.types.filter((t) => t.kind === 'ENUM' && !t.name.startsWith('__') && RELEVANT.test(t.name)).map((t) => [t.name, (t.enumValues ?? []).map((v) => v.name)]),
  );
  return { relevantQueries: fields.filter((f) => RELEVANT.test(f.split('(')[0])), enums, allQueries: fields.length };
}

// Valores a experimentar no getGeniusWidget. Os do esquema (se a introspeção responder) entram também.
const GENIUS_WIDGETS = ['PITCH_TRACKER', 'TEAM_STATS', 'MATCH_STATS', 'STATISTICS', 'H2H', 'LINEUPS', 'TIMELINE'];

/** Todos os passos para um jogo. */
export async function discoverWidgets(id: string) {
  const c = databetConfig();
  const steps: Step[] = [];
  let token: string | null = null;
  steps.push(
    await step('sportsbook · widgetToken(sportEventId)', async () => {
      const d = await sportsbook<{ widgetToken: string | null }>(QUERY_WIDGET_TOKEN, { id });
      token = d.widgetToken;
      return token ? { token: `${token.slice(0, 16)}… (${token.length} caracteres)`, claims: jwtClaims(token) } : null;
    }),
  );

  steps.push(
    await step('sportsbook · sportEvent.availableWidgets', async () => {
      const d = await sportsbook<{ sportEvent: { id: string; availableWidgets?: unknown } | null }>(`query($id:String!){ sportEvent(id:$id){ id availableWidgets } }`, { id });
      return d.sportEvent;
    }),
  );

  const schema = await step('widgets · esquema GraphQL (introspeção)', () => introspect(() => widgets(INTROSPECT, {}, token ?? '', 15_000)));
  steps.push(schema);
  steps.push(await step('sportsbook · esquema GraphQL (introspeção)', () => introspect(() => sportsbook(INTROSPECT, {}, 15_000))));

  if (token) {
    steps.push(await step('widgets · GetEventInfo', () => widgets(QUERY_EVENT_INFO, {}, token)));
    steps.push(await step('widgets · GetEventInfo (com features)', () => widgets(`query { GetEventInfo { id sport widgets { type features { type value } } featureFlags { name value } } }`, {}, token)));
    steps.push(await step('widgets · getStreamInfo (pt)', () => widgets(QUERY_STREAM_INFO, { id, locale: 'pt' }, token)));
    steps.push(await step('widgets · getStreamInfo (en)', () => widgets(QUERY_STREAM_INFO, { id, locale: 'en' }, token)));
    const enums = schema.ok ? (schema.data as { enums: Record<string, string[]> }).enums : {};
    const kinds = Array.from(new Set([...(enums.GeniusWidgetType ?? []), ...GENIUS_WIDGETS]));
    const layouts = enums.GeniusLayoutType?.length ? enums.GeniusLayoutType : ['FULL_SCREEN'];
    for (const widget of kinds) {
      steps.push(await step(`widgets · getGeniusWidget(${widget}, ${layouts[0]}, DARK)`, () => widgets(QUERY_GENIUS_WIDGET, { id, theme: 'DARK', layout: layouts[0], widget }, token)));
    }
    for (const layout of layouts.slice(1)) {
      steps.push(await step(`widgets · getGeniusWidget(PITCH_TRACKER, ${layout}, DARK)`, () => widgets(QUERY_GENIUS_WIDGET, { id, theme: 'DARK', layout, widget: 'PITCH_TRACKER' }, token)));
    }
  }

  return {
    id,
    demo: c.demo,
    label: c.label,
    endpoints: { sportsbook: brandedUrl(c).replace(/label=[^&]*/, 'label=…'), widgets: c.widgetsUrl, bootstrap: 'https://widgets-static.databet.cloud/bootstrap.js' },
    hasToken: Boolean(token),
    steps,
  };
}

export interface ScanRow {
  id: string;
  title: string;
  sport: string | null;
  availableWidgets: string[];
  token: boolean;
  /** Tipos de widget que o GetEventInfo devolve para o jogo. */
  widgets: string[] | null;
  streams: number | null;
  blocked: boolean | null;
  paywall: boolean | null;
  /** getGeniusWidget(PITCH_TRACKER) devolveu ligação. */
  pitch: boolean | null;
  error?: string;
}

const short = (e: unknown) => ((e as Error)?.message || String(e)).slice(0, 160);

/** Um jogo: token, widgets disponíveis, transmissão e minicampo (sem a resposta crua). */
async function scanOne(ev: { id: string; title: string; sport: string | null; availableWidgets: string[] }): Promise<ScanRow> {
  const row: ScanRow = { ...ev, token: false, widgets: null, streams: null, blocked: null, paywall: null, pitch: null };
  const token = await sportsbook<{ widgetToken: string | null }>(QUERY_WIDGET_TOKEN, { id: ev.id }).then((d) => d.widgetToken).catch((e) => {
    row.error = short(e);
    return null;
  });
  if (!token) return row;
  row.token = true;
  const errs: string[] = [];
  // Um pedido de cada vez: em paralelo o serviço de widgets respondia HTTP 500 a todos.
  for (const run of [
    () => widgets<{ GetEventInfo: { widgets?: { type: string }[] | null } }>(QUERY_EVENT_INFO, {}, token)
      .then((d) => { row.widgets = (d.GetEventInfo?.widgets ?? []).map((w) => w.type); })
      .catch((e) => { errs.push(`info: ${short(e)}`); }),
    () => widgets<{ getStreamInfo: { blocked?: boolean; paywallStepRequired?: boolean; streams?: unknown[] | null } | null }>(QUERY_STREAM_INFO, { id: ev.id, locale: 'pt' }, token)
      .then((d) => {
        row.streams = d.getStreamInfo?.streams?.length ?? 0;
        row.blocked = d.getStreamInfo?.blocked ?? null;
        row.paywall = d.getStreamInfo?.paywallStepRequired ?? null;
      })
      .catch((e) => { errs.push(`stream: ${short(e)}`); }),
    () => widgets<{ getGeniusWidget: { link?: string | null } | null }>(QUERY_GENIUS_WIDGET, { id: ev.id, theme: 'DARK', layout: 'FULL_SCREEN', widget: 'PITCH_TRACKER' }, token)
      .then((d) => { row.pitch = Boolean(d.getGeniusWidget?.link); })
      .catch((e) => { errs.push(`genius: ${short(e)}`); }),
  ]) {
    await run();
  }
  if (errs.length) row.error = errs.join(' · ');
  return row;
}

/** Todos os jogos ao vivo, 2 de cada vez: quais têm transmissão e minicampo. */
export async function scanLiveWidgets(): Promise<{ total: number; withStream: number; withPitch: number; rows: ScanRow[] }> {
  const events = await liveForWidgets();
  const rows: ScanRow[] = new Array(events.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(2, events.length) }, async () => {
      while (next < events.length) {
        const i = next++;
        rows[i] = await scanOne(events[i]);
      }
    }),
  );
  rows.sort((a, b) => Number(Boolean(b.streams)) - Number(Boolean(a.streams)) || Number(Boolean(b.pitch)) - Number(Boolean(a.pitch)));
  return { total: rows.length, withStream: rows.filter((r) => (r.streams ?? 0) > 0).length, withPitch: rows.filter((r) => r.pitch).length, rows };
}
