'use client';

import { NativeSportsbook } from '../sports/NativeSportsbook';

/** Área de histórico consultada diretamente na API do sportsbook Softbet. */
export function BetsSection(_props: { compact?: boolean; onNavigate?: () => void } = {}) {
  return <NativeSportsbook initialView="bets" />;
}
