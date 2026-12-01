import { NextResponse } from 'next/server';
import { handleSoftbetWallet, verifySoftbetCallback } from '../../../../lib/server/softbet';

export const dynamic = 'force-dynamic';

const reply = (body: unknown) => NextResponse.json(body, { status: 200, headers: { 'cache-control': 'no-store' } });

export async function POST(request: Request) {
  if (!(request.headers.get('content-type') || '').toLowerCase().startsWith('application/x-www-form-urlencoded')) return reply({ status: 'RC_INVALID_REQUEST' });
  const raw = await request.text();
  if (raw.length > 32_768) return reply({ status: 'RC_INVALID_REQUEST' });
  const form = Object.fromEntries(new URLSearchParams(raw).entries());
  if (!verifySoftbetCallback(form, request.headers)) return reply({ status: 'RC_INVALID_SIGN' });
  try {
    return reply(await handleSoftbetWallet(form, request.headers.get('x-nonce') || ''));
  } catch (error) {
    console.error('[softbet wallet]', error);
    return reply({ status: 'RC_ERROR_UNKNOWN' });
  }
}
