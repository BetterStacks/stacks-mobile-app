import { parse } from "graphql";
import { declaredVariables, withSaveSource, SAVE_SOURCE, SAVE_SOURCE_REF } from "@/lib/apollo/saveSource";
import { aiErrorFor, AIUserFacingError, chatErrorText, GENERIC_AI_ERROR, UPGRADE_URL } from "@/lib/ai/errors";
import { MUTATION_ADD_LINK, MUTATION_DELETE_LINK } from "@/lib/api/graphql/mutations";

describe("save source", () => {
  it("fills source and source_ref on save mutations", () => {
    const vars = withSaveSource({ target_url: "https://x.com" }, declaredVariables(MUTATION_ADD_LINK));
    expect(vars).toEqual({ target_url: "https://x.com", source: SAVE_SOURCE, source_ref: SAVE_SOURCE_REF });
    expect(SAVE_SOURCE).toBe("mobile");
  });

  it("keeps a source the caller passed", () => {
    const vars = withSaveSource({ source: "upload" }, declaredVariables(parse("mutation ($source: String) { x(source: $source) }")));
    expect(vars.source).toBe("upload");
  });

  it("leaves other operations alone", () => {
    expect(withSaveSource({ link_id: "1" }, declaredVariables(MUTATION_DELETE_LINK))).toEqual({ link_id: "1" });
  });
});

describe("AI errors", () => {
  it("turns byok_required into an upgrade message", () => {
    const err = aiErrorFor(402, JSON.stringify({ error: "byok_required" }));
    expect(err).toBeInstanceOf(AIUserFacingError);
    expect(chatErrorText(err)).toContain(UPGRADE_URL);
  });

  it("keeps the generic message for unknown failures", () => {
    expect(chatErrorText(aiErrorFor(500, "boom"))).toBe(GENERIC_AI_ERROR);
  });
});
