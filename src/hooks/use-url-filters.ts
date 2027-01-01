"use client";

import { useCallback, useMemo } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { parseTaskFilters, serializeTaskFilters, type TaskFilters } from "@/lib/task-filters";

export function useUrlFilters() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const filters = useMemo(() => parseTaskFilters(searchParams), [searchParams]);

  const setFilters = useCallback(
    (next: TaskFilters) => {
      const query = serializeTaskFilters(next).toString();
      window.history.replaceState(null, "", query ? `${pathname}?${query}` : pathname);
    },
    [pathname],
  );

  return { filters, setFilters, searchParams, pathname };
}
