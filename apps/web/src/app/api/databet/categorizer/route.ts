import { json, route } from '../../../../lib/server/auth';
import { categorizer, databetEnabled } from '../../../../lib/server/databet/view';

export const dynamic = 'force-dynamic';

/** Árvore de desportos/ligas da DATA.BET: ?live=1 só ao vivo, ?live=0 só pré-jogo, ?children=1 com filhos. */
export const GET = route(async (req: Request) => {
  if (!databetEnabled()) return json({ enabled: false, items: [] });
  const u = new URL(req.url);
  const l = u.searchParams.get('live');
  const items = await categorizer({
    live: l === '1' ? true : l === '0' ? false : null,
    withChildren: u.searchParams.get('children') === '1',
  });
  return json({ enabled: true, items });
});
