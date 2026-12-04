import { fail, json } from '../../../../lib/server/auth';
import { isAdminAuthorized } from '../../../../lib/admin-auth';
import { databetEnabled } from '../../../../lib/server/databet/view';
import { discoverWidgets, liveForWidgets } from '../../../../lib/server/databet/widget-discover';

export const dynamic = 'force-dynamic';

/** Admin: sem ?id lista os jogos ao vivo; com ?id corre o diagnóstico dos widgets desse jogo. */
export const GET = async (req: Request) => {
  if (!isAdminAuthorized()) return fail('Sem sessão de admin.', 401);
  if (!databetEnabled()) return json({ enabled: false });
  const id = new URL(req.url).searchParams.get('id');
  try {
    if (!id) return json({ enabled: true, events: await liveForWidgets() });
    return json({ enabled: true, ...(await discoverWidgets(id)) });
  } catch (e) {
    return fail((e as Error).message || 'Erro ao falar com o DATA.BET.', 502);
  }
};
