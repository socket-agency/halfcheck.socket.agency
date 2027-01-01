"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { parseTaskFilters, serializeTaskFilters, type TaskFilters } from "@/lib/task-filters";

export function useUrlFilters() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const filters = useMemo(() => parseTaskFilters(searchParams), [searchParams]);

  const latest = useRef(filters);
  useEffect(() => {
    latest.current = filters;
  }, [filters]);

  const setFilters = useCallback(
    (change: TaskFilters | ((current: TaskFilters) => TaskFilters)) => {
      const next = typeof change === "function" ? change(latest.current) : change;
      latest.current = next;
      const query = serializeTaskFilters(next).toString();
      window.history.replaceState(null, "", query ? `${pathname}?${query}` : pathname);
    },
    [pathname],
  );

  return { filters, setFilters, searchParams, pathname };
}
