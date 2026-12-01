'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Activity, Dices, Gift, LayoutGrid, ShieldCheck } from 'lucide-react';
import { cn } from '../../lib/utils';

const LINKS = [
  { href: '/desporto', label: 'Desporto', icon: LayoutGrid },
  { href: '/live', label: 'Ao vivo', icon: Activity },
  { href: '/casino', label: 'Casino', icon: Dices },
  { href: '/promocoes', label: 'Promoções', icon: Gift },
  { href: '/jogo-responsavel', label: 'Jogo responsável', icon: ShieldCheck },
];

export function SportsMenu({ onNavigate, explore = true }: { onNavigate?: () => void; explore?: boolean }) {
  const pathname = usePathname();
  return (
    <nav className="space-y-1 text-sm" aria-label="Produtos">
      <p className="px-2 pb-2 pt-1 text-[11px] font-bold uppercase tracking-widest text-white/45">Sportsbook Softbet</p>
      {LINKS.filter((link) => explore || link.href !== '/jogo-responsavel').map((link) => {
        const Icon = link.icon;
        return <Link key={link.href} href={link.href} onClick={onNavigate} className={cn('flex items-center gap-2 rounded-lg px-2 py-2 hover:bg-white/5', pathname === link.href ? 'bg-white/5 text-white' : 'text-white/75')}><Icon size={16} className="text-bet62-primary" /><span>{link.label}</span></Link>;
      })}
    </nav>
  );
}

export function SportsSidebar({ className }: { className?: string }) {
  return <aside className={cn('w-60 shrink-0 border-r border-bet62-border bg-bet62-bg/60', className)}><div className="sticky top-16 p-3"><SportsMenu /></div></aside>;
}
