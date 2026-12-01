import { Money } from '../components/Money.tsx';
import { Status } from '../components/Status.tsx';
import { useApi } from '../useApi.ts';

export function Reports() {
  const sales = useApi<{ units: number; categories: { slug: string; units: number }[] }>('/api/reports/sales');
  const stock = useApi<{ valueCents: number }>('/api/reports/stock');
  const tax = useApi<{ taxCents: number }>('/api/reports/tax');
  return (
    <main>
      <Status error={sales.error ?? stock.error ?? tax.error} loading={!sales.data} />
      <ul>{sales.data?.categories.map((row) => <li key={row.slug}>{row.slug}: {row.units}</li>)}</ul>
      {stock.data && <p>Stock value <Money cents={stock.data.valueCents} /></p>}
      {tax.data && <p>Tax <Money cents={tax.data.taxCents} /></p>}
    </main>
  );
}
