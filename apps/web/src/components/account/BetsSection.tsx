'use client';

import { SoftbetBook } from '../sports/SoftbetBook';

/** A área oficial de apostas e recibos do sportsbook Softbet. */
export function BetsSection(_props: { compact?: boolean; onNavigate?: () => void } = {}) {
  return <SoftbetBook initialRoute="/bets" />;
}
