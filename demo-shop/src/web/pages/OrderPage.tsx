import { useParams } from 'react-router';
import { Money } from '../components/Money.tsx';
import { Status } from '../components/Status.tsx';
import { useApi } from '../useApi.ts';

interface Order {
  id: string;
  totalCents: number;
  items: { sku: string; name: string; quantity: number }[];
}

export function OrderPage() {
  const { id = '' } = useParams();
  const order = useApi<Order>(`/api/orders/${id}`);
  const invoice = useApi<{ number: string; total: string }>(`/api/orders/${id}/invoice`);
  return (
    <main>
      <Status error={order.error} loading={!order.data} />
      {order.data && <p>Paid <Money cents={order.data.totalCents} /></p>}
      <ul>{order.data?.items.map((item) => <li key={item.sku}>{item.quantity} × {item.name}</li>)}</ul>
      {invoice.data && <p>Invoice {invoice.data.number}: {invoice.data.total}</p>}
    </main>
  );
}
