import { useQueryClient } from "@tanstack/react-query";
import { useWindowVirtualizer } from "@tanstack/react-virtual";
import { type FormEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { ComposerScrim } from "./composer-scrim.tsx";
import { LegalFooter } from "./legal-footer.tsx";
import { SearchComposer, SearchMasthead } from "./search-composer.tsx";
import { SearchFilters } from "./search-filters.tsx";
import { defaultSearchPreferences, type SearchPreferences } from "./search-preferences.ts";
import {
  readSearchState,
  searchErrorMessage,
  searchHref,
  type SearchMode,
  type SearchState,
} from "./search-state.ts";
import {
  TrademarkResultRow,
  TrademarkResultSummary,
  TrademarkSearchEmptyState,
} from "./trademark-results.tsx";
import { trpcErrorCode } from "./trpc-error-code.ts";
import { useDraft } from "./use-draft.ts";
import { type SearchApi, type SearchPageResult, useSearchResults } from "./use-search-results.ts";

export type { SearchApi } from "./use-search-results.ts";

const matchLabels = { exact: "", partial: "Partial" } as const;
const countFormatter = new Intl.NumberFormat("en-US");
const modePlaceholders = {
  multi: "Search a word mark",
  split: "Search every word combination in a phrase",
  wildcard: "Search a pattern, such as IN * WE TRUST",
} as const;

export function SearchPage({
  api,
  onNavigate,
  onOpenMark,
  onReplacementLoaded,
  preferences = defaultSearchPreferences,
  preferencesLoading = false,
  replacementSourceSearch,
  restoreScrollOffset,
  search,
}: {
  api: SearchApi;
  onNavigate: (href: string, replacementSourceSearch?: string) => void;
  onOpenMark: (serialNumber: string, scrollOffset: number) => void;
  onReplacementLoaded: () => void;
  preferences?: SearchPreferences;
  preferencesLoading?: boolean;
  replacementSourceSearch?: string;
  restoreScrollOffset: number;
  search: string;
}) {
  const state = useMemo(() => readSearchState(search, preferences), [preferences, search]);
  const [draftQuery, setDraftQuery] = useDraft(state.query);
  const pendingQuery = useRef<string | null>(null);
  const queryClient = useQueryClient();
  const resultsRef = useRef<HTMLOListElement>(null);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const restoredEntry = useRef<string | null>(null);

  const {
    conflict,
    data,
    destinationData,
    items,
    query,
    queryKey,
    replacementFailure,
    sourceData,
  } = useSearchResults({ api, preferences, replacementSourceSearch, search, state });
  const restorationKey = `${search}\n${restoreScrollOffset}`;
  // oxlint-disable-next-line react/incompatible-library -- this component is not memoized, so the virtualizer always re-renders it
  const virtualizer = useWindowVirtualizer({
    count: items.length,
    estimateSize: () => (preferences.resultDensity === "compact" ? 84 : 100),
    getItemKey: (index) => items[index]?.serialNumber ?? index,
    initialRect: { height: 640, width: 1200 },
    overscan: 3,
    scrollMargin: resultsRef.current?.offsetTop ?? 0,
    useFlushSync: false,
  });

  useLayoutEffect(() => {
    if (restoredEntry.current === restorationKey || !data) {
      return;
    }
    restoredEntry.current = restorationKey;
    window.scrollTo(0, restoreScrollOffset);
  }, [data, restorationKey, restoreScrollOffset]);

  useLayoutEffect(() => {
    if (!state.query) {
      return;
    }
    document.documentElement.style.setProperty(
      "--page-scroll-padding",
      "calc(var(--topbar-height, 4.5rem) + 7.5rem)"
    );
    return () => {
      document.documentElement.style.removeProperty("--page-scroll-padding");
    };
  }, [state.query]);

  useEffect(() => {
    if (replacementSourceSearch && query.data?.pages[0]?.offset === 0 && !query.isPlaceholderData) {
      onReplacementLoaded();
    }
  }, [onReplacementLoaded, query.data, query.isPlaceholderData, replacementSourceSearch]);

  const { error, fetchNextPage, hasNextPage, isFetchingNextPage } = query;
  useEffect(() => {
    const target = loadMoreRef.current;
    if (!(target && hasNextPage) || error) {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && !isFetchingNextPage) {
          fetchNextPage();
        }
      },
      { rootMargin: "500px 0px" }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [error, fetchNextPage, hasNextPage, isFetchingNextPage]);

  const updateState = useCallback(
    (patch: Partial<SearchState>) => {
      let sourceSearch: string | undefined;
      if (sourceData && !destinationData) {
        sourceSearch = replacementSourceSearch;
      } else if (destinationData && (!query.error || conflict)) {
        sourceSearch = search;
      }
      onNavigate(searchHref({ ...state, ...patch }), sourceSearch);
    },
    [
      conflict,
      destinationData,
      onNavigate,
      query.error,
      replacementSourceSearch,
      search,
      sourceData,
      state,
    ]
  );

  const submitQuery = useCallback(
    (queryValue: string) => {
      if (queryValue === state.query) {
        queryClient.resetQueries({ exact: true, queryKey });
      } else {
        updateState({ query: queryValue });
      }
    },
    [queryClient, queryKey, state.query, updateState]
  );

  useEffect(() => {
    if (preferencesLoading || !pendingQuery.current) {
      return;
    }
    const queryValue = pendingQuery.current;
    pendingQuery.current = null;
    submitQuery(queryValue);
  }, [preferencesLoading, submitQuery]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const queryValue = draftQuery.trim();
    if (!queryValue) {
      return;
    }
    if (preferencesLoading) {
      pendingQuery.current = queryValue;
      return;
    }
    submitQuery(queryValue);
  }

  const total = data?.pages[0]?.total ?? 0;

  return (
    <main
      className={cn(
        "page-shell isolate flex min-h-[calc(100dvh-var(--topbar-height,4.5rem))] flex-col [--search-side-column:clamp(13rem,18vw,16rem)]",
        !state.query && "page-start"
      )}
    >
      <SearchHeader
        draftQuery={draftQuery}
        onDraftChange={setDraftQuery}
        onNavigate={onNavigate}
        onStateChange={updateState}
        onSubmit={submit}
        state={state}
      />

      <SearchNotice
        conflict={conflict}
        error={query.error}
        mode={state.mode}
        onRetry={() => queryClient.resetQueries({ exact: true, queryKey })}
        pending={query.isPending && Boolean(state.query)}
        replacementFailure={replacementFailure}
      />
      {data && !(query.error || query.isPlaceholderData) && total === 0 ? (
        <section aria-label="Search results" className="border-border border-x">
          <SearchCounts result={data.pages[0]} total={0} />
          <TrademarkSearchEmptyState query={state.query} />
        </section>
      ) : null}

      {data && total > 0 && (!query.error || conflict || replacementFailure) ? (
        <section aria-label="Search results" className="border-border border-x">
          <SearchCounts result={data.pages[0]} total={total} />
          <div key={restorationKey}>
            <ol
              aria-label="Trademark results"
              className="relative m-0 w-full list-none p-0"
              ref={resultsRef}
              style={{ height: virtualizer.getTotalSize() }}
            >
              {virtualizer.getVirtualItems().map((virtualRow) => {
                const item = items[virtualRow.index];
                if (!item) {
                  return null;
                }
                return (
                  <TrademarkResultRow
                    contextLabel={matchLabels[item.match]}
                    density={preferences.resultDensity}
                    item={item}
                    key={item.serialNumber}
                    onOpen={onOpenMark}
                    position={{
                      index: virtualRow.index,
                      measureElement: virtualizer.measureElement,
                      scrollMargin: virtualizer.options.scrollMargin,
                      start: virtualRow.start,
                    }}
                    total={total}
                  />
                );
              })}
              <div
                aria-hidden="true"
                className="absolute top-0 left-0 h-px w-full"
                ref={loadMoreRef}
                style={{
                  transform: `translateY(${Math.max(virtualizer.getTotalSize() - 1, 0)}px)`,
                }}
              />
            </ol>
          </div>
          {query.isFetchingNextPage ? (
            <p className="border-border m-0 border-b px-4 py-12 text-base">Loading more results…</p>
          ) : null}
        </section>
      ) : null}
      <LegalFooter />
    </main>
  );
}

function SearchHeader({
  draftQuery,
  onDraftChange,
  onNavigate,
  onStateChange,
  onSubmit,
  state,
}: {
  draftQuery: string;
  onDraftChange: (query: string) => void;
  onNavigate: (href: string) => void;
  onStateChange: (patch: Partial<SearchState>) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  state: SearchState;
}) {
  function startOver() {
    onNavigate("/search");
    window.scrollTo(0, 0);
  }

  return (
    <>
      {state.query ? (
        <h1 className="sr-only">Trademark search results for “{state.query}”</h1>
      ) : (
        <SearchMasthead />
      )}

      <div
        className={cn(
          state.query
            ? "page-start sticky top-[var(--topbar-height,4.5rem)] z-10"
            : "pt-[clamp(1.5rem,4vw,3.5rem)] pb-5"
        )}
      >
        {state.query ? <ComposerScrim /> : null}
        <SearchComposer
          actionLabel="Search"
          activeTool="marks"
          fieldLabel="Search trademarks"
          invalidActionLabel={draftQuery.trim() ? undefined : "Give me a word"}
          maxLength={200}
          name="query"
          onNavigate={onNavigate}
          onStartOver={state.query ? startOver : undefined}
          onSubmit={onSubmit}
          onValueChange={onDraftChange}
          placeholder={modePlaceholders[state.mode]}
          startOverLabel={state.query ? "Start a new search" : undefined}
          value={draftQuery}
        />

        <SearchFilters onChange={onStateChange} state={state} />
      </div>
    </>
  );
}

function SearchCounts({ result, total }: { result?: SearchPageResult; total: number }) {
  return (
    <TrademarkResultSummary
      signals={[
        {
          label: "Live exact",
          value: countFormatter.format(result?.liveMatchCounts.exact ?? 0),
        },
        {
          label: "Live partial",
          value: countFormatter.format(result?.liveMatchCounts.partial ?? 0),
        },
      ]}
      totalLabel={`${countFormatter.format(total)} ${total === 1 ? "result" : "results"}`}
    />
  );
}

function SearchNotice({
  conflict,
  error,
  mode,
  onRetry,
  pending,
  replacementFailure,
}: {
  conflict: boolean;
  error: Error | null;
  mode: SearchMode;
  onRetry: () => void;
  pending: boolean;
  replacementFailure: boolean;
}) {
  const code = trpcErrorCode(error);
  const expectedUnavailable =
    !(conflict || replacementFailure) &&
    (code === "SERVICE_UNAVAILABLE" || code === "UPSTREAM_UNAVAILABLE");
  return (
    <>
      {pending ? (
        <p className="border-border m-0 border-x border-b px-4 py-12 text-base">
          Searching Class 025…
        </p>
      ) : null}
      {error ? (
        <div className="border-border flex items-center justify-between gap-4 border-x border-b px-4">
          <p
            className={cn(
              "text-destructive-foreground m-0 py-8",
              expectedUnavailable && "text-foreground py-4"
            )}
            role="alert"
          >
            {searchErrorMessage(code, conflict, replacementFailure, mode)}
          </p>
          {conflict ? (
            <Button className="pill-button" onClick={onRetry} variant="outline">
              Run search again
            </Button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
