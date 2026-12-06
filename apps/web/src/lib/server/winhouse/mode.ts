import { query } from '../db';

// Que fonte o site mostra (escolhido no admin → WinHouse; guardado no PostgreSQL para sobreviver aos deploys):
//  both      — jogos do WinHouse (com os mercados que só a BETBY tem) + jogos que só a BETBY tem
//  winhouse  — só jogos do WinHouse (a BETBY só para o minicampo); se o WinHouse falhar, a BETBY entra
//  betby     — só a BETBY (como antes)
export type OddsMode = 'both' | 'winhouse' | 'betby';
export const MODES: OddsMode[] = ['both', 'winhouse', 'betby'];


// Fonte única: BETBY (o WinHouse foi desligado). O código do WinHouse fica, mas não é usado.
export async function getMode(): Promise<OddsMode> {
  return 'betby';
}

export async function setMode(mode: OddsMode) {
  await query(
    `INSERT INTO wh_state (key, value, updated_at) VALUES ('mode', $1, now()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [JSON.stringify({ mode })],
  );
}
