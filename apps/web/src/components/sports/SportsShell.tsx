'use client';

// Esqueleto das páginas de desporto: cabeçalho, menu de desportos à esquerda, conteúdo, boletim à direita.
import * as React from 'react';
import { Header } from '../layout/Header';
import { Footer } from '../layout/Footer';
import { SportsSidebar } from './SportsSidebar';
import { BetSlip } from './BetSlip';
import { SportsTrackerContext } from './SportsTrackerContext';
import { useSiteConfig } from '../../lib/site-config';

export function SportsShell({ children }: { children: React.ReactNode }) {
  const [trackerPanel, setTrackerPanel] = React.useState<{ token: string | null; active: boolean }>({ token: null, active: false });
  const config = useSiteConfig();
  const setTracker = React.useCallback(
    (token: string | null, active: boolean) => setTrackerPanel({ token, active }),
    [],
  );

  return (
    <div className="min-h-screen">
      <Header />
      <SportsTrackerContext.Provider value={{ ...trackerPanel, setTracker }}>
        <div className="flex">
          <SportsSidebar className="hidden lg:block" />
          <main className="flex-1 min-w-0">
            <div className="mx-auto max-w-[1200px] px-3 sm:px-4 lg:px-6 py-5 space-y-6">{children}</div>
            <Footer />
          </main>
          <BetSlip
            trackerToken={trackerPanel.token}
            trackerActive={trackerPanel.active}
            trackerWidthPx={config?.trackerDesktopWidthPx}
          />
        </div>
      </SportsTrackerContext.Provider>
    </div>
  );
}
