import { ArrowDown01Icon } from "@hugeicons-pro/core-stroke-rounded";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { markTypeOptions } from "./mark-type-options.ts";
import { SearchOptionSelect } from "./search-option-select.tsx";
import type { SearchState } from "./search-state.ts";

const registeredOptions = [
  { label: "All", value: "all" },
  { label: "Yes", value: "yes" },
  { label: "No", value: "no" },
] as const;
const sortOptions = [
  { label: "Relevance", value: "relevance" },
  { label: "Newest activity", value: "newest-activity" },
  { label: "Oldest activity", value: "oldest-activity" },
] as const;
const modeOptions = [
  { label: "Multi", value: "multi" },
  { label: "Split", value: "split" },
  { label: "Wildcard", value: "wildcard" },
] as const;
const statusOptions = [
  { label: "All", value: "all" },
  { label: "Live", value: "live" },
  { label: "Dead", value: "dead" },
] as const;

export function SearchFilters({
  onChange,
  state,
}: {
  onChange: (patch: Partial<SearchState>) => void;
  state: SearchState;
}) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const visible = Boolean(state.query);
  return (
    <>
      {visible ? (
        <Button
          aria-controls="search-options"
          aria-expanded={filtersOpen}
          className="pill-button mb-3 hidden w-full max-[48rem]:inline-flex"
          onClick={() => setFiltersOpen((open) => !open)}
          variant="outline"
        >
          Filters and sort
          <HugeiconsIcon
            aria-hidden="true"
            className={cn(
              "text-muted-foreground size-4 transition-transform duration-[120ms] ease-out",
              filtersOpen && "rotate-180"
            )}
            icon={ArrowDown01Icon}
          />
        </Button>
      ) : null}
      <section
        aria-label="Search options"
        className={cn(
          "border-border grid grid-cols-[minmax(0,1fr)_var(--search-side-column)] items-stretch border border-t-0 max-[48rem]:hidden max-[48rem]:grid-cols-2 min-[48rem]:[&_[name=sort]]:border-l",
          filtersOpen && "max-[48rem]:grid"
        )}
        hidden={!visible}
        id="search-options"
      >
        <div className="grid min-w-0 grid-cols-[minmax(6.5rem,0.8fr)_minmax(8.5rem,1.4fr)_repeat(3,minmax(5rem,1fr))] max-[48rem]:contents max-[48rem]:[&_[name=mode]]:col-span-full max-[48rem]:[&_[name=mode]]:border-r-0 min-[48rem]:[&_[name=registered]]:border-r-0">
          <SearchOptionSelect
            label="Mode"
            name="mode"
            onValueChange={(mode) => onChange({ mode })}
            options={modeOptions}
            value={state.mode}
          />
          <div
            aria-labelledby="search-match-label"
            className="border-border [&_input]:accent-primary flex min-h-16 min-w-0 flex-wrap content-center items-center gap-x-4 gap-y-1 border-0 border-r px-4 py-3 max-[48rem]:col-span-full max-[48rem]:border-r-0 max-[48rem]:border-b [&_label]:flex [&_label]:items-center [&_label]:gap-2 [&_label]:text-base [&_label]:font-semibold"
            role="group"
          >
            <span
              className="utility-label text-muted-foreground basis-full"
              id="search-match-label"
            >
              Match
            </span>
            {state.mode === "multi" ? (
              <>
                <label>
                  <input
                    checked={state.exact}
                    disabled={state.exact && !state.partial}
                    name="exact"
                    onChange={(event) => onChange({ exact: event.target.checked })}
                    type="checkbox"
                  />
                  Exact
                </label>
                <label>
                  <input
                    checked={state.partial}
                    disabled={state.partial && !state.exact}
                    name="partial"
                    onChange={(event) => onChange({ partial: event.target.checked })}
                    type="checkbox"
                  />
                  Partial
                </label>
              </>
            ) : null}
            {state.mode === "wildcard" ? (
              <span className="text-muted-foreground text-base font-semibold">
                Whole mark, as written
              </span>
            ) : (
              <label title="Plural words also match singular marks: kitten nuggets finds KITTEN NUGGET.">
                <input
                  checked={state.singular}
                  name="singular"
                  onChange={(event) => onChange({ singular: event.target.checked })}
                  type="checkbox"
                />
                Singular
              </label>
            )}
          </div>
          <SearchOptionSelect
            label="Status"
            name="status"
            onValueChange={(status) => onChange({ status })}
            options={statusOptions}
            value={state.status}
          />
          <SearchOptionSelect
            label="Type"
            name="type"
            onValueChange={(type) => onChange({ type })}
            options={markTypeOptions}
            value={state.type}
          />
          <SearchOptionSelect
            label="Registered"
            name="registered"
            onValueChange={(registered) => onChange({ registered })}
            options={registeredOptions}
            value={state.registered}
          />
        </div>
        <SearchOptionSelect
          label="Sort"
          name="sort"
          onValueChange={(sort) => onChange({ sort })}
          options={sortOptions}
          value={state.sort}
        />
      </section>
    </>
  );
}
