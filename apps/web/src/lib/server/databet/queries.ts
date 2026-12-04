// Queries GraphQL do DATA.BET (sportsbook e widgets). Só os campos que o site usa.

/** Campos comuns de um evento (fixture + competidores + torneio + desporto). */
const EVENT_FIELDS = `
  id slug marketsCount updatedAt disabled betStop version availableWidgets
  fixture {
    status matchType title startTime liveCoverage score sportId
    sport { id slug name type }
    tournament { id name slug logoPath countryCode }
    competitors { id name type homeAway slug logoPath }
  }
`;

/** Campos de um mercado (com especificadores e seleções). */
const MARKET_FIELDS = `
  id name shortName typeId status isMainLine priority
  specifiers { name value }
  odds { id name shortName value isActive status probability }
`;

/**
 * Lista de eventos por filtros. `markets(limit: N)` traz só os primeiros N mercados (os principais,
 * pela prioridade) para os cartões do quadro; a página do jogo pede todos com SPORT_EVENT.
 */
export const QUERY_EVENT_LIST = `
query EventList($matchStatuses:[SportEventStatus!], $sportSlugs:[String!], $dateFrom:String, $dateTo:String, $limit:Int!, $offset:Int!, $order:SportEventOrder) {
  sportEventListByFilters(matchStatuses:$matchStatuses, sportSlugs:$sportSlugs, dateFrom:$dateFrom, dateTo:$dateTo, limit:$limit, offset:$offset, order:$order) {
    count
    sportEvents {
      ${EVENT_FIELDS}
      markets(limit: 16) { ${MARKET_FIELDS} }
    }
  }
}`;

/** Um evento com todos os mercados (página do jogo) e o token dos widgets. */
export const QUERY_SPORT_EVENT = `
query SportEvent($id:String!) {
  sportEvent(eventId:$id) {
    ${EVENT_FIELDS}
    markets { ${MARKET_FIELDS} }
  }
}`;

/** Token JWT para autenticar os widgets (minicampo Genius, estatísticas, transmissão) do evento. */
export const QUERY_WIDGET_TOKEN = `
query WidgetToken($id:String!) { widgetToken(sportEventId:$id) }`;

/** Campos comuns de um item do categorizer (desporto/torneio/país) com contagens. */
const CATEGORIZER_ITEM = `
  field value name count weight
  meta(include:["logoPath","country_code","slug","live_events_count","prematch_events_count"]) { name value }
  reference {
    __typename
    ... on Sport { id slug name }
    ... on Tournament { id slug name logo:logoPath }
  }
`;

/** Árvore de desportos/ligas com contagens (ao vivo e pré-jogo). */
export const QUERY_CATEGORIZER = `
query Categorizer($matchStatuses:[SportEventStatus!], $sportSlugs:[String!], $categoryTree:[CategoryTreeType!], $expand:CategorizerExpand, $withChildren:Boolean!) {
  categorizer(matchStatuses:$matchStatuses, sportSlugs:$sportSlugs, categoryTree:$categoryTree, expand:$expand) {
    ${CATEGORIZER_ITEM}
    children @include(if:$withChildren) { ${CATEGORIZER_ITEM} }
  }
}`;

/** Widgets disponíveis para o evento (autenticado pelo widgetToken). featureFlags é uma união: pedi-la sem fragmentos é recusado. */
export const QUERY_EVENT_INFO = `
query GetEventInfo {
  GetEventInfo {
    id sport
    widgets { type features { ... on GeniusFeatures { widgets layouts themes } } }
  }
}`;

/** Transmissão do evento (autenticado pelo widgetToken). */
export const QUERY_STREAM_INFO = `
query GetStreamInfo($id:String!, $locale:String!) {
  getStreamInfo(id:$id, locale:$locale) {
    paywallStepRequired blocked
    streams { id locale priority type link allowFullscreen }
  }
}`;

/** Ligação do widget Genius (minicampo PITCH_TRACKER) do evento. */
export const QUERY_GENIUS_WIDGET = `
query GetGeniusWidget($id:String!, $theme:GeniusTheme!, $layout:GeniusLayoutType!, $widget:GeniusWidgetType) {
  getGeniusWidget(id:$id, theme:$theme, layout:$layout, widget:$widget) { link }
}`;
