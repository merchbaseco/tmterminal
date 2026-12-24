import { ArrowDown01Icon } from "@hugeicons-pro/core-stroke-rounded";
import { HugeiconsIcon } from "@hugeicons/react";
import { useCallback } from "react";

import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "@/components/ui/menu";

interface SearchOption<T extends string> {
  label: string;
  value: T;
}

function SelectChevron() {
  return (
    <HugeiconsIcon
      aria-hidden="true"
      className="text-muted-foreground col-start-2 row-start-2 size-3.5 shrink-0 transition-transform duration-[120ms] ease-out group-data-[popup-open]:rotate-180"
      icon={ArrowDown01Icon}
    />
  );
}

export function SearchOptionSelect<T extends string>({
  label,
  name,
  onValueChange,
  options,
  value,
}: {
  label: string;
  name: string;
  onValueChange: (value: T) => void;
  options: readonly SearchOption<T>[];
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
        className="group border-border hover:bg-accent focus-visible:outline-primary data-[popup-open]:bg-accent grid min-h-16 w-full min-w-0 cursor-pointer grid-cols-[minmax(0,1fr)_auto] grid-rows-[auto_auto] content-center gap-x-3 gap-y-1 border-0 border-r bg-transparent px-4 py-3 text-left text-inherit focus-visible:outline-2 focus-visible:-outline-offset-2 max-[48rem]:border-b"
        name={name}
      >
        <span className="utility-label text-muted-foreground col-span-full min-w-0 overflow-hidden text-ellipsis whitespace-nowrap">
          {label}
        </span>
        <span className="text-foreground min-w-0 overflow-hidden text-base font-semibold text-ellipsis whitespace-nowrap">
          {selected.label}
        </span>
        <SelectChevron />
      </MenuTrigger>
      <MenuPopup
        align="start"
        className="bg-background w-max max-w-[calc(100vw-2rem)] min-w-[max(var(--anchor-width),11rem)] overflow-hidden rounded-none shadow-none before:hidden [&>div]:p-0"
        sideOffset={0}
      >
        <MenuRadioGroup onValueChange={changeValue} value={value}>
          {options.map((option) => (
            <MenuRadioItem
              className="border-border data-[checked]:data-[highlighted]:bg-primary data-[checked]:bg-primary data-[highlighted]:bg-accent data-[checked]:text-primary-foreground min-h-11 rounded-none border-b px-4 py-2.5 whitespace-nowrap last:border-b-0"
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
