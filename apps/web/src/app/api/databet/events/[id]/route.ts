import { fail, json, route } from '../../../../../lib/server/auth';
import { eventDetail } from '../../../../../lib/server/databet/view';

export const dynamic = 'force-dynamic';

/** Um jogo da DATA.BET com todos os mercados. O id vem em URL (contém ":"), por isso é descodificado. */
export const GET = route(async (_req: Request, { params }: { params: { id: string } }) => {
  const id = decodeURIComponent(params.id);
  if (!id) return fail('Jogo inválido.', 400);
  const ev = await eventDetail(id);
  if (!ev) return fail('Jogo não encontrado.', 404);
  return json({ event: ev });
});
