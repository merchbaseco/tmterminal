import { type InfiniteData, useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";
import { useMemo } from "react";

import type { AppRouter } from "../../server/src/api/router.ts";
import type { SearchPreferences } from "./search-preferences.ts";
import { readSearchState, requestFor, type SearchState } from "./search-state.ts";
import { trpcErrorCode } from "./trpc-error-code.ts";

type SearchInput = inferRouterInputs<AppRouter>["marks"]["search"];
export type SearchPageResult = inferRouterOutputs<AppRouter>["marks"]["search"];
interface SearchPageParam {
  expectedDataVersion?: string;
  offset: number;
}

export interface SearchApi {
  search: (input: SearchInput) => Promise<SearchPageResult>;
}

export function useSearchResults({
  api,
  preferences,
  replacementSourceSearch,
  search,
  state,
}: {
  api: SearchApi;
  preferences: SearchPreferences;
  replacementSourceSearch?: string;
  search: string;
  state: SearchState;
}) {
  const queryClient = useQueryClient();
  const request = useMemo(
    () => requestFor(state, preferences.pageSize),
    [preferences.pageSize, state]
  );
  const queryKey = useMemo(() => ["marks.search", request] as const, [request]);
  const sourceState = useMemo(() => {
    if (!(state.query && replacementSourceSearch) || replacementSourceSearch === search) {
      return null;
    }
    const source = readSearchState(replacementSourceSearch, preferences);
    return source.query ? source : null;
  }, [preferences, replacementSourceSearch, search, state.query]);
  const sourceQueryKey = useMemo(
    () =>
      sourceState
        ? (["marks.search", requestFor(sourceState, preferences.pageSize)] as const)
        : null,
    [preferences.pageSize, sourceState]
  );
  const sourceQueryState = sourceQueryKey ? queryClient.getQueryState(sourceQueryKey) : undefined;
  const sourceError = sourceQueryState?.error instanceof Error ? sourceQueryState.error : null;
  const sourceData =
    sourceQueryKey && (!sourceError || trpcErrorCode(sourceError) === "CONFLICT")
      ? queryClient.getQueryData<InfiniteData<SearchPageResult, SearchPageParam>>(sourceQueryKey)
      : undefined;
  const destinationData =
    queryClient.getQueryData<InfiniteData<SearchPageResult, SearchPageParam>>(queryKey);
  const query = useInfiniteQuery<
    SearchPageResult,
    Error,
    InfiniteData<SearchPageResult, SearchPageParam>,
    typeof queryKey,
    SearchPageParam
  >({
    enabled: state.query.length > 0,
    gcTime: Number.POSITIVE_INFINITY,
    getNextPageParam: (lastPage, pages) => {
      const offset = pages.reduce((sum, page) => sum + page.items.length, 0);
      return offset < lastPage.total
        ? { expectedDataVersion: pages[0]?.meta.dataVersion, offset }
        : undefined;
    },
    initialPageParam: { expectedDataVersion: undefined as string | undefined, offset: 0 },
    placeholderData: () => sourceData,
    queryFn: ({ pageParam }) =>
      api.search({
        ...request,
        ...(pageParam.expectedDataVersion
          ? { expectedDataVersion: pageParam.expectedDataVersion }
          : {}),
        offset: pageParam.offset,
      }),
    queryKey,
    staleTime: Number.POSITIVE_INFINITY,
  });
  const conflict = trpcErrorCode(query.error) === "CONFLICT";
  const replacementFailure = Boolean(query.error && sourceData && !destinationData && !conflict);
  const data = query.data ?? (replacementFailure ? sourceData : undefined);
  const items = data?.pages.flatMap((page) => page.items) ?? [];
  return {
    conflict,
    data,
    destinationData,
    items,
    query,
    queryKey,
    replacementFailure,
    sourceData,
  };
}
