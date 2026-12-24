import { ArrowDown01Icon } from "@hugeicons-pro/core-stroke-rounded";
import { HugeiconsIcon } from "@hugeicons/react";
import { useCallback } from "react";

import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "@/components/ui/menu";

interface PreferenceOption<T extends string> {
  label: string;
  value: T;
}

export function AccountPreferenceSelect<T extends string>({
  disabled = false,
  label,
  name,
  onValueChange,
  options,
  value,
}: {
  disabled?: boolean;
  label: string;
  name: string;
  onValueChange: (value: T) => void;
  options: readonly PreferenceOption<T>[];
  value: T;
}) {
  const selected = options.find((option) => option.value === value) ?? options[0];
  const changeValue = useCallback(
    (nextValue: string) => onValueChange(nextValue as T),
    [onValueChange]
  );

  if (!selected) {
    return null;
  }

  return (
    <Menu>
      <MenuTrigger
        aria-label={`${label}: ${selected.label}`}
        className="group text-foreground hover:bg-accent focus-visible:outline-primary data-popup-open:bg-accent flex size-full min-h-20 min-w-0 cursor-pointer items-center justify-between gap-3 rounded-none border-0 bg-transparent px-4 py-3 text-left text-base font-semibold select-none focus-visible:outline-2 focus-visible:-outline-offset-2 max-[40rem]:min-h-14"
        disabled={disabled}
        name={name}
        type="button"
      >
        <span className="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap">
          {selected.label}
        </span>
        <HugeiconsIcon
          aria-hidden="true"
          className="text-muted-foreground size-4 shrink-0 transition-transform duration-[120ms] ease-out group-data-popup-open:rotate-180 sm:size-3.5"
          icon={ArrowDown01Icon}
        />
      </MenuTrigger>
      <MenuPopup
        align="end"
        className="bg-background w-[var(--anchor-width)] max-w-[calc(100vw-2rem)] min-w-44 overflow-hidden rounded-none shadow-none before:hidden [&>div]:p-0"
        sideOffset={0}
      >
        <MenuRadioGroup onValueChange={changeValue} value={value}>
          {options.map((option) => (
            <MenuRadioItem
              className="border-border data-checked:data-highlighted:bg-primary data-checked:bg-primary data-highlighted:bg-accent data-checked:text-primary-foreground min-h-11 rounded-none border-b px-4 py-2.5 text-base whitespace-nowrap last:border-b-0 sm:text-base"
              closeOnClick
              key={option.value}
              value={option.value}
            >
              {option.label}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuPopup>
    </Menu>
  );
}
