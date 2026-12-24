import { type InfiniteData, useInfiniteQuery, useMutation } from "@tanstack/react-query";
import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";
import {
  type FormEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import type { AppRouter } from "../../server/src/api/router.ts";
import {
  CheckOptions,
  type CheckOptionValues,
  defaultCheckOptions,
  submittedCheckOptions,
} from "./check-options.tsx";
import { type HighlightTone, highlightTones } from "./highlight-tones.ts";
import { LegalFooter } from "./legal-footer.tsx";
import { SearchComposer, SearchMasthead } from "./search-composer.tsx";
import { defaultSearchPreferences, type SearchPreferences } from "./search-preferences.ts";
import { TextHighlight } from "./text-highlight.tsx";
import {
  TrademarkEmptyState,
  TrademarkResultRow,
  TrademarkResultSummary,
} from "./trademark-results.tsx";
import { trpcErrorCode } from "./trpc-error-code.ts";

type RouterInputs = inferRouterInputs<AppRouter>;
type RouterOutputs = inferRouterOutputs<AppRouter>;
type BulkCheckInput = RouterInputs["marks"]["bulkCheck"];
type BulkCheckResult = RouterOutputs["marks"]["bulkCheck"];
type BulkCheckItem = BulkCheckResult["queries"][number];
type SearchInput = RouterInputs["marks"]["search"];
type SearchResult = RouterOutputs["marks"]["search"];
interface SearchPageParam {
  expectedDataVersion?: string;
  offset: number;
}

const countFormatter = new Intl.NumberFormat("en-US");
const lineBreakPattern = /\r?\n/u;
const matchLabels = { exact: "", partial: "Partial" } as const;

export interface BulkCheckApi {
  bulkCheck: (input: BulkCheckInput) => Promise<BulkCheckResult>;
  search: (input: SearchInput) => Promise<SearchResult>;
}

export interface BulkCheckRestoreState {
  kind: "bulk";
  options: CheckOptionValues;
  selectedQueryId: string | null;
  value: string;
}

function queriesFrom(value: string) {
  return value
    .split(lineBreakPattern)
    .map((query) => query.trim())
    .filter(Boolean)
    .map((query, index) => ({ id: `line-${index + 1}`, query }));
}

function bulkInvalidActionLabel(queryCount: number) {
  if (queryCount > 100) {
    return "Trim to 100";
  }
  if (queryCount === 0) {
    return "Add a phrase";
  }
}

export function BulkCheckPage({
  api,
  initialState,
  onNavigate,
  onOpenMark,
  preferences = defaultSearchPreferences,
  restoreScrollOffset = 0,
}: {
  api: BulkCheckApi;
  initialState?: BulkCheckRestoreState;
  onNavigate: (href: string) => void;
  onOpenMark: (
    serialNumber: string,
    scrollOffset: number,
    restoreState: BulkCheckRestoreState
  ) => void;
  preferences?: SearchPreferences;
  restoreScrollOffset?: number;
}) {
  const [value, setValue] = useState(initialState ? initialState.value : "");
  const [options, setOptions] = useState<CheckOptionValues>(
    initialState ? initialState.options : defaultCheckOptions
  );
  const [selectedQueryId, setSelectedQueryId] = useState<string | null>(
    initialState?.selectedQueryId ?? null
  );
  const restored = useRef(false);
  const scrollRestored = useRef(false);
  const queries = useMemo(() => queriesFrom(value), [value]);
  const hasTooManyQueries = queries.length > 100;
  const mutation = useMutation({
    mutationFn: (input: BulkCheckInput) => api.bulkCheck(input),
    onSuccess: (result) => {
      setSelectedQueryId((current) =>
        current && result.queries.some((item) => item.id === current)
          ? current
          : (result.queries.find((item) => matchCount(item) > 0)?.id ??
            result.queries[0]?.id ??
            null)
      );
    },
  });
  const selectedQuery =
    mutation.data?.queries.find((item) => item.id === selectedQueryId) ?? mutation.data?.queries[0];
  const selectedQueryIndex = mutation.data?.queries.findIndex(
    (item) => item.id === selectedQuery?.id
  );
  const selectedTone = highlightTones[(selectedQueryIndex ?? 0) % highlightTones.length] ?? "lime";

  useEffect(() => {
    if (!(initialState && !restored.current)) {
      return;
    }
    restored.current = true;
    mutation.mutate({ ...initialState.options, queries: queriesFrom(initialState.value) });
  }, [initialState, mutation]);

  useLayoutEffect(() => {
    if (!(initialState && mutation.data && !scrollRestored.current)) {
      return;
    }
    scrollRestored.current = true;
    window.scrollTo(0, restoreScrollOffset);
  }, [initialState, mutation.data, restoreScrollOffset]);

  const selectQuery = useCallback((id: string) => setSelectedQueryId(id), []);
  const startOver = useCallback(() => {
    mutation.reset();
    setSelectedQueryId(null);
    setValue("");
    window.scrollTo(0, 0);
  }, [mutation]);
  const submit = useCallback(
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (queries.length === 0 || hasTooManyQueries) {
        return;
      }
      mutation.mutate({ ...options, queries });
    },
    [hasTooManyQueries, mutation, options, queries]
  );
  const checkedOptions = submittedCheckOptions(mutation.variables, options);
  const openMark = useCallback(
    (serialNumber: string, scrollOffset: number) =>
      onOpenMark(serialNumber, scrollOffset, {
        kind: "bulk",
        options: checkedOptions,
        selectedQueryId: selectedQuery?.id ?? null,
        value: mutation.data?.queries.map(({ query }) => query).join("\n") ?? value,
      }),
    [checkedOptions, mutation.data?.queries, onOpenMark, selectedQuery?.id, value]
  );
  const recheck = useCallback(
    (nextOptions: CheckOptionValues) => {
      const checkedQueries =
        mutation.data?.queries.map(({ id, query }) => ({ id, query })) ?? queries;
      mutation.mutate({ ...nextOptions, queries: checkedQueries });
    },
    [mutation, mutation.data?.queries, queries]
  );
  const refreshCheck = useCallback(() => recheck(checkedOptions), [checkedOptions, recheck]);
  const changeOptions = useCallback(
    (nextOptions: CheckOptionValues) => {
      setOptions(nextOptions);
      if (mutation.data) {
        recheck(nextOptions);
      }
    },
    [mutation.data, recheck]
  );

  return (
    <main className="page-shell page-start isolate flex min-h-[calc(100dvh-var(--topbar-height,4.5rem))] flex-col [--search-side-column:clamp(13rem,18vw,16rem)]">
      {mutation.data ? <h1 className="sr-only">Bulk trademark check</h1> : <SearchMasthead />}
      <div className={mutation.data ? undefined : "pt-[clamp(1.5rem,4vw,3.5rem)] pb-5"}>
        <SearchComposer
          actionLabel="Bulk check"
          actionPlacement="below"
          activeTool="bulk"
          fieldLabel="Phrases to check"
          invalidActionLabel={bulkInvalidActionLabel(queries.length)}
          loading={mutation.isPending}
          multiline
          name="queries"
          onNavigate={onNavigate}
          onStartOver={mutation.data ? startOver : undefined}
          onSubmit={submit}
          onValueChange={setValue}
          placeholder={"One phrase per line\nSunset Society\nOcean Supply"}
          startOverLabel={mutation.data ? "Check different phrases" : undefined}
          value={value}
        />
        <CheckOptions onChange={changeOptions} value={options} />
        {hasTooManyQueries ? (
          <p className="border-border text-destructive-foreground m-0 border-x border-b px-4 py-3">
            Bulk check accepts up to 100 phrases.
          </p>
        ) : null}
      </div>

      {mutation.error ? (
        <p
          className="border-border text-destructive-foreground m-0 border-x border-b px-4 py-6"
          role="alert"
        >
          Phrases could not be checked. Try again.
        </p>
      ) : null}

      {mutation.data ? (
        <>
          <PhraseNavigator
            onSelect={selectQuery}
            queries={mutation.data.queries}
            selectedId={selectedQuery?.id ?? null}
          />
          {selectedQuery ? (
            <BulkTrademarkResults
              api={api}
              dataVersion={mutation.data.meta.dataVersion}
              item={selectedQuery}
              onConflict={refreshCheck}
              onOpenMark={openMark}
              options={checkedOptions}
              preferences={preferences}
              tone={selectedTone}
            />
          ) : null}
        </>
      ) : null}
      <LegalFooter />
    </main>
  );
}

function PhraseNavigator({
  onSelect,
  queries,
  selectedId,
}: {
  onSelect: (id: string) => void;
  queries: BulkCheckItem[];
  selectedId: string | null;
}) {
  return (
    <section
      aria-label="Checked phrases"
      className="border-border grid grid-cols-[minmax(0,1fr)_var(--search-side-column)] border-x border-b max-[48rem]:grid-cols-1"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-5">
        {queries.map((item, index) => (
          <PhraseSelection
            active={item.id === selectedId}
            item={item}
            key={item.id}
            onSelect={onSelect}
            tone={highlightTones[index % highlightTones.length] ?? "lime"}
          />
        ))}
      </div>
      <div className="border-border flex min-w-[10rem] items-center justify-center border-l px-4 py-3 max-[48rem]:min-w-0 max-[48rem]:justify-start max-[48rem]:border-t max-[48rem]:border-l-0">
        <p className="text-muted-foreground m-0 text-base whitespace-nowrap tabular-nums sm:text-sm">
          {queries.length} {queries.length === 1 ? "phrase" : "phrases"}
        </p>
      </div>
    </section>
  );
}

function PhraseSelection({
  active,
  item,
  onSelect,
  tone,
}: {
  active: boolean;
  item: BulkCheckItem;
  onSelect: (id: string) => void;
  tone: HighlightTone;
}) {
  const select = useCallback(() => onSelect(item.id), [item.id, onSelect]);
  const total = matchCount(item);
  if (total > 0) {
    return (
      <TextHighlight
        active={active}
        label={`${item.query}, ${total} live ${total === 1 ? "match" : "matches"}`}
        onClick={select}
        tone={tone}
        tooltip={`${total} live ${total === 1 ? "match" : "matches"}`}
      >
        {item.query}
      </TextHighlight>
    );
  }
  return (
    <button
      aria-label={`${item.query}, no live matches`}
      aria-pressed={active}
      className={cn(
        "text-muted-foreground decoration-border hover:text-foreground focus-visible:outline-ring cursor-pointer border-0 bg-transparent p-0 font-[650] underline decoration-2 underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2",
        active && "text-foreground decoration-foreground"
      )}
      onClick={select}
      type="button"
    >
      {item.query}
    </button>
  );
}

function BulkTrademarkResults({
  api,
  dataVersion,
  item,
  onConflict,
  onOpenMark,
  options,
  preferences,
  tone,
}: {
  api: BulkCheckApi;
  dataVersion: string;
  item: BulkCheckItem;
  onConflict: () => void;
  onOpenMark: (serialNumber: string, scrollOffset: number) => void;
  options: CheckOptionValues;
  preferences: SearchPreferences;
  tone: HighlightTone;
}) {
  const request = useMemo(
    () =>
      ({
        limit: preferences.pageSize,
        match: "both",
        mode: "multi",
        query: item.query,
        registered: "all",
        singular: options.singular,
        sort: "relevance",
        status: "live",
        type: options.type,
      }) as const,
    [item.query, options.singular, options.type, preferences.pageSize]
  );
  const queryKey = useMemo(
    () => ["marks.bulk-search", dataVersion, request] as const,
    [dataVersion, request]
  );
  const query = useInfiniteQuery<
    SearchResult,
    Error,
    InfiniteData<SearchResult, SearchPageParam>,
    typeof queryKey,
    SearchPageParam
  >({
    getNextPageParam: (lastPage, pages) => {
      const offset = pages.reduce((sum, page) => sum + page.items.length, 0);
      return offset < lastPage.total
        ? { expectedDataVersion: pages[0]?.meta.dataVersion, offset }
        : undefined;
    },
    initialPageParam: { expectedDataVersion: dataVersion, offset: 0 },
    queryFn: ({ pageParam }) =>
      api.search({
        ...request,
        ...(pageParam.expectedDataVersion
          ? { expectedDataVersion: pageParam.expectedDataVersion }
          : {}),
        offset: pageParam.offset,
      }),
    queryKey,
    retry: (failureCount, error) => trpcErrorCode(error) !== "CONFLICT" && failureCount < 2,
    staleTime: Number.POSITIVE_INFINITY,
  });
  const { data } = query;
  const items = data?.pages.flatMap((page) => page.items) ?? [];
  const firstPage = data?.pages[0];
  const total = firstPage?.total ?? 0;
  const conflict = trpcErrorCode(query.error) === "CONFLICT";
  const loadMore = useCallback(() => {
    query.fetchNextPage();
  }, [query.fetchNextPage]);

  return (
    <section aria-label={`Trademark results for ${item.query}`} className="border-border border-x">
      {query.isPending ? (
        <p className="border-border m-0 border-b px-4 py-12 text-base">
          Loading trademark results…
        </p>
      ) : null}
      {query.error ? (
        <div className="border-border flex items-center justify-between gap-4 border-b px-4 py-5">
          <p className="text-destructive-foreground m-0" role="alert">
            {conflict
              ? "Trademark data changed while these results were open."
              : "Results could not be loaded. Try checking the phrases again."}
          </p>
          {conflict ? (
            <Button className="pill-button shrink-0" onClick={onConflict} variant="outline">
              Refresh matches
            </Button>
          ) : null}
        </div>
      ) : null}
      {firstPage && (!query.error || conflict) ? (
        <>
          <TrademarkResultSummary
            signals={[
              {
                label: "Live exact",
                value: countFormatter.format(firstPage.liveMatchCounts.exact),
              },
              {
                label: "Live partial",
                value: countFormatter.format(firstPage.liveMatchCounts.partial),
              },
            ]}
            totalLabel={`${countFormatter.format(total)} ${total === 1 ? "result" : "results"}`}
          />
          {items.length > 0 ? (
            <ol aria-label="Trademark results" className="m-0 w-full list-none p-0">
              {items.map((result) => (
                <TrademarkResultRow
                  contextLabel={matchLabels[result.match]}
                  density={preferences.resultDensity}
                  indicators={[{ label: item.query, tone }]}
                  item={result}
                  key={result.serialNumber}
                  onOpen={onOpenMark}
                  total={total}
                />
              ))}
            </ol>
          ) : (
            <TrademarkEmptyState
              description={`No exact or partial live word marks matched “${item.query}”.`}
              title="No live matches"
            />
          )}
          {query.hasNextPage ? (
            <div className="border-border flex justify-center border-b px-4 py-5">
              <Button
                className="pill-button"
                loading={query.isFetchingNextPage}
                onClick={loadMore}
                variant="outline"
              >
                Load more
              </Button>
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

function matchCount(item: BulkCheckItem) {
  return item.liveMatches.exact + item.liveMatches.partial;
}
