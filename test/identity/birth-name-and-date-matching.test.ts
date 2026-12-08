/**
 * THE TEST BENCH FOR MATCHING BY BIRTH NAME AND DATE OF BIRTH.
 *
 * ⚠⚠ EVERY CASE BELOW REPRODUCES A SHAPE MET in the readings kept on the
 * server on 07/09/2026: it is the only way to know that the rule holds on what
 * landlords actually upload. Names and dates are fictitious, of the same
 * shape.
 *
 * ⚠ AND THE BENCH COVERS BOTH WAYS. A matching rule is judged as much on what
 * it rejects as on what it accepts: matching two different people would show
 * one person's identity in the other's box, and send a mandate in the wrong
 * name.
 */
import { describe, expect, it } from "vitest";
import { matchIdentityDocumentToPerson } from "../../src/identity/birth-name-and-date-matching.js";

describe("6094: the Gallicised Mexican first name no longer loses the card", () => {
  // The deed bears « Julien FERRANDO-ESCRIBANO, né le 18/03/1941 ».
  const deed = {
    nomNaissance: "FERRANDO-ESCRIBANO",
    prenoms: "Julien",
    dateNaissance: "1941-03-18",
  };
  // The Mexican passport bears « FERRANDO, JULIAN LUIS », read as 16/03/1941.
  const card = {
    nomNaissance: "FERRANDO",
    prenoms: "JULIAN LUIS",
    dateNaissance: "1941-03-16",
    sexe: "M",
  };

  it("matches the card to the principal", () => {
    expect(matchIdentityDocumentToPerson(deed, card).cest).toBe(true);
  });

  it("also says that the birth name is shorter on the document", () => {
    const e = matchIdentityDocumentToPerson(deed, card).ecarts.join(" ");
    expect(e).toContain("FERRANDO-ESCRIBANO");
    expect(e).toContain("nom composé");
  });

  it("does NOT take it for granted: the manager must see the mismatches", () => {
    expect(matchIdentityDocumentToPerson(deed, card).sansReserve).toBe(false);
  });

  it("states the first name mismatch showing both spellings", () => {
    const e = matchIdentityDocumentToPerson(deed, card).ecarts.join(" ");
    expect(e).toContain("Julien");
    expect(e).toContain("JULIAN LUIS");
  });

  it("states the date mismatch, and flags that a single digit separates them", () => {
    const e = matchIdentityDocumentToPerson(deed, card).ecarts.join(" ");
    expect(e).toContain("18/03/1941");
    expect(e).toContain("16/03/1941");
    expect(e).toContain("un seul chiffre");
  });

  it("asks to correct then validate, never to pay for another reading", () => {
    const e = matchIdentityDocumentToPerson(deed, card).ecarts.join(" ");
    expect(e).toContain("validez");
    expect(e).not.toContain("relire");
  });
});

describe("6312: the HERVE / née HOK couple is never confused", () => {
  const husband = { nomNaissance: "HERVE", prenoms: "Jean-François", dateNaissance: "1966-02-11" };
  const wife = {
    nomNaissance: "HOK",
    nomUsage: "HERVE",
    prenoms: "Sreyna",
    dateNaissance: "1984-05-31",
  };
  const husbandCard = {
    nomNaissance: "HERVE",
    prenoms: "JEAN-FRANÇOIS",
    dateNaissance: "1966-02-11",
    sexe: "M",
  };
  const wifeCard = {
    nomNaissance: "HOK",
    nomUsage: "HERVE",
    prenoms: "SREYNA",
    dateNaissance: "1984-05-31",
    sexe: "F",
  };

  it("each card goes to its principal, without the slightest reservation", () => {
    expect(matchIdentityDocumentToPerson(husband, husbandCard).sansReserve).toBe(true);
    expect(matchIdentityDocumentToPerson(wife, wifeCard).sansReserve).toBe(true);
  });

  it("⚠⚠ the HUSBAND's card does NOT match the wife", () => {
    // Yet it bears « HERVE », the wife's MARRIED name: the BIRTH name and the
    // date keep them apart (the agency's correction of 07/09).
    expect(matchIdentityDocumentToPerson(wife, husbandCard).cest).toBe(false);
  });

  it("⚠⚠ the WIFE's card does NOT match the husband", () => {
    expect(matchIdentityDocumentToPerson(husband, wifeCard).cest).toBe(false);
  });
});

describe("6141: a Chinese first name put in the surname field", () => {
  // The deed: « MA, usage GAO, prénoms Shan Yi Nadia, née le 04/11/1982 ».
  const deed = {
    nomNaissance: "MA",
    nomUsage: "GAO",
    prenoms: "Shan Yi Nadia",
    dateNaissance: "1982-11-04",
  };
  // The card as read: the engine put « SHAN YI » in the surname.
  const card = { nomNaissance: "SHAN YI", prenoms: "Nadia", dateNaissance: "1982-11-04", sexe: "F" };

  it("matches anyway: the date agrees to the day", () => {
    expect(matchIdentityDocumentToPerson(deed, card).cest).toBe(true);
  });

  it("says that the name read looks like a first name", () => {
    const e = matchIdentityDocumentToPerson(deed, card).ecarts.join(" ");
    expect(e).toContain("semble être un prénom");
    expect(e).toContain("SHAN YI");
  });

  it("is not taken for granted: the manager opens and validates", () => {
    expect(matchIdentityDocumentToPerson(deed, card).sansReserve).toBe(false);
  });

  it("⚠ but NOT when the date differs: two strangers do not match", () => {
    const other = { nomNaissance: "SHAN YI", prenoms: "Nadia", dateNaissance: "1991-05-06" };
    expect(matchIdentityDocumentToPerson(deed, other).cest).toBe(false);
  });
});

describe("cases where everything agrees: nothing to ask anyone", () => {
  it("6273: BENKHALED, card with the married name HAMIDI", () => {
    const r = matchIdentityDocumentToPerson(
      { nomNaissance: "BENKHALED", prenoms: "Samira Mélina" },
      { nomNaissance: "BENKHALED", nomUsage: "HAMIDI", prenoms: "Samira, Mélina", sexe: "F" }
    );
    expect(r.cest).toBe(true);
    expect(r.sansReserve).toBe(true);
  });

  it("6029: Mme GIRAUD, known to her agency as PELLAN", () => {
    const r = matchIdentityDocumentToPerson(
      { nomNaissance: "GIRAUD", prenoms: "Anne-Claude Valérie" },
      { nomNaissance: "GIRAUD", nomUsage: "PELLAN", prenoms: "Anne, Claude", dateNaissance: "1949-12-07" }
    );
    expect(r.cest).toBe(true);
  });

  it("6836: WANG and XU, two principals, two cards", () => {
    expect(
      matchIdentityDocumentToPerson({ nomNaissance: "WANG", prenoms: "Hao" }, { nomNaissance: "WANG", prenoms: "HAO", sexe: "M" })
        .sansReserve
    ).toBe(true);
    expect(
      matchIdentityDocumentToPerson({ nomNaissance: "XU", prenoms: "Lan" }, { nomNaissance: "XU", prenoms: "LAN", sexe: "F" })
        .sansReserve
    ).toBe(true);
  });
});

describe("what the match REJECTS, which is what makes it safe", () => {
  it("two unrelated birth names", () => {
    expect(
      matchIdentityDocumentToPerson(
        { nomNaissance: "BENKHALED", prenoms: "Samira" },
        { nomNaissance: "TESSIER", prenoms: "Celine" }
      ).cest
    ).toBe(false);
  });

  it("⚠ a brother and a sister: same name, possibly same first name, different sexes", () => {
    expect(
      matchIdentityDocumentToPerson(
        { nomNaissance: "MARTIN", prenoms: "Dominique", sexe: "F" },
        { nomNaissance: "MARTIN", prenoms: "Dominique", sexe: "M" }
      ).cest
    ).toBe(false);
  });

  /**
   * ⚠⚠ THIS TEST FIRST SAID THE OPPOSITE, AND IT WAS CONTRADICTORY.
   *
   * I had written that « SAINT-MARTIN » must not match « MARTIN ». But it is
   * EXACTLY the same shape as « FERRANDO-ESCRIBANO » against « FERRANDO »,
   * which the agency wants matched: one name fitting in the other. No rule can
   * tell the two situations apart; requiring a rejection here meant requiring
   * the loss of every Hispanic card.
   *
   * The honest answer is not to reject, it is to match WITHOUT asserting it:
   * the document is not lost, and the manager sees the mismatch.
   */
  it("⚠ SAINT-MARTIN matches MARTIN, but NEVER without reservation", () => {
    const r = matchIdentityDocumentToPerson(
      { nomNaissance: "MARTIN", prenoms: "Paul" },
      { nomNaissance: "SAINT-MARTIN", prenoms: "Paul" }
    );
    expect(r.cest).toBe(true);
    expect(r.sansReserve).toBe(false);
    expect(r.ecarts.join(" ")).toContain("Nom de naissance");
  });

  it("⚠ two clearly different dates separate two people", () => {
    // Years apart: this is not a slipped transcription.
    expect(
      matchIdentityDocumentToPerson(
        { nomNaissance: "HERVE", dateNaissance: "1966-02-11" },
        { nomNaissance: "HERVE", dateNaissance: "1984-05-31" }
      ).cest
    ).toBe(false);
  });

  it("nothing readable on one side: no random match", () => {
    expect(matchIdentityDocumentToPerson({ nomNaissance: "MARTIN" }, {}).cest).toBe(false);
    expect(matchIdentityDocumentToPerson({}, { nomNaissance: "MARTIN" }).cest).toBe(false);
  });
});

describe("the compound Hispanic name, both ways", () => {
  it("FERRANDO fits in FERRANDO ESCRIBANO", () => {
    expect(matchIdentityDocumentToPerson({ nomNaissance: "FERRANDO ESCRIBANO" }, { nomNaissance: "FERRANDO" }).cest).toBe(true);
  });

  it("and FERRANDO ESCRIBANO is recognised in FERRANDO", () => {
    expect(matchIdentityDocumentToPerson({ nomNaissance: "FERRANDO" }, { nomNaissance: "FERRANDO ESCRIBANO" }).cest).toBe(true);
  });

  it("⚠ but FERRANDO MORENO is NOT FERRANDO ESCRIBANO: two people", () => {
    // File 6094 names its files « Elena maria FERRANDO MORENO » although they
    // contain FERRANDO ESCRIBANO. If the two matched, the file name would win
    // over the content.
    expect(matchIdentityDocumentToPerson({ nomNaissance: "FERRANDO ESCRIBANO" }, { nomNaissance: "FERRANDO MORENO" }).cest).toBe(
      false
    );
  });
});
