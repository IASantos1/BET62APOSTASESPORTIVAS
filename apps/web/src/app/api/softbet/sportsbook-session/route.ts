import { NextResponse } from 'next/server';
import { clientIp, currentUser, tooManyAttempts } from '../../../../lib/server/auth';
import { hasDatabase } from '../../../../lib/server/db';
import {
  SoftbetError,
  softbetConfigured,
  softbetSportsbookGuest,
  softbetSportsbookOrigin,
  softbetSportsbookSession,
} from '../../../../lib/server/softbet';

export const dynamic = 'force-dynamic';

const noStore = { 'cache-control': 'no-store' };
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: noStore });

/** Origem pública do site, para sessões de visitante (o Railway coloca o host real em x-forwarded-host). */
function siteOrigin(request: Request) {
  const configured = softbetSportsbookOrigin();
  if (configured) return configured;
  const sent = request.headers.get('origin');
  if (sent && /^https:\/\//i.test(sent)) return sent.replace(/\/+$/, '');
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host');
  return host ? `https://${host.split(',')[0].trim()}` : '';
}

/**
 * getSession() do embed.js da Softbet: devolve { session_token } do jogador com sessão iniciada,
 * ou um token de visitante (só navegação). Nunca devolve a chave nem o segredo da API.
 */
export async function POST(request: Request) {
  if (!softbetConfigured()) return reply({ error: 'O sportsbook Softbet ainda não está configurado.' }, 503);
  const ip = clientIp();
  try {
    const user = hasDatabase() ? await currentUser() : null;
    if (user) {
      if (user.status !== 'active') return reply({ error: 'Conta bloqueada.' }, 403);
      const name = `${user.first_name} ${user.last_name}`.trim();
      const session = await softbetSportsbookSession({ id: String(user.id), name }, ip, request.headers.get('user-agent') || '');
      return reply({ session_token: session.session_token, mode: 'player' });
    }
    if (!ip) return reply({ error: 'Não foi possível identificar o visitante.' }, 400);
    if (tooManyAttempts(`sb-guest:${ip}`, 30, 60_000)) return reply({ error: 'Demasiados pedidos. Tente daqui a pouco.' }, 429);
    const origin = siteOrigin(request);
    if (!origin) return reply({ error: 'Origem do site desconhecida.' }, 400);
    const guest = await softbetSportsbookGuest(ip, origin);
    return reply({ session_token: guest.session_token, mode: 'guest' });
  } catch (error) {
    const message = error instanceof SoftbetError ? error.message : 'Não foi possível abrir o sportsbook.';
    if (!(error instanceof SoftbetError)) console.error('[softbet sportsbook-session]', error);
    return reply({ error: message }, 502);
  }
}
