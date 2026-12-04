'use client';

// Configuração do site escolhida no admin (dimensões do minicampo e das estatísticas).
import * as React from 'react';

export interface SiteConfig {
  /** Largura da coluna do boletim no PC com o minicampo (px). */
  trackerDesktopWidthPx?: number | null;
  /** Alturas em px; null = automática. */
  pitchDesktopHeightPx?: number | null;
  pitchMobileHeightPx?: number | null;
  statsHeightPx?: number | null;
  /** Modo percentagem do minicampo (null = 100 / 100 / 0). */
  pitchScalePct?: number | null;
  pitchVisiblePct?: number | null;
  pitchCropTopPct?: number | null;
}

let cached: Promise<SiteConfig> | null = null;
export function loadSiteConfig(force = false) {
  if (!cached || force) cached = fetch('/api/config', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  return cached;
}

export function useSiteConfig() {
  const [cfg, setCfg] = React.useState<SiteConfig | null>(null);
  React.useEffect(() => {
    loadSiteConfig().then(setCfg);
  }, []);
  return cfg;
}
