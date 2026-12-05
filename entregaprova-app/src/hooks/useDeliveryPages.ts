import { useCallback, useState } from "react";
import { listDeliveries, type DeliveryStatus } from "../api/deliveries.ts";
import { useAsyncData } from "./useAsyncData.ts";

export function useDeliveryPages(status?: DeliveryStatus,
  loadPage: ((cursor: string | null, status?: DeliveryStatus) =>
    Promise<Awaited<ReturnType<typeof listDeliveries>> & { cachedAt?: number }>) = listDeliveries,
  refreshSignal?: object) {
  const [filter, setFilter] = useState<{ status?: DeliveryStatus; cursors: Array<string | null> }>({ status, cursors: [null] });
  const cursors = filter.status === status ? filter.cursors : [null];
  if (filter.status !== status) setFilter({ status, cursors });
  const cursor = cursors[cursors.length - 1];
  const load = useCallback(async () => ({ cursor, status, ...await loadPage(cursor, status) }), [cursor, status, loadPage]);
  const { data, error, loading, reload } = useAsyncData(load, false, refreshSignal);
  const page = data?.cursor === cursor && data.status === status ? data : null;
  const nextCursor = page?.nextCursor;

  return {
    data: page?.items ?? null,
    cachedAt: page?.cachedAt,
    error,
    loading: loading || (!error && !page),
    reload,
    firstPage() {
      setFilter({ status, cursors: [null] });
      reload();
    },
    pagination: {
      page: cursors.length,
      previous: cursors.length > 1 ? () => setFilter(current => current === filter ? { status, cursors: cursors.slice(0, -1) } : current) : undefined,
      next: nextCursor ? () => setFilter(current => current === filter ? { status, cursors: [...cursors, nextCursor] } : current) : undefined,
    },
  };
}
