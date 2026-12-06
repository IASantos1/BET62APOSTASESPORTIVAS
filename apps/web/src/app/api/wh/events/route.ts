import { json, route } from '../../../../lib/server/auth';

export const dynamic = 'force-dynamic';

/** O WinHouse foi desligado: o site usa só a BETBY. A rota fica para o quadro do site saber isso. */
export const GET = route(async () => json({ enabled: false, mode: 'betby', events: [] }));
