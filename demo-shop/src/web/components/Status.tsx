export function Status({ error, loading }: { error: string | null; loading: boolean }) {
  if (error) return <p className="notice" role="alert">{error}</p>;
  if (loading) return <p>Loading</p>;
  return null;
}
