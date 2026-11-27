import { listProducts } from "@/lib/data";
import { PageHeader } from "@/components/ui";
import { NewOrderForm } from "@/components/NewOrderForm";

export default async function NewOrderPage() {
  const products = await listProducts({ activeOnly: true });
  return (
    <>
      <PageHeader title="Новый заказ" back="/orders" />
      <NewOrderForm products={products.map((p) => ({ id: p.id, name: p.name, price: p.price, stock_by: p.stock_by }))} />
    </>
  );
}
