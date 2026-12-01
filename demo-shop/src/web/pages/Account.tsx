import { Link } from 'react-router';
import { Money } from '../components/Money.tsx';
import { Status } from '../components/Status.tsx';
import { useApi } from '../useApi.ts';

interface Profile {
  name: string;
  company: string | null;
  orders: number;
}

export function Account() {
  const profile = useApi<Profile>('/api/customers/1');
  const orders = useApi<{ items: { id: string; totalCents: number }[] }>('/api/customers/1/orders');
  return (
    <main>
      <Status error={profile.error} loading={!profile.data} />
      <h1>{profile.data?.company ?? profile.data?.name}</h1>
      <ul>{orders.data?.items.map((order) => <li key={order.id}><Link to={`/orders/${order.id}`}><Money cents={order.totalCents} /></Link></li>)}</ul>
    </main>
  );
}
