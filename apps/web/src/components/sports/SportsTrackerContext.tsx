'use client';

import * as React from 'react';

// Minicampo do jogo aberto, mostrado no PC no topo da coluna do boletim (widget oficial da DATA.BET).
interface SportsTrackerContextValue {
  /** Token do widget do jogo (pedido ao nosso servidor). */
  token: string | null;
  active: boolean;
  setTracker: (token: string | null, active: boolean) => void;
}

export const SportsTrackerContext = React.createContext<SportsTrackerContextValue | null>(null);

export function useSportsTracker() {
  const context = React.useContext(SportsTrackerContext);
  if (!context) throw new Error('useSportsTracker must be used inside SportsShell');
  return context;
}
