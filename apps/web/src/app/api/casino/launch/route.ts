import { NextResponse } from 'next/server';
import { currentUser, clientIp } from '../../../../lib/server/auth';
import { newSoftbetSessionId, softbetCall } from '../../../../lib/server/softbet';
import { hasDatabase } from '../../../../lib/server/db';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({})) as { gameUuid?: unknown };
  const gameUuid = String(body.gameUuid || '');
  if (!/^[A-Za-z0-9._:-]{1,120}$/.test(gameUuid)) return NextResponse.json({ error: 'Jogo inválido.' }, { status: 400 });
  const user = hasDatabase() ? await currentUser() : null;
  if (user && user.status !== 'active') return NextResponse.json({ error: 'Conta bloqueada.' }, { status: 403 });
  if (user?.excluded_until && new Date(user.excluded_until).getTime() > Date.now()) return NextResponse.json({ error: 'A conta está autoexcluída.' }, { status: 403 });

  const sessionId = newSoftbetSessionId();
  const fields: Record<string, string> = {
    game_uuid: gameUuid,
    player_name: user ? `${user.first_name} ${user.last_name}`.trim().slice(0, 80) : 'Visitante',
    currency: 'EUR',
    session_id: sessionId,
    language: 'pt',
    return_url: new URL('/casino', request.url).toString(),
  };
  const headers = {
    ...(clientIp() ? { 'X-Player-IP': clientIp() as string } : {}),
    'X-Player-User-Agent': (request.headers.get('user-agent') || '').slice(0, 500),
  };
  try {
    if (user) {
      fields.player_id = String(user.id);
      fields.isaffiliate = 'false';
    }
    const response = user
      ? await softbetCall<{ url?: string }>('POST', '/api/v1/games/init', fields, headers)
      : await softbetCall<{ url?: string }>('POST', '/api/v1/games/init-demo', fields, headers);
    if (!response.url) throw new Error('A Softbet não devolveu o endereço do jogo.');
    return NextResponse.json({ url: response.url }, { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Não foi possível iniciar o jogo.' }, { status: 502 });
  }
}
