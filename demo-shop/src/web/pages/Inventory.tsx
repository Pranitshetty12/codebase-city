import { Status } from '../components/Status.tsx';
import { StockTable } from '../components/StockTable.tsx';
import type { StockRow } from '../components/StockTable.tsx';
import { useApi } from '../useApi.ts';

export function Inventory() {
  const levels = useApi<{ items: StockRow[] }>('/api/inventory');
  const low = useApi<{ items: { sku: string; onHand: number }[] }>('/api/inventory/low');
  return (
    <main>
      <Status error={levels.error} loading={!levels.data} />
      <p>{low.data?.items.length ?? 0} products need ordering</p>
      {levels.data && <StockTable rows={levels.data.items} />}
    </main>
  );
}
