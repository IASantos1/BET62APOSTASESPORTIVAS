import { fail, json } from '../../../../lib/server/auth';
import { isAdminAuthorized } from '../../../../lib/admin-auth';
import { databetEnabled } from '../../../../lib/server/databet/view';
import { discoverWidgets, liveForWidgets, scanLiveWidgets } from '../../../../lib/server/databet/widget-discover';

export const dynamic = 'force-dynamic';

/** Admin: sem ?id lista os jogos ao vivo; com ?id corre o diagnóstico de um jogo; ?scan=1 procura em todos. */
export const GET = async (req: Request) => {
  if (!isAdminAuthorized()) return fail('Sem sessão de admin.', 401);
  if (!databetEnabled()) return json({ enabled: false });
  const u = new URL(req.url);
  const id = u.searchParams.get('id');
  try {
    if (u.searchParams.get('scan')) return json({ enabled: true, ...(await scanLiveWidgets()) });
    if (!id) return json({ enabled: true, events: await liveForWidgets() });
    return json({ enabled: true, ...(await discoverWidgets(id)) });
  } catch (e) {
    return fail((e as Error).message || 'Erro ao falar com o DATA.BET.', 502);
  }
};
