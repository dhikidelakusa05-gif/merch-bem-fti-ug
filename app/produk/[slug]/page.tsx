import { Suspense } from 'react';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { db } from '../../../prisma/db';
import { verifySession } from '../../../lib/session';
import Navbar from '../../components/Navbar';
import ProductDetailClient from './ProductDetailClient';

export const dynamic = 'force-dynamic';

async function ProductDetailContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const decodedSlug = decodeURIComponent(slug);

  const cookieStore = await cookies();
  const user = verifySession<{ id: number }>(
    cookieStore.get('user_session')?.value
  );
  const isLoggedIn = Boolean(user);

  const product = await db.orm.public.Product.where({
    slug: decodedSlug,
  }).first();

  if (!product || !product.isActive) {
    notFound();
  }

  return (
    <ProductDetailClient
      product={{
        id: product.id,
        name: product.name,
        slug: product.slug,
        description: product.description,
        price: product.price,
        stock: product.stock,
        category: product.category,
        imageUrl: product.imageUrl,
        isPreOrder: product.isPreOrder,
      }}
      isLoggedIn={isLoggedIn}
    />
  );
}

export default function ProductDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <div className="min-h-screen bg-[#F3F9FD] text-slate-900">
      <Suspense fallback={<div className="h-16 bg-[#061A35]" />}>
        <Navbar />
      </Suspense>

      <Suspense
        fallback={
          <div className="mx-auto max-w-6xl px-4 py-16 text-center text-sm text-slate-500 sm:px-6">
            Memuat detail produk...
          </div>
        }
      >
        <ProductDetailContent params={params} />
      </Suspense>
    </div>
  );
}