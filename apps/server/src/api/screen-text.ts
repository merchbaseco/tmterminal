import type {
  MarksService,
  MatchTextsInput,
  MatchTextsResult,
  ScreenedMark,
  ScreenTextInput,
  ScreenTextResult,
  ScreenTextsResult,
} from "./contracts.ts";

export async function screenTexts(
  marks: Pick<MarksService, "match">,
  input: ScreenTextInput | MatchTextsInput
): Promise<ScreenTextResult | ScreenTextsResult> {
  if ("texts" in input) {
    const result = await marks.match(input);
    return {
      meta: result.meta,
      texts: result.texts.map((text) => ({
        id: text.id,
        trademarks: uniqueTrademarks(text.matches),
      })),
    };
  }
  const result = await marks.match({
    singular: input.singular,
    texts: [{ id: "text", text: input.text }],
    type: input.type,
  });
  return {
    meta: result.meta,
    trademarks: uniqueTrademarks(result.texts.flatMap((text) => text.matches)),
  };
}

function uniqueTrademarks(matches: MatchTextsResult["texts"][number]["matches"]) {
  const trademarks = new Map<string, ScreenedMark>();

  for (const trademark of matches.flatMap((match) => match.trademarks)) {
    if (!trademarks.has(trademark.serialNumber) || trademark.respelling === null) {
      trademarks.set(trademark.serialNumber, trademark);
    }
  }

  return [...trademarks.values()];
}
