/**
 * The rules engine for rental diagnostics.
 *
 * This module decides TWO things, and both reach the landlord: which
 * documents are requested from him, and whether those he uploaded are still
 * worth anything. A forgotten diagnostic leaves the lease open to challenge; a diagnostic
 * requested wrongly makes an owner pay for nothing.
 *
 * The cases held here are those the module comments name: the
 * parking space of file 6094 for which the screen requested a DPE, the DPE read
 * as class B with 126 kWh/m²/an, the emissions at 64 that silently downgraded a
 * dwelling, the end date printed on the report versus the one the
 * rule computes, and the owner's short reason, which must carry neither
 * jargon nor loss of meaning.
 *
 * All data is made up.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  dpeClassRentalAlerts,
  computeDpeClass,
  isValidDpeClass,
  ghgEmissionsContradictionMessage,
  diagnosticRequirements,
  isGhgScaleContradictory,
  dpeClassMismatchMessage,
  signedDaysBetween,
  formatFrenchDay,
  DPE_VISIT_TO_ISSUE_TOLERANCE_DAYS,
  observedSubstancePresence,
  assessDiagnosticValidity,
  type DiagnosticPropertyContext,
  type DiagnosticCode,
} from "../../src/diagnostics/diagnostic-requirements-and-validity";

/** The reference day of this whole bench, so nothing depends on the clock. */
const REFERENCE_DAY = new Date("2026-09-14T08:00:00Z");

/** The em dash (U+2014), forbidden in our texts: named so as not to write it. */
const EM_DASH = String.fromCharCode(0x2014);

/** A reference dwelling: flat in a co-ownership, gas heating. */
const DWELLING: DiagnosticPropertyContext = {
  anneeConstruction: 1970,
  copropriete: true,
  gazFixe: true,
  vefa: false,
  ville: "BOURG-LES-CHAMPS",
};

function requirement(property: DiagnosticPropertyContext, code: DiagnosticCode) {
  const found = diagnosticRequirements(property).find((e) => e.code === code);
  if (!found) throw new Error(`Le moteur n'a rien rendu pour « ${code} »`);
  return found;
}

function requiredCodes(property: DiagnosticPropertyContext) {
  return diagnosticRequirements(property)
    .filter((e) => e.requis)
    .map((e) => e.code);
}

describe("diagnostics required for a residential lease", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(REFERENCE_DAY);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns the ten diagnostics, required or excluded, never omitting one", () => {
    // A code missing from the list would be neither required nor excluded: it
    // would vanish from the screen without anyone noticing.
    const codes = diagnosticRequirements(DWELLING).map((e) => e.code);
    for (const c of ["dpe", "plomb", "amiante", "elec", "gaz", "erp", "ensa", "surface", "termites", "merule"]) {
      expect(codes).toContain(c);
    }
  });

  it("DPE, living area and risk report are due for every dwelling", () => {
    expect(requirement(DWELLING, "dpe")).toMatchObject({ requis: true, statut: "obligatoire_bail" });
    expect(requirement(DWELLING, "surface")).toMatchObject({ requis: true, statut: "obligatoire_bail" });
    expect(requirement(DWELLING, "erp")).toMatchObject({ requis: true, statut: "obligatoire_bail" });
    expect(requirement(DWELLING, "dpe").motif).toContain("seuls les DPE réalisés depuis le 01/07/2021");
    expect(requirement(DWELLING, "surface").motif).toContain("loi Boutin");
    expect(requirement(DWELLING, "erp").motif).toContain("errial.georisques.gouv.fr");
  });

  it("a new build (VEFA) keeps its construction DPE instead of redoing one", () => {
    const newBuild = requirement({ ...DWELLING, vefa: true, anneeConstruction: 2024 }, "dpe");
    expect(newBuild.requis).toBe(true);
    expect(newBuild.motif).toContain("bien neuf");
    expect(newBuild.motif).toContain("valable 10 ans");
  });

  it("termites and dry rot are NEVER required for a let, whatever the municipality", () => {
    // They only concern sales, in areas under a prefectoral order.
    expect(requirement(DWELLING, "termites")).toMatchObject({ requis: false, statut: "non_requis" });
    expect(requirement(DWELLING, "merule")).toMatchObject({ requis: false, statut: "non_requis" });
    expect(requirement({ ...DWELLING, ville: "NICE" }, "termites").requis).toBe(false);
    expect(requirement(DWELLING, "termites").motif).toContain("jamais exigé pour un bail");
    expect(requirement(DWELLING, "merule").motif).toContain("vente uniquement");
  });
});

describe("lead report: the only question is the year 1949", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(REFERENCE_DAY);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("a 1935 dwelling needs it, and the reason says a negative report is unlimited", () => {
    const lead = requirement({ ...DWELLING, anneeConstruction: 1935 }, "plomb");
    expect(lead).toMatchObject({ requis: true, statut: "obligatoire_bail" });
    expect(lead.motif).toBe(
      "Bien construit en 1935 (avant 1949) : constat plomb obligatoire. Un constat négatif (< 1 mg/cm²) est valable sans limite."
    );
  });

  it("a 1970 dwelling does not, and the line says so in figures", () => {
    const lead = requirement(DWELLING, "plomb");
    expect(lead).toMatchObject({ requis: false, statut: "non_requis" });
    expect(lead.motif).toBe("Bien construit en 1970 (après 1949) : pas de constat plomb.");
    expect(lead.aConfirmer).toBeUndefined();
  });

  it("exactly 1949 is not « before 1949 »: no report", () => {
    // The boundary matters: the regulation targets dwellings built BEFORE
    // 1949, and requesting one report too many costs the owner.
    expect(requirement({ ...DWELLING, anneeConstruction: 1949 }, "plomb").requis).toBe(false);
    expect(requirement({ ...DWELLING, anneeConstruction: 1948 }, "plomb").requis).toBe(true);
  });

  it("unknown year: not required, confirmation requested", () => {
    const lead = requirement({ ...DWELLING, anneeConstruction: null }, "plomb");
    expect(lead).toMatchObject({ requis: false, statut: "non_requis", aConfirmer: true });
    expect(lead.motif).toContain("Année de construction inconnue");
    expect(lead.motif).toContain("à confirmer");
  });
});

describe("asbestos file: only for multi-unit buildings from before July 1997", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(REFERENCE_DAY);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("a detached house is not concerned, even an old one", () => {
    const asbestos = requirement({ ...DWELLING, copropriete: false, anneeConstruction: 1930 }, "amiante");
    expect(asbestos).toMatchObject({ requis: false, statut: "non_requis" });
    expect(asbestos.motif).toBe(
      "Maison individuelle : le dossier amiante n'est pas exigé pour une location (uniquement en vente)."
    );
  });

  it("a 2005 multi-unit building is not concerned either", () => {
    const asbestos = requirement({ ...DWELLING, anneeConstruction: 2005 }, "amiante");
    expect(asbestos).toMatchObject({ requis: false, statut: "non_requis" });
    expect(asbestos.motif).toBe("Permis postérieur au 01/07/1997 (construit en 2005) : pas de dossier amiante.");
  });

  it("exactly 1997 falls on the « no file » side, 1996 on the « available » side", () => {
    expect(requirement({ ...DWELLING, anneeConstruction: 1997 }, "amiante").requis).toBe(false);
    expect(requirement({ ...DWELLING, anneeConstruction: 1996 }, "amiante").requis).toBe(true);
  });

  it("a 1970 multi-unit building: the file is kept available, NOT annexed to the lease", () => {
    const asbestos = requirement(DWELLING, "amiante");
    expect(asbestos).toMatchObject({ requis: true, statut: "a_disposition", aConfirmer: false });
    expect(asbestos.motif).toContain("DAPP");
    expect(asbestos.motif).toContain("il n'est pas annexé au bail");
  });

  it("multi-unit building of unknown year: available, and to confirm", () => {
    const asbestos = requirement({ ...DWELLING, anneeConstruction: null }, "amiante");
    expect(asbestos).toMatchObject({ requis: true, statut: "a_disposition", aConfirmer: true });
    expect(asbestos.motif).toContain("année inconnue");
    expect(asbestos.motif).toContain("à confirmer");
  });
});

describe("electricity and gas reports: the fifteen year question", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(REFERENCE_DAY);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("a 1970 installation is deemed over fifteen years old: report required", () => {
    const elec = requirement(DWELLING, "elec");
    expect(elec).toMatchObject({ requis: true, statut: "obligatoire_bail", aConfirmer: false });
    expect(elec.motif).toContain("plus de 15 ans (bien de 1970)");
    expect(elec.motif).toContain("valable 6 ans en location");
  });

  it("a 2021 property is exempt: the original Consuel is authoritative", () => {
    const elec = requirement({ ...DWELLING, anneeConstruction: 2021 }, "elec");
    expect(elec).toMatchObject({ requis: false, statut: "non_requis" });
    expect(elec.motif).toBe(
      "Bien de 2021 : installation de moins de 15 ans, pas d'état électricité (le Consuel d'origine fait foi)."
    );
  });

  it("exactly fifteen years is not enough, sixteen is (bench frozen at 14/09/2026)", () => {
    expect(requirement({ ...DWELLING, anneeConstruction: 2011 }, "elec").requis).toBe(false);
    expect(requirement({ ...DWELLING, anneeConstruction: 2010 }, "elec").requis).toBe(true);
  });

  it("unknown year: the electricity report is requested, marked « to confirm »", () => {
    const elec = requirement({ ...DWELLING, anneeConstruction: null }, "elec");
    expect(elec).toMatchObject({ requis: true, statut: "obligatoire_bail", aConfirmer: true });
    expect(elec.motif).toContain("Année inconnue");
    expect(elec.motif).toContain("probable, à confirmer");
  });

  it("without a fixed gas installation, the gas report does not apply", () => {
    // A camping-gas bottle is not a fixed installation.
    const gas = requirement({ ...DWELLING, gazFixe: false }, "gaz");
    expect(gas).toMatchObject({ requis: false, statut: "non_requis" });
    expect(gas.motif).toBe(
      "Aucune installation fixe de gaz déclarée (l'état gaz ne concerne pas une simple bouteille sans installation fixe)."
    );
    expect(gas.aConfirmer).toBeUndefined();
  });

  it("an old fixed gas installation is required, a recent one is not", () => {
    const oldInstallation = requirement(DWELLING, "gaz");
    expect(oldInstallation).toMatchObject({ requis: true, statut: "obligatoire_bail", aConfirmer: false });
    expect(oldInstallation.motif).toContain("Qualigaz");

    const recentInstallation = requirement({ ...DWELLING, anneeConstruction: 2021 }, "gaz");
    expect(recentInstallation).toMatchObject({ requis: false, statut: "non_requis" });
    expect(recentInstallation.motif).toBe("Installation gaz récente (moins de 15 ans) : pas d'état gaz.");
  });

  it("fixed gas and unknown year: required, to confirm", () => {
    const gas = requirement({ ...DWELLING, anneeConstruction: null }, "gaz");
    expect(gas).toMatchObject({ requis: true, statut: "obligatoire_bail", aConfirmer: true });
  });
});

describe("aircraft noise report: the municipality table", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(REFERENCE_DAY);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("a municipality in the table triggers it, always « to confirm » at the exact address", () => {
    const ensa = requirement({ ...DWELLING, ville: "NICE" }, "ensa");
    expect(ensa).toMatchObject({ requis: true, statut: "obligatoire_bail", aConfirmer: true });
    expect(ensa.motif).toContain("NICE est concernée par un plan d'exposition au bruit d'aérodrome");
    expect(ensa.motif).toContain("zone A, B, C ou D");
  });

  it("the municipality is recognised whatever the input case and spaces", () => {
    expect(requirement({ ...DWELLING, ville: "  blagnac  " }, "ensa").requis).toBe(true);
    expect(requirement({ ...DWELLING, ville: "Roissy-en-France" }, "ensa").requis).toBe(true);
  });

  it("outside the table: no report, and the line admits the table is partial", () => {
    const ensa = requirement(DWELLING, "ensa");
    expect(ensa).toMatchObject({ requis: false, statut: "non_requis" });
    expect(ensa.motif).toBe(
      "BOURG-LES-CHAMPS n'est pas dans notre table des communes à plan d'exposition au bruit (à confirmer pour les biens proches d'un aérodrome)."
    );
  });

  it("without an entered municipality, the sentence stays readable: « La commune »", () => {
    // A blank in GP1 must not produce a sentence that starts with nothing.
    const ensa = requirement({ ...DWELLING, ville: "" }, "ensa");
    expect(ensa.requis).toBe(false);
    expect(ensa.motif).toContain("La commune n'est pas dans notre table");
  });
});

/**
 * File 6094: a parking space, for which
 * the screen requested a DPE, a living area measurement, an electrical
 * report and a lead report. Yet GP1 said « Stationnement ».
 */
describe("a property that is not a dwelling does not need a dwelling's diagnostics", () => {
  const PARKING: DiagnosticPropertyContext = { ...DWELLING, natureBien: "stationnement", anneeConstruction: null };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(REFERENCE_DAY);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("the risk report remains due, and it is the ONLY one", () => {
    // It targets the property's location, not its use: it applies to any
    // real estate, built or not, including bare land. Excluding it would be the
    // serious mistake of this fix.
    expect(requiredCodes(PARKING)).toEqual(["erp"]);
    expect(requirement(PARKING, "erp").motif).toContain("il vise la SITUATION du bien, pas son usage");
  });

  it("the nine others go, and each says plainly what GP1 states", () => {
    const excluded = diagnosticRequirements(PARKING).filter((e) => !e.requis);
    expect(excluded).toHaveLength(9);
    for (const e of excluded) {
      expect(e.statut).toBe("non_requis");
      expect(e.motif).toBe(
        "GP1 annonce un emplacement de stationnement : ce diagnostic vise les logements, il est sans objet ici."
      );
    }
  });

  it("no diagnostic disappears from the list: all ten are returned", () => {
    const codes = diagnosticRequirements(PARKING).map((e) => e.code);
    expect(codes).toHaveLength(10);
    for (const c of ["dpe", "plomb", "amiante", "elec", "gaz", "erp", "ensa", "surface", "termites", "merule"]) {
      expect(codes).toContain(c);
    }
  });

  it("each excluded kind is named in the landlord's language", () => {
    expect(requirement({ ...DWELLING, natureBien: "local" }, "dpe").motif).toContain("un local qui n'est pas un logement");
    expect(requirement({ ...DWELLING, natureBien: "terrain" }, "dpe").motif).toContain("GP1 annonce un terrain");
    expect(requirement({ ...DWELLING, natureBien: "annexe" }, "dpe").motif).toContain("un local annexe");
  });

  it("a missing, null or UNKNOWN kind keeps the dwelling rules whole", () => {
    // A diagnostic never disappears on a doubt: requesting one
    // document too many is fixed in a word, forgetting one leaves the lease open to challenge.
    expect(requirement({ ...DWELLING, natureBien: undefined }, "dpe").requis).toBe(true);
    expect(requirement({ ...DWELLING, natureBien: null }, "dpe").requis).toBe(true);
    expect(requirement({ ...DWELLING, natureBien: "inconnue" }, "dpe").requis).toBe(true);
    expect(requirement({ ...DWELLING, natureBien: "logement" }, "surface").requis).toBe(true);
  });
});

/**
 * File 6312: one document carried « presence: false » without a word of
 * conclusion, the other a negative conclusion without a boolean. Both said
 * the same thing, and the screen presented them as contradicting each other.
 */
describe("is the substance present? one reading of the meaning", () => {
  it("the boolean comes BEFORE the text, never the reverse", () => {
    expect(observedSubstancePresence(true, "Absence de plomb")).toBe(true);
    expect(observedSubstancePresence(false, "Présence de plomb relevée")).toBe(false);
  });

  it("without a boolean, an explicitly negative text is enough", () => {
    expect(observedSubstancePresence(null, "Absence de plomb")).toBe(false);
    expect(observedSubstancePresence(undefined, "Résultat négatif")).toBe(false);
    expect(observedSubstancePresence(null, "Aucun matériau amianté repéré")).toBe(false);
    expect(observedSubstancePresence(null, "Teneur inférieure au seuil")).toBe(false);
    expect(observedSubstancePresence(null, "Néant")).toBe(false);
    expect(observedSubstancePresence(null, "L'amiante n'a pas été détecté")).toBe(false);
  });

  it("empty texts are skipped and the next one is read", () => {
    expect(observedSubstancePresence(null, null, "   ", "", "Installation conforme")).toBe(false);
  });

  it("when in doubt, null: a wrongly announced « no lead » can never be undone", () => {
    expect(observedSubstancePresence(null, "Plomb relevé dans les peintures")).toBeNull();
    expect(observedSubstancePresence(undefined)).toBeNull();
    expect(observedSubstancePresence(null, "", "   ", null, undefined)).toBeNull();
  });
});

/**
 * File 6312: the SAME DPE read twice, class B in one report and C
 * in the other, with the same 126 kWh/m²/an. Yet class B stops at 110:
 * the figure betrays the letter, and counting was enough.
 */
describe("a DPE class is recomputed, not taken at its word", () => {
  it("126 kWh/m²/an cannot be class B", () => {
    expect(computeDpeClass(126, 3)).toBe("C");
  });

  it("the energy scale bounds, as the order sets them", () => {
    expect(computeDpeClass(70, 1)).toBe("A");
    expect(computeDpeClass(71, 1)).toBe("B");
    expect(computeDpeClass(110, 1)).toBe("B");
    expect(computeDpeClass(180, 1)).toBe("C");
    expect(computeDpeClass(250, 1)).toBe("D");
    expect(computeDpeClass(330, 1)).toBe("E");
    expect(computeDpeClass(420, 1)).toBe("F");
    expect(computeDpeClass(421, 1)).toBe("G");
  });

  it("the emissions scale bounds, which are different", () => {
    expect(computeDpeClass(10, 6)).toBe("A");
    expect(computeDpeClass(10, 11)).toBe("B");
    expect(computeDpeClass(10, 30)).toBe("C");
    expect(computeDpeClass(10, 50)).toBe("D");
    expect(computeDpeClass(10, 70)).toBe("E");
    expect(computeDpeClass(10, 100)).toBe("F");
    expect(computeDpeClass(10, 101)).toBe("G");
  });

  it("without both figures, NO decision is made", () => {
    // Ruling on a single scale would announce a better class than
    // the real one: the dwelling could be downgraded by the other.
    expect(computeDpeClass(126, null)).toBeNull();
    expect(computeDpeClass(null, 3)).toBeNull();
    expect(computeDpeClass(undefined, undefined)).toBeNull();
    expect(computeDpeClass(Number.NaN, 3)).toBeNull();
    expect(computeDpeClass(126, Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe("a class is a letter from A to G, nothing else", () => {
  it("accepts the seven letters, case and spaces", () => {
    expect(isValidDpeClass("A")).toBe(true);
    expect(isValidDpeClass(" g ")).toBe(true);
    expect(isValidDpeClass("d")).toBe(true);
  });

  it("rejects « GES 8 », a figure taken for a class (as on 6587)", () => {
    expect(isValidDpeClass("GES 8")).toBe(false);
    expect(isValidDpeClass("8")).toBe(false);
    expect(isValidDpeClass("H")).toBe(false);
    expect(isValidDpeClass("")).toBe(false);
  });

  it("rejects anything that is not a string", () => {
    expect(isValidDpeClass(8)).toBe(false);
    expect(isValidDpeClass(null)).toBe(false);
    expect(isValidDpeClass(undefined)).toBe(false);
    expect(isValidDpeClass({ classe: "C" })).toBe(false);
  });
});

/**
 * File 6273: the card announced « GES B, 64 kg CO2/m²/an », and class
 * B stops at 11. The recomputation had downgraded the dwelling from D to E,
 * silently, on a figure that does not appear once in the report.
 */
describe("the emissions scale contradicting itself", () => {
  it("a stated class B next to 64 kg CO₂ is a contradiction", () => {
    expect(isGhgScaleContradictory("B", 64)).toBe(true);
  });

  it("the report's real value (9 kg CO₂) agrees with the stated B: nothing to say", () => {
    expect(isGhgScaleContradictory("B", 9)).toBe(false);
    expect(isGhgScaleContradictory(" b ", 9)).toBe(false);
  });

  it("a consistent GHG is not a contradiction, even when it downgrades", () => {
    // 55 kg CO₂/m²/an IS a class E, and the reading does announce E.
    expect(isGhgScaleContradictory("E", 55)).toBe(false);
  });

  it("without a stated class or a figure, nothing is contradicted", () => {
    expect(isGhgScaleContradictory(null, 64)).toBe(false);
    expect(isGhgScaleContradictory("   ", 64)).toBe(false);
    expect(isGhgScaleContradictory("B", null)).toBe(false);
    expect(isGhgScaleContradictory("B", undefined)).toBe(false);
    expect(isGhgScaleContradictory("B", Number.NaN)).toBe(false);
  });

  it("the message to the manager does not decide: it names both and offers the action", () => {
    const m = ghgEmissionsContradictionMessage("B", 64);
    expect(m).toContain("classe B");
    expect(m).toContain("64 kg CO₂/m²/an");
    expect(m).toContain("classe E");
    expect(m).toContain("Ouvrez le rapport pour trancher");
    expect(m).toContain("sa classe reste celle de sa consommation");
  });

  it("when everything agrees, no message is produced", () => {
    expect(ghgEmissionsContradictionMessage("B", 9)).toBeNull();
    expect(ghgEmissionsContradictionMessage(null, 64)).toBeNull();
  });
});

describe("the stated class checked against the figures of the same report", () => {
  it("the wrong 6312 reading is exposed, naming the crossed threshold", () => {
    const message = dpeClassMismatchMessage("B", 126, 3);
    expect(message).toContain("Classe C retenue");
    expect(message).toContain("126 kWh/m²/an");
    expect(message).toContain("qui s'arrête à 110");
  });

  it("NEVER blame the report, blame the reading", () => {
    // « Je n'ai jamais vu de B dans les diags, je pense que tu as mal lu » :
    // writing « le rapport annonce B » would send someone to check a sound document.
    const message = dpeClassMismatchMessage("B", 126, 3);
    expect(message).toContain("Une lecture a rendu la classe B");
    expect(message).toContain("erreur de lecture");
    expect(message).not.toContain("Le rapport annonce");
  });

  it("the scale that does not decide is not quoted: it would mislead", () => {
    // Here the GES gives A and weighs nothing in the result.
    expect(dpeClassMismatchMessage("B", 126, 3)).not.toContain("kg CO₂");
  });

  it("when emissions decide, their threshold is quoted", () => {
    const message = dpeClassMismatchMessage("B", 50, 55);
    expect(message).toContain("Classe E retenue");
    expect(message).toContain("55 kg CO₂/m²/an");
    expect(message).toContain("qui s'arrête à 11");
    expect(message).not.toContain("kWh");
  });

  it("a stated class G has no upper bound: the sentence stays right", () => {
    // G is the last class, it has no bound in the table: the
    // message must not invent a figure for it.
    const message = dpeClassMismatchMessage("G", 100, 2);
    expect(message).toContain("Classe B retenue");
    expect(message).toContain("100 kWh/m²/an ne correspond pas à la classe G");
    expect(message).not.toContain("s'arrête à");
  });

  it("a correct reading triggers nothing", () => {
    expect(dpeClassMismatchMessage("C", 126, 3)).toBeNull();
    expect(dpeClassMismatchMessage(" c ", 126, 3)).toBeNull();
  });

  it("without a stated class or both figures, the check stays silent", () => {
    expect(dpeClassMismatchMessage(null, 126, 3)).toBeNull();
    expect(dpeClassMismatchMessage("   ", 126, 3)).toBeNull();
    expect(dpeClassMismatchMessage("B", 126, null)).toBeNull();
    expect(dpeClassMismatchMessage("B", null, 3)).toBeNull();
  });
});

describe("date formatting and day gap, shared by every screen", () => {
  it("« 2025-11-27 » is written « 27/11/2025 »", () => {
    expect(formatFrenchDay("2025-11-27")).toBe("27/11/2025");
    expect(formatFrenchDay("2026-01-05T10:30:00Z")).toBe("05/01/2026");
  });

  it("an unreadable date returns null, never an invented date", () => {
    expect(formatFrenchDay(null)).toBeNull();
    expect(formatFrenchDay(undefined)).toBeNull();
    expect(formatFrenchDay("")).toBeNull();
    expect(formatFrenchDay("   ")).toBeNull();
    expect(formatFrenchDay("1234567890")).toBeNull();
    expect(formatFrenchDay("pas une date")).toBeNull();
  });

  it("the day gap is SIGNED: positive when the second date is later", () => {
    expect(signedDaysBetween(new Date("2026-01-01"), new Date("2026-01-11"))).toBe(10);
    expect(signedDaysBetween(new Date("2026-01-11"), new Date("2026-01-01"))).toBe(-10);
    expect(signedDaysBetween(new Date("2026-01-01"), new Date("2026-01-01"))).toBe(0);
  });

  it("the DPE « visit before issue » window is 45 days", () => {
    // On 6141 the visit precedes the issue date by a few days: this
    // gap is neither another report nor an aberrant end date.
    expect(DPE_VISIT_TO_ISSUE_TOLERANCE_DAYS).toBe(45);
  });
});

describe("the DPE: the printed date is authoritative, the computation is the fallback", () => {
  it("without the page, the mention stays right", () => {
    const v = assessDiagnosticValidity("dpe", "2026-05-12", null, REFERENCE_DAY, null, { date: "2036-05-11", page: null });
    expect(v.motif).toBe("DPE valable jusqu'au 11/05/2036 (date imprimée sur le rapport).");
  });

  it("printed date searched and not read: ten computed years, and the reason admits it", () => {
    const v = assessDiagnosticValidity("dpe", "2026-05-12", null, REFERENCE_DAY, null, null, null);
    expect(v.motif).toBe(
      "DPE valable jusqu'au 12/05/2036 (date calculée : 10 ans après le rapport du 12/05/2026, la date imprimée n'a pas été lue)."
    );
    expect(v.fin).toBe("2036-05-12");
    expect(v.origineFin).toBe("calculee");
  });

  it("an unreadable printed date (scan, OCR) counts as « not read »", () => {
    expect(assessDiagnosticValidity("dpe", "2026-05-12", null, REFERENCE_DAY, null, { date: null, page: 1 }).origineFin).toBe(
      "calculee"
    );
    expect(
      assessDiagnosticValidity("dpe", "2026-05-12", null, REFERENCE_DAY, null, { date: "1234567890", page: 1 }).origineFin
    ).toBe("calculee");
  });

  it("« not given » is not « not read »: legacy callers keep their reason", () => {
    // The autonomous owner journey does not look for a printed date: making it
    // say « la date imprimée n'a pas été lue » would make the
    // landlord believe we did not open his document.
    const dpe = assessDiagnosticValidity("dpe", "2026-05-12", null, REFERENCE_DAY, null);
    expect(dpe.motif).toBe("DPE valable jusqu'au 12/05/2036.");
    expect(dpe.origineFin).toBe("calculee");
    expect(assessDiagnosticValidity("dpe", "2026-05-12", null, REFERENCE_DAY).fin).toBe("2036-05-12");
  });

  it("the printed date and the rule differ by more than a day: it is said, the report wins", () => {
    const v = assessDiagnosticValidity("dpe", "2026-05-12", null, REFERENCE_DAY, null, { date: "2036-03-31", page: 1 }, null);
    expect(v.fin).toBe("2036-03-31");
    expect(v.motif).toBe(
      "DPE valable jusqu'au 31/03/2036 (date imprimée sur le rapport, page 1 ; la règle des 10 ans donnerait le 12/05/2036 : " +
        "c'est la date imprimée qui est retenue)."
    );
    // A one-day gap, as on 6587, is not worth a mention.
    expect(
      assessDiagnosticValidity("dpe", "2026-05-12", null, REFERENCE_DAY, null, { date: "2036-05-11", page: 19 }).motif
    ).not.toContain("la règle des");
  });

  it("the date read by the reading is KEPT when it agrees with the computation", () => {
    // 6141 prints « 16/04/2034 », the reading had picked it up, and
    // the screen said 02/04/2034 (ten years after the visit) while flagging it.
    const v = assessDiagnosticValidity("dpe", "2024-04-02", null, REFERENCE_DAY, null, undefined, "2034-04-16");
    expect(v.valide).toBe(true);
    expect(v.fin).toBe("2034-04-16");
    expect(v.origineFin).toBe("lue");
    expect(v.motif).toBe("DPE valable jusqu'au 16/04/2034 (date lue sur le rapport par la lecture).");
    expect(v.ecartLecture).toBeUndefined();
  });

  it("the DPE agreement window is 45 days: beyond, the reading is dropped", () => {
    expect(assessDiagnosticValidity("dpe", "2024-04-02", null, REFERENCE_DAY, null, null, "2034-05-17").origineFin).toBe("lue");
    expect(assessDiagnosticValidity("dpe", "2024-04-02", null, REFERENCE_DAY, null, null, "2034-05-18").origineFin).toBe(
      "calculee"
    );
    expect(assessDiagnosticValidity("dpe", "2024-04-02", null, REFERENCE_DAY, null, null, "2034-05-18").ecartLecture).toContain(
      "18/05/2034"
    );
    // An unreadable reading produces neither a retained date nor a flag.
    const unreadable = assessDiagnosticValidity("dpe", "2026-03-17", null, REFERENCE_DAY, null, null, "n/a");
    expect(unreadable).toMatchObject({ fin: "2036-03-17", origineFin: "calculee" });
    expect(unreadable.ecartLecture).toBeUndefined();
  });

  it("an aberrant end date is reported as a watch point, never kept", () => {
    // On 6587, the reading had taken the diagnostician's certification
    // expiry, read on his certificate, for the report's validity.
    const v = assessDiagnosticValidity(
      "dpe",
      "2026-05-12",
      null,
      REFERENCE_DAY,
      null,
      { date: "2036-05-11", page: 19 },
      "2029-04-03"
    );
    expect(v.fin).toBe("2036-05-11");
    expect(v.ecartLecture).toBe(
      "La lecture avait relevé une autre date de fin (03/04/2029) ; c'est la date imprimée sur le rapport (11/05/2036) qui est retenue."
    );

    const calc = assessDiagnosticValidity("dpe", "2026-05-12", null, REFERENCE_DAY, null, null, "2029-04-03");
    expect(calc.fin).toBe("2036-05-12");
    expect(calc.ecartLecture).toBe(
      "La lecture avait relevé une autre date de fin (03/04/2029), qui ne concorde pas avec la règle des 10 ans ; " +
        "c'est la date calculée d'après le rapport (12/05/2036) qui est retenue."
    );
  });

  it("the watch point NAMES the file when given one", () => {
    const v = assessDiagnosticValidity(
      "dpe",
      "2026-05-12",
      null,
      REFERENCE_DAY,
      null,
      undefined,
      "2029-04-03",
      "dpe_lot_b12.pdf"
    );
    expect(v.ecartLecture).toContain("La lecture de dpe_lot_b12.pdf avait relevé une autre date de fin");
  });

  it("an expired DPE says so with its origin, and the landlord learns it without jargon", () => {
    const in2037 = new Date("2037-01-01T08:00:00Z");
    const v = assessDiagnosticValidity("dpe", "2026-05-12", null, in2037, null, { date: "2036-05-11", page: 19 }, null);
    expect(v.valide).toBe(false);
    expect(v.motif).toBe("DPE périmé depuis le 11/05/2036 (date imprimée sur le rapport, page 19) : à refaire.");
    expect(v.motifBailleur).toBe("DPE périmé depuis le 11/05/2036 : à refaire.");
  });

  it("without a survey date nothing is judged: lapse cannot be checked", () => {
    const v = assessDiagnosticValidity("dpe", null, null, REFERENCE_DAY, null, { date: "2036-05-11", page: 19 }, "2029-04-03");
    expect(v.valide).toBeNull();
    expect(v.motif).toContain("Date de réalisation non lue");
    expect(v.fin).toBeUndefined();
    expect(v.ecartLecture).toBeUndefined();
    expect(assessDiagnosticValidity("dpe", "", null, REFERENCE_DAY).valide).toBeNull();
    expect(assessDiagnosticValidity("dpe", "le mois dernier", null, REFERENCE_DAY).valide).toBeNull();
  });
});

describe("the risk report: six months, read on the report or computed", () => {
  it("the printed « Valide jusqu'au » is taken as is", () => {
    const v = assessDiagnosticValidity("erp", "2026-05-13", null, REFERENCE_DAY, null, { date: "2026-11-13", page: 31 }, null);
    expect(v.valide).toBe(true);
    expect(v.motif).toBe(
      "ERP valable jusqu'au 13/11/2026 (6 mois ; date imprimée sur le rapport, page 31) ; devra avoir moins de 6 mois à la signature du bail."
    );
    expect(v.origineFin).toBe("imprimee");
  });

  it("without a printed date, six computed months, and the reason says so", () => {
    const v = assessDiagnosticValidity("erp", "2026-05-13", null, REFERENCE_DAY, null, null);
    expect(v.fin).toBe("2026-11-13");
    expect(v.origineFin).toBe("calculee");
    expect(v.motif).toContain("date calculée : 6 mois après le rapport du 13/05/2026");
  });

  it("the risk report agreement window is seven days", () => {
    expect(assessDiagnosticValidity("erp", "2026-05-13", null, REFERENCE_DAY, null, undefined, "2026-11-16")).toMatchObject({
      fin: "2026-11-16",
      origineFin: "lue",
    });
    expect(assessDiagnosticValidity("erp", "2026-05-13", null, REFERENCE_DAY, null, undefined, "2026-11-24")).toMatchObject({
      fin: "2026-11-13",
      origineFin: "calculee",
    });
  });

  it("the coded date and the reason's date are the SAME day, despite DST changes", () => {
    // Six months added in local time cross a clock change: rendered
    // in universal time, the end fell on the day before (« périmé depuis le
    // 20/05/2026 » and an end date of 2026-05-19).
    const afterDstChange = assessDiagnosticValidity("erp", "2025-11-20", null, REFERENCE_DAY, null, null, null);
    expect(afterDstChange.valide).toBe(false);
    expect(afterDstChange.fin).toBe("2026-05-20");
    expect(afterDstChange.motif).toContain("ERP périmé depuis le 20/05/2026");

    const beforeDstChange = assessDiagnosticValidity("erp", "2021-02-17", null, REFERENCE_DAY, null, null, null);
    expect(beforeDstChange.valide).toBe(false);
    expect(beforeDstChange.fin).toBe("2021-08-17");
    expect(beforeDstChange.motif).toContain("ERP périmé depuis le 17/08/2021");
  });

  it("without a date, the risk report is not judged", () => {
    const v = assessDiagnosticValidity("erp", null, null, REFERENCE_DAY);
    expect(v.valide).toBeNull();
    expect(v.motif).toContain("moins de 6 mois à la signature");
  });
});

describe("received electricity and gas reports: six years for a let, never three", () => {
  it("a recent electricity report is valid six years after the report", () => {
    expect(assessDiagnosticValidity("elec", "2024-10-08", null, REFERENCE_DAY).motif).toBe(
      "État valable jusqu'au 08/10/2030 (6 ans en location)."
    );
  });

  it("an outdated gas report says so, with its printed date", () => {
    const v = assessDiagnosticValidity("gaz", "2019-02-26", null, REFERENCE_DAY, null, { date: "2025-02-25", page: 3 }, null);
    expect(v.valide).toBe(false);
    expect(v.motif).toBe(
      "État périmé depuis le 25/02/2025 (6 ans en location ; date imprimée sur le rapport, page 3) : à refaire."
    );
    expect(v.motifBailleur).toBe("État périmé depuis le 25/02/2025 (6 ans en location) : à refaire.");
  });

  it("a Consuel certificate misread does not expire the report", () => {
    // On 6141, the certificate carried 27/03/2025: trusting it would have made
    // the electrical report expired and requested it from the owner for nothing.
    const v = assessDiagnosticValidity("elec", "2024-10-08", null, REFERENCE_DAY, null, null, "2025-03-27");
    expect(v.valide).toBe(true);
    expect(v.fin).toBe("2030-10-08");
    expect(v.origineFin).toBe("calculee");
    expect(v.ecartLecture).toContain("27/03/2025");
    expect(v.ecartLecture).toContain("ne concorde pas avec la règle des 6 ans");
  });

  it("the six year report agreement window is seven days", () => {
    expect(assessDiagnosticValidity("elec", "2024-10-08", null, REFERENCE_DAY, null, undefined, "2030-10-13")).toMatchObject({
      fin: "2030-10-13",
      origineFin: "lue",
    });
    expect(assessDiagnosticValidity("elec", "2024-10-08", null, REFERENCE_DAY, null, undefined, "2030-10-16")).toMatchObject({
      fin: "2030-10-08",
      origineFin: "calculee",
    });
  });

  it("without a read date, the report is not judged and the manager is told", () => {
    expect(assessDiagnosticValidity("elec", null, null, REFERENCE_DAY).valide).toBeNull();
    expect(assessDiagnosticValidity("gaz", null, null, REFERENCE_DAY).motif).toContain("valable 6 ans en location");
  });
});

describe("received lead report: negative unlimited, positive six years", () => {
  it("a negative report is unlimited, and the date no longer matters", () => {
    expect(assessDiagnosticValidity("plomb", "1998-01-01", "Absence de plomb", REFERENCE_DAY)).toMatchObject({
      valide: true,
      motif: "Constat plomb négatif : validité illimitée.",
    });
    // The boolean alone is enough: a 6312 document had no word of conclusion.
    expect(assessDiagnosticValidity("plomb", null, null, REFERENCE_DAY, false).valide).toBe(true);
  });

  it("with lead present, the report is valid six years", () => {
    const v = assessDiagnosticValidity("plomb", "2024-02-20", "Présence de plomb", REFERENCE_DAY, true);
    expect(v.valide).toBe(true);
    expect(v.motif).toBe("Constat avec présence de plomb : valable jusqu'au 20/02/2030 (6 ans).");
    expect(v.motifBailleur).toBe(v.motif);
  });

  it("the owner's short reason KEEPS the reason, without the instruction", () => {
    // A blind cut from « à refaire » dropped « présence de plomb :
    // 6 ans » from the email, although the reason was there before.
    const v = assessDiagnosticValidity("plomb", "2018-04-11", "Présence de plomb", REFERENCE_DAY, true);
    expect(v.valide).toBe(false);
    expect(v.motif).toContain("à refaire (présence de plomb : 6 ans)");
    expect(v.motifBailleur).toBe("Constat plomb périmé depuis le 11/04/2024 (présence de plomb : 6 ans).");
    expect(v.motifBailleur).not.toContain(EM_DASH);
  });

  it("neither conclusion nor date: no decision, a check is requested", () => {
    const v = assessDiagnosticValidity("plomb", null, null, REFERENCE_DAY);
    expect(v.valide).toBeNull();
    expect(v.motif).toContain("un constat négatif est illimité, sinon 6 ans");
  });
});

describe("received asbestos survey: 2013, then the periodic assessment", () => {
  it("a survey from before April 2013 is redone, even negative", () => {
    const v = assessDiagnosticValidity("amiante", "2011-05-23", "Absence d'amiante", REFERENCE_DAY, false);
    expect(v.valide).toBe(false);
    expect(v.motifBailleur).toBe(
      "Repérage amiante du 23/05/2011 : antérieur au 01/04/2013, à refaire même si négatif (listes de matériaux incomplètes)."
    );
    expect(v.motifBailleur).toBe(v.motif);
  });

  it("an absence of asbestos found after 2013 is unlimited", () => {
    expect(assessDiagnosticValidity("amiante", "2020-02-04", "Absence d'amiante", REFERENCE_DAY, false).motif).toBe(
      "Absence d'amiante : repérage postérieur à 2013, validité illimitée."
    );
  });

  it("without conclusion or boolean, a post-2013 survey is taken as negative", () => {
    expect(assessDiagnosticValidity("amiante", "2020-02-04", null, REFERENCE_DAY)).toMatchObject({
      valide: true,
      motif: "Repérage amiante négatif postérieur à 2013 : validité illimitée.",
    });
  });

  it("asbestos in place: the periodic assessment is COMPUTED, no more check requested", () => {
    // « Tu as la date du diag et tu sais la durée du diag »: asking to
    // check what we can compute returns work that was just billed.
    const v = assessDiagnosticValidity("amiante", "2025-07-21", "Présence d'amiante", REFERENCE_DAY, true);
    expect(v.valide).toBe(true);
    expect(v.motif).toContain("repérage illimité");
    expect(v.motif).toContain("avant le 21/07/2028 (3 ans)");
  });

  it("the overdue periodic assessment is reported, and the landlord reads the reason only", () => {
    const v = assessDiagnosticValidity("amiante", "2020-02-04", "Présence d'amiante", REFERENCE_DAY, true);
    expect(v.valide).toBe(false);
    expect(v.motif).toContain("à faire établir");
    expect(v.motifBailleur).toBe(
      "Amiante en place : l'évaluation périodique de l'état de conservation devait être refaite avant le 04/02/2023 (3 ans depuis le repérage)."
    );
  });

  it("a conclusion that does not say « absence » counts as asbestos in place", () => {
    // When in doubt we never declare « pas d'amiante »: that is the meaning that
    // cannot be undone.
    const v = assessDiagnosticValidity(
      "amiante",
      "2025-07-21",
      "Fibres repérées dans les joints de la chaufferie",
      REFERENCE_DAY
    );
    expect(v.valide).toBe(true);
    expect(v.motif).toContain("évaluation périodique");
  });

  it("without a survey date, nothing is judged", () => {
    const v = assessDiagnosticValidity("amiante", null, null, REFERENCE_DAY);
    expect(v.valide).toBeNull();
    expect(v.motif).toContain("repérages d'avant le 01/04/2013 à refaire");
  });
});

describe("diagnostics without a regulatory duration", () => {
  it("ENSA is regenerated for each lease, the living area holds until works are done", () => {
    expect(assessDiagnosticValidity("ensa", "2020-01-01", null, REFERENCE_DAY)).toMatchObject({ valide: true });
    expect(assessDiagnosticValidity("ensa", "2020-01-01", null, REFERENCE_DAY).motif).toContain("Aucune durée réglementaire");
    expect(assessDiagnosticValidity("surface", "2020-01-01", null, REFERENCE_DAY)).toMatchObject({
      valide: true,
      motif: "Pas de durée : la mesure vaut tant que le logement n'est pas modifié par des travaux.",
    });
  });

  it("termites and dry rot are read for information, without verdict", () => {
    expect(assessDiagnosticValidity("termites", "2020-01-01", null, REFERENCE_DAY).valide).toBeNull();
    expect(assessDiagnosticValidity("termites", "2020-01-01", null, REFERENCE_DAY).motif).toContain(
      "à la vente : 6 mois de validité"
    );
    expect(assessDiagnosticValidity("merule", "2020-01-01", null, REFERENCE_DAY).valide).toBeNull();
    expect(assessDiagnosticValidity("merule", "2020-01-01", null, REFERENCE_DAY).motif).toContain("lu pour information");
  });
});

describe("the short reason meant for the owner", () => {
  it("it NEVER carries the date origin, whatever it is", () => {
    // On 6718, the email said « (6 mois ; date calculée : 6 mois après
    // le rapport du 17/02/2021, la date imprimée n'a pas été lue) »: jargon
    // written for the manager, which suggests the document was not read.
    const erp = assessDiagnosticValidity("erp", "2021-02-17", null, REFERENCE_DAY, null, null, null);
    expect(erp.motifBailleur).toBe(
      "ERP périmé depuis le 17/08/2021 (6 mois) : à refaire (gratuit sur errial.georisques.gouv.fr)."
    );
    expect(erp.motifBailleur).not.toContain("date calculée");

    expect(
      assessDiagnosticValidity("dpe", "2026-05-12", null, REFERENCE_DAY, null, { date: "2036-05-11", page: 19 }, null)
        .motifBailleur
    ).toBe("DPE valable jusqu'au 11/05/2036.");
    expect(assessDiagnosticValidity("dpe", "2024-04-02", null, REFERENCE_DAY, null, undefined, "2034-04-16").motifBailleur).toBe(
      "DPE valable jusqu'au 16/04/2034."
    );
    expect(assessDiagnosticValidity("elec", "2018-10-08", null, REFERENCE_DAY, null, null, null).motifBailleur).toBe(
      "État périmé depuis le 08/10/2024 (6 ans en location) : à refaire."
    );
  });

  it("when the reason carries no origin, the short reason is the reason itself", () => {
    for (const code of ["plomb", "amiante", "surface", "ensa", "termites", "merule"] as const) {
      const v = assessDiagnosticValidity(code, "2026-03-16", "Présence", REFERENCE_DAY, true);
      expect(v.motifBailleur, code).toBe(v.motif);
    }
    const undated = assessDiagnosticValidity("dpe", null, null, REFERENCE_DAY);
    expect(undated.motifBailleur).toBe(undated.motif);
  });
});

describe("no reason carries an em dash character where the landlord reads it", () => {
  it("short reasons of expired documents stay clean", () => {
    const reasons = [
      assessDiagnosticValidity("dpe", "2026-05-12", null, new Date("2037-01-01T08:00:00Z"), null, null, null),
      assessDiagnosticValidity("erp", "2025-08-19", null, REFERENCE_DAY),
      assessDiagnosticValidity("elec", "2018-10-08", null, REFERENCE_DAY),
      assessDiagnosticValidity("gaz", "2019-02-26", null, REFERENCE_DAY),
      assessDiagnosticValidity("plomb", "2018-04-11", "Présence de plomb", REFERENCE_DAY, true),
      assessDiagnosticValidity("amiante", "2020-02-04", "Présence d'amiante", REFERENCE_DAY, true),
    ];
    for (const v of reasons) {
      expect(v.motifBailleur).not.toContain(EM_DASH);
      expect(v.ecartLecture ?? "").not.toContain(EM_DASH);
    }
  });
});

describe("Climate and Resilience law alerts", () => {
  it("class G forbids letting as is since 01/01/2025", () => {
    const alerts = dpeClassRentalAlerts("G");
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toContain("logement non décent depuis le 01/01/2025");
    expect(alerts[0]).toContain("Travaux nécessaires avant mise en location");
  });

  it("class F freezes rents and will be forbidden on 01/01/2028", () => {
    expect(dpeClassRentalAlerts("F")[0]).toContain("gel des loyers");
    expect(dpeClassRentalAlerts("F")[0]).toContain("01/01/2028");
  });

  it("class E must be anticipated for 01/01/2034", () => {
    expect(dpeClassRentalAlerts("E")[0]).toContain("01/01/2034");
  });

  it("input case and spaces do not make an alert miss", () => {
    expect(dpeClassRentalAlerts("  g  ")).toHaveLength(1);
    expect(dpeClassRentalAlerts(" f ")).toHaveLength(1);
  });

  it("from A to D, nothing is announced: one alert too many drowns those that matter", () => {
    expect(dpeClassRentalAlerts("D")).toEqual([]);
    expect(dpeClassRentalAlerts("A")).toEqual([]);
    expect(dpeClassRentalAlerts(null)).toEqual([]);
    expect(dpeClassRentalAlerts(undefined)).toEqual([]);
    expect(dpeClassRentalAlerts("")).toEqual([]);
  });
});
