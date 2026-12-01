import { fail, json, requireUser, route } from '../../../../lib/server/auth';
import { clientIp } from '../../../../lib/server/auth';
import { SoftbetError, softbetCall, softbetEurUsdRate } from '../../../../lib/server/softbet';

export const dynamic = 'force-dynamic';

export const POST = route(async (request: Request) => {
  const user = await requireUser();
  if (user instanceof Response) return user;
  if (user.excluded_until && new Date(user.excluded_until).getTime() > Date.now()) return fail('A conta está autoexcluída.', 403);
  const fields: Record<string, string> = {
    player_id: String(user.id),
    currency: 'EUR',
    usd_rate: softbetEurUsdRate(),
    wallet_id: `bet62-${user.id}-eur`,
    display_name: `${user.first_name} ${user.last_name}`.trim().slice(0, 120),
    ttl_minutes: '60',
    language: 'pt',
    origin: request.headers.get('origin') || new URL(request.url).origin,
  };
  const ip = clientIp();
  const userAgent = (request.headers.get('user-agent') || '').slice(0, 500);
  if (ip) fields.ip = ip;
  if (userAgent) fields.user_agent = userAgent;
  try {
    const data = await softbetCall<{ session_token: string; expires_at: string }>('POST', '/api/v1/sportsbook/sessions', fields);
    return json({ session_token: data.session_token, expires_at: data.expires_at });
  } catch (error) {
    if (error instanceof SoftbetError) {
      console.error('[softbet player session]', error.message);
      return json({ error: error.message }, 502);
    }
    console.error('[softbet player session] request failed', error);
    return json({ error: 'Não foi possível contactar a Softbet. Verifique a rede do servidor.' }, 502);
  }
});
