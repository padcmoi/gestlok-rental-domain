import { describe, expect, it } from "vitest";
import { gp1ReceivedItems, gp1PrincipalError, isNegativeGp1Answer } from "../../src/gp1/gp1-received-items";

/**
 * WHAT GP1 PROVIDES, AND THE DEED DOES NOT SAY.
 *
 * The agency's correction, 01/09/2026. I had written that only one thing did not
 * come from the deed: whether the property is let. The agency corrected me: there are
 * other things, like buy-to-let investment, the high-demand zone, the rental
 * permit, the rent freeze, etc.
 *
 * Each drives something in the mandate, and no deed carries them.
 */

describe("the state of items received from GP1", () => {
  it("a GP1 silence is not a 'no': it is an open question", () => {
    const e = gp1ReceivedItems({});
    expect(e.renseignes).toBe(0);
    // Each missing item says WHY it matters, instead of a silent dash.
    expect(e.manquants.length).toBeGreaterThan(0);
    for (const m of e.manquants) expect(m.siAbsent).toBeTruthy();
  });

  it("a declared rental permit says what it drives", () => {
    const e = gp1ReceivedItems({ permisLouerDeclare: true });
    const permit = e.elements.find((x) => x.cle === "permisLouerDeclare")!;
    expect(permit.valeur).toBe("oui : permis de louer");
    expect(permit.consequence).toContain("autorisation");
  });

  /**
   * THE AGENCY'S ORDER, 14/09/2026: the rental permit box covers two distinct cases,
   * the rental permit and the rental declaration. No is no for both; yes must
   * say "yes, rental permit" or "yes, rental declaration".
   */
  describe("rental permit OR rental declaration: the box says which", () => {
    it("declaration only: 'oui : déclaration de mise en location', with its own consequence", () => {
      const e = gp1ReceivedItems({ permisLouerDeclare: false, declarationMiseEnLocationDeclaree: true });
      const c = e.elements.find((x) => x.cle === "permisLouerDeclare")!;
      expect(c.valeur).toBe("oui : déclaration de mise en location");
      expect(c.consequence).toContain("quinze jours");
      expect(c.consequence).not.toContain("autorisation préalable");
    });

    it("permit only: 'oui : permis de louer', the prior authorization", () => {
      const e = gp1ReceivedItems({ permisLouerDeclare: true, declarationMiseEnLocationDeclaree: false });
      const c = e.elements.find((x) => x.cle === "permisLouerDeclare")!;
      expect(c.valeur).toBe("oui : permis de louer");
      expect(c.consequence).toContain("autorisation préalable");
      expect(c.consequence).not.toContain("quinze jours");
    });

    it("both: both are named, in that order", () => {
      const e = gp1ReceivedItems({ permisLouerDeclare: true, declarationMiseEnLocationDeclaree: true });
      const c = e.elements.find((x) => x.cle === "permisLouerDeclare")!;
      expect(c.valeur).toBe("oui : permis de louer et déclaration de mise en location");
      expect(c.consequence).toContain("autorisation préalable");
      expect(c.consequence).toContain("quinze jours");
    });

    it("'non' applies to both, and stays a no (grey box)", () => {
      const e = gp1ReceivedItems({ permisLouerDeclare: false, declarationMiseEnLocationDeclaree: false });
      const c = e.elements.find((x) => x.cle === "permisLouerDeclare")!;
      expect(c.valeur).toBe("non");
      expect(isNegativeGp1Answer(c.valeur)).toBe(true);
      expect(c.consequence).toBeNull();
    });

    it("older decisions without the declaration: a permit at no stays 'non'", () => {
      const e = gp1ReceivedItems({ permisLouerDeclare: false });
      expect(e.elements.find((x) => x.cle === "permisLouerDeclare")!.valeur).toBe("non");
    });

    it("GP1 silent on both: the box stays empty, with its reason", () => {
      const e = gp1ReceivedItems({});
      const c = e.manquants.find((x) => x.cle === "permisLouerDeclare")!;
      expect(c.valeur).toBeNull();
      expect(c.siAbsent).toContain("déclaration");
    });
  });

  /**
   * THE AGENCY'S FINDING, 14/09/2026, file 6718: "the file is marked not let from
   * GP1, while it is let". GP1's tenant table has Agathe BOUVET, the file record
   * says "not let". The box says where its answer comes from, and what is wrong
   * in GP1.
   */
  describe("'let' according to GP1's tenant table, and the contradicting record", () => {
    const location = {
      dApres: "table des locataires" as const,
      ficheContredite: true,
      locataires: [{ prenom: "Agathe", nom: "BOUVET" }],
    };

    it("the box says yes, names the table and the tenant", () => {
      const e = gp1ReceivedItems({ bienActuellementLoue: true }, { location });
      const c = e.elements.find((x) => x.cle === "bienActuellementLoue")!;
      expect(c.valeur).toBe("oui");
      expect(c.complement).toBe("d'après la table des locataires de GP1 : Agathe BOUVET");
    });

    it("and says in red it is a GP1 data ANOMALY to fix (the agency, 14/09)", () => {
      const e = gp1ReceivedItems({ bienActuellementLoue: true }, { location });
      const c = e.elements.find((x) => x.cle === "bienActuellementLoue")!;
      expect(c.alerte).toMatch(/^Anomalie dans les données GP1/);
      expect(c.alerte).toContain("non loué");
      expect(c.alerte).toContain("Agathe BOUVET");
      expect(c.alerte).toContain("pas normal");
      expect(c.alerte).toContain("corriger");
    });

    it("when the file record answers itself, no complement and no alert", () => {
      const e = gp1ReceivedItems(
        { bienActuellementLoue: true },
        { location: { dApres: "fiche du dossier", ficheContredite: false } }
      );
      const c = e.elements.find((x) => x.cle === "bienActuellementLoue")!;
      expect(c.complement ?? null).toBeNull();
      expect(c.alerte ?? null).toBeNull();
    });
  });

  it("rent control exposes the landlord: the consequence is written", () => {
    const e = gp1ReceivedItems({ encadrementLoyerDeclare: true });
    const rentControl = e.elements.find((x) => x.cle === "encadrementLoyerDeclare")!;
    expect(rentControl.consequence).toContain("plafond");
  });

  it("rental investment changes the caps, and says so", () => {
    const e = gp1ReceivedItems({ dispositifFiscal: true });
    const taxScheme = e.elements.find((x) => x.cle === "dispositifFiscal")!;
    expect(taxScheme.valeur).toBe("oui");
    expect(taxScheme.consequence).toContain("plafonds");
  });

  it("the high-demand zone comes from the property, not the decisions", () => {
    const e = gp1ReceivedItems({}, { zoneTendue: true });
    const zone = e.elements.find((x) => x.cle === "zoneTendue")!;
    expect(zone.valeur).toBe("oui");
    expect(zone.consequence).toContain("honoraires");
  });

  it("a let property makes the lease and the inventory required", () => {
    const e = gp1ReceivedItems({ bienActuellementLoue: true });
    const isLet = e.elements.find((x) => x.cle === "bienActuellementLoue")!;
    expect(isLet.consequence).toContain("bail");
  });

  it("a furnished lease recalls the furniture decree", () => {
    const e = gp1ReceivedItems({ typeBail: "meuble" });
    const lease = e.elements.find((x) => x.cle === "typeBail")!;
    expect(lease.consequence).toContain("requalifie");
  });

  it("an unfilled pending procedure is NOT flagged as missing", () => {
    // It means "there is none". Flagging it would send people searching for nothing.
    const e = gp1ReceivedItems({});
    expect(e.manquants.map((m) => m.cle)).not.toContain("proceduresEnCours");
    // Whereas the high-demand zone skews fees if left unsaid.
    expect(e.manquants.map((m) => m.cle)).toContain("zoneTendue");
  });

  it("amounts are made readable, with their unit", () => {
    const e = gp1ReceivedItems({ loyerMensuel: "720", chargesMensuelles: "45" });
    expect(e.elements.find((x) => x.cle === "loyerMensuel")!.valeur).toBe("720 €");
    expect(e.elements.find((x) => x.cle === "chargesMensuelles")!.valeur).toBe("45 €");
  });
});

/**
 * "WHEN YOU SAY IT IS INFERRED FROM THE TOWN, WHY NOT DO IT?"
 *
 * The agency's question, 04/09/2026, on a screen showing "GP1 does not say" for
 * the high-demand zone, explained only by "inferred from the town". The
 * function already received the town and ignored it.
 *
 * Measured in production since: every file carries the town AND the
 * postcode, and the official list decides for all. None should stay unanswered.
 */
describe("the high-demand zone is inferred from the town", () => {
  const highDemandZoneOf = (property: Record<string, unknown>) =>
    gp1ReceivedItems({}, property).elements.find((e) => e.cle === "zoneTendue")!;

  it("Paris is in a high-demand zone, and the screen says so without asking", () => {
    const e = highDemandZoneOf({ ville: "PARIS", codePostal: "75015" });
    expect(e.valeur).toBe("oui");
    expect(e.origine).toBe("la commune");
  });

  it("a town absent from the list answers 'non', it is not a silence", () => {
    const inside = highDemandZoneOf({ ville: "SAULX LES CHARTREUX", codePostal: "91160" });
    expect(inside.valeur).toBe("oui");
    const outside = highDemandZoneOf({ ville: "AMBERIEU EN BUGEY", codePostal: "01500" });
    expect(outside.valeur).toBe("non");
    expect(outside.origine).toBe("la commune");
  });

  /**
   * THE TWO CATEGORIES ARE NOT EQUIVALENT, and confusing them would announce a
   * one-month notice that does not apply. Category 2, "tourist and high-demand",
   * only has tax effects.
   */
  it("'tourist and high-demand' is NOT the notice-period high-demand zone", () => {
    const e = highDemandZoneOf({ ville: "DIVONNE LES BAINS", codePostal: "01220" });
    expect(e.valeur).toContain("non");
    expect(e.valeur).toContain("touristique");
    expect(e.consequence).toContain("PAS de préavis réduit");
  });

  it("GP1 keeps priority when it has answered", () => {
    // Human input can carry local knowledge the list lacks: the computation
    // fills a silence, it never replaces an answer.
    const e = highDemandZoneOf({ ville: "AMBERIEU EN BUGEY", codePostal: "01500", zoneTendue: true });
    expect(e.valeur).toBe("oui");
    expect(e.origine).toBe("GP1");
  });

  it("without a postcode, no guessing: several towns share the same name", () => {
    const e = highDemandZoneOf({ ville: "SAINT MARTIN", codePostal: null });
    expect(e.valeur).toBeNull();
    expect(e.origine).toBeNull();
    expect(e.siAbsent).toContain("code postal");
  });

  it("the other items say they come from GP1", () => {
    const state = gp1ReceivedItems({ bienActuellementLoue: true }, {});
    const isLet = state.elements.find((e) => e.cle === "bienActuellementLoue")!;
    expect(isLet.origine).toBe("GP1");
    // And an item GP1 leaves out has no source at all: nothing filled it.
    const lease = state.elements.find((e) => e.cle === "typeBail")!;
    expect(lease.origine).toBeNull();
  });

  /**
   * THE HIGH-DEMAND ZONE IS NO LONGER AMONG THE MISSING once the town has
   * answered: listing it would send people after information already known.
   */
  it("once inferred, it is no longer among what remains to decide", () => {
    const state = gp1ReceivedItems({}, { ville: "PARIS", codePostal: "75015" });
    expect(state.manquants.map((m) => m.cle)).not.toContain("zoneTendue");
  });
});

/**
 * WHAT GP1 KNOWS BEFORE ANY READING, SHOWN FIRST.
 *
 * The agency's order, 04/09/2026, on a screen warning that the title deed was not
 * read yet: take the items from GP (principals' names, their address, the
 * property's address), then "add these boxes at the top".
 */
describe("principals and addresses, which GP1 carries from the first second", () => {
  const state = () =>
    gp1ReceivedItems(
      {},
      {
        adresse: "8 bis rue des Lilas",
        codePostal: "00001",
        ville: "EXAMPLEVILLE",
        mandants: [
          { nom: "Haoran HAN", adresse: "5 allée des Platanes", codePostal: "00002", ville: "SAINT-EXEMPLE" },
          { nom: "Odile HAN", adresse: "21 rue Mistral", codePostal: "00003", ville: "EXEMPLE-SUR-MER" },
        ],
      }
    );

  /**
   * ONE BOX PER PRINCIPAL, EACH WITH ITS ADDRESS. The agency's order, 04/09/2026:
   * one box per principal, each address below, then the let property's address.
   * A single box listing both names, followed by a single "main principal's
   * address", suggested they necessarily share a home.
   */
  it("each principal has THEIR box, with THEIR address", () => {
    const items = state().elements.filter((e) => e.cle.startsWith("mandantGp1#"));
    expect(items).toHaveLength(2);
    expect(items[0].valeur).toBe("Haoran HAN");
    expect(items[0].complement).toBe("5 allée des Platanes, 00002 SAINT-EXEMPLE");
    expect(items[1].valeur).toBe("Odile HAN");
    expect(items[1].complement).toBe("21 rue Mistral, 00003 EXEMPLE-SUR-MER");
    expect(items[1].libelle).toContain("Mandant 2");
  });

  /**
   * NAME AND ADDRESS ARE NO LONGER GLUED, AND THE EM DASH IS GONE.
   *
   * The agency's request, 05/09/2026: "put the name on one line and the address on
   * another". Both lived in one string separated by an EM dash (forbidden
   * everywhere, rule 27), so the line wrapped anywhere, mid-postcode.
   *
   * This test locks both: the split AND the character's absence.
   */
  it("no em dash remains in what GP1 gives us", () => {
    const full = state()
      .elements.flatMap((e) => [e.valeur, e.complement, e.libelle, e.consequence, e.siAbsent])
      .filter((v) => typeof v === "string")
      .join(" ");
    expect(full).not.toContain("\u2014");
    expect(full).not.toContain("–");
  });

  it("a principal without an address keeps their name alone, no empty line", () => {
    const without = gp1ReceivedItems(
      {},
      { mandants: [{ nom: "Jean MARTIN", adresse: null, codePostal: null, ville: null }] }
    ).elements.find((e) => e.cle === "mandantGp1#0")!;
    expect(without.valeur).toBe("Jean MARTIN");
    expect(without.complement ?? null).toBeNull();
  });

  it("the property address reads as one block, without extra commas", () => {
    const a = state().elements.find((e) => e.cle === "adresseBienGp1")!;
    expect(a.valeur).toBe("8 bis rue des Lilas, 00001 EXAMPLEVILLE");
  });

  it("principals come FIRST, the property address right after", () => {
    const keys = state()
      .elements.slice(0, 3)
      .map((e) => e.cle);
    expect(keys).toEqual(["mandantGp1#0", "mandantGp1#1", "adresseBienGp1"]);
  });

  /**
   * NO COMPARISON WITH THE ID CARD ADDRESS. I had started, and the agency stopped
   * me: "the ID card is often at the wrong address." A card is kept ten years
   * and not renewed on each move.
   */
  it("an address identical to the property's raises NO alert", () => {
    const sameAddress = gp1ReceivedItems(
      {},
      {
        adresse: "40 Rue Albertine",
        codePostal: "00001",
        ville: "Exampleville",
        mandants: [{ nom: "Yannick MARTIN", adresse: "40 Rue Albertine", codePostal: "00001", ville: "Exampleville" }],
      }
    );
    const c = sameAddress.elements.find((e) => e.cle === "mandantGp1#0")!;
    expect(c.consequence).not.toContain("vérifier");
    expect(c.consequence).toContain("signe le mandat");
  });

  it("a principal without an address is still named, and says so", () => {
    const withoutAddress = gp1ReceivedItems({}, { mandants: [{ nom: "Marc DUPONT" }] });
    const c = withoutAddress.elements.find((e) => e.cle === "mandantGp1#0")!;
    expect(c.valeur).toBe("Marc DUPONT");
    expect(c.consequence).toContain("ne porte pas son adresse");
  });

  it("a silent record says so, and makes up no empty address", () => {
    const empty = gp1ReceivedItems({}, {});
    expect(empty.elements.find((e) => e.cle === "adresseBienGp1")!.valeur).toBeNull();
    expect(empty.elements.find((e) => e.cle === "mandantsGp1")!.valeur).toBeNull();
  });
});

/**
 * A "NO" IS READ BUT DRIVES NOTHING (the agency, 11/09/2026): too much green to
 * tell things apart at a glance. The word stays green, the box turns grey.
 * The rule lives here so the screen does not guess it.
 */
describe("a GP1 'non' is not significant", () => {
  it("recognizes the no, whatever its case", () => {
    expect(isNegativeGp1Answer("non")).toBe(true);
    expect(isNegativeGp1Answer(" Non ")).toBe(true);
    expect(isNegativeGp1Answer("NON")).toBe(true);
  });

  it("but neither a yes, nor a silence, nor a value", () => {
    expect(isNegativeGp1Answer("oui")).toBe(false);
    expect(isNegativeGp1Answer(null)).toBe(false);
    expect(isNegativeGp1Answer(undefined)).toBe(false);
    expect(isNegativeGp1Answer("")).toBe(false);
    expect(isNegativeGp1Answer("635 €")).toBe(false);
    expect(isNegativeGp1Answer("non meublé")).toBe(false);
  });

  it("the record's false booleans become that 'non'", () => {
    const e = gp1ReceivedItems({ bienActuellementLoue: false }, {});
    const isLet = e.elements.find((x) => x.cle === "bienActuellementLoue")!;
    expect(isLet.valeur).toBe("non");
    expect(isNegativeGp1Answer(isLet.valeur)).toBe(true);
  });
});

/**
 * GP1 CARRIES A PERSON, THE DEED NAMES A COMPANY (6963, 11/09/2026).
 *
 * In that case, say there is an error in GP, that the owner is an SCI and that
 * the person entered in GP is its manager. In red, under the GP1 box.
 */
describe("the GP1 error when the manager is entered in place of her SCI", () => {
  const SCI = { nom: "SCI HDV", gerant: { nom: "LE NY Isabelle", qualite: "Gérante" }, kbisLu: true };

  it("names the company, the management, and says GP1 must be fixed", () => {
    const a = gp1PrincipalError("ISABELLE LE NY", SCI)!;
    expect(a).toContain("Erreur dans GP1");
    expect(a).toContain("le bien appartient à la société SCI HDV");
    expect(a).toContain("ISABELLE LE NY en assure la gérance d'après le Kbis (Gérante)");
    expect(a).toContain("La fiche GP1 devrait porter la société");
  });

  it("no gender guessing: the Kbis prints 'Gérant' for a female manager", () => {
    const a = gp1PrincipalError("Isabelle LE NY", {
      nom: "SCI HDV",
      gerant: { nom: "LE NY Isabelle, Maela, Mathilde", qualite: "Gérant - Associé indéfiniment responsable" },
      kbisLu: true,
    })!;
    expect(a).toContain("en assure la gérance d'après le Kbis (Gérant - Associé indéfiniment responsable)");
    expect(a).toContain("représentée par cette personne");
    expect(a).not.toMatch(/par lui|par elle|le gérant d'après|la gérante d'après/);
  });

  it("a person absent from the Kbis: say so, do not guess", () => {
    const a = gp1PrincipalError("Jeanne MARTIN", SCI)!;
    expect(a).toContain("le Kbis nomme LE NY Isabelle (Gérante)");
    expect(a).toContain("Jeanne MARTIN n'apparaît ni à l'acte ni au Kbis");
  });

  it("without a read Kbis, say where to check", () => {
    const a = gp1PrincipalError("ISABELLE LE NY", { nom: "SCI HDV", gerant: null, kbisLu: false })!;
    expect(a).toContain("Vérifiez le Kbis : si ISABELLE LE NY en est le gérant");
    const b = gp1PrincipalError("ISABELLE LE NY", { nom: "SCI HDV", gerant: null, kbisLu: true })!;
    expect(b).toContain("Le Kbis lu ne nomme aucun gérant");
  });

  it("nothing to say when GP1 already carries the company, or the deed names no company", () => {
    expect(gp1PrincipalError("SCI HDV", SCI)).toBeNull();
    expect(gp1PrincipalError("HDV", SCI)).toBeNull();
    expect(gp1PrincipalError("ISABELLE LE NY", null)).toBeNull();
    expect(gp1PrincipalError("", SCI)).toBeNull();
  });

  it("and the alert lands on the GP1 principal's box", () => {
    const e = gp1ReceivedItems(
      {},
      {
        mandants: [{ nom: "ISABELLE LE NY", adresse: "6 Allée des Ajoncs", codePostal: "00001", ville: "Exampleville" }],
        societeDeLActe: SCI,
      }
    );
    const c = e.elements.find((x) => x.cle === "mandantGp1#0")!;
    expect(c.valeur).toBe("ISABELLE LE NY");
    expect(c.alerte).toContain("Erreur dans GP1");
    const without = gp1ReceivedItems({}, { mandants: [{ nom: "ISABELLE LE NY" }] });
    expect(without.elements.find((x) => x.cle === "mandantGp1#0")!.alerte).toBeNull();
  });
});
