import { useState } from "react";

export function useDraft(saved: string) {
  const [draft, setDraft] = useState(saved);
  const [previous, setPrevious] = useState(saved);
  if (saved !== previous) {
    setPrevious(saved);
    setDraft(saved);
  }
  return [saved === previous ? draft : saved, setDraft] as const;
}
