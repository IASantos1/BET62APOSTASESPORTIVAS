import { json, route, tooManyAttempts } from '../../../../lib/server/auth';
import { headers } from 'next/headers';
import { clientIp } from '../../../../lib/server/auth';
import { softbetCall } from '../../../../lib/server/softbet';

export const dynamic = 'force-dynamic';

export const POST = route(async (request: Request) => {
  const origin = request.headers.get('origin') || '';
  const ip = clientIp();
  if (!origin || !ip || tooManyAttempts(`softbet-guest:${ip}`, 60, 60_000)) return json({ error: 'Não foi possível autorizar a sessão de visitante.' }, 429);
  const host = (headers().get('x-forwarded-host') || headers().get('host') || '').split(',')[0].trim();
  const protocol = (headers().get('x-forwarded-proto') || new URL(request.url).protocol.replace(':', '')).split(',')[0].trim();
  try {
    const parsedOrigin = new URL(origin);
    if (!host || parsedOrigin.host !== host || parsedOrigin.protocol !== `${protocol}:`) return json({ error: 'A origem não corresponde a este site.' }, 403);
  } catch {
    return json({ error: 'Origem inválida.' }, 400);
  }
  const data = await softbetCall<{ session_token?: string; token?: string }>('POST', '/api/v1/sportsbook/sessions/guest', {
    origin,
    ip,
    ttl_minutes: '5',
  });
  return json({ session_token: data.session_token || data.token });
});
