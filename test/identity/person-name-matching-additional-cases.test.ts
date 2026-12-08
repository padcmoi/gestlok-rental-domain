import { describe, it, expect } from "vitest";
import {
  matchCandidateByName,
  indexMatchedByName,
  sameNameWordForWord,
  usageNameMention,
  nameWords,
  eitherNameContainsOther,
  birthNameFromNameLabel,
  usageNameFromNameLabel,
  splitCommaSeparatedName,
} from "../../src/identity/person-name-matching";

describe("⚠⚠ the usage name mention in a name label: ONE SINGLE split (rule 13 bis)", () => {
  it('⚠⚠ A LABEL STARTING WITH "NÉE" CARRIES NO USAGE NAME: the field stays empty', () => {
    // The reading of a card sometimes returns only the line "NÉE PETIT": the
    // document gives the BIRTH name and nothing else. The mention is
    // there, but there is nothing BEFORE it. Returning an empty string would set an
    // empty usage name on the MyNotary record, printed in the mandate as
    // a married name the card writes nowhere.
    expect(usageNameMention("née PETIT")).toEqual({ avant: "", mention: "née", apres: "PETIT" });
    expect(usageNameFromNameLabel("née PETIT")).toBeNull();
    expect(usageNameFromNameLabel("NEE PETIT")).toBeNull();
    // The birth name can be read: it is all the label gives.
    expect(birthNameFromNameLabel("née PETIT")).toBe("PETIT");
    // And the spouse mention opening the label keeps its usage
    // name: what FOLLOWS "ép." is the married name.
    expect(usageNameFromNameLabel("ép. HAMIDI")).toBe("HAMIDI");
  });
});
