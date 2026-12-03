// Configuração do provedor DATA.BET (sportsbook B2B). Um "label" identifica a marca/tenant e o token
// autentica cada pedido (cabeçalho X-Auth-Token). Tudo pode ser trocado por variáveis de ambiente
// (Railway) sem mexer no código: o token demo aqui é só para o repositório de demonstração.

const env = process.env;

/** As credenciais reais são obrigatórias; não usar tokens demo como fallback em produção. */

export interface DatabetConfig {
  /** Endpoint GraphQL do sportsbook (odds, mercados, desportos). */
  graphqlUrl: string;
  /** Endpoint GraphQL dos widgets (minicampo Genius, estatísticas, transmissão). */
  widgetsUrl: string;
  label: string;
  token: string;
  locale: string;
  currency: string;
  /** Base das imagens (logos de equipa/torneio). */
  cdnBase: string;
}

export function databetConfig(): DatabetConfig {
  return {
    graphqlUrl: (env.DATABET_GRAPHQL_URL || 'https://sportsbook-gql.databet.cloud/graphql').replace(/\/$/, ''),
    widgetsUrl: (env.DATABET_WIDGETS_URL || 'https://widgets-gql.databet.cloud/graphql').replace(/\/$/, ''),
    label: env.DATABET_LABEL || '',
    token: env.DATABET_AUTH_TOKEN || env.DATABET_TOKEN || '',
    locale: env.DATABET_LOCALE || 'pt',
    currency: env.DATABET_CURRENCY || 'EUR',
    cdnBase: (env.DATABET_CDN_BASE || 'https://cdn.databet.cloud').replace(/\/$/, ''),
  };
}

/** URL do sportsbook com o label da marca. */
export function brandedUrl(c = databetConfig()) {
  return `${c.graphqlUrl}?label=${encodeURIComponent(c.label)}`;
}

/**
 * Um `logoPath` do DATA.BET (`cdn/team/x.png`, `cdn/tournaments/y.png`) → URL completo no CDN.
 * Devolve undefined quando não há imagem.
 */
export function logoUrl(path?: string | null): string | undefined {
  const clean = String(path ?? '').trim();
  if (!clean) return undefined;
  // Alguns tenants já devolvem o URL absoluto; não o prefixar novamente.
  if (/^https?:\/\//i.test(clean)) return clean;
  const rel = clean.replace(/^cdn\//, '').replace(/^\/+/, '');
  if (!rel) return undefined;
  return `${databetConfig().cdnBase}/${rel}`;
}

export const locale = () => databetConfig().locale;

export const hasCredentials = () => Boolean(databetConfig().token && databetConfig().label);
