import { Suspense } from 'react';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { db } from '../../../prisma/db';
import { verifySession } from '../../../lib/session';
import Navbar from '../../components/Navbar';
import { SessionUser } from '../../components/NavbarClient';
import ProductDetailClient from './ProductDetailClient';

export const dynamic = 'force-dynamic';

async function ProductDetailContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  if (!slug) {
    notFound();
  }

  const decodedSlug = decodeURIComponent(slug);
  let product = await db.orm.public.Product.where({
    slug: decodedSlug,
  }).first();

  if (!product) {
    const allProducts = await db.orm.public.Product.all();
    product =
      allProducts.find(
        (p) =>
          p.slug === decodedSlug ||
          p.slug.toLowerCase() === decodedSlug.toLowerCase()
      ) ?? null;

    if (!product) {
      const idMatch = decodedSlug.match(/-(\d+)$/);
      if (idMatch) {
        const parsedId = Number(idMatch[1]);
        product = allProducts.find((p) => p.id === parsedId) ?? null;
      }
    }
  }

  if (!product) {
    notFound();
  }

  const cookieStore = await cookies();
  const raw = cookieStore.get('user_session')?.value;
  const user = verifySession<SessionUser>(raw);
  const isLoggedIn = Boolean(user);

  return (
    <ProductDetailClient
      product={{
        id: product.id,
        name: product.name,
        slug: product.slug,
        price: product.price,
        stock: product.stock,
        isPreOrder: product.isPreOrder,
        category: product.category,
        imageUrl: product.imageUrl ?? null,
        description: product.description ?? null, 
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
          <div className="p-12 text-center text-sm text-slate-500">
            Memuat detail produk...
          </div>
        }
      >
        <ProductDetailContent params={params} />
      </Suspense>
    </div>
  );
}