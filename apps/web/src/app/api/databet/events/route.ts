import { json, route } from '../../../../lib/server/auth';
import { SPORT_BY_KEY, type SportKey } from '../../../../lib/sports/catalog';
import { feedHealthy } from '../../../../lib/server/databet/feed';
import { databetEnabled, listEvents } from '../../../../lib/server/databet/view';

export const dynamic = 'force-dynamic';

/** Jogos da DATA.BET: ?live=1 só ao vivo, ?live=0 só próximos, ?sport=futebol, ?hours=72, ?limit=500. */
export const GET = route(async (req: Request) => {
  if (!databetEnabled()) return json({ enabled: false, mode: 'databet', healthy: false, events: [] });
  const u = new URL(req.url);
  const l = u.searchParams.get('live');
  const sportRaw = u.searchParams.get('sport');
  const sport = sportRaw && sportRaw in SPORT_BY_KEY ? (sportRaw as SportKey) : null;
  const events = await listEvents({
    live: l === '1' ? true : l === '0' ? false : null,
    sport,
    hours: Number(u.searchParams.get('hours')) || 72,
    limit: Number(u.searchParams.get('limit')) || 500,
  });
  return json({ enabled: true, mode: 'databet', healthy: feedHealthy('live'), at: new Date().toISOString(), events });
});
