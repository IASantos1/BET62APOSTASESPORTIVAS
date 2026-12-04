// Cliente GraphQL do DATA.BET. O sportsbook autentica por X-Auth-Token; os widgets aceitam o JWT
// devolvido por widgetToken(sportEventId) em Authorization: Bearer. Nunca expor o token ao navegador: tudo passa pelo servidor.
import { brandedUrl, databetConfig } from './config';

export class DatabetError extends Error {
  status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.status = status;
  }
}

interface GqlResult<T> {
  data?: T;
  errors?: { message: string }[];
}

async function post<T>(url: string, auth: Record<string, string>, query: string, variables: Record<string, unknown>, timeoutMs: number): Promise<T> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', ...auth },
      body: JSON.stringify({ query, variables }),
      cache: 'no-store',
      signal: ctl.signal,
    });
    const text = await res.text();
    let json: GqlResult<T>;
    try {
      json = JSON.parse(text) as GqlResult<T>;
    } catch {
      throw new DatabetError(`Resposta inválida (HTTP ${res.status}): ${text.replace(/\s+/g, ' ').slice(0, 160) || 'vazia'}`, res.status);
    }
    if (json.errors?.length) throw new DatabetError(json.errors.map((e) => e.message).join('; '), res.status);
    if (!res.ok) throw new DatabetError(`HTTP ${res.status}`, res.status);
    if (json.data === undefined) throw new DatabetError('Resposta sem dados', res.status);
    return json.data;
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw new DatabetError(`O DATA.BET não respondeu em ${timeoutMs / 1000}s`);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/** Query ao sportsbook (odds, desportos, mercados). */
export function sportsbook<T>(query: string, variables: Record<string, unknown> = {}, timeoutMs = 12_000): Promise<T> {
  const c = databetConfig();
  return post<T>(brandedUrl(c), { 'X-Auth-Token': c.token }, query, variables, timeoutMs);
}

/** Query ao serviço de widgets, autenticado com o JWT por evento (Authorization: Bearer, como o script oficial). */
export function widgets<T>(query: string, variables: Record<string, unknown> = {}, widgetToken = '', timeoutMs = 12_000): Promise<T> {
  const c = databetConfig();
  return post<T>(c.widgetsUrl, { Authorization: `Bearer ${widgetToken}` }, query, variables, timeoutMs);
}

/** O serviço de widgets usa o ID do jogo sem o prefixo do sportsbook ("10:<uuid>" → "<uuid>"). */
export const widgetEventId = (id: string) => id.replace(/^\d+:/, '');

/** Igual a `widgets`, mas sem lançar quando o conteúdo está bloqueado (403) — devolve null. */
export async function widgetsSafe<T>(query: string, variables: Record<string, unknown>, widgetToken: string, timeoutMs = 12_000): Promise<T | null> {
  try {
    return await widgets<T>(query, variables, widgetToken, timeoutMs);
  } catch {
    return null;
  }
}
