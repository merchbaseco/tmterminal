const apostrophes = "''‘’‛ʻʼ`´′＇";
const tradeSigns = "™℠®©";
const invisibles = String.raw`\u00AD\u0300-\u036F\u061C\u200C-\u200F\u202A-\u202E\u2060\u2066-\u2069\u20D0-\u20FF\uFE00-\uFE0F\uFEFF`;
// WARNING: ICU's [:punct:] leaves out math, currency and picture symbols, so they are listed here.
const separators = String.raw`[:punct:][:space:]$+<=>^|~\u00A2-\u00A9\u00AC\u00AE-\u00B1\u00B4\u00B6\u00B8\u00D7\u00F7\u02C2-\u02C5\u02D2-\u02DF\u200B\u2010-\u2027\u2030-\u205E\u20A0-\u20CF\u2100-\u214F\u2190-\u2BFF\u3000-\u3020\u3030\uFFE0-\uFFEE\uFFFC\uFFFD\U0001F000-\U0001FBFF`;

// WARNING: without the ICU collation these regex classes follow the database's locale and miss non-English letters.
// WARNING: NFKC turns ™ into the letters TM and ´ into a space, so both go before it runs.
export function foldedMatchKeySql(value: string) {
  const trimmed = `btrim(${value})`;
  const withoutApostrophes = `regexp_replace(${trimmed}, '[${apostrophes}]', '', 'g')`;
  const withoutTradeSigns = `regexp_replace(${withoutApostrophes}, '[${tradeSigns}]', ' ', 'g')`;
  const withoutAccents = `normalize(regexp_replace(normalize(${withoutTradeSigns}, NFKD), '[${invisibles}]', '', 'g'), NFKC)`;
  const lowered = `lower(${withoutAccents} collate "und-x-icu")`;
  const plainLetters = `translate(replace(replace(replace(${lowered}, 'ß', 'ss'), 'æ', 'ae'), 'œ', 'oe'), 'øłđı', 'oldi')`;
  const spaced = `btrim(regexp_replace(${plainLetters}, '[${separators}]+', ' ', 'g'), ' ')`;
  const symbolsOnly = `btrim(regexp_replace(${lowered}, '[[:punct:][:space:]]+', ' ', 'g'), ' ')`;
  const raw = `lower(normalize(${trimmed}, NFKC) collate "und-x-icu")`;
  return `coalesce(nullif(${spaced}, ''), nullif(${symbolsOnly}, ''), ${raw}) collate "default"`;
}

export const respellingRowSql = "type_code like 'PM%'";

// WARNING: a plain join on this key makes Postgres refold every respelling. The array makes it use the index.
export function respelledMarksSql(keysQuery: string, singular: boolean) {
  const key = matchKeySql(foldedMatchKeySql("text"), singular);
  return `(select serial_number, text, ${key} as key from mark_goods_services
    where ${respellingRowSql} and ${key} = any(array(${keysQuery})))`;
}

// WARNING: these rules copy Factory's tm_forms.numberless. Change them there first.
export function matchKeySql(folded: string, singular: boolean) {
  return singular ? `singular_match_key(${folded})` : folded;
}
