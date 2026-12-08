import { describe, expect, it } from "vitest";
import { summarizeDiagnostics, collectDiagnosticIssues } from "../../src/diagnostics/diagnostics-summary";
import { registerDocumentReading, type DocumentReadingRegistry } from "../../src/documents/document-reading-registry";
import type { DiagnosticPropertyContext } from "../../src/diagnostics/diagnostic-requirements-and-validity";

/**
 * THE DIAGNOSTICS SCREEN, ON THE TWO REPORTS OF FILE 6312.
 *
 * ⚠ THE VALUES OF THIS FILE ARE MADE UP, but they keep the exact shape of
 * the readings kept on 31/08/2026. That shape is what gives this bench its
 * only value: it carries a contradiction nobody had imagined.
 *
 * The file contains TWO grouped diagnostic files, stored in two different
 * GP1 boxes, and they DO NOT SAY THE SAME THING:
 *
 *   amiante_…pdf  →  asbestos "non dégradé", DPE class B
 *   dpe_file_…pdf →  asbestos "dégradé",     DPE class C
 *
 * Degraded or not degraded means works or mere monitoring. B or C means
 * different letting rules. Taking the last stored reading would decide at
 * random from the file order.
 */

const ASBESTOS_PDF = {
  diagnosticsPresents: [
    {
      type: "dpe",
      dateRealisation: "2026-03-17",
      validiteAffichee: "2036-03-16",
      resume: "Classe B, 126 kWh/m²/an, 3 kg CO₂/m²/an",
    },
    {
      type: "amiante",
      dateRealisation: "2026-03-16",
      validiteAffichee: null,
      resume: "Présence d'amiante (conduit en fibres-ciment, état non dégradé)",
      presence: true,
      materiaux: [
        {
          materiau: "Conduit en fibres-ciment",
          localisation: "Extérieur - Garage",
          etat: "non_degrade",
        },
      ],
    },
    {
      type: "plomb",
      dateRealisation: "2026-03-16",
      validiteAffichee: "2026-07-23",
      resume: "Absence de plomb",
      presence: false,
      localisations: [],
    },
  ],
  dpe: {
    classeEnergie: "B",
    classeGes: "A",
    consommationEnergie: 126,
    emissionsGes: 3,
    surfaceHabitable: 87.6,
    anneeConstruction: null,
    validite: "2036-03-16",
    numeroAdeme: "2600E1234567A",
    equipements: ["chaudierePAC", "ballonThermo", "vmc"],
  },
  erp: null,
  alertes: ["Amiante positif : conduit en fibres-ciment (Extérieur - Garage)"],
};

const DPE_PDF = {
  diagnosticsPresents: [
    {
      type: "dpe",
      dateRealisation: "2026-03-17",
      validiteAffichee: "2036-03-16",
      resume: "DPE C, GES A, 126 kWh/m²/an, 3 kg CO₂/m²/an",
    },
    {
      type: "amiante",
      dateRealisation: "2026-03-16",
      validiteAffichee: null,
      resume: "Présence d'amiante : conduit en fibres-ciment (extérieur - garage) dégradé",
      conclusion: "Présence d'amiante",
      presence: true,
      materiaux: [
        {
          materiau: "Conduit en fibres-ciment",
          localisation: "Extérieur - Garage",
          etat: "degrade",
        },
      ],
    },
    {
      type: "elec",
      dateRealisation: "2026-03-16",
      validiteAffichee: "2028-03-16",
      resume: "Installation électrique sans anomalie",
      conclusion: "L'installation intérieure d'électricité ne comporte aucune anomalie",
    },
  ],
  dpe: {
    classeEnergie: "C",
    classeGes: "A",
    consommationEnergie: 126,
    emissionsGes: 3,
    surfaceHabitable: 87.6,
    anneeConstruction: 1932,
    validite: "2036-03-16",
    numeroAdeme: "2600E1234567A",
    equipements: ["chaudierePAC", "ballonThermo", "vmc"],
  },
  erp: null,
  alertes: ["Amiante positif : conduit en fibres-ciment dégradé (extérieur - garage)"],
};

function registry6312() {
  let r = registerDocumentReading(
    {},
    {
      documentId: "app_folder.6312.amiante",
      libelleGed: "Amiante",
      nomFichier: "amiante_Jean_baptisteFAURE_9e8d1.pdf",
      nature: "diagnostic",
      champs: { typeReel: "diagnostic", diagnostics: ASBESTOS_PDF },
      luLe: "2026-08-31T13:00:00.000Z",
    }
  );
  r = registerDocumentReading(r, {
    documentId: "app_folder.6312.dpe_file",
    libelleGed: "DPE",
    nomFichier: "dpe_file_Jean_baptisteFAURE_6b3f0.pdf",
    nature: "diagnostic",
    champs: { typeReel: "diagnostic", diagnostics: DPE_PDF },
    luLe: "2026-08-31T13:01:00.000Z",
  });
  return r;
}

// Detached house from 1932, no declared gas.
const PROPERTY: DiagnosticPropertyContext = {
  anneeConstruction: 1932,
  copropriete: false,
  gazFixe: false,
  vefa: false,
  ville: "EXEMPLEVILLE",
};

const THE_DAY = new Date("2026-08-31T12:00:00Z");

describe("the diagnostics screen, on the two reports of the 6312", () => {
  it("keeps the MOST SEVERE finding, never the last stored", () => {
    const s = summarizeDiagnostics(registry6312(), PROPERTY, THE_DAY);
    const asbestos = s.lignes.find((l) => l.code === "amiante")!;
    // ⚠ Showing "non dégradé" and hiding the other reading would decide
    // that no works need planning.
    expect(asbestos.problemes[0]?.gravite).toBe("alerte");
    expect(asbestos.problemes[0]?.texte).toContain("dégradé");
    expect(asbestos.problemes[0]?.texte).toContain("Conduit en fibres-ciment");
  });

  it("SHOWS the contradiction between the two documents, with the document", () => {
    const s = summarizeDiagnostics(registry6312(), PROPERTY, THE_DAY);
    const asbestos = s.lignes.find((l) => l.code === "amiante")!;
    expect(asbestos.contradictions).toHaveLength(1);
    expect(asbestos.contradictions[0].nomFichier).toBe("amiante_Jean_baptisteFAURE_9e8d1.pdf");
    expect(asbestos.contradictions[0].constat).toContain("non dégradé");
    // And it surfaces in the points to decide, not only in the card.
    expect(s.pointsDAttention.some((p) => p.texte.includes("ne disent pas la même chose"))).toBe(true);
  });

  /**
   * ⚠⚠ ON THE 6312, THERE IS NOTHING TO DECIDE, and the screen must not
   * pretend otherwise.
   *
   * The agency's order of 02/09/2026: "on the DPE you are talking nonsense". Both
   * documents carry the SAME report - same ADEME number, same validity, same
   * figures (126 kWh/m²/year, 3 kg CO₂/m²/year). Only the READ class differs,
   * and 126 exceeds the class B threshold. So it is not a disagreement
   * between two documents: it is a faulty reading the calculation unmasks on
   * its own.
   *
   * The screen still showed "Classe énergie contradictoire selon les pièces
   * [...] à trancher sur les rapports", on top of the two other messages. It
   * sent the property manager to arbitrate an already settled question.
   */
  /**
   * ⚠⚠ THE CALCULATION DECIDES, AND SAYS NOTHING MORE. The agency's order of
   * 04/09/2026: "remove this error, we already talked about it, it is a
   * reading defect". This test required the announcement; it now requires
   * its silence, and above all that the kept class is always the right one.
   */
  it("⚠⚠ decides on its own, mentioning neither contradiction nor correction", () => {
    const s = summarizeDiagnostics(registry6312(), PROPERTY, THE_DAY);
    const says = s.pointsDAttention
      .filter((p) => p.code === "dpe")
      .map((p) => p.texte)
      .join(" | ");

    // What matters, and has not changed: C is indeed the kept class.
    expect(s.dpe?.classeEnergie).toBe("C");

    // ⚠ And the screen no longer tells the correction on every file.
    expect(says).not.toContain("Classe C retenue");
    expect(says).not.toContain("dépasse le seuil");
    // ⚠ Nor the contradiction, which never existed: both reports carry the
    // same figures, a single reading got it wrong.
    expect(says).not.toContain("contradictoire");
    expect(says).not.toContain("à trancher sur les rapports");
  });

  it("carries the finding of EACH diagnostic, not only the expired ones", () => {
    const s = summarizeDiagnostics(registry6312(), PROPERTY, THE_DAY);
    expect(s.lignes.find((l) => l.code === "plomb")!.constat).toBe("Absence de plomb");
    expect(s.lignes.find((l) => l.code === "elec")!.constat).toBe("Installation électrique sans anomalie");
    expect(s.lignes.find((l) => l.code === "dpe")!.constat).toContain("126 kWh");
  });

  it("⚠ an ABSENCE of lead means unlimited validity, despite the report date", () => {
    // The report shows "valide jusqu'au 23/07/2026", so past on 31/08. And
    // yet the finding is "absence de plomb": in that case the law sets no
    // limit, and crying expired would send someone to redo a diagnostic that
    // need not be. The module's rule decides, not the date printed on the
    // page.
    const s = summarizeDiagnostics(registry6312(), PROPERTY, THE_DAY);
    const lead = s.lignes.find((l) => l.code === "plomb")!;
    expect(lead.validite).toBe("valide");
    expect(lead.constat).toBe("Absence de plomb");
  });

  it("highlights a REALLY expired diagnostic", () => {
    // An electrical installation statement from 2018: six years of validity
    // for a letting, it has been past since 2024.
    const r = registerDocumentReading(
      {},
      {
        documentId: "app_folder.6312.etat_electrique",
        libelleGed: "Etat electrique",
        nomFichier: "etat_electrique_vieux.pdf",
        nature: "diagnostic",
        champs: {
          typeReel: "diagnostic",
          diagnostics: {
            diagnosticsPresents: [
              {
                type: "elec",
                dateRealisation: "2018-10-22",
                validiteAffichee: "2024-10-21",
                resume: "Installation électrique sans anomalie",
                conclusion: "Aucune anomalie",
              },
            ],
            dpe: null,
            erp: null,
            alertes: [],
          },
        },
        luLe: "2026-08-31T13:00:00.000Z",
      }
    );
    const s = summarizeDiagnostics(r, PROPERTY, THE_DAY);
    const electrical = s.lignes.find((l) => l.code === "elec")!;
    expect(electrical.validite).toBe("perime");
    const item = s.pointsDAttention.find((p) => p.texte.includes("périmé"));
    expect(item).toBeTruthy();
    expect(item!.texte).toContain("À refaire avant la mise en location");
  });

  it("returns the dwelling's equipment, ready to fill the property", () => {
    const s = summarizeDiagnostics(registry6312(), PROPERTY, THE_DAY);
    expect(s.equipements.map((e) => e.cle)).toEqual(["chaudierePAC", "ballonThermo", "vmc"]);
    // The label is the module's, not the technical key.
    expect(s.equipements[0].libelle.length).toBeGreaterThan(3);
  });

  it("says what is MISSING, instead of staying silent", () => {
    const s = summarizeDiagnostics(registry6312(), PROPERTY, THE_DAY);
    // The ERP is required everywhere; it was read in neither report.
    expect(s.manquants.map((l) => l.code)).toContain("erp");
    expect(s.pointsDAttention.some((p) => p.texte.includes("absent du dossier"))).toBe(true);
    expect(s.presents).toBeLessThan(s.exiges);
  });

  it("does not cry wolf over an isolated non-degraded asbestos", () => {
    // ⚠ Monitoring is not an alert: flagging everything at the same level
    // would amount to flagging nothing.
    const p = collectDiagnosticIssues({
      type: "amiante",
      dateRealisation: "2026-03-16",
      validiteAffichee: null,
      resume: null,
      conclusion: null,
      presence: true,
      materiaux: [{ materiau: "Conduit", localisation: "Garage", etat: "non_degrade" }],
    });
    expect(p).toHaveLength(1);
    expect(p[0].gravite).toBe("surveillance");
  });

  it("a file without any report SAYS so", () => {
    const s = summarizeDiagnostics({}, PROPERTY, THE_DAY);
    expect(s.aucunRapportLu).toBe(true);
    expect(s.presents).toBe(0);
    expect(s.manquants.length).toBeGreaterThan(0);
  });
});

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ EACH DIAGNOSTIC POINTS TO ITS OWN PAGES, NOT TO THE WHOLE BATCH.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * The agency's order, 04/09/2026, repeated: "in the diagnostics, you did not do
 * the requested split. Take every diag you have, read them, and SPLIT THEM
 * DIAG BY DIAG. We already saw this instruction yesterday."
 *
 * The split did happen at reading time, segment by segment. It was lost
 * just before the screen: the DPE and the living area both showed "open
 * amiante_….pdf", that is the whole file.
 */
describe("the split of a grouped file reaches the screen", () => {
  const groupedFile = () =>
    registerDocumentReading(
      {},
      {
        documentId: "d-diags",
        libelleGed: "Amiante",
        nomFichier: "diagnostics-groupes.pdf",
        nature: "diagnostic" as const,
        champs: {
          typeReel: "diagnostic",
          diagnostics: {
            diagnosticsPresents: [
              {
                type: "dpe",
                resume: "DPE C",
                dateRealisation: "2026-03-17",
                pageDebut: 10,
                pageFin: 17,
              },
              {
                type: "amiante",
                resume: "Absence d’amiante",
                presence: false,
                dateRealisation: "2026-03-17",
                pageDebut: 1,
                pageFin: 9,
              },
            ],
          },
        },
        luLe: "2026-09-04T09:00:00.000Z",
      }
    );

  it("⚠⚠ each diagnostic carries ITS pages, not the batch ones", () => {
    const s = summarizeDiagnostics(groupedFile(), PROPERTY, THE_DAY);
    const dpe = s.lignes.find((l) => l.code === "dpe")!;
    const asbestos = s.lignes.find((l) => l.code === "amiante")!;
    expect(dpe.pageDebut).toBe(10);
    expect(dpe.pageFin).toBe(17);
    expect(asbestos.pageDebut).toBe(1);
    expect(asbestos.pageFin).toBe(9);
    // ⚠ And they do come from the SAME file: that is the whole point of the split.
    expect(dpe.nomFichier).toBe(asbestos.nomFichier);
  });

  it("⚠ a report uploaded alone has no pages: there is nothing to split", () => {
    const alone = registerDocumentReading(
      {},
      {
        documentId: "d-dpe",
        libelleGed: "DPE",
        nomFichier: "dpe.pdf",
        nature: "diagnostic" as const,
        champs: {
          typeReel: "diagnostic",
          diagnostics: {
            diagnosticsPresents: [{ type: "dpe", resume: "DPE C", dateRealisation: "2026-03-17" }],
          },
        },
        luLe: "2026-09-04T09:00:00.000Z",
      }
    );
    const row = summarizeDiagnostics(alone, PROPERTY, THE_DAY).lignes.find((l) => l.code === "dpe")!;
    expect(row.pageDebut).toBeNull();
    expect(row.pageFin).toBeNull();
  });

  it("⚠ an absurd page is rejected rather than displayed", () => {
    const wrong = registerDocumentReading(
      {},
      {
        documentId: "d-x",
        libelleGed: "DPE",
        nomFichier: "dpe.pdf",
        nature: "diagnostic" as const,
        champs: {
          typeReel: "diagnostic",
          diagnostics: {
            diagnosticsPresents: [{ type: "dpe", resume: "DPE C", dateRealisation: "2026-03-17", pageDebut: 0 }],
          },
        },
        luLe: "2026-09-04T09:00:00.000Z",
      }
    );
    const row = summarizeDiagnostics(wrong, PROPERTY, THE_DAY).lignes.find((l) => l.code === "dpe")!;
    expect(row.pageDebut).toBeNull();
  });
});

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ THE YEAR 1932 WAS LOST, AND WITH IT THE LEAD REPORT OBLIGATION.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Found on 04/09/2026 while checking that the 6312 was engraved before its
 * deletion. The file carries TWO readings of the SAME report (same ADEME
 * number, same date, same figures): one gives
 * anneeConstruction 1932, the other null. The DPE was kept AS A WHOLE, and
 * at equal date the first filed won, the one without the year.
 *
 * ⚠ THE CONSEQUENCE IS LEGAL. Without the year, the lead exposure risk
 * report went from "required, mandatory for the lease" to "not required,
 * year unknown". Yet the CREP threshold is 1949: a 1932 house is fully
 * subject to it.
 *
 * ⚠ The fix applies to diagnostics the rule the agency set for the two sides of
 * an identity card: we MERGE, we never replace an already filled field.
 */
describe("two readings of the same report complement each other instead of overwriting", () => {
  it("⚠⚠ the construction year survives when only one of the two readings carries it", () => {
    const s = summarizeDiagnostics(registry6312(), PROPERTY, THE_DAY);
    // 1932 is only present in the reading of the "dpe_file" file.
    expect(s.dpe?.anneeConstruction).toBe(1932);
  });

  it("⚠ and the newest reading keeps priority over what it filled", () => {
    const s = summarizeDiagnostics(registry6312(), PROPERTY, THE_DAY);
    // Both readings carry the same area: nothing must have changed it.
    expect(s.dpe?.surfaceHabitable).toBe(87.6);
    // And the ADEME number, identical on both sides, stays the report's.
    expect(s.dpe?.numeroAdeme).toBe("2600E1234567A");
  });

  /**
   * ⚠⚠ THE REAL STAKE, PLAINLY: without the year, lead was no longer required.
   * This test replays it starting from a context WITHOUT a year, as the
   * screen computed it before the fix.
   */
  it("⚠⚠ a 1932 house must require the lead report, threshold 1949", () => {
    const withIt = summarizeDiagnostics(registry6312(), { ...PROPERTY, anneeConstruction: 1932 }, THE_DAY);
    const leadWith = withIt.lignes.find((l) => l.code === "plomb")!;
    expect(leadWith.exige).toBe(true);

    // And without the year, it falls back to "we do not know": that is what
    // losing the year produced, on a property that is subject to it.
    const without = summarizeDiagnostics(registry6312(), { ...PROPERTY, anneeConstruction: null }, THE_DAY);
    const leadWithout = without.lignes.find((l) => l.code === "plomb")!;
    expect(leadWithout.exige).toBe(false);
  });
});

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ EACH REPORT OPENS ITS OWN FILE, NOT THE GROUPED FILE.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * The agency's finding, 04/09/2026: "the diagnostics are not split, you always
 * open the same one (asbestos) except in asbestos, where you open the DPE!
 * And you do not split by stating from page x to page y."
 *
 * ⚠ THE SPLIT HAPPENED, AND NOBODY COULD OPEN IT. The server writes one file
 * per report at each reading and logs it: "5 fichier(s) écrit(s) - dpe (…
 * p.), amiante (… p.), plomb (… p.), gaz (… p.), elec (… p.)". No route
 * served them, and the registry did not carry them.
 *
 * ⚠ AND THE INVERSION THE AGENCY SAW IS EXPLAINED: the row keeps the MOST SEVERE
 * reading. For asbestos, it is the "dpe_file" file's (which says
 * "dégradé"), hence an "open dpe_file" button on the asbestos card. With
 * the chunk, each report opens its own, whatever the kept reading.
 */
describe("each diagnostic opens its own chunk", () => {
  const groupWithChunks = () =>
    registerDocumentReading(
      {},
      {
        documentId: "app_folder.6312.amiante",
        libelleGed: "Amiante",
        nomFichier: "amiante_Jean_baptisteFAURE_9e8d1.pdf",
        nature: "diagnostic" as const,
        champs: {
          typeReel: "diagnostic",
          diagnostics: {
            diagnosticsPresents: [
              { type: "dpe", resume: "DPE C", dateRealisation: "2026-03-17" },
              { type: "plomb", resume: "Absence de plomb", presence: false, dateRealisation: "2026-03-16" },
            ],
          },
          // What the server writes: one chunk per report, with its pages.
          morceauxDecoupes: [
            { type: "dpe", debut: 1, fin: 12, nombrePages: 12, nomFichier: "6312-dpe.pdf" },
            { type: "plomb", debut: 22, fin: 33, nombrePages: 12, nomFichier: "6312-plomb.pdf" },
          ],
        },
        luLe: "2026-09-04T17:00:00.000Z",
      }
    );

  it("⚠⚠ the DPE opens the DPE chunk, lead the lead one", () => {
    const s = summarizeDiagnostics(groupWithChunks(), PROPERTY, THE_DAY);
    const dpe = s.lignes.find((l) => l.code === "dpe")!;
    const lead = s.lignes.find((l) => l.code === "plomb")!;
    expect(dpe.morceau?.type).toBe("dpe");
    expect(dpe.morceau?.nomFichier).toBe("6312-dpe.pdf");
    expect(lead.morceau?.type).toBe("plomb");
    // ⚠ And they do NOT point to the same file, which was the defect.
    expect(dpe.morceau?.nomFichier).not.toBe(lead.morceau?.nomFichier);
  });

  it("⚠⚠ the pages come from the real split, not from a guess", () => {
    const s = summarizeDiagnostics(groupWithChunks(), PROPERTY, THE_DAY);
    const dpe = s.lignes.find((l) => l.code === "dpe")!;
    const lead = s.lignes.find((l) => l.code === "plomb")!;
    expect([dpe.pageDebut, dpe.pageFin]).toEqual([1, 12]);
    expect([lead.pageDebut, lead.pageFin]).toEqual([22, 33]);
  });

  it("⚠ an unsplit file invents no chunk", () => {
    const s = summarizeDiagnostics(registry6312(), PROPERTY, THE_DAY);
    for (const l of s.lignes.filter((x) => x.present)) {
      expect(l.morceau).toBeNull();
    }
  });

  /**
   * ⚠⚠ THE EXACT CASE THE AGENCY SAW: asbestos keeps the reading of the
   * "dpe_file" file, which is the most severe. Its button must still open
   * the ASBESTOS chunk, not the file the reading comes from.
   */
  it("⚠⚠ asbestos opens the asbestos chunk, even if its reading comes from the other file", () => {
    let r = groupWithChunks();
    r = registerDocumentReading(r, {
      documentId: "app_folder.6312.dpe_file",
      libelleGed: "DPE",
      nomFichier: "dpe_file_Jean_baptisteFAURE_6b3f0.pdf",
      nature: "diagnostic" as const,
      champs: {
        typeReel: "diagnostic",
        diagnostics: {
          diagnosticsPresents: [
            {
              type: "amiante",
              resume: "Présence d’amiante dégradé",
              presence: true,
              dateRealisation: "2026-03-16",
              materiaux: [{ materiau: "Conduit", localisation: "Garage", etat: "degrade" }],
            },
          ],
        },
        morceauxDecoupes: [{ type: "amiante", debut: 13, fin: 21, nombrePages: 9, nomFichier: "6312b-amiante.pdf" }],
      },
      luLe: "2026-09-04T17:01:00.000Z",
    });
    const asbestos = summarizeDiagnostics(r, PROPERTY, THE_DAY).lignes.find((l) => l.code === "amiante")!;
    expect(asbestos.morceau?.type).toBe("amiante");
    expect(asbestos.morceau?.nomFichier).toBe("6312b-amiante.pdf");
  });
});
