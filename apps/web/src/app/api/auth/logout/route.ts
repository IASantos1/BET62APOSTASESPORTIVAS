import { currentUser, endSession, json, route, withSessionCookie } from '../../../../lib/server/auth';
import { softbetCall, softbetConfigured } from '../../../../lib/server/softbet';

export const dynamic = 'force-dynamic';

export const POST = route(async () => {
  const user = await currentUser();
  if (user && softbetConfigured()) {
    await softbetCall('DELETE', '/api/v1/sportsbook/sessions', { player_id: String(user.id) }).catch((error) => {
      console.error('[softbet session revoke]', error);
    });
  }
  await endSession();
  return withSessionCookie(json({ ok: true }), null);
});
