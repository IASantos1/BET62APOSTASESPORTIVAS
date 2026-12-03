'use client';

// Configuração do site escolhida no admin (dimensões do minicampo).
import * as React from 'react';

export interface SiteConfig {
  trackerMobileWidthPx?: number | null;
  trackerMobileHeightPx?: number | null;
  trackerDesktopWidthPx?: number | null;
  trackerDesktopHeightPx?: number | null;
  trackerMobileScalePct?: number | null;
  trackerDesktopScalePct?: number | null;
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
