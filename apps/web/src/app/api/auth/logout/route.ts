import { currentUser, endSession, json, route, withSessionCookie } from '../../../../lib/server/auth';
import { softbetConfigured, softbetRevokeSportsbook } from '../../../../lib/server/softbet';

export const dynamic = 'force-dynamic';

export const POST = route(async () => {
  const user = softbetConfigured() ? await currentUser().catch(() => null) : null;
  await endSession();
  // Termina também as sessões do sportsbook Softbet deste jogador (melhor esforço).
  if (user) await softbetRevokeSportsbook(String(user.id)).catch(() => undefined);
  return withSessionCookie(json({ ok: true }), null);
});
