import { describe, expect, it } from "vitest";
import { computeDpeClass, dpeClassMismatchMessage } from "../../src/diagnostics/diagnostic-requirements-and-validity";
import { summarizeDiagnostics } from "../../src/diagnostics/diagnostics-summary";
import { registerDocumentReading } from "../../src/documents/document-reading-registry";

/**
 * THE CASE OF 6312, AND IT IS INSTRUCTIVE (its figures are made up here).
 *
 * ⚠⚠ The folder holds TWO grouped reports containing the SAME DPE: same ADEME
 * number, same date, same consumption, same emissions. Only
 * one value differs: the energy class, read B in one and C in the other.
 *
 * So these are not two documents contradicting each other: it is ONE wrong
 * reading. And the computation exposes it: 126 kWh/m²/year cannot be a
 * class B, whose threshold stops at 110.
 *
 * The agency, 01/09/2026: "in the asbestos document your reading is wrong, the
 * DPE is C". The computation already said so.
 */

const DPE_6312 = { consommation: 126, ges: 3 };

describe("a DPE class is recomputed", () => {
  it("⚠ 126 kWh/m²/year cannot be a class B", () => {
    expect(computeDpeClass(DPE_6312.consommation, DPE_6312.ges)).toBe("C");
  });

  /**
   * ⚠⚠ THE MESSAGE SAYS WHAT IS KEPT, AND WHY, IN ONE GO.
   *
   * The agency's order of 02/09/2026: "on the DPE you are talking nonsense". The
   * old message quoted both figures loosely (« 126 kWh/m²/an et 3 kg
   * CO₂/m²/an, la plus mauvaise des deux échelles faisant la classe ») and
   * concluded « une des deux VALEURS a été mal lue ».
   *
   * The two complaints: the GHG gives A and weighs nothing in the result, so
   * quoting it misleads; and on 6312 both documents carry the SAME figures, it
   * is the CLASS read that is wrong, not the measurement.
   */
  it("the wrong reading of 6312 is exposed, naming the crossed threshold", () => {
    const message = dpeClassMismatchMessage("B", DPE_6312.consommation, DPE_6312.ges);
    expect(message).toContain("Classe C retenue");
    // The threshold of the class returned by the reading, and the measurement above it.
    expect(message).toContain("126 kWh/m²/an");
    expect(message).toContain("110");
    /**
     * ⚠⚠ THE DOCUMENT IS NEVER BLAMED. The agency, 02/09/2026: "I have never seen a
     * B in the diagnostics, I think you misread". The report says C; the B comes
     * from our reading. Writing « le rapport annonce B » would send someone to
     * check a perfectly valid diagnostic.
     */
    expect(message).toContain("Une lecture a rendu la classe B");
    expect(message).toContain("erreur de lecture");
    expect(message).not.toContain("Le rapport annonce");
    // ⚠ The GHG gives A here: it must NOT be quoted, it plays no part.
    expect(message).not.toContain("kg CO₂");
  });

  it("the right reading triggers nothing", () => {
    expect(dpeClassMismatchMessage("C", DPE_6312.consommation, DPE_6312.ges)).toBeNull();
  });

  it("⚠⚠ the WORSE of the two scales sets the class", () => {
    // Low consumption but high emissions: the class follows the emissions.
    expect(computeDpeClass(50, 55)).toBe("E");
    // And the reverse.
    expect(computeDpeClass(400, 3)).toBe("F");
  });

  it("the bounds of each class, as the decree sets them", () => {
    expect(computeDpeClass(70, 1)).toBe("A");
    expect(computeDpeClass(71, 1)).toBe("B");
    expect(computeDpeClass(110, 1)).toBe("B");
    expect(computeDpeClass(111, 1)).toBe("C");
    expect(computeDpeClass(421, 1)).toBe("G");
  });

  it("⚠ without both figures, NO verdict is given", () => {
    // Ruling on a single scale would announce a better class than the real
    // one: the dwelling could be downgraded by the other.
    expect(computeDpeClass(126, null)).toBeNull();
    expect(computeDpeClass(null, 3)).toBeNull();
    expect(dpeClassMismatchMessage("B", 126, null)).toBeNull();
  });

  it("a missing class triggers nothing", () => {
    expect(dpeClassMismatchMessage(null, 126, 3)).toBeNull();
    expect(dpeClassMismatchMessage("   ", 126, 3)).toBeNull();
  });
});

/**
 * ⚠⚠ THE COMPUTATION DECIDES, since the agency's agreement of 01/09/2026 ("yes").
 *
 * Before, the screen reported the gap and kept the class read. Now the
 * corrected class wins, including for the Climate law warnings, where a wrong
 * class would change everything: F frozen, G banned from letting.
 */
/** Folder 6312: a detached house, not in a condominium. */
const PROPERTY = {
  anneeConstruction: 1932,
  copropriete: false,
  gazFixe: true,
  vefa: false,
  ville: "EXEMPLEVILLE",
};

function registryWithDpe(announcedClass: string, consumption: number, ghg: number | null) {
  return registerDocumentReading(
    {},
    {
      documentId: "app_folder.6312.dpe_file",
      libelleGed: "DPE",
      nomFichier: "dpe.pdf",
      nature: "diagnostic",
      champs: {
        typeReel: "diagnostic",
        diagnostics: {
          diagnosticsPresents: [{ type: "dpe", dateRealisation: "2026-03-17", resume: "DPE " + announcedClass }],
          dpe: {
            classeEnergie: announcedClass,
            classeGes: "A",
            consommationEnergie: consumption,
            emissionsGes: ghg,
            numeroAdeme: "2600E1234567A",
          },
        },
      },
      luLe: "2026-09-01T10:00:00.000Z",
    }
  );
}

describe("the corrected class wins, and says so", () => {
  it("⚠ the class kept is the one of the FIGURES, not the one of the letter", () => {
    const s = summarizeDiagnostics(registryWithDpe("B", 126, 3), PROPERTY, new Date("2026-09-01"));
    expect(s.dpe?.classeEnergie).toBe("C");
  });

  /**
   * ⚠⚠ ANNOUNCED ONLY ONCE. Two separate rules used to publish the same fact:
   * one reported the inconsistency, the other announced the correction. On
   * 6312, the screen thus showed two boxes, one saying « ouvrez le rapport
   * avant l'envoi » while the other said « c'est C qui est retenue ». A single
   * message now, which says both.
   */
  /**
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠⚠ THE CORRECTION IS MADE, IT IS NO LONGER NARRATED. THE AGENCY, 04/09/2026.
   * ═══════════════════════════════════════════════════════════════════════════
   *
   * Faced with the block that explained the correction on every folder: "remove
   * this error, WE ALREADY TALKED ABOUT IT, it is a reading defect". The defect
   * is known, settled, and it recurs from one folder to another: narrating it
   * in four lines on every display makes a successful correction look like an
   * incident, and drowns the warnings that do require an action.
   *
   * ⚠ THESE TWO TESTS ARE THE REVERSE OF WHAT THEY USED TO SAY, ON PURPOSE.
   * They required the announcement; they now require its silence. The first of
   * the two keeps the essential: the class KEPT remains the one the figures
   * impose.
   */
  it("⚠⚠ the correction is MADE silently: the class kept is the right one", () => {
    const s = summarizeDiagnostics(registryWithDpe("B", 126, 3), PROPERTY, new Date("2026-09-01"));
    // What matters, and has not changed: C is kept, not B.
    expect(s.dpe?.classeEnergie).toBe("C");
  });

  it("⚠⚠ and it is no longer explained on screen, neither in the row nor in the summary", () => {
    const s = summarizeDiagnostics(registryWithDpe("B", 126, 3), PROPERTY, new Date("2026-09-01"));
    const everywhere = [
      ...s.pointsDAttention.map((p) => p.texte),
      ...(s.lignes.find((l) => l.code === "dpe")?.problemes.map((p) => p.texte) ?? []),
    ].join(" | ");
    expect(everywhere).not.toContain("Classe C retenue");
    expect(everywhere).not.toContain("dépasse le seuil");
  });
});

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * THE CASE OF 6273, AND IT IS THE EXACT MIRROR OF 6312 (figures made up too).
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠⚠ On 6312, the LETTER was wrong and the figures right: the recomputation
 * was right to correct. On 6273, a FIGURE is wrong, so the same recomputation
 * was wrong.
 *
 * The screen showed « DPE D, 214 kWh/m²/an, GES B, 64 kg CO2/m²/an » and,
 * just below, « Classe E : location interdite à partir du 01/01/2034 ».
 * The agency, on 05/09/2026: "it is contradictory, the DPE is indeed D, so no
 * warning."
 *
 * ⚠ THE REPORT WAS OPENED, and it settles it: its pages carry text, and
 * « 64 » does not appear once. The label says 9 kg CO₂/m²/year, and page 1
 * confirms it otherwise: the yearly emissions it prints (« ce logement émet
 * … kg de CO₂ par an »), divided by the living area, give the same figure.
 * The reading had invented the 64.
 *
 * ⚠⚠ AND THE CHECK THAT CATCHES IT WAS FREE, UNDER OUR NOSE: the same reading
 * returned « classeGes: B » next to « emissionsGes: 64 », while class B stops
 * at 11. Three classes apart, in the same report. The check existed for
 * energy since 6312; nobody had applied it to emissions.
 */
describe("a figure that contradicts its own letter no longer downgrades anything", () => {
  /** Folder 6273: a flat in a condominium. */
  const PROPERTY_6273 = {
    anneeConstruction: 1972,
    copropriete: true,
    gazFixe: false,
    vefa: false,
    ville: "FICTIVILLE",
  };

  function registry6273(ghgClass: string, emissions: number) {
    return registerDocumentReading(
      {},
      {
        documentId: "app_folder.6273.etat_electrique",
        libelleGed: "Etat electrique",
        nomFichier: "etat_electrique_SamiraHADDOUCHE_4f9d6.pdf",
        nature: "diagnostic",
        champs: {
          typeReel: "diagnostic",
          diagnostics: {
            diagnosticsPresents: [{ type: "dpe", dateRealisation: "2025-04-24", resume: "DPE D" }],
            dpe: {
              classeEnergie: "D",
              classeGes: ghgClass,
              consommationEnergie: 214,
              emissionsGes: emissions,
              surfaceHabitable: 52.4,
              numeroAdeme: "2500E7654321B",
            },
          },
        },
        luLe: "2026-08-21T09:00:00.000Z",
      }
    );
  }

  it("⚠⚠ the DPE stays D: the invented emissions do not downgrade it to E", () => {
    const s = summarizeDiagnostics(registry6273("B", 64), PROPERTY_6273, new Date("2026-09-05"));
    expect(s.dpe?.classeEnergie).toBe("D");
  });

  it("⚠⚠ and NO Climate law warning comes out, that was the agency's request", () => {
    const s = summarizeDiagnostics(registry6273("B", 64), PROPERTY_6273, new Date("2026-09-05"));
    const everywhere = [
      ...s.pointsDAttention.map((p) => p.texte),
      ...(s.lignes.find((l) => l.code === "dpe")?.problemes.map((p) => p.texte) ?? []),
    ].join(" | ");
    expect(everywhere).not.toContain("location interdite");
    expect(everywhere).not.toContain("Classe E");
  });

  it("⚠ but the contradiction is STATED, with the action: the report must be opened", () => {
    const s = summarizeDiagnostics(registry6273("B", 64), PROPERTY_6273, new Date("2026-09-05"));
    const everywhere = s.pointsDAttention.map((p) => p.texte).join(" | ");
    expect(everywhere).toContain("64");
    expect(everywhere).toContain("Ouvrez le rapport");
  });

  it("⚠ with the REAL value of the report, everything is silent", () => {
    // 9 kg CO₂/m²/year is indeed the announced class B: nothing to report.
    const s = summarizeDiagnostics(registry6273("B", 9), PROPERTY_6273, new Date("2026-09-05"));
    expect(s.dpe?.classeEnergie).toBe("D");
    const everywhere = s.pointsDAttention.map((p) => p.texte).join(" | ");
    expect(everywhere).not.toContain("Ouvrez le rapport");
  });

  /**
   * ⚠⚠ THE SAFEGUARD MUST NOT SWALLOW A REAL DOWNGRADE. A dwelling with low
   * consumption but high emissions is really classed by its emissions, and
   * when both GHG values agree, the computation must keep deciding as before.
   */
  it("⚠⚠ a consistent GHG still downgrades", () => {
    // 55 kg CO₂/m²/year IS a class E, and the reading does announce E.
    const s = summarizeDiagnostics(registry6273("E", 55), PROPERTY_6273, new Date("2026-09-05"));
    expect(s.dpe?.classeEnergie).toBe("E");
    const everywhere = s.pointsDAttention.map((p) => p.texte).join(" | ");
    expect(everywhere).toContain("location interdite");
  });

  it("a right class is left untouched, and nothing is announced", () => {
    const s = summarizeDiagnostics(registryWithDpe("C", 126, 3), PROPERTY, new Date("2026-09-01"));
    expect(s.dpe?.classeEnergie).toBe("C");
    expect(s.pointsDAttention.map((p) => p.texte).join(" | ")).not.toContain("corrigée");
  });

  it("⚠ without both figures, the value read stays: the computation is silent", () => {
    const s = summarizeDiagnostics(registryWithDpe("B", 126, null), PROPERTY, new Date("2026-09-01"));
    expect(s.dpe?.classeEnergie).toBe("B");
  });
});
