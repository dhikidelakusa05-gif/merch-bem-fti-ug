import { Suspense } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { verifySession } from '../../lib/session';
import Navbar from '../components/Navbar';
import { SessionUser } from '../components/NavbarClient';
import CartPageClient from './CartPageClient';

export const dynamic = 'force-dynamic';

async function CartContent() {
  const cookieStore = await cookies();
  const raw = cookieStore.get('user_session')?.value;
  const user = verifySession<SessionUser>(raw);

  if (!user) {
    redirect('/login?reason=cart');
  }

  return <CartPageClient user={user} />;
}

export default function KeranjangPage() {
  return (
    <div className="min-h-screen bg-[#F3F9FD] text-slate-900">
      <Suspense fallback={<div className="h-16 bg-[#061A35]" />}>
        <Navbar />
      </Suspense>
      <Suspense
        fallback={
          <div className="p-12 text-center text-sm text-slate-500">
            Memuat keranjang belanja...
          </div>
        }
      >
        <CartContent />
      </Suspense>
    </div>
  );
}