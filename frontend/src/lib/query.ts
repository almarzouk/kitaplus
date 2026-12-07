"use client";

import { useQuery, type UseQueryOptions } from "@tanstack/react-query";
import { api, page, type Page, type Query } from "./api";
import { useFacility } from "./facility";

/** GET mit Hülle { data }; die gewählte Einrichtung gehört zum Cache-Schlüssel. */
export function useApi<T>(path: string | null, query?: Query, opts: Omit<UseQueryOptions<T>, "queryKey" | "queryFn"> = {}) {
  const { facility } = useFacility();
  return useQuery<T>({
    ...opts,
    queryKey: [path, query ?? {}, facility?.id ?? null],
    queryFn: () => api<T>(path!, { query }),
    enabled: path !== null && opts.enabled !== false,
  });
}

/** GET mit Seiten { data, meta } */
export function usePaged<T>(path: string, query?: Query) {
  const { facility } = useFacility();
  return useQuery<Page<T>>({
    queryKey: [path, query ?? {}, facility?.id ?? null, "paged"],
    queryFn: () => page<T>(path, query),
    placeholderData: (prev) => prev,
  });
}
