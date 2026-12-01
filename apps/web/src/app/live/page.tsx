'use client';

import { Header } from '../../components/layout/Header';
import { Footer } from '../../components/layout/Footer';
import { NativeSportsbook } from '../../components/sports/NativeSportsbook';

export default function LivePage() {
  return (
    <div className="min-h-screen bg-bet62-bg"><Header /><NativeSportsbook initialView="live" /><Footer /></div>
  );
}
