import { describe, expect, it } from "vitest";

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

describe("⚠⚠ matchCandidateByName, THE ONLY person matching (eighth round, 15/09/2026)", () => {
  const names = ["Jean Pierre MARTIN", "Pierre MARTIN", "Marie DUPONT"];

  it("word for word first (word order does not matter), isSamePerson next and only when there is a single candidate", () => {
    expect(indexMatchedByName(names, "MARTIN Pierre")).toEqual({ index: 1, ambigus: [] });
    expect(indexMatchedByName(names, "Jean Pierre MARTIN")).toEqual({ index: 0, ambigus: [] });
    // One extra middle name, a single candidate that looks alike: that one.
    expect(indexMatchedByName(names, "Marie Anne DUPONT")).toEqual({ index: 2, ambigus: [] });
    // Two candidates look alike, none word for word: nobody, and both are named.
    expect(indexMatchedByName(names, "Pierre Jean Marc MARTIN")).toEqual({ index: -1, ambigus: [0, 1] });
    // Nobody looks alike: nobody, with no ambiguity; an empty name matches nothing.
    expect(indexMatchedByName(names, "Luc PETIT")).toEqual({ index: -1, ambigus: [] });
    expect(indexMatchedByName(names, "")).toEqual({ index: -1, ambigus: [] });
    expect(indexMatchedByName(["", null, "Paul ROUX"], "ROUX Paul")).toEqual({ index: 2, ambigus: [] });
  });

  it("the generic form returns the object, and `ambigus` the objects", () => {
    const items = names.map((n) => ({ n }));
    expect(matchCandidateByName(items, (o) => o.n, "Pierre MARTIN").retenu).toBe(items[1]);
    expect(matchCandidateByName(items, (o) => o.n, "Pierre Jean Marc MARTIN").ambigus).toEqual([items[0], items[1]]);
    expect(matchCandidateByName(items, (o) => o.n, null)).toEqual({ retenu: null, ambigus: [] });
  });
});

describe("⚠⚠ compare two names by WHOLE WORDS, never by substring (sixth round, 15/09/2026)", () => {
  it("nameWords keeps ALL words, without accents, upper case", () => {
    expect(nameWords("De La")).toEqual(["DE", "LA"]);
    expect(nameWords("de la Fontaine")).toEqual(["DE", "LA", "FONTAINE"]);
    expect(nameWords("FERRANDO-ESCRIBANO")).toEqual(["FERRANDO", "ESCRIBANO"]);
    expect(nameWords("Émilie  DUPRÉ")).toEqual(["EMILIE", "DUPRE"]);
    expect(nameWords(null)).toEqual([]);
    expect(nameWords("  ")).toEqual([]);
  });

  it("eitherNameContainsOther: one name is found WHOLE in the other, never truncated or extended", () => {
    expect(eitherNameContainsOther("MA", "EMMA")).toBe(false);
    expect(eitherNameContainsOther("MARTIN", "MARTINEZ")).toBe(false);
    expect(eitherNameContainsOther("LE", "LEVEQUE")).toBe(false);
    expect(eitherNameContainsOther("HE", "HERVE")).toBe(false);
    expect(eitherNameContainsOther("FONTAINE", "DE LA FONTAINE")).toBe(true);
    expect(eitherNameContainsOther("BENKHALED ép. HAMIDI", "BENKHALED")).toBe(true);
    expect(eitherNameContainsOther("DE LA", "DELA")).toBe(true);
    expect(eitherNameContainsOther("MA", "MA")).toBe(true);
    expect(eitherNameContainsOther("", "MA")).toBe(false);
    expect(eitherNameContainsOther(null, undefined)).toBe(false);
  });

  it("sameNameWordForWord: the same words in any order; one more word is another person", () => {
    expect(sameNameWordForWord("Pierre MARTIN", "MARTIN Pierre")).toBe(true);
    expect(sameNameWordForWord("Jean Pierre MARTIN", "Pierre MARTIN")).toBe(false);
    expect(sameNameWordForWord("Émilie Dupré", "EMILIE DUPRE")).toBe(true);
    expect(sameNameWordForWord("", "MARTIN")).toBe(false);
    expect(sameNameWordForWord(null, null)).toBe(false);
  });
});

describe('"SURNAME, GIVEN NAME": the Chinese passport of 6836', () => {
  it('⚠⚠ splits "XU, LAN" and corrects the invented given name "LANL"', () => {
    // The shape the engine actually returned, as the stored reading carries it.
    const idCard: Record<string, unknown> = { nom: "XU, LAN", prenoms: "LANL" };
    expect(splitCommaSeparatedName(idCard)).toEqual(["nom", "prenoms"]);
    expect(idCard.nom).toBe("XU");
    expect(idCard.prenoms).toBe("LAN");
  });

  it('the second passport of the same file: "WANG, HAO"', () => {
    const idCard: Record<string, unknown> = { nom: "WANG, HAO", prenoms: "HAO" };
    // The given name was already right: only the surname changes.
    expect(splitCommaSeparatedName(idCard)).toEqual(["nom"]);
    expect(idCard.nom).toBe("WANG");
    expect(idCard.prenoms).toBe("HAO");
  });

  it("returns the list of what changed, so the screen can say it", () => {
    const idCard: Record<string, unknown> = { nom: "XU", prenoms: "LAN" };
    expect(splitCommaSeparatedName(idCard)).toEqual([]);
  });

  it('⚠ touches NOTHING without a comma: "DE LA TOUR" stays whole', () => {
    const idCard: Record<string, unknown> = { nom: "DE LA TOUR", prenoms: "Marie" };
    expect(splitCommaSeparatedName(idCard)).toEqual([]);
    expect(idCard.nom).toBe("DE LA TOUR");
    expect(idCard.prenoms).toBe("Marie");
  });

  it("⚠ two commas: too ambiguous, we do not pretend to know", () => {
    const idCard: Record<string, unknown> = { nom: "X, Y, Z", prenoms: "Y" };
    expect(splitCommaSeparatedName(idCard)).toEqual([]);
    expect(idCard.nom).toBe("X, Y, Z");
  });

  it("a comma with nothing after it tells nothing", () => {
    const idCard: Record<string, unknown> = { nom: "BENKHALED,", prenoms: "Samira" };
    expect(splitCommaSeparatedName(idCard)).toEqual([]);
    expect(idCard.nom).toBe("BENKHALED,");
  });

  it("extra spaces are collapsed, not the content", () => {
    const idCard: Record<string, unknown> = { nom: "  XU ,  LAN  TING ", prenoms: null };
    expect(splitCommaSeparatedName(idCard)).toEqual(["nom", "prenoms"]);
    expect(idCard.nom).toBe("XU");
    expect(idCard.prenoms).toBe("LAN TING");
  });

  it("a missing surname does nothing", () => {
    const idCard: Record<string, unknown> = { prenoms: "Marie" };
    expect(splitCommaSeparatedName(idCard)).toEqual([]);
  });
});

describe("⚠⚠ the usage name mention in a name label: ONE SINGLE split (rule 13 bis)", () => {
  it('⚠⚠ THE REAL CASE OF 6273: "BENKHALED ép. HAMIDI": birth name BENKHALED, usage name HAMIDI', () => {
    // The stored reading of 6273 puts the spouse mention in the surname field;
    // the machine readable zone only carries BENKHALED.
    expect(usageNameMention("BENKHALED ép. HAMIDI")).toEqual({ avant: "BENKHALED", mention: "ép.", apres: "HAMIDI" });
    expect(birthNameFromNameLabel("BENKHALED ép. HAMIDI")).toBe("BENKHALED");
    expect(usageNameFromNameLabel("BENKHALED ép. HAMIDI")).toBe("HAMIDI");
  });

  it('"ép. GAO" on the usage name line (6141): the mention is not the name', () => {
    expect(usageNameMention("ép. GAO")).toEqual({ avant: "", mention: "ép.", apres: "GAO" });
    expect(usageNameFromNameLabel("ép. GAO")).toBe("GAO");
    expect(birthNameFromNameLabel("ép. GAO")).toBe("");
    expect(usageNameFromNameLabel("épouse GAO")).toBe("GAO");
    expect(usageNameFromNameLabel("veuve MARTIN")).toBe("MARTIN");
  });

  it('"DURAND née PETIT": the reverse, DURAND is the usage name and PETIT the birth name', () => {
    expect(birthNameFromNameLabel("DURAND née PETIT")).toBe("PETIT");
    expect(usageNameFromNameLabel("DURAND née PETIT")).toBe("DURAND");
  });

  it("a label without a mention is a whole name, and says nothing about a usage name", () => {
    expect(usageNameMention("DE LA")).toEqual({ avant: "DE LA", mention: null, apres: "" });
    expect(birthNameFromNameLabel("DE LA")).toBe("DE LA");
    expect(usageNameFromNameLabel("DE LA")).toBeNull();
    // A name that CONTAINS the letters of a mention does not carry one:
    // "DEPUIS", "LEVEQUE", "NEEL" stay whole.
    expect(usageNameFromNameLabel("NEEL")).toBeNull();
    expect(usageNameMention("LEVEQUE")).toEqual({ avant: "LEVEQUE", mention: null, apres: "" });
    expect(usageNameMention(null)).toEqual({ avant: "", mention: null, apres: "" });
    expect(usageNameMention("")).toEqual({ avant: "", mention: null, apres: "" });
  });
});
