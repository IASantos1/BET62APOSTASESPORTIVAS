'use client';

import { Header } from '../../components/layout/Header';
import { Footer } from '../../components/layout/Footer';
import { SoftbetBook } from '../../components/sports/SoftbetBook';

export default function LivePage() {
  return (
    <div className="min-h-screen bg-bet62-bg"><Header /><SoftbetBook initialRoute="/live" /><Footer /></div>
  );
}
