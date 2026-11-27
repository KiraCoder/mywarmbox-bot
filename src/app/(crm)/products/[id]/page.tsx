import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { normalizeProduct, PRODUCT_SELECT } from "@/lib/data";
import type { Product } from "@/lib/types";
import { PageHeader } from "@/components/ui";
import { ProductForm } from "@/components/ProductForm";

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let product: Product | null = null;
  if (id !== "new") {
    const { data } = await db().from("products").select(PRODUCT_SELECT).eq("id", id).maybeSingle();
    if (!data) notFound();
    product = normalizeProduct(data as unknown as Parameters<typeof normalizeProduct>[0]);
  }
  return (
    <>
      <PageHeader title={product ? product.name : "Новый бокс"} back="/products" />
      <ProductForm product={product} />
    </>
  );
}
