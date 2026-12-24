// WARNING: without the ICU collation these regex classes follow the database's locale and miss non-English letters.
export function foldedMatchKeySql(value: string) {
  const lowered = `lower(normalize(btrim(${value}), NFKC) collate "und-x-icu")`;
  const withoutApostrophes = `regexp_replace(${lowered}, '[''‘’ʼ]', '', 'g')`;
  const spaced = `regexp_replace(${withoutApostrophes}, '[[:punct:][:space:]]+', ' ', 'g')`;
  return `btrim(${spaced}, ' ') collate "default"`;
}

// WARNING: these rules copy Factory's tm_forms.numberless. Change them there first.
export function matchKeySql(folded: string, singular: boolean) {
  return singular ? `singular_match_key(${folded})` : folded;
}
