import { fail, json, route } from '../../../../lib/server/auth';
import { databetEnabled, eventWidgets, GENIUS_WIDGETS, geniusWidget, streamInfo, widgetToken, type GeniusKind } from '../../../../lib/server/databet/view';

export const dynamic = 'force-dynamic';

/**
 * Widgets de um jogo (autenticados pelo token do evento, obtido no servidor):
 *   ?id=<evento>&what=token|info|stream|genius[&widget=PITCH_TRACKER|TEAM_STATS|LINEUPS|PLAY_BY_PLAY]
 */
export const GET = route(async (req: Request) => {
  if (!databetEnabled()) return json({ enabled: false, what: null });
  const u = new URL(req.url);
  const id = u.searchParams.get('id');
  if (!id) return fail('Falta o jogo.', 400);
  const what = u.searchParams.get('what') || 'token';
  if (what === 'token') return json({ enabled: true, token: await widgetToken(id) });
  if (what === 'info') return json({ enabled: true, info: await eventWidgets(id) });
  if (what === 'stream') return json({ enabled: true, stream: await streamInfo(id) });
  if (what === 'genius') {
    const w = (u.searchParams.get('widget') || 'PITCH_TRACKER').toUpperCase() as GeniusKind;
    if (!GENIUS_WIDGETS.includes(w)) return fail('Widget Genius inválido.', 400);
    return json({ enabled: true, link: await geniusWidget(id, w) });
  }
  return fail('Pedido inválido.', 400);
});
