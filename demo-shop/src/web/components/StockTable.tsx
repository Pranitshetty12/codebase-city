export interface StockRow {
  sku: string;
  name: string;
  onHand: number;
  reorderPoint: number;
}

export function StockTable({ rows }: { rows: StockRow[] }) {
  return (
    <table>
      <thead><tr><th>Product</th><th>In stock</th></tr></thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.sku}>
            <td>{row.name}</td>
            <td>{row.onHand}{row.onHand <= row.reorderPoint ? ' (reorder)' : ''}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
