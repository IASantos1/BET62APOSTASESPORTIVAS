'use client';

// Etiqueta da fonte de odds (a DATA.BET é a única). Só aparece no modo diagnóstico (Admin).
import { useDiagnostics } from '../../lib/diagnostics';
import { cn } from '../../lib/utils';

export function SourceBadge({ className }: { className?: string }) {
  const on = useDiagnostics();
  if (!on) return null;
  return (
    <span
      title="DATA.BET"
      className={cn(
        'inline-flex shrink-0 items-center gap-0.5 rounded px-1 py-px font-mono text-[9px] font-black leading-none tracking-wide',
        'bg-emerald-500/20 text-emerald-400 ring-1 ring-emerald-500/40',
        className,
      )}
    >
      DB
    </span>
  );
}
