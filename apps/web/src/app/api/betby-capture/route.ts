import { NextResponse } from 'next/server';
import { hasDatabase } from '../../../lib/server/db';
import { captureFromTokens } from '../../../lib/server/mirror';

export const dynamic = 'force-dynamic';

// Rota pública da captura da chave da BETBY. É chamada pelo atalho/consola a correr em demo.betby.com
// (outro domínio), por isso precisa de CORS. Não usa a sessão do admin: é protegida pelo código de uso
// único gerado no admin (sem o código certo, nada é guardado). Nunca devolve a chave.
const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
  'access-control-max-age': '600',
};

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: cors });
}

export async function POST(req: Request) {
  if (!hasDatabase()) return NextResponse.json({ saved: false, error: 'Sem base de dados.' }, { status: 200, headers: cors });
  const b = (await req.json().catch(() => ({}))) as { code?: unknown; tokens?: unknown };
  const code = typeof b.code === 'string' ? b.code : '';
  const tokens = Array.isArray(b.tokens) ? b.tokens.slice(0, 40).map(String) : [];
  const r = await captureFromTokens(code, tokens);
  // Sempre 200 (o atalho corre noutro domínio e só lê o corpo): o campo saved diz o resultado.
  return NextResponse.json(r, { status: 200, headers: cors });
}
