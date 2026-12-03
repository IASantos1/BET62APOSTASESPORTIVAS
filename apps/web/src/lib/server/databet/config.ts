// Configuração do provedor DATA.BET (sportsbook B2B). Um "label" identifica a marca/tenant e o token
// autentica cada pedido (cabeçalho X-Auth-Token). Tudo pode ser trocado por variáveis de ambiente
// (Railway) sem mexer no código. Sem variáveis, usa as credenciais públicas do demo (modo demonstração).

const env = process.env;

/**
 * Modo demonstração: sem DATABET_LABEL / DATABET_AUTH_TOKEN no servidor, usa o label e o token
 * públicos do site demo do DATA.BET (label cdrriyv). Podem expirar ou ser bloqueados a qualquer
 * momento; com credenciais próprias nas variáveis, essas têm sempre prioridade.
 */
const DEMO_LABEL = 'cdrriyv';
const DEMO_TOKEN =
  'eyJhbGciOiJkaXIiLCJjdXJyZW5jeSI6IkVVUiIsImVuYyI6IkEyNTZHQ00iLCJpc0F1dGhvcml6ZWQiOmZhbHNlLCJsYWJlbCI6ImNkcnJpeXYiLCJsb2NhbGUiOiJwdCJ9..9UHhKLG5RIY30_8v.fD9-U2JjBy8V9A1bafWj4p4n1pBrMjyegurK7gmSxBLi-qjsIbeIMbjV9rJCSx-XkTSucLlJpBFKWikpwuVwMYnObQdxrgz0xFFRHVZywp1OFgH3ifVCvxW3pun0MgOv0dmsJKrQ9IhVR5Y3rNZ81XfBFCX0hXftCc3eLl6dh5YS2CGBs69gDDGBIh-mQIbxa-1vbVg-ejB9JparFEP_SphvO1PGPUxIfbcxkSSMRl1BymLSzEuwCIuFIAqbvZvKPvBtC_RFTdb0HWMZB6eEqMRT4Zh1O-6bfOpdWaX_qG12dQuF.5r8xhrWyJ8ggCQ19q0Rddg';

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
  /** true quando são usadas as credenciais públicas do demo (sem variáveis próprias). */
  demo: boolean;
}

export function databetConfig(): DatabetConfig {
  const ownToken = env.DATABET_AUTH_TOKEN || env.DATABET_TOKEN || '';
  const own = Boolean(ownToken && env.DATABET_LABEL);
  return {
    graphqlUrl: (env.DATABET_GRAPHQL_URL || 'https://sportsbook-gql.databet.cloud/graphql').replace(/\/$/, ''),
    widgetsUrl: (env.DATABET_WIDGETS_URL || 'https://widgets-gql.databet.cloud/graphql').replace(/\/$/, ''),
    label: own ? env.DATABET_LABEL! : DEMO_LABEL,
    token: own ? ownToken : DEMO_TOKEN,
    demo: !own,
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
