import Link from 'next/link';
import { notFound } from 'next/navigation';
import { VariantPicker } from '@/components/variant-picker';
import { getPublicProductDetail } from '@/server/catalog/queries';

export const revalidate = 300;

interface ProductPageProps {
  params: Promise<{
    productId: string;
  }>;
}

export default async function ProductDetailPage({ params }: ProductPageProps) {
  const { productId } = await params;
  const product = await getPublicProductDetail(productId);

  if (!product) {
    notFound();
  }

  const whatsappNumber =
    process.env.NEXT_PUBLIC_WHATSAPP_NUMBER?.trim() || '584246452935';

  return (
    <div className="max-w-5xl w-full mx-auto flex flex-col gap-4">
      <div>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-full bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface px-3.5 md:px-4 py-1.5 md:py-2 font-label text-xs font-medium transition-colors duration-150 ease-out hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
        >
          ← Volver al catálogo
        </Link>
      </div>

      <VariantPicker product={product} whatsappNumber={whatsappNumber} />
    </div>
  );
}
