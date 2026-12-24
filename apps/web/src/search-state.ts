import type { inferRouterInputs } from "@trpc/server";

import type { AppRouter } from "../../server/src/api/router.ts";
import { isMarkTypeFilter, type MarkTypeFilter } from "./mark-type-options.ts";
import type { SearchPreferences } from "./search-preferences.ts";

type SearchInput = inferRouterInputs<AppRouter>["marks"]["search"];

export type SearchMode = "multi" | "split" | "wildcard";

export interface SearchState {
  exact: boolean;
  mode: SearchMode;
  partial: boolean;
  query: string;
  registered: "all" | "yes" | "no";
  singular: boolean;
  sort: "relevance" | "newest-activity" | "oldest-activity";
  status: "all" | "live" | "dead";
  type: MarkTypeFilter;
}

export function readSearchState(search: string, preferences: SearchPreferences): SearchState {
  const parameters = new URLSearchParams(search);
  const exactDefault = preferences.defaultMatch !== "partial";
  const partialDefault = preferences.defaultMatch !== "exact";
  const exact = parameters.has("exact") ? parameters.get("exact") !== "false" : exactDefault;
  const partial = parameters.has("partial")
    ? parameters.get("partial") !== "false"
    : partialDefault;
  const mode = parameters.get("mode");
  const registered = parameters.get("registered");
  const sort = parameters.get("sort");
  const status = parameters.get("status");
  const type = parameters.get("type");
  return {
    exact,
    mode: mode === "split" || mode === "wildcard" ? mode : "multi",
    partial: exact || partial ? partial : true,
    query: parameters.get("q")?.trim() ?? "",
    registered:
      registered === "all" || registered === "yes" || registered === "no"
        ? registered
        : preferences.defaultRegistered,
    singular: parameters.get("singular") === "true",
    sort:
      sort === "relevance" || sort === "newest-activity" || sort === "oldest-activity"
        ? sort
        : preferences.defaultSort,
    status:
      status === "all" || status === "live" || status === "dead"
        ? status
        : preferences.defaultStatus,
    type: isMarkTypeFilter(type) ? type : preferences.defaultType,
  };
}

export function searchHref(state: SearchState) {
  const parameters = new URLSearchParams({
    exact: String(state.exact),
    mode: state.mode,
    partial: String(state.partial),
    q: state.query,
    registered: state.registered,
    singular: String(state.singular),
    sort: state.sort,
    status: state.status,
    type: state.type,
  });
  return `/search?${parameters.toString()}`;
}

function matchFor(state: SearchState): "exact" | "partial" | "both" {
  if (state.exact && state.partial) {
    return "both";
  }
  return state.exact ? "exact" : "partial";
}

export function requestFor(
  state: SearchState,
  pageSize: SearchPreferences["pageSize"]
): SearchInput {
  const common = {
    limit: pageSize,
    query: state.query,
    registered: state.registered,
    sort: state.sort,
    status: state.status,
    type: state.type,
  };
  if (state.mode === "multi") {
    return { ...common, match: matchFor(state), mode: "multi", singular: state.singular };
  }
  return state.mode === "split"
    ? { ...common, mode: "split", singular: state.singular }
    : { ...common, mode: "wildcard" };
}

export function searchErrorMessage(
  code: string | null,
  conflict: boolean,
  replacementFailure: boolean,
  mode: SearchMode
) {
  if (conflict) {
    return "Trademark data changed. Run the search again before continuing.";
  }
  if (replacementFailure) {
    return "New search could not be loaded. Previous results are still shown.";
  }
  if (code === "SERVICE_UNAVAILABLE" || code === "UPSTREAM_UNAVAILABLE") {
    return "Search is temporarily unavailable. Try again shortly.";
  }
  if (code === "BAD_REQUEST" && mode === "wildcard") {
    return "A pattern with * needs at least three letters or digits in a row.";
  }
  if (code === "BAD_REQUEST" && mode === "split") {
    return "Split needs at least one word.";
  }
  return "Search could not be loaded.";
}
