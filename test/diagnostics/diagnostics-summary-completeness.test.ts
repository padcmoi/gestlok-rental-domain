import { describe, expect, it } from "vitest";
import { summarizeDiagnostics } from "../../src/diagnostics/diagnostics-summary";
import { registerDocumentReading, type DocumentReadingRegistry } from "../../src/documents/document-reading-registry";
import type { DiagnosticPropertyContext } from "../../src/diagnostics/diagnostic-requirements-and-validity";
import { countOwnerFileDocuments, buildMissingDocumentsRequest } from "../../src/owner-file/missing-documents-request";
import {
  VERIFIABLE_REPORT_SPLIT_VERSION,
  type DocumentReportSplit,
  type ReportSegmentFacts,
  type ReportSegmentForCompleteness,
} from "../../src/diagnostics/diagnostic-report-completeness";
import type { ReportPageNumbering, MissingPageZone } from "../../src/documents/printed-page-numbering";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ AN INCOMPLETE REPORT IS REQUESTED LIKE A MISSING ONE, AND THE SCREEN SAYS SO.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * The agency's order of 14/09/2026, in front of the 6587 DPE card pointing to
 * the summary (pages 1 to 5) of a 46-page file whose real DPE spans pages 23
 * to 33: "you absolutely must check the completeness of every diag and
 * raise an alert when a diag is incomplete."
 *
 * Model: `diagnostics-perimes-reclames.test.ts`. The verdict is computed at
 * display time on the FACTS the split stored with the chunks
 * (`champs.morceauxDecoupes[].faits`, `champs.decoupe`): nothing is paid,
 * and a document read before that date is "not yet checked", never
 * "incomplete".
 */

const FILE = "dpe_file_HugoBRUNET_c7d31.pdf";

/** A kept 6587 reading (fictitious figures, real shape): "DPE C", a GES class read as "8", a read validity of 2029-10-13. */
const READING_6587 = {
  diagnosticsPresents: [
    {
      type: "surface",
      dateRealisation: "2026-08-22",
      resume: "Surface habitable (loi Boutin) 41,20 m²",
      validiteAffichee: null,
      surfaceMesuree: 41.2,
    },
    {
      type: "dpe",
      dateRealisation: "2026-08-22",
      resume: "DPE C, GES 8",
      validiteAffichee: "2029-10-13",
      conclusion: "Estimation des coûts annuels : entre 760 € et 1 060 € par an",
    },
    {
      type: "amiante",
      dateRealisation: "2026-08-22",
      resume: "Absence d'amiante dans les matériaux sondés",
      presence: false,
      materiaux: [],
      validiteAffichee: "2029-11-04",
    },
    {
      type: "elec",
      dateRealisation: "2026-08-22",
      resume: "Présence d'anomalies électriques",
      conclusion:
        "L'installation intérieure d'électricité comporte une ou des anomalies pour laquelle ou lesquelles il est vivement recommandé d'agir afin d'éliminer les dangers qu'elle(s) présente(nt).",
      validiteAffichee: "2030-11-10",
    },
    {
      type: "erp",
      dateRealisation: "2026-08-23",
      conclusion:
        "Zone sismique 1 (très faible), radon niveau 1, pas de PPR naturels/miniers/technologiques, pas d'OLD, pas de SIS",
      validiteAffichee: null,
    },
  ],
  dpe: {
    classeEnergie: "C",
    classeGes: "8",
    consommationEnergie: 163,
    emissionsGes: 8,
    numeroAdeme: "2600E1234567X",
    surfaceHabitable: 41.2,
    validite: "2029-10-13",
    anneeConstruction: 1994,
    equipements: [],
  },
  erp: { risques: "Zone sismique 1 (très faible), radon niveau 1" },
  alertes: ["Anomalie électrique : liaison équipotentielle absente dans la salle de bains"],
};

/** `expect.stringContaining`, typed as `unknown` so that it never spreads an `any`. */
const containing: (text: string) => unknown = (text) => expect.stringContaining(text);

/**
 * The zones as code, derived from the fixture's sentences (the real index
 * always carries them, bounds included; the judge never rereads the
 * sentence).
 */
function zonesOf(where: string[], missingCount: number) {
  return where.map((o, i) => {
    const numbers = (o.match(/\d+/g) ?? []).map(Number);
    const total = numbers[numbers.length - 1] ?? 0;
    if (o.startsWith("avant"))
      return {
        position: "avant",
        manque: i === 0 ? missingCount : 0,
        de: null,
        a: numbers[0] ?? null,
        total,
      } satisfies MissingPageZone;
    if (o.startsWith("après"))
      return {
        position: "apres",
        manque: i === 0 ? missingCount : 0,
        de: numbers[0] ?? null,
        a: null,
        total,
      } satisfies MissingPageZone;
    return {
      position: "entre",
      manque: i === 0 ? missingCount : 0,
      de: numbers[0] ?? null,
      a: numbers[1] ?? null,
      total,
    } satisfies MissingPageZone;
  });
}

function numbering(total: number, seen: number[], firstPage: number, p: Partial<ReportPageNumbering> = {}) {
  return {
    total,
    vus: seen.map((pageNumber, i) => ({ numero: pageNumber, page: firstPage + i })),
    forme: "Page k/N",
    manque: 0,
    ou: [],
    illisibles: [],
    modeOCR: false,
    imagesCreditees: 0,
    ordreCasse: false,
    zones: zonesOf(p.ou ?? [], p.manque ?? 0),
    ...p,
  } satisfies ReportPageNumbering;
}

const DPE_SECTIONS = [
  "page de titre (Etabli le, Valable jusqu'au)",
  "schéma des déperditions ou descriptif du logement",
  "vue d'ensemble des équipements",
  "recommandations",
  "fiche technique du logement",
  "références réglementaires ou numéro ADEME",
];

function facts(p: Partial<ReportSegmentFacts> = {}) {
  return {
    numerotation: numbering(11, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], 23),
    ordreCasse: false,
    rubriques: { profil: "dpe2021", vues: DPE_SECTIONS, absentes: [] },
    pagesAnnoncees: null,
    gabaritVide: null,
    datesImprimees: { etabliLe: "2026-08-22", valableJusquAu: "2036-08-21", page: 23 },
    identifiant: "DOSSIER:=12345/26/67890",
    pageTitre: 23,
    imbrique: false,
    serieHeritee: false,
    tronque: false,
    nombrePages: 11,
    caracteresParPage: 2100,
    scanne: false,
    ...p,
  } satisfies ReportSegmentFacts;
}

/** The 6587 DPE as the fixed split stores it: pages 23 to 33, Page 1/11 to 11/11. */
const COMPLETE_DPE: ReportSegmentForCompleteness = {
  type: "dpe",
  debut: 23,
  fin: 33,
  nombrePages: 11,
  pageTitre: 23,
  nomFichier: "6587-dpe.pdf",
  faits: facts(),
};

/** The same, cut down to its first five pages (case S4 of the design). */
const DPE_1_TO_5: ReportSegmentForCompleteness = {
  type: "dpe",
  debut: 23,
  fin: 27,
  nombrePages: 5,
  pageTitre: 23,
  nomFichier: "6587-dpe.pdf",
  faits: facts({
    numerotation: numbering(11, [1, 2, 3, 4, 5], 23, { manque: 6, ou: ["après la page 5 sur 11"] }),
    rubriques: {
      profil: "dpe2021",
      vues: DPE_SECTIONS.filter((r) => r !== "fiche technique du logement"),
      absentes: ["fiche technique du logement"],
    },
    nombrePages: 5,
  }),
};

const OTHER_CHUNKS: ReportSegmentForCompleteness[] = [
  {
    type: "amiante",
    debut: 1,
    fin: 15,
    nombrePages: 15,
    pageTitre: 6,
    nomFichier: "6587-amiante.pdf",
    faits: facts({
      numerotation: numbering(10, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 6, { forme: "k /N" }),
      rubriques: { profil: "amiante", vues: ["conclusion"], absentes: [] },
      datesImprimees: null,
      pageTitre: 6,
      nombrePages: 15,
      pagesAnnoncees: 10,
    }),
  },
  {
    type: "elec",
    debut: 16,
    fin: 22,
    nombrePages: 7,
    pageTitre: 16,
    nomFichier: "6587-elec.pdf",
    faits: facts({
      numerotation: numbering(7, [1, 2, 3, 4, 5, 6, 7], 16, { forme: "k /N" }),
      rubriques: { profil: "elec", vues: [], absentes: [] },
      datesImprimees: null,
      pageTitre: 16,
      nombrePages: 7,
    }),
  },
  {
    type: "surface",
    debut: 34,
    fin: 36,
    nombrePages: 3,
    pageTitre: 34,
    nomFichier: "6587-surface.pdf",
    faits: facts({
      numerotation: numbering(3, [1, 2, 3], 34, { forme: "k /N" }),
      rubriques: { profil: "surface", vues: [], absentes: [] },
      datesImprimees: null,
      pageTitre: 34,
      nombrePages: 3,
    }),
  },
  {
    type: "erp",
    debut: 37,
    fin: 46,
    nombrePages: 10,
    pageTitre: 37,
    nomFichier: "6587-erp.pdf",
    faits: facts({
      numerotation: numbering(10, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 37, { forme: "k / N pages" }),
      rubriques: { profil: "erp", vues: [], absentes: [] },
      datesImprimees: { etabliLe: null, valableJusquAu: "2027-02-23", page: 37 },
      pageTitre: 37,
      nombrePages: 10,
    }),
  },
];

const SPLIT_6587: DocumentReportSplit = {
  version: VERIFIABLE_REPORT_SPLIT_VERSION,
  raison: "decoupe",
  pagesTotal: 46,
  pagesLues: 46,
  enveloppe: {
    pages: [
      { page: 1, nature: "couverture" },
      { page: 4, nature: "attestation" },
      { page: 5, nature: "resume" },
    ],
    typesCites: ["amiante", "dpe", "elec", "erp", "surface"],
    missionsAnnoncees: ["amiante", "erp", "surface", "elec", "dpe"],
  },
};

type DocumentEntry = {
  documentId: string;
  nomFichier: string;
  /** The content fingerprint, returned by the API and stored in `champs.empreinte`; absent on an older reading. */
  empreinte?: string;
  diagnostics?: unknown;
  morceaux?: ReportSegmentForCompleteness[] | null;
  decoupe?: DocumentReportSplit | null;
  /** The nature under which the reading filed the document ("diagnostic" by default). */
  nature?: "diagnostic" | "autre";
};

function registry(...documents: DocumentEntry[]) {
  let r: DocumentReadingRegistry = {};
  for (const p of documents) {
    const nature = p.nature ?? "diagnostic";
    const fields: Record<string, unknown> = { typeReel: nature, diagnostics: p.diagnostics ?? READING_6587 };
    if (p.empreinte) fields.empreinte = p.empreinte;
    if (p.morceaux?.length) fields.morceauxDecoupes = p.morceaux;
    if (p.decoupe) fields.decoupe = p.decoupe;
    r = registerDocumentReading(r, {
      documentId: p.documentId,
      libelleGed: "Diagnostics",
      nomFichier: p.nomFichier,
      nature,
      champs: fields,
      luLe: "2026-09-14T09:00:00.000Z",
    });
  }
  return r;
}

const THE_6587 = (dpe: ReportSegmentForCompleteness = COMPLETE_DPE) =>
  ({
    documentId: "app_folder.6587.dpe_file",
    nomFichier: FILE,
    morceaux: [...OTHER_CHUNKS, dpe],
    decoupe: SPLIT_6587,
  }) satisfies DocumentEntry;

// 1990 flat in co-ownership: DPE, ERP, asbestos (permit before July 1997) and electrical statement are required.
const PROPERTY: DiagnosticPropertyContext = {
  anneeConstruction: 1990,
  copropriete: true,
  gazFixe: false,
  vefa: false,
  ville: "LILLE",
};
const THE_DAY = new Date("2026-09-14T08:00:00Z");

describe("⚠⚠ a required and incomplete DPE goes into the missing list", () => {
  const s = summarizeDiagnostics(registry(THE_6587(DPE_1_TO_5)), PROPERTY, THE_DAY);
  const dpe = s.lignes.find((l) => l.code === "dpe")!;

  it("the card carries the verdict, its text first among the problems, and its origin", () => {
    expect(dpe.present).toBe(true);
    expect(dpe.completude).toBe("incomplet");
    expect(dpe.motifCompletude).toContain(
      "Ce rapport n'est pas complet dans le dossier : il annonce 11 pages (Page 1/11 à Page 11/11), nous en trouvons 5 (pages 23 à 27 de dpe_file_HugoBRUNET_c7d31.pdf)"
    );
    expect(dpe.problemes[0]).toEqual({ gravite: "alerte", texte: dpe.motifCompletude, sujet: "completude" });
    expect(dpe.origineCompletude?.lignePages).toBe(`pages 23 à 27 de ${FILE} (numérotées Page k/N, 1 à 5)`);
    expect(dpe.pageDebut).toBe(23);
    expect(dpe.pageFin).toBe(27);
    expect(dpe.morceau).toEqual({ type: "dpe", nomFichier: "6587-dpe.pdf" });
    // And the point surfaces in the attention points, source of the GP1 report.
    expect(s.pointsDAttention.some((p) => p.code === "dpe" && p.texte === dpe.motifCompletude)).toBe(true);
  });

  it("⚠⚠ in the missing list, with the reason written for the landlord and its two lines", () => {
    const requested = s.manquants.find((l) => l.code === "dpe")!;
    expect(requested).toBeTruthy();
    expect(requested.motifExigence).toBe(
      "Vous nous avez bien transmis votre DPE, mais le document déposé n'en contient qu'une partie : 5 pages sur les 11 que " +
        "compte le rapport. Il nous faut le rapport complet, tel que votre diagnostiqueur vous l'a remis, toutes pages comprises."
    );
    expect(requested.lignesBailleur).toEqual([
      "Pages reçues : 1 à 5 sur 11",
      "Il manque au moins 6 pages après la page 5 sur 11",
    ]);
    expect(requested.dejaReclameParLaSynthese).toBe(false);
    // Only once.
    expect(s.manquants.filter((l) => l.code === "dpe")).toHaveLength(1);
  });

  it('⚠ "present" does not change (the report is in the file), and the count does not credit it', () => {
    expect(dpe.present).toBe(true);
    const complete = summarizeDiagnostics(registry(THE_6587()), PROPERTY, THE_DAY);
    expect(s.presents).toBe(complete.presents);
    expect(s.exiges).toBe(complete.exiges);
    expect(s.manquants).toHaveLength(complete.manquants.length + 1);
    // The landlord's credit is derived from the missing ones, never from the present ones (model: the expired).
    const count = countOwnerFileDocuments({ exigees: 5, vertes: 5 }, { exiges: s.exiges, manquants: s.manquants.length });
    const fullCount = countOwnerFileDocuments(
      { exigees: 5, vertes: 5 },
      { exiges: complete.exiges, manquants: complete.manquants.length }
    );
    expect(count.attendues).toBe(fullCount.attendues);
    expect(count.traitees).toBe(fullCount.traitees - 1);
  });

  it("⚠⚠ and the email to the landlord carries the reason, then the lines under it", () => {
    const m = buildMissingDocumentsRequest(
      { cases: [] },
      s.manquants.map((l) => ({ libelle: l.libelle, motif: l.motifExigence, lignes: l.lignesBailleur })),
      { attendues: 10, traitees: 8 }
    );
    expect(m.texte).toContain("Vous nous avez bien transmis votre DPE");
    expect(m.texte).toContain("<p>Pages reçues : 1 à 5 sur 11<br>Il manque au moins 6 pages après la page 5 sur 11</p>");
    expect(m.texte.indexOf("Pages reçues")).toBeGreaterThan(m.texte.indexOf("Vous nous avez bien transmis votre DPE"));
  });

  it("the other reports of the same file are complete, without badge or mention", () => {
    for (const code of ["amiante", "elec", "erp"] as const) {
      const l = s.lignes.find((x) => x.code === code)!;
      expect(l.completude, code).toBe("complet");
      expect(l.motifCompletude, code).toBeNull();
      expect(
        l.problemes.some((p) => /complet|numérot/i.test(p.texte)),
        code
      ).toBe(false);
    }
    expect(s.lignes.find((x) => x.code === "amiante")!.origineCompletude?.lignePages).toBe(
      `pages 1 à 15 de ${FILE} (numérotées k /N, 1 à 10) ; le rapport lui-même occupe les pages 6 à 15`
    );
  });
});

describe("⚠⚠ what is not requested", () => {
  /**
   * ⚠ FIFTH ROUND: the note of a complete report with an unrecognised section
   * (the judge returned it, nobody read it) joins the card as monitoring;
   * the row stays complete, nothing is requested.
   */
  /**
   * ⚠ DECISION 18 (seventh round): a COMPLETE report has NO mention in its
   * problems (design 5.3). The "unrecognised section" note stays in the
   * judge's fact, readable by a bench, never by the property manager: the
   * fifth round pushed it as monitoring without file or pages, all the way
   * into the report sent to the agency.
   */
  it("a complete DPE with an unrecognised section: complete, with no mention in its problems nor in the attention points", () => {
    const withoutRecommendations: ReportSegmentForCompleteness = {
      ...COMPLETE_DPE,
      faits: facts({
        rubriques: {
          profil: "dpe2021",
          vues: DPE_SECTIONS.filter((r) => r !== "recommandations"),
          absentes: ["recommandations"],
        },
      }),
    };
    const s = summarizeDiagnostics(registry(THE_6587(withoutRecommendations)), PROPERTY, THE_DAY);
    const dpe = s.lignes.find((l) => l.code === "dpe")!;
    expect(dpe.completude).toBe("complet");
    expect(dpe.graviteCompletude).toBe("aucune");
    expect(dpe.motifCompletude).toBeNull();
    expect(dpe.problemes.filter((p) => p.sujet === "completude")).toEqual([]);
    expect(dpe.problemes.some((p) => /rubrique/i.test(p.texte))).toBe(false);
    expect(s.pointsDAttention.some((p) => /rubrique/i.test(p.texte))).toBe(false);
    expect(s.manquants.some((l) => l.code === "dpe")).toBe(false);
  });

  it("an expired AND incomplete DPE is requested only once, as incomplete", () => {
    const reading = {
      ...READING_6587,
      diagnosticsPresents: READING_6587.diagnosticsPresents.map((d) =>
        d.type === "dpe" ? { ...d, dateRealisation: "2019-05-05" } : d
      ),
    };
    const s = summarizeDiagnostics(registry({ ...THE_6587(DPE_1_TO_5), diagnostics: reading }), PROPERTY, THE_DAY);
    const dpe = s.lignes.find((l) => l.code === "dpe")!;
    expect(dpe.validite).toBe("perime");
    expect(dpe.completude).toBe("incomplet");
    const requestedOnes = s.manquants.filter((l) => l.code === "dpe");
    expect(requestedOnes).toHaveLength(1);
    expect(requestedOnes[0].motifExigence).toContain("n'en contient qu'une partie");
    expect(requestedOnes[0].motifExigence).not.toContain("n'est plus valable");
  });

  it('"to check" does not go into the missing list: a single failing angle is not proof', () => {
    const images: ReportSegmentForCompleteness = {
      ...COMPLETE_DPE,
      faits: facts({
        numerotation: numbering(11, [1, 2, 3, 4, 5, 6, 11], 23, { illisibles: [7, 8, 9, 10], imagesCreditees: 4 }),
        rubriques: { profil: "dpe2021", vues: [], absentes: ["fiche technique du logement"] },
      }),
    };
    const s = summarizeDiagnostics(registry(THE_6587(images)), PROPERTY, THE_DAY);
    const dpe = s.lignes.find((l) => l.code === "dpe")!;
    expect(dpe.completude).toBe("a_verifier");
    expect(dpe.motifCompletude).toContain("4 pages de ce rapport sont des images sans texte");
    expect(dpe.problemes.some((p) => p.gravite === "surveillance" && p.texte === dpe.motifCompletude)).toBe(true);
    expect(dpe.motifBailleur).toBeNull();
    expect(s.manquants.some((l) => l.code === "dpe")).toBe(false);
  });

  it("a scan is not judged: not checked, nothing to the landlord", () => {
    const s = summarizeDiagnostics(
      registry({
        documentId: "app_folder.6963.etat_electrique",
        nomFichier: "etat_electrique_HDV_4e8a6.pdf",
        diagnostics: {
          diagnosticsPresents: [
            {
              type: "elec",
              dateRealisation: "2026-02-20",
              resume: "Sans anomalie",
              conclusion: "L'installation ne comporte aucune anomalie",
              validiteAffichee: null,
            },
          ],
          dpe: null,
          erp: null,
          alertes: [],
        },
        decoupe: {
          version: VERIFIABLE_REPORT_SPLIT_VERSION,
          raison: "scanne",
          pagesTotal: 9,
          pagesLues: 9,
          enveloppe: { pages: [], typesCites: [], missionsAnnoncees: [] },
        },
      }),
      PROPERTY,
      THE_DAY
    );
    const electrical = s.lignes.find((l) => l.code === "elec")!;
    expect(electrical.completude).toBe("non_verifie");
    expect(electrical.graviteCompletude).toBe("surveillance");
    expect(electrical.motifCompletude).toContain("etat_electrique_HDV_4e8a6.pdf est un scan sans texte lisible (9 pages)");
    expect(s.manquants.some((l) => l.code === "elec")).toBe(false);
    // ⚠ On a scan, the printed date WAS searched (up-to-date split): the reason says so (design, section 6).
    expect(electrical.dateImprimeeCherchee).toBe(true);
    expect(electrical.motifValidite).toBe(
      "État valable jusqu'au 20/02/2032 (6 ans en location ; date calculée : 6 ans après le rapport du 20/02/2026, la date imprimée n'a pas été lue)."
    );
  });

  /**
   * ⚠ THE DISAGREEMENT BETWEEN TWO READINGS ATTACHES TO THE REPORT'S PROBLEM,
   * not to the completeness box that may precede it: the domain tags each
   * point's subject, the screen hooks onto it.
   */
  it("each problem carries its subject: completeness, report or date", () => {
    const s = summarizeDiagnostics(registry(THE_6587(DPE_1_TO_5)), PROPERTY, THE_DAY);
    const dpe = s.lignes.find((l) => l.code === "dpe")!;
    expect(dpe.problemes[0]).toMatchObject({ sujet: "completude", texte: dpe.motifCompletude });
    expect(dpe.problemes.find((p) => p.texte.startsWith("La lecture de"))?.sujet).toBe("date");
    const electrical = s.lignes.find((l) => l.code === "elec")!;
    expect(electrical.problemes.filter((p) => p.sujet === "rapport").length).toBeGreaterThan(0);
    expect(electrical.problemes.find((p) => p.texte.includes("liaison équipotentielle"))?.sujet).toBe("rapport");
    // A document not yet examined: the printed date was not searched, the reason does not claim it.
    const before = summarizeDiagnostics(
      registry({ documentId: "app_folder.6587.dpe_file", nomFichier: FILE }),
      PROPERTY,
      THE_DAY
    );
    expect(before.lignes.find((l) => l.code === "dpe")!.dateImprimeeCherchee).toBe(false);
    expect(dpe.dateImprimeeCherchee).toBe(true);
  });

  it('⚠⚠ a document read before 14/09/2026 (without split) is "not yet checked", never incomplete', () => {
    const s = summarizeDiagnostics(registry({ documentId: "app_folder.6587.dpe_file", nomFichier: FILE }), PROPERTY, THE_DAY);
    for (const l of s.lignes.filter((x) => x.present)) {
      expect(l.completude, l.code).toBe("non_verifie");
      expect(l.motifCompletude, l.code).toBe(
        `Complétude pas encore vérifiée : ${FILE} sera examiné à la prochaine ouverture du dossier, sans dépense.`
      );
    }
    // Without a split report, nobody searched the printed date: the validity reason stays the former one.
    const dpe = s.lignes.find((l) => l.code === "dpe")!;
    expect(dpe.motifValidite).toBe("DPE valable jusqu'au 22/08/2036.");
    expect(dpe.origineFinValidite).toBe("calculee");
    // ⚠ A document the reading filed under another nature will never be split: the card promises nothing.
    const other = summarizeDiagnostics(
      registry({
        documentId: "app_folder.6455.etat_electrique",
        nomFichier: "etat_electrique_KAN.PDF",
        nature: "autre",
        diagnostics: { ...READING_6587, diagnosticsPresents: READING_6587.diagnosticsPresents.filter((d) => d.type === "dpe") },
      }),
      PROPERTY,
      THE_DAY
    );
    expect(other.lignes.find((l) => l.code === "dpe")!.motifCompletude).toBe(
      "Complétude non vérifiée : etat_electrique_KAN.PDF n'est pas rangé comme un dossier de diagnostics (la lecture l'a classé comme un document d'une autre nature), " +
        "il ne sera donc pas examiné. Ouvrez la pièce pour vérifier ce qu'elle porte."
    );
    expect(s.manquants.filter((l) => l.present)).toHaveLength(0);
    // And monitoring does not go ahead of the report's alert: the electrical anomaly stays first.
    const electrical = s.lignes.find((l) => l.code === "elec")!;
    expect(electrical.problemes[0].gravite).toBe("alerte");
    expect(electrical.problemes[0].texte).toContain("Anomalies signalées");
  });
});

describe('⚠⚠ "The report is complete, I checked it": the validation removes the row', () => {
  const KEY = "diagCompletude#dpe#app_folder.6587.dpe_file";

  it('the entry diagCompletude#dpe#<document> = verifie gives the state "checked by the property manager"', () => {
    const entries = {
      [KEY]: {
        cle: KEY,
        valeur: "verifie",
        quand: "2026-09-14T10:30:00.000Z",
        reprisDe: "vérifié par la gestionnaire, pièce ouverte",
      },
    };
    const s = summarizeDiagnostics(registry(THE_6587(DPE_1_TO_5)), PROPERTY, THE_DAY, entries);
    const dpe = s.lignes.find((l) => l.code === "dpe")!;
    expect(dpe.completude).toBe("verifie_par_la_gestionnaire");
    expect(dpe.graviteCompletude).toBe("aucune");
    expect(dpe.motifCompletude).toBe("Rapport vérifié complet par la gestionnaire le 14/09/2026, pièce ouverte.");
    expect(dpe.problemes.some((p) => p.texte.includes("n'est pas complet"))).toBe(false);
    expect(s.manquants.some((l) => l.code === "dpe")).toBe(false);
    // The document the button validates (and "Annuler" releases) is the one the verdict comes from.
    expect(dpe.pieceCompletude).toEqual({ documentId: "app_folder.6587.dpe_file", nomFichier: FILE });
  });

  it('"Cancel" (any other value) restores the row', () => {
    const s = summarizeDiagnostics(registry(THE_6587(DPE_1_TO_5)), PROPERTY, THE_DAY, {
      [KEY]: { cle: KEY, valeur: "annule", quand: "2026-09-14T10:31:00.000Z" },
    });
    expect(s.lignes.find((l) => l.code === "dpe")!.completude).toBe("incomplet");
    expect(s.manquants.some((l) => l.code === "dpe")).toBe(true);
  });

  /**
   * ⚠⚠ THE VALIDATION HOLDS FOR THE OPENED DOCUMENT, NEVER FOR THE TYPE
   * (second round of 14/09/2026): the owner then uploads a new, incomplete
   * DPE; it is judged on its facts and requested, the earlier validation
   * does not cover it.
   */
  it("⚠⚠ a document uploaded after the validation is judged on its facts", () => {
    const entries = {
      [KEY]: {
        cle: KEY,
        valeur: "verifie",
        quand: "2026-09-14T10:30:00.000Z",
        reprisDe: "vérifié par la gestionnaire, pièce ouverte",
      },
    };
    const newer: DocumentEntry = {
      documentId: "app_folder.6587.dpe_file_2",
      nomFichier: "dpe_nouveau.pdf",
      empreinte: "bbbb",
      morceaux: [DPE_1_TO_5],
      decoupe: SPLIT_6587,
    };
    // The validated document is gone, only the new one: incomplete, requested.
    const single = summarizeDiagnostics(registry(newer), PROPERTY, THE_DAY, entries);
    expect(single.lignes.find((l) => l.code === "dpe")!.completude).toBe("incomplet");
    expect(single.manquants.some((l) => l.code === "dpe")).toBe(true);
    // Both documents: the validated one makes the row (complete), the new one is flagged as monitoring.
    const two = summarizeDiagnostics(registry({ ...THE_6587(DPE_1_TO_5), empreinte: "aaaa" }, newer), PROPERTY, THE_DAY, entries);
    const dpe = two.lignes.find((l) => l.code === "dpe")!;
    expect(dpe.completude).toBe("verifie_par_la_gestionnaire");
    expect(dpe.autresPieces).toEqual([
      {
        documentId: "app_folder.6587.dpe_file_2",
        nomFichier: "dpe_nouveau.pdf",
        completude: "incomplet",
        motifCompletude: containing("n'est pas complet"),
      },
    ]);
    // An old key by code alone is worth nothing.
    const older = summarizeDiagnostics(registry(THE_6587(DPE_1_TO_5)), PROPERTY, THE_DAY, {
      "diagCompletude#dpe": { valeur: "verifie" },
    });
    expect(older.lignes.find((l) => l.code === "dpe")!.completude).toBe("incomplet");
  });
});

describe("⚠⚠ two reports of the same type in one document: the card never mixes two reports (6029)", () => {
  /** The two DPEs of file 6029, in the shape the split stores them (v3 index). */
  const dpe2020: ReportSegmentForCompleteness = {
    type: "dpe",
    debut: 73,
    fin: 76,
    nombrePages: 4,
    pageTitre: 73,
    nomFichier: "6029-dpe.pdf",
    faits: facts({
      numerotation: numbering(4, [1, 2, 3, 4], 73, { forme: "k /N" }),
      rubriques: { profil: "dpe-ancien", vues: [], absentes: [] },
      datesImprimees: { etabliLe: null, valableJusquAu: "2030-10-21", page: 73 },
      pageTitre: 73,
      nombrePages: 4,
      identifiant: null,
    }),
  };
  const dpe2025: ReportSegmentForCompleteness = {
    type: "dpe",
    debut: 88,
    fin: 99,
    nombrePages: 12,
    pageTitre: 88,
    nomFichier: "6029-dpe-2.pdf",
    faits: facts({
      numerotation: numbering(12, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 88),
      datesImprimees: { etabliLe: "2025-12-10", valableJusquAu: "2035-12-09", page: 88 },
      pageTitre: 88,
      nombrePages: 12,
      identifiant: "DOSSIER:=2025/12345/DP",
    }),
  };
  const erp2020: ReportSegmentForCompleteness = {
    type: "erp",
    debut: 41,
    fin: 68,
    nombrePages: 28,
    pageTitre: 41,
    nomFichier: "6029-erp.pdf",
    faits: facts({
      numerotation: numbering(
        32,
        Array.from({ length: 32 }, (_, i) => i + 1),
        41,
        { forme: "k/N" }
      ),
      rubriques: { profil: "erp", vues: [], absentes: [] },
      datesImprimees: { etabliLe: "2020-10-23", valableJusquAu: null, page: 41 },
      pageTitre: 41,
      nombrePages: 28,
      identifiant: null,
    }),
  };
  const erp2025: ReportSegmentForCompleteness = {
    type: "erp",
    debut: 106,
    fin: 134,
    nombrePages: 29,
    pageTitre: 106,
    nomFichier: "6029-erp-2.pdf",
    faits: facts({
      numerotation: numbering(
        33,
        Array.from({ length: 33 }, (_, i) => i + 1),
        106,
        { forme: "k/N" }
      ),
      rubriques: { profil: "erp", vues: [], absentes: [] },
      datesImprimees: { etabliLe: "2025-11-30", valableJusquAu: null, page: 106 },
      pageTitre: 106,
      nombrePages: 29,
      identifiant: null,
    }),
  };
  const SPLIT_6029: DocumentReportSplit = {
    version: VERIFIABLE_REPORT_SPLIT_VERSION,
    raison: "decoupe",
    pagesTotal: 143,
    pagesLues: 143,
    enveloppe: {
      pages: [
        { page: 1, nature: "resume" },
        { page: 86, nature: "resume" },
      ],
      typesCites: ["plomb", "amiante", "gaz", "elec", "erp", "dpe", "surface"],
      missionsAnnoncees: [],
    },
  };

  /**
   * ⚠⚠ THE KEPT READING of the 6029 (app_folder.6029.dpe_file), in the shape
   * the engine stored it (fictitious figures): it describes the 2020 DPE and
   * the 2020 risk statement; the 2025 DPE (page 88) and the 2025 ERP (page
   * 106) were never read.
   */
  const KEPT_READING_6029 = {
    diagnosticsPresents: [
      {
        type: "erp",
        dateRealisation: "2020-10-23",
        resume: "Zone sismique 2 (faible), radon niveau 1, argile exposée",
        conclusion: "Sismicité zone 2 - Faible ; Potentiel radon niveau 1 ; Retrait-gonflement des argiles : aléa moyen",
      },
      {
        type: "dpe",
        dateRealisation: "2020-10-22",
        validiteAffichee: "2030-10-21",
        conclusion: null,
        localisations: [],
        materiaux: [],
      },
    ],
    dpe: {
      classeEnergie: "C",
      classeGes: "D",
      consommationEnergie: 138,
      emissionsGes: 26,
      surfaceHabitable: 47.6,
      anneeConstruction: 1936,
      validite: "2030-10-21",
      numeroAdeme: "2000L1122334X",
      equipements: ["chaudiereGaz"],
    },
    erp: { risques: "1 site pollué BASOL, 4 sites industriels BASIAS à moins de 500m" },
    alertes: ["Retrait-gonflement des argiles : aléa moyen"],
  };

  describe("the kept reading (2020 DPE, void): the card describes the 2020 DPE, and says the file carries an unread 2025 DPE", () => {
    const s = summarizeDiagnostics(
      registry({
        documentId: "app_folder.6029.dpe_file",
        nomFichier: "dpe_file_BenjaminPELLAN_a8f03.pdf",
        diagnostics: KEPT_READING_6029,
        morceaux: [erp2020, dpe2020, dpe2025, erp2025],
        decoupe: SPLIT_6029,
      }),
      PROPERTY,
      THE_DAY
    );
    const dpe = s.lignes.find((l) => l.code === "dpe")!;
    const erp = s.lignes.find((l) => l.code === "erp")!;

    it('⚠⚠ "Open this report alone" opens the 2020 DPE (pages 73 to 76), the one the reading describes', () => {
      expect(dpe.dateRealisation).toBe("2020-10-22");
      expect(dpe.validite).toBe("perime");
      expect(dpe.motifValidite).toContain("caduc");
      expect(dpe.morceau).toEqual({ type: "dpe", nomFichier: "6029-dpe.pdf" });
      expect(dpe.pageDebut).toBe(73);
      expect(dpe.pageFin).toBe(76);
      expect(dpe.origineCompletude?.lignePages).toBe(
        "pages 73 à 76 de dpe_file_BenjaminPELLAN_a8f03.pdf (numérotées k /N, 1 à 4)"
      );
      expect(dpe.completude).toBe("complet");
    });

    it("⚠⚠ the 2025 DPE of page 88 is flagged as monitoring, and the void DPE is NOT requested from the owner", () => {
      expect(dpe.rapportPlusRecentNonLu).toEqual({
        nomFichier: "dpe_file_BenjaminPELLAN_a8f03.pdf",
        morceau: "6029-dpe-2.pdf",
        page: 88,
        etabliLe: "2025-12-10",
        valableJusquAu: "2035-12-09",
        completude: "complet",
        constat: null,
        texteBailleur: null,
        lignesBailleur: [],
        // ⚠ And judged on its validity (third round): the 2025 DPE is still valid, it clears the request.
        valide: true,
        motifValidite: "DPE valable jusqu'au 09/12/2035 (date imprimée sur le rapport, page 88).",
        motifValiditeBailleur: "DPE valable jusqu'au 09/12/2035.",
      });
      const item = dpe.problemes.find((p) =>
        p.texte.startsWith("Le fichier dpe_file_BenjaminPELLAN_a8f03.pdf porte aussi un DPE plus récent")
      );
      expect(item).toEqual({
        gravite: "surveillance",
        sujet: "completude",
        texte:
          "Le fichier dpe_file_BenjaminPELLAN_a8f03.pdf porte aussi un DPE plus récent (page 88, établi le 10/12/2025, valable " +
          "jusqu'au 09/12/2035) que la lecture n'a pas lu : ouvrez-le, ou relisez la pièce. Rien n'est réclamé au propriétaire pour ce rapport.",
      });
      expect(s.manquants.some((l) => l.code === "dpe")).toBe(false);
      // The point surfaces in the attention points.
      expect(s.pointsDAttention.some((p) => p.code === "dpe" && p.texte === item!.texte)).toBe(true);
      /**
       * ⚠⚠ CONSISTENCY (review of 14/09/2026, fourth round): the card and the
       * email say nothing is requested; so neither the badge, nor the
       * validity reason, nor the attention point (the GP1 report's) order "À
       * refaire". The row stays expired (the read DPE is), but says so with
       * the newer report: `perimeMaisPlusRecentAuDossier`, and the "DPE lu
       * périmé" point is MONITORING. Before this round, the report sent to the
       * agency ordered to redo what the screen said not to request.
       */
      expect(dpe.validite).toBe("perime");
      expect(dpe.perimeMaisPlusRecentAuDossier).toBe(true);
      expect(dpe.motifValidite).toContain("DPE du 22/10/2020 (ancienne méthode) : caduc");
      expect(dpe.motifValidite).toContain(
        "ont expiré ; le fichier dpe_file_BenjaminPELLAN_a8f03.pdf porte un DPE plus récent (page 88, établi le 10/12/2025, " +
          "valable jusqu'au 09/12/2035) que la lecture n'a pas lu : ouvrez-le ou relisez la pièce ; rien n'est réclamé au propriétaire."
      );
      const readExpired = s.pointsDAttention.filter((p) => p.code === "dpe" && p.texte.startsWith("DPE lu périmé : "));
      expect(readExpired).toHaveLength(1);
      expect(readExpired[0].gravite).toBe("surveillance");
      expect(readExpired[0].texte).toBe(`DPE lu périmé : ${dpe.motifValidite}`);
      // No text of the row orders a redo: neither its problems, nor its reason, nor its attention points.
      const texts = [
        dpe.motifValidite ?? "",
        ...dpe.problemes.map((p) => p.texte),
        ...s.pointsDAttention.filter((p) => p.code === "dpe").map((p) => p.texte),
      ];
      for (const text of texts) expect(text).not.toMatch(/[àÀ] refaire/);
      expect(s.pointsDAttention.some((p) => p.code === "dpe" && p.gravite === "alerte" && p.texte.startsWith("DPE périmé"))).toBe(
        false
      );
      // The DPE block carries no end date: the read DPE is void by law.
      expect(s.dpe?.validite).toBeNull();
    });

    /**
     * ⚠⚠ AN EXPIRED NEWER REPORT DOES NOT CLEAR THE REQUEST (review of
     * 14/09/2026, third round): the risk statement of 30/11/2025 lasts six
     * months, it has been expired since 30/05/2026. On 14/09/2026, the ERP is
     * therefore REQUESTED, with the newer one's validity reason; on
     * 15/01/2026, it is not (the 2025 report is then valid).
     */
    it("⚠⚠ same rule for the risk statement: the card describes the 2020 ERP (pages 41 to 68), flags the 2025 ERP of page 106, and requests it because that one is expired too", () => {
      expect(erp.morceau).toEqual({ type: "erp", nomFichier: "6029-erp.pdf" });
      expect(erp.pageDebut).toBe(41);
      expect(erp.validite).toBe("perime");
      expect(erp.rapportPlusRecentNonLu).toMatchObject({
        morceau: "6029-erp-2.pdf",
        page: 106,
        etabliLe: "2025-11-30",
        valableJusquAu: null,
        completude: "complet",
        valide: false,
        motifValidite: containing("ERP périmé depuis le 30/05/2026"),
      });
      const item = erp.problemes.find((p) =>
        p.texte.includes("porte aussi un État des risques (ERP) plus récent (page 106, établi le 30/11/2025)")
      );
      expect(item?.gravite).toBe("alerte");
      /**
       * ⚠⚠ The newer report's reason is the SHORT reason, without instruction
       * or nested parenthesis (decision 11 of the fifth round): before, the
       * sentence nested "(ERP périmé depuis le 30/05/2026 (6 mois ; date
       * calculée : ...) : à refaire (gratuit sur errial.georisques.gouv.fr).)".
       */
      expect(item?.texte).toBe(
        "Le fichier dpe_file_BenjaminPELLAN_a8f03.pdf porte aussi un État des risques (ERP) plus récent (page 106, établi le 30/11/2025) " +
          "que la lecture n'a pas lu, mais il est lui aussi périmé : ERP périmé depuis le 30/05/2026 (6 mois). " +
          "Ouvrez-le, ou relisez la pièce ; c'est un nouveau rapport qui est réclamé au propriétaire."
      );
      expect(item?.texte).not.toContain("date calculée");
      expect(item?.texte).not.toContain("(6 mois ; ");
      const requested = s.manquants.find((l) => l.code === "erp");
      expect(requested).toBeTruthy();
      // ⚠ And what the owner reads carries neither the date's origin nor the errial instruction twice.
      expect(requested!.motifExigence).toMatch(
        /^Vous nous l'avez bien transmis, mais il n'est plus valable : ERP périmé depuis le 30\/05\/2026 \(6 mois\)\. Il faut en faire établir un nouveau avant la mise en location\. État des risques : à établir gratuitement sur errial\.georisques\.gouv\.fr /
      );
      expect((requested!.motifExigence.match(/errial\.georisques\.gouv\.fr/g) ?? []).length).toBe(1);
      // On 15/01/2026, the ERP of 30/11/2025 is still valid: nothing is requested, the card says so as monitoring.
      const inJanuary = summarizeDiagnostics(
        registry({
          documentId: "app_folder.6029.dpe_file",
          nomFichier: "dpe_file_BenjaminPELLAN_a8f03.pdf",
          diagnostics: KEPT_READING_6029,
          morceaux: [erp2020, dpe2020, dpe2025, erp2025],
          decoupe: SPLIT_6029,
        }),
        PROPERTY,
        new Date("2026-01-15T08:00:00Z")
      );
      const erpJanuary = inJanuary.lignes.find((l) => l.code === "erp")!;
      expect(erpJanuary.rapportPlusRecentNonLu).toMatchObject({
        valide: true,
        motifValidite: containing("ERP valable jusqu'au 30/05/2026"),
      });
      expect(erpJanuary.problemes.find((p) => p.texte.includes("porte aussi un État des risques"))?.gravite).toBe("surveillance");
      expect(inJanuary.manquants.some((l) => l.code === "erp")).toBe(false);
      // And everything says it the same way: expired, but a newer report is in the file (fourth round).
      expect(erpJanuary.perimeMaisPlusRecentAuDossier).toBe(true);
      expect(erpJanuary.motifValidite).toContain("ERP périmé depuis le 23/04/2021 (6 mois");
      expect(erpJanuary.motifValidite).toContain(
        "la date imprimée n'a pas été lue) ; le fichier dpe_file_BenjaminPELLAN_a8f03.pdf porte un État des risques (ERP) plus récent " +
          "(page 106, établi le 30/11/2025) que la lecture n'a pas lu : ouvrez-le ou relisez la pièce ; rien n'est réclamé au propriétaire."
      );
      expect(erpJanuary.motifValidite).not.toMatch(/[àÀ] refaire/);
      expect(
        inJanuary.pointsDAttention.find((p) => p.code === "erp" && p.texte.startsWith("État des risques (ERP) lu périmé"))
          ?.gravite
      ).toBe("surveillance");
      // On 14/09/2026, the 2025 ERP is expired too: the row is requested, "à refaire" is still said, the badge stays "Périmé, à refaire".
      expect(erp.perimeMaisPlusRecentAuDossier).toBe(false);
      expect(
        s.pointsDAttention.find((p) => p.code === "erp" && p.texte.startsWith("État des risques (ERP) périmé"))?.gravite
      ).toBe("alerte");
    });
  });

  /**
   * ⚠⚠ THE UNREAD NEWER REPORT IS JUDGED ON ITS FACTS (second round of
   * 14/09/2026): the 2025 DPE missing its last six pages is incomplete, and
   * it is THAT one which is requested from the owner, with its text; the
   * void 2020 DPE no longer covers it (false silence of the first round).
   */
  describe("the kept reading (2020 DPE, void), but the file's 2025 DPE is itself TRUNCATED", () => {
    const dpe2025Truncated: ReportSegmentForCompleteness = {
      ...dpe2025,
      fin: 93,
      nombrePages: 6,
      faits: facts({
        numerotation: numbering(12, [1, 2, 3, 4, 5, 6], 88, { manque: 6, ou: ["après la page 6 sur 12"] }),
        rubriques: {
          profil: "dpe2021",
          vues: DPE_SECTIONS.filter((r) => r !== "fiche technique du logement"),
          absentes: ["fiche technique du logement"],
        },
        datesImprimees: { etabliLe: "2025-12-10", valableJusquAu: "2035-12-09", page: 88 },
        pageTitre: 88,
        nombrePages: 6,
        identifiant: "DOSSIER:=2025/12345/DP",
      }),
    };
    const s = summarizeDiagnostics(
      registry({
        documentId: "app_folder.6029.dpe_file",
        nomFichier: "dpe_file_BenjaminPELLAN_a8f03.pdf",
        diagnostics: KEPT_READING_6029,
        morceaux: [erp2020, dpe2020, dpe2025Truncated, erp2025],
        decoupe: SPLIT_6029,
      }),
      PROPERTY,
      THE_DAY
    );
    const dpe = s.lignes.find((l) => l.code === "dpe")!;

    it("the card still describes the 2020 DPE, and says the 2025 DPE is not complete either", () => {
      expect(dpe.morceau).toEqual({ type: "dpe", nomFichier: "6029-dpe.pdf" });
      expect(dpe.validite).toBe("perime");
      expect(dpe.completude).toBe("complet");
      expect(dpe.rapportPlusRecentNonLu).toMatchObject({ morceau: "6029-dpe-2.pdf", page: 88, completude: "incomplet" });
      const item = dpe.problemes.find((p) =>
        p.texte.startsWith("Le fichier dpe_file_BenjaminPELLAN_a8f03.pdf porte aussi un DPE plus récent")
      );
      expect(item?.gravite).toBe("alerte");
      expect(item?.texte).toBe(
        "Le fichier dpe_file_BenjaminPELLAN_a8f03.pdf porte aussi un DPE plus récent (page 88, établi le 10/12/2025, valable " +
          "jusqu'au 09/12/2035) que la lecture n'a pas lu, et il n'est pas complet non plus : Ce rapport n'est pas complet dans le " +
          "dossier : il annonce 12 pages (Page 1/12 à Page 12/12), nous en trouvons 6 (pages 88 à 93 de dpe_file_BenjaminPELLAN_a8f03.pdf) ; " +
          "il manque au moins 6 pages après la page 6 sur 12, et la fiche technique du logement n'y figure pas. Ouvrez-le, ou relisez " +
          "la pièce ; c'est ce rapport qui est réclamé au propriétaire."
      );
    });

    it("⚠⚠ the DPE is REQUESTED, with the incomplete 2025 DPE text for the landlord", () => {
      const requested = s.manquants.find((l) => l.code === "dpe")!;
      expect(requested).toBeTruthy();
      expect(requested.motifExigence).toBe(
        "Vous nous avez bien transmis votre DPE, mais le document déposé n'en contient qu'une partie : 6 pages sur les 12 que " +
          "compte le rapport. Il nous faut le rapport complet, tel que votre diagnostiqueur vous l'a remis, toutes pages comprises."
      );
      expect(requested.lignesBailleur).toEqual([
        "Pages reçues : 1 à 6 sur 12",
        "Il manque au moins 6 pages après la page 6 sur 12",
      ]);
      // Only once.
      expect(s.manquants.filter((l) => l.code === "dpe")).toHaveLength(1);
    });

    it("as long as the read report stays valid, an incomplete newer report is flagged without being requested", () => {
      const validReading = {
        ...KEPT_READING_6029,
        diagnosticsPresents: KEPT_READING_6029.diagnosticsPresents.map((d) =>
          d.type === "dpe" ? { ...d, dateRealisation: "2022-10-22", validiteAffichee: "2032-10-21" } : d
        ),
      };
      const dpe2022 = {
        ...dpe2020,
        faits: facts({ ...dpe2020.faits!, datesImprimees: { etabliLe: "2022-10-22", valableJusquAu: "2032-10-21", page: 73 } }),
      };
      const s2 = summarizeDiagnostics(
        registry({
          documentId: "app_folder.6029.dpe_file",
          nomFichier: "dpe_file_BenjaminPELLAN_a8f03.pdf",
          diagnostics: validReading,
          morceaux: [dpe2022, dpe2025Truncated],
          decoupe: SPLIT_6029,
        }),
        PROPERTY,
        THE_DAY
      );
      const l = s2.lignes.find((x) => x.code === "dpe")!;
      expect(l.validite).toBe("valide");
      const item = l.problemes.find((p) => p.texte.includes("plus récent"))!;
      expect(item.gravite).toBe("surveillance");
      expect(item.texte).toContain("rien n'est réclamé au propriétaire tant que le rapport lu reste valable");
      expect(s2.manquants.some((x) => x.code === "dpe")).toBe(false);
    });
  });

  describe("after a reread that reads the 2025 DPE: the newest is opened and judged, nothing to flag", () => {
    const reading = {
      diagnosticsPresents: [{ type: "dpe", dateRealisation: "2025-12-10", resume: "DPE C", validiteAffichee: "2035-12-09" }],
      dpe: {
        classeEnergie: "C",
        classeGes: "B",
        consommationEnergie: 152,
        emissionsGes: 9,
        surfaceHabitable: 47.6,
        anneeConstruction: 1936,
        validite: "2035-12-09",
        numeroAdeme: null,
        equipements: [],
      },
      erp: null,
      alertes: [],
    };
    const s = summarizeDiagnostics(
      registry({
        documentId: "app_folder.6029.dpe_file",
        nomFichier: "dpe_file_BenjaminPELLAN_a8f03.pdf",
        diagnostics: reading,
        morceaux: [dpe2020, dpe2025],
        decoupe: SPLIT_6029,
      }),
      PROPERTY,
      THE_DAY
    );
    const dpe = s.lignes.find((l) => l.code === "dpe")!;

    it('⚠⚠ the 2025 DPE file name travels all the way to "Open this report alone"', () => {
      expect(dpe.morceau).toEqual({ type: "dpe", nomFichier: "6029-dpe-2.pdf" });
      expect(dpe.pageDebut).toBe(88);
      expect(dpe.pageFin).toBe(99);
      expect(dpe.completude).toBe("complet");
      expect(dpe.rapportPlusRecentNonLu).toBeNull();
      expect(dpe.problemes.some((p) => p.texte.includes("plus récent"))).toBe(false);
    });

    it("⚠⚠ the end date is the one printed on the 2025 DPE, page 88, and the DPE block shows it too", () => {
      expect(dpe.finValidite).toBe("2035-12-09");
      expect(dpe.origineFinValidite).toBe("imprimee");
      expect(dpe.motifValidite).toBe("DPE valable jusqu'au 09/12/2035 (date imprimée sur le rapport, page 88).");
      expect(s.dpe?.validite).toBe("2035-12-09");
    });
  });
});

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ NINTH ROUND (15/09/2026): a TRUNCATED copy of the DPE bound BEFORE the
 * whole report (case built on the 6587 texts) made the copy be kept:
 * "Rapport incomplet", DPE REQUESTED from the owner, one document in the
 * email, whereas the whole report was in the file. Both carry the same ADEME
 * number as the reading (2600E1234567X): both are recognised as the
 * reading's, and the most complete one is kept.
 * ═══════════════════════════════════════════════════════════════════════════
 */
describe("⚠⚠ a truncated copy of the DPE bound before the whole report (6587 reading)", () => {
  const ADEME_6587 = "2600E1234567X";
  /** The truncated copy (pages 23 to 27, Page 1/11 to 5/11), with the ADEME number on its title page. */
  const TRUNCATED_COPY: ReportSegmentForCompleteness = {
    ...DPE_1_TO_5,
    faits: facts({ ...DPE_1_TO_5.faits!, numeroAdeme: ADEME_6587 }),
  };
  /** The whole report, bound behind (pages 28 to 38, Page 1/11 to 11/11). */
  const WHOLE_BEHIND: ReportSegmentForCompleteness = {
    ...COMPLETE_DPE,
    debut: 28,
    fin: 38,
    pageTitre: 28,
    nomFichier: "6587-dpe-2.pdf",
    faits: facts({
      numerotation: numbering(11, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], 28),
      datesImprimees: { etabliLe: "2026-08-22", valableJusquAu: "2036-08-21", page: 28 },
      pageTitre: 28,
      numeroAdeme: ADEME_6587,
    }),
  };
  const caseFile = (dpes: ReportSegmentForCompleteness[]) =>
    ({
      ...THE_6587(),
      empreinte: "6587f00d6587f00d6587f00d6587f00d",
      morceaux: [...OTHER_CHUNKS, ...dpes],
      decoupe: { ...SPLIT_6587, pagesTotal: 51, pagesLues: 51 },
    }) satisfies DocumentEntry;

  it("⚠⚠ truncated first: the card is complete, opens the whole report (pages 28 to 38), nothing is requested, no document in the email", () => {
    const s = summarizeDiagnostics(registry(caseFile([TRUNCATED_COPY, WHOLE_BEHIND])), PROPERTY, THE_DAY);
    const dpe = s.lignes.find((l) => l.code === "dpe")!;
    expect(dpe.completude).toBe("complet");
    expect(dpe.graviteCompletude).toBe("aucune");
    expect(dpe.morceau).toEqual({ type: "dpe", nomFichier: "6587-dpe-2.pdf" });
    expect(dpe.pageDebut).toBe(28);
    expect(dpe.pageFin).toBe(38);
    expect(dpe.origineCompletude?.lignePages).toBe(`pages 28 à 38 de ${FILE} (numérotées Page k/N, 1 à 11)`);
    expect(dpe.rapportPlusRecentNonLu).toBeNull();
    expect(dpe.problemes.some((p) => p.sujet === "completude")).toBe(false);
    expect(dpe.finValidite).toBe("2036-08-21");
    expect(s.manquants).toEqual([]);
    const m = buildMissingDocumentsRequest(
      { cases: [] },
      s.manquants
        .filter((l) => !l.dejaReclameParLaSynthese)
        .map((l) => ({ libelle: l.libelle, motif: l.motifExigence, lignes: l.lignesBailleur })),
      { attendues: 10, traitees: 8 }
    );
    expect(m.documentsReclames).toBe(0);
  });

  it("whole first (unchanged): same card, nothing is requested", () => {
    const wholeInFront: ReportSegmentForCompleteness = { ...COMPLETE_DPE, faits: facts({ numeroAdeme: ADEME_6587 }) };
    const copyBehind: ReportSegmentForCompleteness = {
      ...TRUNCATED_COPY,
      debut: 34,
      fin: 38,
      pageTitre: 34,
      nomFichier: "6587-dpe-2.pdf",
      faits: facts({
        ...TRUNCATED_COPY.faits!,
        pageTitre: 34,
        datesImprimees: { etabliLe: "2026-08-22", valableJusquAu: "2036-08-21", page: 34 },
      }),
    };
    const s = summarizeDiagnostics(registry(caseFile([wholeInFront, copyBehind])), PROPERTY, THE_DAY);
    const dpe = s.lignes.find((l) => l.code === "dpe")!;
    expect(dpe.completude).toBe("complet");
    expect(dpe.morceau).toEqual({ type: "dpe", nomFichier: "6587-dpe.pdf" });
    expect(dpe.pageDebut).toBe(23);
    expect(s.manquants).toEqual([]);
  });

  it("the truncated copy alone in the file (unchanged): incomplete, requested", () => {
    const s = summarizeDiagnostics(registry(caseFile([TRUNCATED_COPY])), PROPERTY, THE_DAY);
    expect(s.lignes.find((l) => l.code === "dpe")!.completude).toBe("incomplet");
    expect(s.manquants.some((l) => l.code === "dpe")).toBe(true);
  });
});

describe("⚠⚠ the 6587 as it will display after the re-split", () => {
  const s = summarizeDiagnostics(registry(THE_6587()), PROPERTY, THE_DAY);
  const dpe = s.lignes.find((l) => l.code === "dpe")!;

  it("no completeness alert: the DPE is complete on pages 23 to 33, numbered Page 1/11 to 11/11", () => {
    expect(dpe.completude).toBe("complet");
    expect(dpe.motifCompletude).toBeNull();
    expect(dpe.origineCompletude?.lignePages).toBe(`pages 23 à 33 de ${FILE} (numérotées Page k/N, 1 à 11)`);
    expect(s.manquants.filter((l) => l.present)).toHaveLength(0);
  });

  it('⚠⚠ "valid until 21/08/2036 (printed date, page 23)", and the reading that said 13/10/2029 is flagged', () => {
    expect(dpe.validite).toBe("valide");
    expect(dpe.motifValidite).toBe("DPE valable jusqu'au 21/08/2036 (date imprimée sur le rapport, page 23).");
    expect(dpe.finValidite).toBe("2036-08-21");
    expect(dpe.origineFinValidite).toBe("imprimee");
    // ⚠ The monitoring point names the file (rule 16; decision 10 of the fifth round).
    const gap = dpe.problemes.find((p) => p.texte.startsWith("La lecture de"));
    expect(gap).toEqual({
      gravite: "surveillance",
      sujet: "date",
      texte: `La lecture de ${FILE} avait relevé une autre date de fin (13/10/2029) ; c'est la date imprimée sur le rapport (21/08/2036) qui est retenue.`,
    });
    // One single date for one single card: the DPE block carries the same.
    expect(s.dpe?.validite).toBe("2036-08-21");
    // The ERP: "Valide jusqu'au 23/02/2027" read on its title page.
    const erp = s.lignes.find((l) => l.code === "erp")!;
    expect(erp.finValidite).toBe("2027-02-23");
    expect(erp.motifValidite).toContain("23/02/2027 (6 mois ; date imprimée sur le rapport, page 37)");
    // Electricity: the reading said 10/11/2030 (certification), 6 years is what is kept.
    const electrical = s.lignes.find((l) => l.code === "elec")!;
    expect(electrical.finValidite).toBe("2032-08-22");
    expect(electrical.problemes.some((p) => p.texte.includes("10/11/2030"))).toBe(true);
  });

  it('⚠⚠ "GES 8" is not displayed as a class, and a monitoring point says so with the page and the file', () => {
    expect(s.dpe?.classeGes).toBeNull();
    expect(s.dpe?.classeEnergie).toBe("C");
    const item = s.pointsDAttention.find((p) => p.texte.startsWith("La lecture a rendu"));
    expect(item).toEqual({
      gravite: "surveillance",
      texte: `La lecture a rendu « 8 » pour la classe GES, qui n'est pas une classe (A à G) : valeur écartée, à vérifier sur le rapport (page 23 de ${FILE}).`,
      diagnostic: "DPE",
      code: "dpe",
    });
    // It joins the DPE card, and nothing accuses "a class 8" of being contradicted by the figures.
    expect(dpe.problemes.some((p) => p.texte === item!.texte)).toBe(true);
    const everywhere = s.pointsDAttention.map((p) => p.texte).join(" | ");
    expect(everywhere).not.toContain("émissions de classe 8");
    expect(everywhere).not.toContain("lue différemment");
    // ⚠ And the finding at the top of the card no longer repeats "GES 8": the discarded value becomes "non lue".
    expect(dpe.constat).toBe("DPE C, GES non lue (« 8 » écarté)");
  });

  it("a discarded class not present in the finding in that form: the finding carries the mention", () => {
    const reading = {
      ...READING_6587,
      diagnosticsPresents: READING_6587.diagnosticsPresents.map((d) =>
        d.type === "dpe" ? { ...d, resume: "Diagnostic de performance énergétique lu" } : d
      ),
    };
    const s2 = summarizeDiagnostics(registry({ ...THE_6587(), diagnostics: reading }), PROPERTY, THE_DAY);
    expect(s2.lignes.find((l) => l.code === "dpe")!.constat).toBe(
      "Diagnostic de performance énergétique lu (classe GES lue « 8 » : valeur écartée, voir ci-dessous)"
    );
  });
});

describe("⚠⚠ the same file uploaded under four boxes (6520): one document, one attention point", () => {
  it("the empty electrical statement is requested once, without duplicate monitoring nor other document", () => {
    const electricalEmpty: ReportSegmentForCompleteness = {
      type: "elec",
      debut: 1,
      fin: 6,
      nombrePages: 6,
      pageTitre: 2,
      nomFichier: "6520-elec.pdf",
      faits: facts({
        numerotation: numbering(5, [1, 2, 3, 4, 5], 2, { forme: "k /N" }),
        rubriques: { profil: "elec", vues: [], absentes: [] },
        gabaritVide: ["LI_DOSSIER", "LI_PIED_DE_PAGE_RAPPORTS", "LI_DATE", "LI_REPERAGE_DATE"],
        datesImprimees: null,
        identifiant: null,
        pageTitre: 2,
        nombrePages: 6,
      }),
    };
    const reading = {
      diagnosticsPresents: [
        {
          type: "elec",
          dateRealisation: "2026-08-24",
          resume: "Sans anomalie",
          conclusion: "L'installation ne comporte aucune anomalie",
          validiteAffichee: null,
        },
      ],
      dpe: null,
      erp: null,
      alertes: [],
    };
    const boxes = ["diagnostic_surface", "dpe_file", "etat_electrique", "etat_risques_pollutions"].map((c) => ({
      documentId: `app_folder.6520.${c}`,
      nomFichier: "dpe_file_Guillou_riouELISE_b3e72.pdf",
      // ⚠ The same file is recognised by its FINGERPRINT (returned by the API), never by its name.
      empreinte: "b3e72b3e72b3e72b3e72b3e72b3e72b3",
      diagnostics: reading,
      morceaux: [electricalEmpty],
      decoupe: {
        ...SPLIT_6587,
        enveloppe: {
          pages: [{ page: 1, nature: "resume" }],
          typesCites: ["erp", "dpe", "elec", "surface"],
          missionsAnnoncees: [],
        },
      },
    }));
    const s = summarizeDiagnostics(registry(...boxes), PROPERTY, THE_DAY);
    const electrical = s.lignes.find((l) => l.code === "elec")!;
    expect(electrical.completude).toBe("vide");
    expect(electrical.graviteCompletude).toBe("alerte");
    expect(electrical.autresPieces).toEqual([]);
    expect(electrical.problemes.filter((p) => p.texte.startsWith("Une autre pièce"))).toEqual([]);
    expect(s.pointsDAttention.filter((p) => p.code === "elec" && p.texte.startsWith("Ce document a la forme"))).toHaveLength(1);
    expect(s.manquants.filter((l) => l.code === "elec")).toHaveLength(1);
  });

  /**
   * ⚠⚠ TWO DIFFERENT FILES WITH THE SAME NAME ARE TWO DOCUMENTS (rules 20 and
   * 21): a five-page DPE under "dpe" and the full file under "amiante", both
   * "diagnostics.pdf". The first round, which deduplicated by name,
   * requested from the owner a DPE they had provided complete.
   */
  it("two different files with the same name: the full file is not ignored, nothing is requested", () => {
    const truncated: DocumentEntry = {
      documentId: "app_folder.6587.dpe_file",
      nomFichier: "diagnostics.pdf",
      empreinte: "aaaa",
      morceaux: [DPE_1_TO_5],
      decoupe: SPLIT_6587,
    };
    const whole: DocumentEntry = {
      documentId: "app_folder.6587.amiante",
      nomFichier: "diagnostics.pdf",
      empreinte: "bbbb",
      morceaux: [...OTHER_CHUNKS, COMPLETE_DPE],
      decoupe: SPLIT_6587,
    };
    const s = summarizeDiagnostics(registry(truncated, whole), PROPERTY, THE_DAY);
    const dpe = s.lignes.find((l) => l.code === "dpe")!;
    expect(dpe.completude).toBe("complet");
    expect(dpe.pieceCompletude?.documentId).toBe("app_folder.6587.amiante");
    expect(dpe.autresPieces.map((p) => p.documentId)).toEqual(["app_folder.6587.dpe_file"]);
    expect(s.manquants.some((l) => l.code === "dpe")).toBe(false);
    // Without fingerprint (readings from before 14/09/2026), nothing is deduplicated: same result.
    const without = summarizeDiagnostics(
      registry({ ...truncated, empreinte: undefined }, { ...whole, empreinte: undefined }),
      PROPERTY,
      THE_DAY
    );
    expect(without.lignes.find((l) => l.code === "dpe")!.completude).toBe("complet");
    expect(without.manquants.some((l) => l.code === "dpe")).toBe(false);
  });
});

describe("⚠⚠ the summary page uploaded alone", () => {
  const summaryDoc: DocumentEntry = {
    documentId: "app_folder.6587.synthese",
    nomFichier: "synthese_HugoBRUNET.pdf",
    diagnostics: {
      ...READING_6587,
      diagnosticsPresents: READING_6587.diagnosticsPresents.filter((d) => ["dpe", "amiante", "elec"].includes(d.type)),
    },
    decoupe: { ...SPLIT_6587, raison: "synthese-seule", pagesTotal: 5, pagesLues: 5 },
  };

  it("each report it cites is requested, but the email writes the request only once", () => {
    const s = summarizeDiagnostics(registry(summaryDoc), PROPERTY, THE_DAY);
    for (const code of ["dpe", "amiante", "elec"] as const) {
      const l = s.lignes.find((x) => x.code === code)!;
      expect(l.completude, code).toBe("synthese_seule");
      expect(l.motifCompletude, code).toContain("ne contient que la page de synthèse du dossier de diagnostics");
      // Single document: the row can say no other carries the report, then the gesture.
      expect(l.motifCompletude, code).toContain(
        "Aucune autre pièce du dossier ne porte ce rapport. Ouvrez le fichier pour vérifier, puis réclamez le dossier complet au propriétaire."
      );
    }
    const requestedOnes = s.manquants.filter((l) => l.completude === "synthese_seule");
    expect(requestedOnes.map((l) => l.code).sort()).toEqual(["amiante", "dpe", "elec"]);
    expect(requestedOnes.filter((l) => !l.dejaReclameParLaSynthese)).toHaveLength(1);
    expect(requestedOnes[0].motifExigence).toBe(
      "Vous nous avez transmis la page de synthèse de votre dossier de diagnostics, qui cite Dossier amiante (DAPP), DPE, " +
        "État de l'installation électrique, État des risques (ERP) et Surface habitable (loi Boutin). Cette synthèse ne " +
        "remplace pas les rapports : il nous faut chaque rapport complet, tel que remis par le diagnostiqueur."
    );
  });

  it("⚠ a report the summary announces and no file carries: the missing one's reason says so, with the page", () => {
    const s = summarizeDiagnostics(registry(summaryDoc), PROPERTY, THE_DAY);
    const erp = s.lignes.find((l) => l.code === "erp")!;
    expect(erp.present).toBe(false);
    expect(erp.motifExigence).toContain(
      "La synthèse du dossier (synthese_HugoBRUNET.pdf, page 5) annonce ce rapport, mais il n'est dans aucun fichier déposé."
    );
    expect(s.manquants.find((l) => l.code === "erp")!.motifExigence).toContain("annonce ce rapport");
  });

  it("⚠⚠ but if the full file is uploaded under another box, nothing is requested for the DPE: the other document is flagged", () => {
    const s = summarizeDiagnostics(registry(summaryDoc, THE_6587()), PROPERTY, THE_DAY);
    const dpe = s.lignes.find((l) => l.code === "dpe")!;
    expect(dpe.completude).toBe("complet");
    expect(dpe.autresPieces).toEqual([
      expect.objectContaining({
        documentId: "app_folder.6587.synthese",
        nomFichier: "synthese_HugoBRUNET.pdf",
        completude: "synthese_seule",
      }),
    ]);
    const monitoring = dpe.problemes.find(
      (p) => p.gravite === "surveillance" && p.texte.startsWith("Une autre pièce du dossier porte ce rapport incomplet")
    );
    expect(monitoring?.texte).toBe(
      "Une autre pièce du dossier porte ce rapport incomplet : Le fichier synthese_HugoBRUNET.pdf ne contient que la page de " +
        "synthèse du dossier de diagnostics (avec sa couverture et l'attestation du diagnostiqueur) : elle cite Dossier amiante " +
        "(DAPP), DPE, État de l'installation électrique, État des risques (ERP) et Surface habitable (loi Boutin), mais aucun de " +
        "ces rapports n'y est, et la synthèse dit elle-même qu'elle ne peut pas être utilisée sans le rapport complet. " +
        `Le rapport complet est dans ${FILE} : rien n'est réclamé.`
    );
    // ⚠ Neither "Aucune autre pièce ne porte ce rapport" (wrong here), nor "réclamez" (contrary to the verdict).
    expect(monitoring?.texte).not.toContain("Aucune autre pièce");
    expect(monitoring?.texte).not.toContain("réclamez");
    expect(s.manquants.some((l) => l.code === "dpe")).toBe(false);
    // The ERP is indeed in the full file: the absence announced by the summary is no longer written.
    const erp = s.lignes.find((l) => l.code === "erp")!;
    expect(erp.present).toBe(true);
    expect(erp.motifExigence).not.toContain("annonce ce rapport");
  });
});

describe("⚠⚠ the unfilled template of the 6520: empty, requested", () => {
  it("the LI_DOSSIER electrical statement goes into the missing list with the blank template reason", () => {
    const electricalEmpty: ReportSegmentForCompleteness = {
      type: "elec",
      debut: 1,
      fin: 6,
      nombrePages: 6,
      pageTitre: 2,
      nomFichier: "6520-elec.pdf",
      // The 6520: neither file number nor dates printed (the three angles of "empty" agree).
      faits: facts({
        numerotation: numbering(5, [1, 2, 3, 4, 5], 2, { forme: "k /N" }),
        rubriques: { profil: "elec", vues: [], absentes: [] },
        gabaritVide: ["LI_DOSSIER", "LI_PIED_DE_PAGE_RAPPORTS", "LI_DATE", "LI_REPERAGE_DATE"],
        datesImprimees: null,
        identifiant: null,
        pageTitre: 2,
        nombrePages: 6,
      }),
    };
    const s = summarizeDiagnostics(
      registry({
        documentId: "app_folder.6520.diagnostic_surface",
        nomFichier: "dpe_file_Guillou_riouELISE_b3e72.pdf",
        diagnostics: {
          diagnosticsPresents: [
            {
              type: "elec",
              dateRealisation: "2026-08-24",
              resume: "Sans anomalie",
              conclusion: "L'installation ne comporte aucune anomalie",
              validiteAffichee: null,
            },
          ],
          dpe: null,
          erp: null,
          alertes: [],
        },
        morceaux: [electricalEmpty],
        decoupe: {
          ...SPLIT_6587,
          enveloppe: {
            pages: [{ page: 1, nature: "resume" }],
            typesCites: ["erp", "dpe", "elec", "surface"],
            missionsAnnoncees: [],
          },
        },
      }),
      PROPERTY,
      THE_DAY
    );
    const electrical = s.lignes.find((l) => l.code === "elec")!;
    expect(electrical.completude).toBe("vide");
    expect(electrical.motifCompletude).toContain("on y lit des noms de champs (LI_DOSSIER, LI_PIED_DE_PAGE_RAPPORTS, LI_DATE)");
    const requested = s.manquants.find((l) => l.code === "elec")!;
    expect(requested.motifExigence).toContain(
      "Vous nous avez transmis un État de l'installation électrique dont les champs ne sont pas remplis"
    );
    expect(requested.lignesBailleur).toEqual([]);
    /**
     * ⚠⚠ DECISION 14 (fifth round): an "empty" report displays NO validity.
     * The card said "Modèle non rempli" and, next to it, "En cours de
     * validité : État valable jusqu'au ... (6 ans en location ; date
     * calculée ...)" from a date read on the file's summary. There is no
     * report to date: no badge, no end date, no reading gap.
     */
    expect(electrical.validite).toBeNull();
    expect(electrical.motifValidite).toBeNull();
    expect(electrical.motifValiditeBailleur).toBeNull();
    expect(electrical.finValidite).toBeNull();
    expect(electrical.origineFinValidite).toBeNull();
    expect(electrical.problemes.some((p) => p.sujet === "date")).toBe(false);
    expect(s.pointsDAttention.some((p) => p.code === "elec" && /périmé|valable/.test(p.texte))).toBe(false);
  });

  it("⚠⚠ a summary uploaded alone has no validity either (decision 14); a complete report under another box has one", () => {
    const summarySplit: DocumentReportSplit = {
      version: VERIFIABLE_REPORT_SPLIT_VERSION,
      raison: "synthese-seule",
      pagesTotal: 5,
      pagesLues: 5,
      enveloppe: {
        pages: [
          { page: 1, nature: "couverture" },
          { page: 5, nature: "resume" },
        ],
        typesCites: ["dpe", "amiante", "elec"],
        missionsAnnoncees: [],
      },
    };
    const single = summarizeDiagnostics(
      registry({ documentId: "app_folder.6587.dpe_file", nomFichier: "synthese_HugoBRUNET.pdf", decoupe: summarySplit }),
      PROPERTY,
      THE_DAY
    );
    const dpeAlone = single.lignes.find((l) => l.code === "dpe")!;
    expect(dpeAlone.completude).toBe("synthese_seule");
    expect(dpeAlone.validite).toBeNull();
    expect(dpeAlone.finValidite).toBeNull();
    expect(single.dpe?.validite).toBeNull();
    // With the full file under another box: the row is complete, and its validity returns.
    const withFile = summarizeDiagnostics(
      registry(
        { documentId: "app_folder.6587.dpe_file", nomFichier: "synthese_HugoBRUNET.pdf", decoupe: summarySplit },
        { ...THE_6587(), documentId: "app_folder.6587.amiante" }
      ),
      PROPERTY,
      THE_DAY
    );
    const completeDpe = withFile.lignes.find((l) => l.code === "dpe")!;
    expect(completeDpe.completude).toBe("complet");
    expect(completeDpe.validite).toBe("valide");
    // (The date comes from the type's first reading, as validity always did; here the summary is the first.)
    expect(completeDpe.finValidite).not.toBeNull();
  });
});

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ THE FINDINGS OF THE THIRD REVIEW ROUND (14/09/2026), on kept server
 * readings in their stored shape (figures fictitious).
 * ═══════════════════════════════════════════════════════════════════════════
 */
describe('⚠⚠ third round: a single DPE read with its visit date is never "another, newer report" (6141)', () => {
  /** The kept 6141 reading (dpe_file): dateRealisation = the VISIT date, validiteAffichee = the printed end. */
  const KEPT_READING_6141 = {
    diagnosticsPresents: [
      {
        type: "dpe",
        dateRealisation: "2024-06-16",
        validiteAffichee: "2034-06-29",
        conclusion: "DPE D, GES B",
        resume: "DPE D, GES B",
      },
    ],
    dpe: {
      classeEnergie: "D",
      classeGes: "B",
      consommationEnergie: 196,
      emissionsGes: 9,
      surfaceHabitable: 63.4,
      anneeConstruction: 1936,
      validite: "2034-06-29",
      numeroAdeme: "2400E7654321K",
      equipements: [],
    },
    erp: null,
    alertes: [],
  };
  /** The v3 index: a single DPE, p.1-16, title page 3, "Etabli le : 30/06/2024", Page 1/13 to 13/13. */
  const DPE_6141: ReportSegmentForCompleteness = {
    type: "dpe",
    debut: 1,
    fin: 16,
    nombrePages: 16,
    pageTitre: 3,
    nomFichier: "6141-dpe.pdf",
    fichierEntier: true,
    faits: facts({
      numerotation: numbering(13, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], 3),
      datesImprimees: { etabliLe: "2024-06-30", valableJusquAu: "2034-06-29", page: 3 },
      identifiant: null,
      pageTitre: 3,
      nombrePages: 16,
      numeroAdeme: "2400E7654321K",
    }),
  };
  const s = summarizeDiagnostics(
    registry({
      documentId: "app_folder.6141.dpe_file",
      nomFichier: "dpe_file_OdileHAN_5e2b7.pdf",
      empreinte: "6141f00d6141f00d6141f00d6141f00d",
      diagnostics: KEPT_READING_6141,
      morceaux: [DPE_6141],
      decoupe: {
        version: VERIFIABLE_REPORT_SPLIT_VERSION,
        raison: "un-seul-diagnostic",
        pagesTotal: 16,
        pagesLues: 16,
        enveloppe: {
          pages: [
            { page: 1, nature: "couverture" },
            { page: 2, nature: "resume" },
          ],
          typesCites: ["dpe"],
          missionsAnnoncees: [],
        },
      },
    }),
    { anneeConstruction: 1936, copropriete: false, gazFixe: false, vefa: false, ville: "" },
    THE_DAY
  );
  const dpe = s.lignes.find((l) => l.code === "dpe")!;

  it("the card opens the file's only DPE, complete, and mentions no other report", () => {
    expect(dpe.completude).toBe("complet");
    expect(dpe.morceau).toEqual({ type: "dpe", nomFichier: "6141-dpe.pdf" });
    expect(dpe.rapportPlusRecentNonLu).toBeNull();
    expect(dpe.problemes.some((p) => p.texte.includes("plus récent"))).toBe(false);
    expect(s.pointsDAttention.some((p) => p.texte.includes("plus récent"))).toBe(false);
    expect(dpe.origineCompletude?.lignePages).toBe(
      "pages 1 à 16 de dpe_file_OdileHAN_5e2b7.pdf (numérotées Page k/N, 1 à 13) ; le rapport lui-même occupe les pages 3 à 15"
    );
    expect(dpe.finValidite).toBe("2034-06-29");
    expect(dpe.origineFinValidite).toBe("imprimee");
    expect(s.manquants.some((l) => l.code === "dpe")).toBe(false);
  });

  /**
   * ⚠⚠ DECISION 10 (fifth round): the same reading BEFORE the file was
   * reopened (no index, no printed date searched): the date the reading read
   * on the report (29/06/2034, printed on page 3) agrees with the ten-year
   * rule from the visit (16/06/2034, thirteen days apart): it is KEPT, with
   * its origin, and nothing accuses the reading. Before, the screen said
   * 16/06/2034 (a wrong figure) and "the reading had noted another end
   * date".
   */
  it("⚠⚠ read before 14/09, not yet reopened: 29/06/2034, read on the report by the reading, is kept", () => {
    const before = summarizeDiagnostics(
      registry({
        documentId: "app_folder.6141.dpe_file",
        nomFichier: "dpe_file_OdileHAN_5e2b7.pdf",
        diagnostics: KEPT_READING_6141,
      }),
      { anneeConstruction: 1936, copropriete: false, gazFixe: false, vefa: false, ville: "" },
      THE_DAY
    );
    const d = before.lignes.find((l) => l.code === "dpe")!;
    expect(d.finValidite).toBe("2034-06-29");
    expect(d.origineFinValidite).toBe("lue");
    expect(d.motifValidite).toBe("DPE valable jusqu'au 29/06/2034 (date lue sur le rapport par la lecture).");
    expect(d.motifValiditeBailleur).toBe("DPE valable jusqu'au 29/06/2034.");
    expect(d.problemes.some((p) => p.sujet === "date")).toBe(false);
    expect(before.dpe?.validite).toBe("2034-06-29");
    // The 6587 before reopening: 13/10/2029 (a certification expiry) is aberrant, the calculation is kept and the point names the file.
    const s6587 = summarizeDiagnostics(registry({ documentId: "app_folder.6587.dpe_file", nomFichier: FILE }), PROPERTY, THE_DAY);
    const dpe6587 = s6587.lignes.find((l) => l.code === "dpe")!;
    expect(dpe6587.finValidite).toBe("2036-08-22");
    expect(dpe6587.origineFinValidite).toBe("calculee");
    expect(dpe6587.motifValidite).toBe("DPE valable jusqu'au 22/08/2036.");
    expect(dpe6587.problemes.find((p) => p.sujet === "date")?.texte).toBe(
      `La lecture de ${FILE} avait relevé une autre date de fin (13/10/2029), qui ne concorde pas avec la règle des 10 ans ; c'est la date calculée d'après le rapport (22/08/2036) qui est retenue.`
    );
  });
});

describe('⚠⚠ third round: an old-format reading (type at block level, entry without type) gives the card of its type, never "undefined" (6094 and 6718)', () => {
  /** The kept 6094 reading, in its stored shape (fictitious wording): `diagnostics.type = "erp"`, the entry WITHOUT `type`. */
  const KEPT_READING_6094 = {
    type: "erp",
    diagnosticsPresents: [
      { dateRealisation: "2026-08-23", conclusion: "Sismicité 3/5", validiteAffichee: null, localisations: [] },
    ],
    alertes: ["Sismicité zone 3 (modérée)"],
    erp: { risques: "Sismicité 3/5 (zone modérée)" },
    resume: "Sismicité 3/5, zone modérée",
  };
  /** The v3 index of the 6094: a single ERP, p.1-12, ERRIAL 1 to 11 / 11 pages. */
  const ERP_6094: ReportSegmentForCompleteness = {
    type: "erp",
    debut: 1,
    fin: 12,
    nombrePages: 12,
    pageTitre: 1,
    nomFichier: "6094-erp.pdf",
    fichierEntier: true,
    faits: facts({
      numerotation: numbering(11, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], 1, { forme: "k / N pages" }),
      rubriques: {
        profil: "erp",
        vues: ["date d'établissement", "déclaration de sinistres indemnisés", "bloc vendeur ou bailleur"],
        absentes: [],
      },
      datesImprimees: null,
      identifiant: null,
      pageTitre: 1,
      nombrePages: 12,
    }),
  };
  const PROPERTY_6094: DiagnosticPropertyContext = {
    anneeConstruction: null,
    copropriete: false,
    gazFixe: false,
    vefa: false,
    ville: "",
  };
  const document = (extra: Partial<DocumentEntry> = {}) =>
    ({
      documentId: "app_folder.6094.etat_risques_pollutions",
      nomFichier: "etat_risques_pollutions_Paula_luisaFERRAGUT_PUJOLS_e4c90.pdf",
      diagnostics: KEPT_READING_6094,
      ...extra,
    }) satisfies DocumentEntry;

  it("with the v3 index: a complete [erp] card (ERRIAL 1 to 11 / 11 pages), the reading's finding, nothing missing for the ERP", () => {
    const s = summarizeDiagnostics(
      registry(
        document({
          morceaux: [ERP_6094],
          decoupe: {
            version: VERIFIABLE_REPORT_SPLIT_VERSION,
            raison: "un-seul-diagnostic",
            pagesTotal: 12,
            pagesLues: 12,
            enveloppe: { pages: [], typesCites: [], missionsAnnoncees: [] },
          },
        })
      ),
      PROPERTY_6094,
      THE_DAY
    );
    expect(
      s.lignes.every((l) => typeof l.code === "string" && (l.code as string) !== "undefined" && l.libelle !== "undefined")
    ).toBe(true);
    const erp = s.lignes.find((l) => l.code === "erp")!;
    expect(erp.present).toBe(true);
    expect(erp.libelle).toBe("État des risques (ERP)");
    expect(erp.constat).toBe("Sismicité 3/5");
    expect(erp.dateRealisation).toBe("2026-08-23");
    expect(erp.completude).toBe("complet");
    expect(erp.origineCompletude?.lignePages).toBe(
      "pages 1 à 12 de etat_risques_pollutions_Paula_luisaFERRAGUT_PUJOLS_e4c90.pdf (numérotées k / N pages, 1 à 11) ; le rapport lui-même occupe les pages 1 à 11"
    );
    expect(s.manquants.some((l) => l.code === "erp")).toBe(false);
    // No text of the work with "undefined", anywhere.
    const texts = [...s.pointsDAttention.map((p) => p.texte), ...s.lignes.flatMap((l) => l.problemes.map((p) => p.texte))];
    expect(texts.some((t) => t.includes("undefined"))).toBe(false);
  });

  it('without split (older document): the same [erp] card, "not yet checked", never requested as missing', () => {
    const s = summarizeDiagnostics(registry(document()), PROPERTY_6094, THE_DAY);
    const erp = s.lignes.find((l) => l.code === "erp")!;
    expect(erp.present).toBe(true);
    expect(erp.constat).toBe("Sismicité 3/5");
    expect(erp.completude).toBe("non_verifie");
    expect(erp.motifCompletude).toContain("Complétude pas encore vérifiée");
    expect(s.manquants.some((l) => l.code === "erp")).toBe(false);
    expect(s.lignes.some((l) => (l.code as string) === "undefined")).toBe(false);
  });

  it("an entry without type in a block without type, or of an unknown type, makes no row", () => {
    const withoutType = summarizeDiagnostics(
      registry(
        document({
          diagnostics: {
            diagnosticsPresents: [{ dateRealisation: "2026-08-23", conclusion: "Sismicité 3/5", validiteAffichee: null }],
            alertes: [],
            erp: null,
            dpe: null,
          },
        })
      ),
      PROPERTY_6094,
      THE_DAY
    );
    const known = new Set(["dpe", "surface", "erp", "amiante", "plomb", "elec", "gaz", "termites", "merule", "ensa"]);
    expect(withoutType.lignes.every((l) => known.has(l.code))).toBe(true);
    expect(withoutType.lignes.find((l) => l.code === "erp")?.present).toBe(false);
    const unknown = summarizeDiagnostics(
      registry(
        document({
          diagnostics: {
            type: "radon",
            diagnosticsPresents: [{ dateRealisation: "2026-08-23", conclusion: "x", validiteAffichee: null }],
            alertes: [],
            erp: null,
            dpe: null,
          },
        })
      ),
      PROPERTY_6094,
      THE_DAY
    );
    expect(unknown.lignes.every((l) => known.has(l.code))).toBe(true);
  });
});

/**
 * ⚠⚠ DECISION 11 (fifth round): THE TEXT FOR THE OWNER NEVER CARRIES THE
 * ORIGIN NOR THE CALCULATION NOTE. On the 6718 (OCR risk statement of
 * 14/03/2021, no readable printed date), the email said "ERP périmé depuis
 * le 14/09/2021 (6 mois ; date calculée : 6 mois après le rapport du
 * 14/03/2021, la date imprimée n'a pas été lue) : à refaire (gratuit sur
 * errial.georisques.gouv.fr). Il faut en faire établir un nouveau ... État
 * des risques : à établir gratuitement sur errial...": jargon written for
 * the property manager, and the errial instruction twice.
 */
describe("⚠⚠ fifth round: what the owner reads about an expired report (6718)", () => {
  const FILE_6718 = "etat_risques_pollutions_SophieBOURGUIGNON_1a7f6.pdf";
  /** The kept 6718 reading: old format (the type at block level). */
  const KEPT_READING_6718 = {
    type: "erp",
    diagnosticsPresents: [
      {
        dateRealisation: "2021-03-14",
        conclusion: "Zone sismique 2 (faible), radon niveau 2, cavités souterraines (exposé)",
        validiteAffichee: null,
      },
    ],
    alertes: [],
    erp: { risques: "Zone sismique 2 (faible), radon niveau 2" },
  };
  /** The v3 index: ERP p.1-45 (OCR, 5 to 43 of 49 read, OCR mode), end shared with the noise nuisance form p.46-73. */
  const ERP_6718: ReportSegmentForCompleteness = {
    type: "erp",
    debut: 1,
    fin: 45,
    nombrePages: 45,
    pageTitre: 1,
    nomFichier: "6718-erp.pdf",
    faits: facts({
      numerotation: numbering(49, [5, 18, 33, 35, 38, 39, 43], 5, {
        forme: "k/N",
        modeOCR: true,
        illisibles: [
          1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 34, 36,
          37, 40, 41, 42, 44, 45, 46, 47, 48, 49,
        ],
      }),
      rubriques: {
        profil: "erp",
        vues: ["date d'établissement", "déclaration de sinistres indemnisés", "bloc vendeur ou bailleur"],
        absentes: [],
      },
      datesImprimees: null,
      identifiant: null,
      pageTitre: 1,
      nombrePages: 45,
    }),
  };
  const PROPERTY_6718: DiagnosticPropertyContext = {
    anneeConstruction: 1936,
    copropriete: true,
    gazFixe: false,
    vefa: false,
    ville: "",
  };
  const s = summarizeDiagnostics(
    registry({
      documentId: "app_folder.6718.etat_risques_pollutions",
      nomFichier: FILE_6718,
      diagnostics: KEPT_READING_6718,
      morceaux: [ERP_6718],
      decoupe: {
        version: VERIFIABLE_REPORT_SPLIT_VERSION,
        raison: "decoupe",
        pagesTotal: 73,
        pagesLues: 73,
        enveloppe: { pages: [], typesCites: [], missionsAnnoncees: [] },
      },
    }),
    PROPERTY_6718,
    THE_DAY
  );
  const erp = s.lignes.find((l) => l.code === "erp")!;

  it("the card keeps the full reason, with the origin, for the property manager", () => {
    expect(erp.validite).toBe("perime");
    expect(erp.motifValidite).toBe(
      "ERP périmé depuis le 14/09/2021 (6 mois ; date calculée : 6 mois après le rapport du 14/03/2021, la date imprimée n'a pas été lue) : à refaire (gratuit sur errial.georisques.gouv.fr)."
    );
    expect(erp.motifValiditeBailleur).toBe(
      "ERP périmé depuis le 14/09/2021 (6 mois) : à refaire (gratuit sur errial.georisques.gouv.fr)."
    );
  });

  it('⚠⚠ the missing reason and the email carry neither "date calculée" nor "la date imprimée n\'a pas été lue", and the errial instruction only once', () => {
    const requested = s.manquants.find((l) => l.code === "erp")!;
    expect(requested).toBeTruthy();
    expect(requested.motifExigence).toMatch(
      /^Vous nous l'avez bien transmis, mais il n'est plus valable : ERP périmé depuis le 14\/09\/2021 \(6 mois\)\. Il faut en faire établir un nouveau avant la mise en location\. État des risques : à établir gratuitement sur errial\.georisques\.gouv\.fr /
    );
    expect(requested.motifExigence).not.toContain("date calculée");
    expect(requested.motifExigence).not.toContain("la date imprimée n'a pas été lue");
    expect((requested.motifExigence.match(/errial\.georisques\.gouv\.fr/g) ?? []).length).toBe(1);
    const m = buildMissingDocumentsRequest(
      { cases: [] },
      s.manquants.map((l) => ({ libelle: l.libelle, motif: l.motifExigence, lignes: l.lignesBailleur })),
      { attendues: 10, traitees: 8 }
    );
    expect(m.texte).toContain("ERP périmé depuis le 14/09/2021 (6 mois).");
    expect(m.texte).not.toContain("date calculée");
    expect(m.texte).not.toContain("la date imprimée n'a pas été lue");
  });

  it("the attention point (GP1 report, for the property manager) keeps the full reason", () => {
    const item = s.pointsDAttention.find((p) => p.code === "erp" && p.texte.startsWith("État des risques (ERP) périmé"));
    expect(item?.texte).toContain("la date imprimée n'a pas été lue");
  });
});

describe("⚠⚠ third round: the DPE card stays sorted by severity after the points added outside the loop", () => {
  it('the DPE alerts (expired, contradictory emissions) come before the "also carries a newer DPE" monitoring', () => {
    const dpe2020: ReportSegmentForCompleteness = {
      type: "dpe",
      debut: 73,
      fin: 76,
      nombrePages: 4,
      pageTitre: 73,
      nomFichier: "6029-dpe.pdf",
      faits: facts({
        numerotation: numbering(4, [1, 2, 3, 4], 73, { forme: "k /N" }),
        rubriques: { profil: "dpe-ancien", vues: [], absentes: [] },
        datesImprimees: { etabliLe: "2020-10-22", valableJusquAu: "2030-10-21", page: 73 },
        pageTitre: 73,
        nombrePages: 4,
        identifiant: null,
      }),
    };
    const dpe2025: ReportSegmentForCompleteness = {
      type: "dpe",
      debut: 88,
      fin: 99,
      nombrePages: 12,
      pageTitre: 88,
      nomFichier: "6029-dpe-2.pdf",
      faits: facts({
        numerotation: numbering(12, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 88),
        datesImprimees: { etabliLe: "2025-12-10", valableJusquAu: "2035-12-09", page: 88 },
        pageTitre: 88,
        nombrePages: 12,
        identifiant: null,
      }),
    };
    const s = summarizeDiagnostics(
      registry({
        documentId: "app_folder.6029.dpe_file",
        nomFichier: "dpe_file_BenjaminPELLAN_a8f03.pdf",
        diagnostics: {
          diagnosticsPresents: [{ type: "dpe", dateRealisation: "2020-10-22", validiteAffichee: "2030-10-21", conclusion: null }],
          dpe: {
            classeEnergie: "C",
            classeGes: "D",
            consommationEnergie: 138,
            emissionsGes: 26,
            surfaceHabitable: 47.6,
            anneeConstruction: 1936,
            validite: "2030-10-21",
            numeroAdeme: "2000L1122334X",
            equipements: [],
          },
          erp: null,
          alertes: [],
        },
        morceaux: [dpe2020, dpe2025],
        decoupe: {
          version: VERIFIABLE_REPORT_SPLIT_VERSION,
          raison: "decoupe",
          pagesTotal: 143,
          pagesLues: 143,
          enveloppe: { pages: [], typesCites: [], missionsAnnoncees: [] },
        },
      }),
      PROPERTY,
      THE_DAY
    );
    const dpe = s.lignes.find((l) => l.code === "dpe")!;
    const severities = dpe.problemes.map((p) => p.gravite);
    const firstMonitoring = severities.indexOf("surveillance");
    const lastAlert = severities.lastIndexOf("alerte");
    expect(lastAlert).toBeGreaterThanOrEqual(0);
    expect(firstMonitoring).toBeGreaterThan(lastAlert);
    // The report's red alert (contradictory emissions) goes ahead of the monitoring points.
    expect(dpe.problemes.some((p) => p.gravite === "alerte" && p.texte.includes("kg CO"))).toBe(true);
    /**
     * ⚠⚠ The 2020 DPE is expired but the file carries the 2025 DPE, complete
     * and valid: the "expired" point is no longer an "À refaire" alert, it is
     * a "DPE lu périmé ..." monitoring consistent with "nothing is requested"
     * (fourth round). It joins the card, as monitoring.
     */
    expect(dpe.perimeMaisPlusRecentAuDossier).toBe(true);
    expect(dpe.problemes.some((p) => p.gravite === "alerte" && p.texte.startsWith("DPE périmé"))).toBe(false);
    expect(dpe.problemes.some((p) => p.gravite === "surveillance" && p.texte.startsWith("DPE lu périmé"))).toBe(true);
    expect(dpe.problemes.some((p) => p.gravite === "surveillance" && p.texte.includes("porte aussi un DPE plus récent"))).toBe(
      true
    );
  });
});

/**
 * ⚠⚠ THE SAME FILE UNDER TWO BOXES IS ONE DOCUMENT (decision 15 of the main
 * session, 14/09/2026, fifth round). The 6963 carries the same risk
 * statement under two boxes (crep and etat_risques_pollutions, same
 * fingerprint), read twice by the engine with two summaries saying the
 * same thing in other words: the screen alerted "deux
 * lectures du même fichier ... ne rendent pas le même résumé". Never an
 * alert between two readings of the same file: the more complete of the two
 * is kept, only one document is counted.
 */
describe("⚠⚠ fifth round: at equal fingerprint, a single reading, never a disagreement", () => {
  const FINGERPRINT_6963 = "6963f00d6963f00d6963f00d6963f00d";
  /** Two summaries of one risk statement, in the shape of the two kept 6963 readings (fictitious wording). */
  const CREP_SUMMARY = "Zone sismique 1 (très faible), radon niveau 2, PPR inondation exposé, argile (ELAN) exposé";
  const ERP_SUMMARY =
    "Zone sismique 1 (très faible), radon niveau 2, absence de SIS, absence d'OLD, commune couverte par un plan de prévention du risque inondation (approuvé)";
  const reading = (summary: string) => ({
    diagnosticsPresents: [
      { type: "erp", dateRealisation: "2026-07-23", validiteAffichee: "2027-01-23", resume: summary, pageDebut: 1, pageFin: 29 },
    ],
    dpe: null,
    erp: { risques: summary },
    alertes: [],
  });
  const erp6963: ReportSegmentForCompleteness = {
    type: "erp",
    debut: 1,
    fin: 29,
    nombrePages: 29,
    pageTitre: 1,
    nomFichier: "6963-erp.pdf",
    faits: facts({
      numerotation: numbering(
        33,
        Array.from({ length: 33 }, (_, i) => i + 1),
        1,
        { forme: "k/N" }
      ),
      rubriques: { profil: "erp", vues: [], absentes: [] },
      datesImprimees: { etabliLe: "2026-07-13", valableJusquAu: null, page: 1 },
      pageTitre: 1,
      nombrePages: 29,
      identifiant: null,
    }),
  };
  const SPLIT_6963: DocumentReportSplit = {
    version: VERIFIABLE_REPORT_SPLIT_VERSION,
    raison: "decoupe",
    pagesTotal: 33,
    pagesLues: 33,
    enveloppe: { pages: [], typesCites: [], missionsAnnoncees: [] },
  };
  const PROPERTY_6963: DiagnosticPropertyContext = {
    anneeConstruction: 2003,
    copropriete: false,
    gazFixe: false,
    vefa: false,
    ville: "LILLE",
  };

  it("⚠⚠ the same risk statement under two boxes, read twice: no contradiction, no attention point, a single document", () => {
    const s = summarizeDiagnostics(
      registry(
        {
          documentId: "app_folder.6963.crep",
          nomFichier: "crep_HDV_f2b59.pdf",
          empreinte: FINGERPRINT_6963,
          diagnostics: reading(CREP_SUMMARY),
          morceaux: [erp6963],
          decoupe: SPLIT_6963,
        },
        {
          documentId: "app_folder.6963.etat_risques_pollutions",
          nomFichier: "etat_risques_pollutions_HDV_6a1e9.pdf",
          empreinte: FINGERPRINT_6963,
          diagnostics: reading(ERP_SUMMARY),
          morceaux: [erp6963],
          decoupe: SPLIT_6963,
        }
      ),
      PROPERTY_6963,
      THE_DAY
    );
    const erp = s.lignes.find((l) => l.code === "erp")!;
    expect(erp.present).toBe(true);
    expect(erp.contradictions).toEqual([]);
    expect(
      s.pointsDAttention.some(
        (p) => p.code === "erp" && /ne rendent pas le même résumé|ne disent pas la même chose/.test(p.texte)
      )
    ).toBe(false);
    // The more complete of the two readings makes the card (the longest summary, at equal fields).
    expect(erp.constat).toBe(ERP_SUMMARY);
    expect(erp.documentId).toBe("app_folder.6963.etat_risques_pollutions");
    // A single document for completeness too (same fingerprint).
    expect(erp.autresPieces).toEqual([]);
    expect(erp.completude).toBe("complet");
    // In the other registry order, the same reading is kept.
    const reversed = summarizeDiagnostics(
      registry(
        {
          documentId: "app_folder.6963.etat_risques_pollutions",
          nomFichier: "etat_risques_pollutions_HDV_6a1e9.pdf",
          empreinte: FINGERPRINT_6963,
          diagnostics: reading(ERP_SUMMARY),
          morceaux: [erp6963],
          decoupe: SPLIT_6963,
        },
        {
          documentId: "app_folder.6963.crep",
          nomFichier: "crep_HDV_f2b59.pdf",
          empreinte: FINGERPRINT_6963,
          diagnostics: reading(CREP_SUMMARY),
          morceaux: [erp6963],
          decoupe: SPLIT_6963,
        }
      ),
      PROPERTY_6963,
      THE_DAY
    );
    expect(reversed.lignes.find((l) => l.code === "erp")!.constat).toBe(ERP_SUMMARY);
    expect(reversed.lignes.find((l) => l.code === "erp")!.contradictions).toEqual([]);
  });

  it("⚠ the most complete reading is first the one filling the most fields", () => {
    const short = reading("Zone sismique 2");
    const rich = {
      ...reading("Zone sismique 2"),
      diagnosticsPresents: [
        { ...reading("Zone sismique 2").diagnosticsPresents[0], conclusion: "Aucun sinistre indemnisé", presence: false },
      ],
    };
    const s = summarizeDiagnostics(
      registry(
        {
          documentId: "a",
          nomFichier: "x.pdf",
          empreinte: FINGERPRINT_6963,
          diagnostics: short,
          morceaux: [erp6963],
          decoupe: SPLIT_6963,
        },
        {
          documentId: "b",
          nomFichier: "x.pdf",
          empreinte: FINGERPRINT_6963,
          diagnostics: rich,
          morceaux: [erp6963],
          decoupe: SPLIT_6963,
        }
      ),
      PROPERTY_6963,
      THE_DAY
    );
    expect(s.lignes.find((l) => l.code === "erp")!.documentId).toBe("b");
  });

  it('two DIFFERENT files (different fingerprints, or older readings without fingerprint): "two documents of the file", as before', () => {
    const twoFiles = summarizeDiagnostics(
      registry(
        {
          documentId: "a",
          nomFichier: "erp-2025.pdf",
          empreinte: "aaaa",
          diagnostics: reading(CREP_SUMMARY),
          morceaux: [erp6963],
          decoupe: SPLIT_6963,
        },
        {
          documentId: "b",
          nomFichier: "erp-2026.pdf",
          empreinte: "bbbb",
          diagnostics: reading(ERP_SUMMARY),
          morceaux: [erp6963],
          decoupe: SPLIT_6963,
        }
      ),
      PROPERTY_6963,
      THE_DAY
    );
    const erp = twoFiles.lignes.find((l) => l.code === "erp")!;
    expect(erp.contradictions).toHaveLength(1);
    expect(
      twoFiles.pointsDAttention.some(
        (p) => p.code === "erp" && p.texte.includes("deux pièces du dossier ne disent pas la même chose")
      )
    ).toBe(true);
    // Without fingerprint (readings from before 14/09), two boxes stay two documents: nothing is merged.
    const withoutFingerprint = summarizeDiagnostics(
      registry(
        { documentId: "a", nomFichier: "x.pdf", diagnostics: reading(CREP_SUMMARY) },
        { documentId: "b", nomFichier: "y.pdf", diagnostics: reading(ERP_SUMMARY) }
      ),
      PROPERTY_6963,
      THE_DAY
    );
    expect(withoutFingerprint.lignes.find((l) => l.code === "erp")!.contradictions).toHaveLength(1);
  });

  /**
   * ⚠⚠ NINTH ROUND (15/09/2026, the 6963): the same file under two boxes,
   * the index up to date under "crep" only; under "état des risques", the
   * index could not be written (the server then returns version 0 and the
   * failure message: disk full). The reading kept by fingerprint
   * was the one of the box WITHOUT index: the card named and opened
   * etat_risques_pollutions_...pdf, did not offer "Ouvrir ce rapport seul",
   * and its pages line said "pages 1 à 29 de crep_...pdf": two names on one
   * card, the gesture lost (gap with decision 23). It is the same file: the
   * card takes the chunk, the pages, the name and the box of the box whose
   * index is up to date; the finding stays the kept reading's.
   */
  it('⚠⚠ the same file under two boxes, the index up to date on one only: a single name on the card, "Open this report alone" offered, the pages line names the same file as the button', () => {
    const FAILURE = "le résultat du découpage n'a pas pu être enregistré sur le serveur : le disque du serveur est plein";
    const withoutIndex: DocumentReportSplit = {
      version: 0,
      raison: null,
      message: FAILURE,
      pagesTotal: 0,
      pagesLues: 0,
      enveloppe: { pages: [], typesCites: [], missionsAnnoncees: [] },
    };
    const crep: DocumentEntry = {
      documentId: "app_folder.6963.crep",
      nomFichier: "crep_HDV_f2b59.pdf",
      empreinte: FINGERPRINT_6963,
      diagnostics: reading(CREP_SUMMARY),
      morceaux: [erp6963],
      decoupe: SPLIT_6963,
    };
    const twin: DocumentEntry = {
      documentId: "app_folder.6963.etat_risques_pollutions",
      nomFichier: "etat_risques_pollutions_HDV_6a1e9.pdf",
      empreinte: FINGERPRINT_6963,
      diagnostics: reading(ERP_SUMMARY),
      decoupe: withoutIndex,
    };
    for (const order of [
      [crep, twin],
      [twin, crep],
    ]) {
      const s = summarizeDiagnostics(registry(...order), PROPERTY_6963, THE_DAY);
      const erp = s.lignes.find((l) => l.code === "erp")!;
      // The finding still comes from the most complete reading (the box without index): it is the same file.
      expect(erp.constat).toBe(ERP_SUMMARY);
      // The card names ONE single file: the one of the box whose index is up to date.
      expect(erp.documentId).toBe("app_folder.6963.crep");
      expect(erp.nomFichier).toBe("crep_HDV_f2b59.pdf");
      expect(erp.morceau).toEqual({ type: "erp", nomFichier: "6963-erp.pdf" });
      expect(erp.pageDebut).toBe(1);
      expect(erp.pageFin).toBe(29);
      expect(erp.completude).toBe("complet");
      expect(erp.pieceCompletude).toEqual({ documentId: "app_folder.6963.crep", nomFichier: "crep_HDV_f2b59.pdf" });
      expect(erp.origineCompletude?.nomFichier).toBe(erp.nomFichier);
      expect(erp.origineCompletude?.lignePages).toContain("de crep_HDV_f2b59.pdf");
      // The end date stays the reading's (done on 23/07/2026, six months, confirmed by the read date);
      // the printed date was SEARCHED on the up-to-date box's report (without the box lacking an index, nothing would have searched it).
      expect(erp.finValidite).toBe("2027-01-23");
      expect(erp.dateImprimeeCherchee).toBe(true);
      // A single document, no contradiction, no problem.
      expect(erp.autresPieces).toEqual([]);
      expect(erp.contradictions).toEqual([]);
      expect(erp.problemes).toEqual([]);
      expect(s.manquants.some((l) => l.code === "erp")).toBe(false);
    }
    // Both boxes up to date (the normal case): the most complete reading keeps its box, as before.
    const upToDate = summarizeDiagnostics(
      registry(crep, { ...twin, morceaux: [erp6963], decoupe: SPLIT_6963 }),
      PROPERTY_6963,
      THE_DAY
    ).lignes.find((l) => l.code === "erp")!;
    expect(upToDate.documentId).toBe("app_folder.6963.etat_risques_pollutions");
    expect(upToDate.morceau).toEqual({ type: "erp", nomFichier: "6963-erp.pdf" });
    // Two DIFFERENT files (different fingerprints), the most severe reading in the one without index:
    // the card borrows nothing from the other file (decision 23), it stays on the finding's document.
    const electricalComplete: ReportSegmentForCompleteness = {
      type: "elec",
      debut: 16,
      fin: 22,
      nombrePages: 7,
      pageTitre: 16,
      nomFichier: "a-elec.pdf",
      faits: facts({
        numerotation: numbering(7, [1, 2, 3, 4, 5, 6, 7], 16, { forme: "k /N" }),
        rubriques: { profil: "elec", vues: [], absentes: [] },
        datesImprimees: null,
        identifiant: null,
        pageTitre: 16,
        nombrePages: 7,
      }),
    };
    const electricalReading = (conclusion: string) => ({
      diagnosticsPresents: [
        { type: "elec", dateRealisation: "2026-08-22", resume: conclusion, conclusion, validiteAffichee: null },
      ],
      dpe: null,
      erp: null,
      alertes: [],
    });
    const healthy: DocumentEntry = {
      documentId: "a",
      nomFichier: "premier.pdf",
      empreinte: "aaaa",
      diagnostics: electricalReading("L'installation ne comporte aucune anomalie"),
      morceaux: [electricalComplete],
      decoupe: SPLIT_6963,
    };
    const severeWithoutIndex: DocumentEntry = {
      documentId: "b",
      nomFichier: "second.pdf",
      empreinte: "bbbb",
      diagnostics: electricalReading("L'installation intérieure d'électricité comporte une ou des anomalies"),
      decoupe: withoutIndex,
    };
    const electrical = summarizeDiagnostics(registry(healthy, severeWithoutIndex), PROPERTY_6963, THE_DAY).lignes.find(
      (l) => l.code === "elec"
    )!;
    expect(electrical.constat).toContain("comporte une ou des anomalies");
    expect(electrical.documentId).toBe("b");
    expect(electrical.nomFichier).toBe("second.pdf");
    expect(electrical.morceau).toBeNull();
  });
});

describe("⚠⚠ third round: at equal fingerprint, the document validated by the property manager makes the row, whatever the registry order", () => {
  it('"Forget and reread" on a box does not bring "empty" back on a report checked under another box of the same file', () => {
    const electricalEmpty: ReportSegmentForCompleteness = {
      type: "elec",
      debut: 1,
      fin: 6,
      nombrePages: 6,
      pageTitre: 2,
      nomFichier: "6520-elec.pdf",
      faits: facts({
        numerotation: numbering(5, [1, 2, 3, 4, 5], 2, { forme: "k /N" }),
        rubriques: { profil: "elec", vues: [], absentes: [] },
        gabaritVide: ["LI_DOSSIER", "LI_DATE", "LI_REPERAGE_DATE"],
        datesImprimees: null,
        identifiant: null,
        pageTitre: 2,
        nombrePages: 6,
      }),
    };
    const reading = {
      diagnosticsPresents: [
        {
          type: "elec",
          dateRealisation: "2026-08-24",
          resume: "Sans anomalie",
          conclusion: "L'installation ne comporte aucune anomalie",
          validiteAffichee: null,
        },
      ],
      dpe: null,
      erp: null,
      alertes: [],
    };
    const split: DocumentReportSplit = {
      version: VERIFIABLE_REPORT_SPLIT_VERSION,
      raison: "decoupe",
      pagesTotal: 46,
      pagesLues: 46,
      enveloppe: { pages: [], typesCites: [], missionsAnnoncees: [] },
    };
    const boxes: DocumentEntry[] = [
      "app_folder.6520.diagnostic_surface",
      "app_folder.6520.etat_electrique",
      "app_folder.6520.dpe_file",
    ].map((documentId) => ({
      documentId,
      nomFichier: "dpe_file_Guillou_riouELISE_b3e72.pdf",
      empreinte: "6520f00d6520f00d6520f00d6520f00d",
      diagnostics: reading,
      morceaux: [electricalEmpty],
      decoupe: split,
    }));
    // The property manager validated, document opened, under the "état électrique" box (the registry's second).
    const entries = {
      "diagCompletude#elec#app_folder.6520.etat_electrique": {
        valeur: "verifie",
        quand: "2026-09-14T10:30:00.000Z",
        reprisDe: "vérifié par la gestionnaire, pièce ouverte",
      },
    };
    const inOrder = summarizeDiagnostics(registry(...boxes), PROPERTY, THE_DAY, entries);
    expect(inOrder.lignes.find((l) => l.code === "elec")!.completude).toBe("verifie_par_la_gestionnaire");
    expect(inOrder.manquants.some((l) => l.code === "elec")).toBe(false);
    // The validated box moved to the end of the registry (reread): same verdict.
    const reread = summarizeDiagnostics(registry(boxes[0], boxes[2], boxes[1]), PROPERTY, THE_DAY, entries);
    expect(reread.lignes.find((l) => l.code === "elec")!.completude).toBe("verifie_par_la_gestionnaire");
    expect(reread.lignes.find((l) => l.code === "elec")!.pieceCompletude?.documentId).toBe("app_folder.6520.etat_electrique");
    expect(reread.manquants.some((l) => l.code === "elec")).toBe(false);
    // Without validation: a single alert, a single request (deduplication by fingerprint).
    const without = summarizeDiagnostics(registry(...boxes), PROPERTY, THE_DAY);
    expect(without.lignes.find((l) => l.code === "elec")!.completude).toBe("vide");
    expect(without.manquants.filter((l) => l.code === "elec")).toHaveLength(1);
  });
});

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ SIXTH ROUND: at equal fingerprint, nothing paid for is silenced.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * The same 6029 file (a single fingerprint) is read three times, under
 * three boxes. The three kept readings (stored shape, fictitious figures)
 * state lead in three ways: under the DPE box, the alert "Plomb positif : 5
 * unités de diagnostic en classe 2 (concentration surfacique ≥ 1 mg/cm²)";
 * under the electrical box, "Plomb positif" and a found presence; under the
 * risk statement box, "Plomb présent (5 unités classe 2)". By keeping only
 * the "most complete" reading (decision 15), the most precise of the three
 * alerts vanished from the card and the attention points without anything
 * saying what had been discarded.
 */
describe("⚠⚠ sixth round: a single reading per file, but no paid alert is silenced", () => {
  const FINGERPRINT_6029 = "6029f00d6029f00d6029f00d6029f00d";
  const PRECISE_ALERT = "Plomb positif : 5 unités de diagnostic en classe 2 (concentration surfacique ≥ 1 mg/cm²)";
  /** The lead entries of the three 6029 readings, and their global alerts naming lead. */
  const dpeFileReading = {
    diagnosticsPresents: [
      {
        type: "plomb",
        dateRealisation: "2020-10-22",
        validiteAffichee: null,
        conclusion: "Revêtements contenant du plomb au-dessus des seuils réglementaires",
        localisations: [],
      },
    ],
    dpe: null,
    erp: null,
    alertes: [
      "3 anomalies électriques : absence de dispositif différentiel 30 mA, socle de prise de courant sans terre, conducteurs non protégés mécaniquement",
      PRECISE_ALERT,
      "Retrait-gonflement des argiles : aléa moyen",
    ],
  };
  const electricalStateReading = {
    diagnosticsPresents: [
      {
        type: "plomb",
        dateRealisation: "2020-10-22",
        validiteAffichee: null,
        conclusion: "Revêtements contenant du plomb au-dessus des seuils réglementaires",
        presence: true,
        resume: "Présence de plomb ≥ seuil (5 unités en classe 2)",
        localisations: [],
      },
    ],
    dpe: null,
    erp: null,
    alertes: [
      "Anomalies électriques : dispositif différentiel 30 mA absent, socle de prise de courant sans terre, conducteurs non protégés mécaniquement dans le cellier",
      "Plomb positif",
      "DPE : classe F (mauvaise performance énergétique)",
      "Conducteurs non protégés mécaniquement dans le cellier",
      "Retrait-gonflement des argiles (aléa moyen)",
    ],
  };
  const riskStateReading = {
    diagnosticsPresents: [
      {
        type: "plomb",
        dateRealisation: "2020-10-22",
        validiteAffichee: null,
        conclusion: "Présence de plomb ≥ seuil (5 unités classe 2)",
        resume: "Présence de plomb ≥ seuil (5 unités)",
        localisations: [],
      },
    ],
    dpe: null,
    erp: null,
    alertes: [
      "Installation électrique : 2 anomalies - différentiel 30 mA absent, prise de courant sans terre",
      "Plomb présent (5 unités classe 2)",
      "DPE F",
    ],
  };
  // 1936 house: the lead report is required.
  const HOUSE_1936: DiagnosticPropertyContext = {
    anneeConstruction: 1936,
    copropriete: false,
    gazFixe: true,
    vefa: false,
    ville: "LILLE",
  };
  const threeBoxes = () => [
    {
      documentId: "app_folder.6029.dpe_file",
      nomFichier: "dpe_file_BenjaminPELLAN_a8f03.pdf",
      empreinte: FINGERPRINT_6029,
      diagnostics: dpeFileReading,
    },
    {
      documentId: "app_folder.6029.etat_electrique",
      nomFichier: "etat_electrique_BenjaminPELLAN_0c6e3.pdf",
      empreinte: FINGERPRINT_6029,
      diagnostics: electricalStateReading,
    },
    {
      documentId: "app_folder.6029.etat_risques_pollutions",
      nomFichier: "etat_risques_pollutions_BenjaminPELLAN_8e1d4.pdf",
      empreinte: FINGERPRINT_6029,
      diagnostics: riskStateReading,
    },
  ];

  it('⚠⚠ 6029: the alert "5 diagnostic units in class 2" stays on the lead card and in the attention points', () => {
    const s = summarizeDiagnostics(registry(...threeBoxes()), HOUSE_1936, THE_DAY);
    const lead = s.lignes.find((l) => l.code === "plomb")!;
    expect(lead.present).toBe(true);
    // A single document (same fingerprint): no contradiction, no "deux pièces ne disent pas la même chose".
    expect(lead.contradictions).toEqual([]);
    expect(
      s.pointsDAttention.some(
        (p) => p.code === "plomb" && /ne disent pas la même chose|ne rendent pas le même résumé/.test(p.texte)
      )
    ).toBe(false);
    // At equal severity (all three say an alert), the most complete reading makes the finding.
    expect(lead.documentId).toBe("app_folder.6029.etat_electrique");
    expect(lead.constat).toBe("Présence de plomb ≥ seuil (5 unités en classe 2)");
    // But what the two other readings read and paid for is there, as alert, on the card and in the attention points.
    const texts = lead.problemes.map((p) => p.texte);
    expect(texts).toContain(PRECISE_ALERT);
    expect(texts).toContain("Plomb positif");
    expect(texts).toContain("Plomb présent (5 unités classe 2)");
    expect(texts).toContain("Plomb au-dessus du seuil relevé, sans localisation précisée dans le rapport.");
    expect(lead.problemes.find((p) => p.texte === PRECISE_ALERT)).toMatchObject({ gravite: "alerte", sujet: "rapport" });
    expect(s.pointsDAttention.some((p) => p.code === "plomb" && p.texte === PRECISE_ALERT)).toBe(true);
    // The same text only once: the kept reading is not joined to itself.
    expect(texts.filter((t) => t === "Plomb positif")).toHaveLength(1);
    // In another registry order, the same card (the same report findings).
    const reversed = summarizeDiagnostics(registry(threeBoxes()[2], threeBoxes()[0], threeBoxes()[1]), HOUSE_1936, THE_DAY);
    const leadReversed = reversed.lignes.find((l) => l.code === "plomb")!;
    expect(leadReversed.documentId).toBe("app_folder.6029.etat_electrique");
    const ofReport = (l: typeof lead) =>
      l.problemes
        .filter((p) => p.sujet === "rapport")
        .map((p) => p.texte)
        .sort();
    expect(ofReport(leadReversed)).toEqual(ofReport(lead));
  });

  it("⚠ the most SEVERE reading makes the card first (the former rule); the most complete only breaks ties at equal severity", () => {
    // The same file under two boxes: a rich reading that sees nothing, a poor reading that sees degraded asbestos.
    const reassuring = {
      diagnosticsPresents: [
        {
          type: "amiante",
          dateRealisation: "2020-10-22",
          validiteAffichee: "2023-10-22",
          conclusion: "Absence d'amiante dans les matériaux sondés",
          presence: false,
          resume: "Absence d'amiante",
          materiaux: [],
          localisations: [],
        },
      ],
      dpe: null,
      erp: null,
      alertes: [],
    };
    const severe = {
      diagnosticsPresents: [
        {
          type: "amiante",
          dateRealisation: "2020-10-22",
          presence: true,
          materiaux: [{ materiau: "dalles de sol", localisation: "cuisine", etat: "degrade" }],
        },
      ],
      dpe: null,
      erp: null,
      alertes: [],
    };
    const s = summarizeDiagnostics(
      registry(
        { documentId: "a", nomFichier: "x.pdf", empreinte: "cccc", diagnostics: reassuring },
        { documentId: "b", nomFichier: "y.pdf", empreinte: "cccc", diagnostics: severe }
      ),
      { ...PROPERTY, anneeConstruction: 1990 },
      THE_DAY
    );
    const asbestos = s.lignes.find((l) => l.code === "amiante")!;
    expect(asbestos.documentId).toBe("b");
    expect(asbestos.problemes[0]?.texte).toContain("Amiante dégradé : dalles de sol");
    expect(asbestos.contradictions).toEqual([]);
    // Two different files: the most severe is authoritative and the other is stated as a contradiction, as before.
    const two = summarizeDiagnostics(
      registry(
        { documentId: "a", nomFichier: "x.pdf", empreinte: "aaaa", diagnostics: reassuring },
        { documentId: "b", nomFichier: "y.pdf", empreinte: "bbbb", diagnostics: severe }
      ),
      { ...PROPERTY, anneeConstruction: 1990 },
      THE_DAY
    );
    expect(two.lignes.find((l) => l.code === "amiante")!.documentId).toBe("b");
    expect(two.lignes.find((l) => l.code === "amiante")!.contradictions).toHaveLength(1);
  });

  /**
   * ⚠ THE SAME FILE UNDER THREE BOXES CARRIES THREE NAMES (minor of the
   * sixth round): the pages line named the document kept for completeness
   * (the registry's first) and "porte aussi un DPE plus récent" named the
   * kept reading's document (the most complete, under another box): two
   * names for a single file on one card.
   *
   * ⚠⚠ EIGHTH ROUND (decision 23): it is now the KEPT READING's document that
   * gives its name to the whole card (pages line, newer report mention,
   * validated document), no longer the registry's first: a single file, the
   * one "Ouvrir le dossier complet" opens.
   */
  it('⚠ at equal fingerprint, the pages line and the "also carries a newer report" mention name the kept reading\'s file', () => {
    const dpe2020: ReportSegmentForCompleteness = {
      type: "dpe",
      debut: 73,
      fin: 76,
      nombrePages: 4,
      pageTitre: 73,
      nomFichier: "6029-dpe.pdf",
      faits: facts({
        numerotation: numbering(4, [1, 2, 3, 4], 73, { forme: "k /N" }),
        rubriques: { profil: "dpe-ancien", vues: [], absentes: [] },
        datesImprimees: { etabliLe: "2020-10-22", valableJusquAu: "2030-10-21", page: 73 },
        pageTitre: 73,
        nombrePages: 4,
        identifiant: null,
      }),
    };
    const dpe2025: ReportSegmentForCompleteness = {
      type: "dpe",
      debut: 88,
      fin: 99,
      nombrePages: 12,
      pageTitre: 88,
      nomFichier: "6029-dpe-2.pdf",
      faits: facts({
        numerotation: numbering(12, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], 88),
        datesImprimees: { etabliLe: "2025-12-10", valableJusquAu: "2035-12-09", page: 88 },
        pageTitre: 88,
        nombrePages: 12,
        identifiant: "DOSSIER:=2025/12345/DP",
      }),
    };
    const split: DocumentReportSplit = {
      version: VERIFIABLE_REPORT_SPLIT_VERSION,
      raison: "decoupe",
      pagesTotal: 143,
      pagesLues: 143,
      enveloppe: { pages: [], typesCites: [], missionsAnnoncees: [] },
    };
    const poor = {
      diagnosticsPresents: [{ type: "dpe", dateRealisation: "2020-10-22", validiteAffichee: "2030-10-21", conclusion: null }],
      dpe: { classeEnergie: "C", classeGes: "D", numeroAdeme: "2000L1122334X" },
      erp: null,
      alertes: [],
    };
    const rich = {
      diagnosticsPresents: [
        {
          type: "dpe",
          dateRealisation: "2020-10-22",
          validiteAffichee: "2030-10-21",
          conclusion: "Classe C, Classe GES D",
          resume: "DPE C, GES D",
        },
      ],
      dpe: { classeEnergie: "C", classeGes: "D", numeroAdeme: "2000L1122334X" },
      erp: null,
      alertes: [],
    };
    const s = summarizeDiagnostics(
      registry(
        {
          documentId: "app_folder.6029.dpe_file",
          nomFichier: "dpe_file_BenjaminPELLAN_a8f03.pdf",
          empreinte: FINGERPRINT_6029,
          diagnostics: poor,
          morceaux: [dpe2020, dpe2025],
          decoupe: split,
        },
        {
          documentId: "app_folder.6029.etat_electrique",
          nomFichier: "etat_electrique_BenjaminPELLAN_0c6e3.pdf",
          empreinte: FINGERPRINT_6029,
          diagnostics: rich,
          morceaux: [dpe2020, dpe2025],
          decoupe: split,
        }
      ),
      PROPERTY,
      THE_DAY
    );
    const dpe = s.lignes.find((l) => l.code === "dpe")!;
    // The kept reading is the most complete (the electrical statement): the pages line, the verdict's document and the mention name ITS document.
    expect(dpe.documentId).toBe("app_folder.6029.etat_electrique");
    expect(dpe.nomFichier).toBe("etat_electrique_BenjaminPELLAN_0c6e3.pdf");
    expect(dpe.pieceCompletude).toEqual({
      documentId: "app_folder.6029.etat_electrique",
      nomFichier: "etat_electrique_BenjaminPELLAN_0c6e3.pdf",
    });
    expect(dpe.origineCompletude?.nomFichier).toBe("etat_electrique_BenjaminPELLAN_0c6e3.pdf");
    expect(dpe.origineCompletude?.lignePages).toBe(
      "pages 73 à 76 de etat_electrique_BenjaminPELLAN_0c6e3.pdf (numérotées k /N, 1 à 4)"
    );
    // And the newer report mention names the SAME file, not the other name of the same content.
    expect(dpe.rapportPlusRecentNonLu?.nomFichier).toBe("etat_electrique_BenjaminPELLAN_0c6e3.pdf");
    expect(dpe.motifValidite).toContain("le fichier etat_electrique_BenjaminPELLAN_0c6e3.pdf porte un DPE plus récent");
    expect(
      dpe.problemes.some((p) =>
        p.texte.startsWith("Le fichier etat_electrique_BenjaminPELLAN_0c6e3.pdf porte aussi un DPE plus récent")
      )
    ).toBe(true);
    expect(dpe.problemes.some((p) => p.texte.includes("dpe_file_BenjaminPELLAN_a8f03.pdf"))).toBe(false);
    // A single document: nothing else to flag.
    expect(dpe.autresPieces).toEqual([]);
    // Two different files (different fingerprints): each keeps its name.
    const two = summarizeDiagnostics(
      registry(
        { documentId: "a", nomFichier: "premier.pdf", empreinte: "aaaa", diagnostics: poor, morceaux: [dpe2020], decoupe: split },
        {
          documentId: "b",
          nomFichier: "second.pdf",
          empreinte: "bbbb",
          diagnostics: rich,
          morceaux: [dpe2020, dpe2025],
          decoupe: split,
        }
      ),
      PROPERTY,
      THE_DAY
    ).lignes.find((l) => l.code === "dpe")!;
    expect(two.rapportPlusRecentNonLu?.nomFichier).toBe("second.pdf");
  });

  /**
   * ⚠ A FILE NAME IS NEVER INFORMATION (rules 20 and 21): two DIFFERENT
   * summaries uploaded under the same name ("diagnostics.pdf") are two
   * requests to the owner, not one. The second request stayed silent
   * because the first carried the same file name.
   */
  it("⚠ two different summaries under the same file name: two requests to the owner, not one", () => {
    const summarySplit = (types: string[]) =>
      ({
        version: VERIFIABLE_REPORT_SPLIT_VERSION,
        raison: "synthese-seule",
        pagesTotal: 5,
        pagesLues: 5,
        enveloppe: { pages: [{ page: 5, nature: "resume" }], typesCites: types, missionsAnnoncees: [] },
      }) satisfies DocumentReportSplit;
    const citing = (types: string[]) => ({
      ...READING_6587,
      diagnosticsPresents: READING_6587.diagnosticsPresents.filter((d) => types.includes(d.type)),
    });
    const s = summarizeDiagnostics(
      registry(
        {
          documentId: "app_folder.6587.dpe_file",
          nomFichier: "diagnostics.pdf",
          empreinte: "aaaa",
          diagnostics: citing(["dpe"]),
          decoupe: summarySplit(["dpe"]),
        },
        {
          documentId: "app_folder.6587.amiante",
          nomFichier: "diagnostics.pdf",
          empreinte: "bbbb",
          diagnostics: citing(["amiante"]),
          decoupe: summarySplit(["amiante"]),
        }
      ),
      PROPERTY,
      THE_DAY
    );
    const requestedOnes = s.manquants.filter((l) => l.completude === "synthese_seule");
    expect(requestedOnes.map((l) => l.code).sort()).toEqual(["amiante", "dpe"]);
    expect(requestedOnes.filter((l) => !l.dejaReclameParLaSynthese)).toHaveLength(2);
    // A single summary citing two reports: a single request, as before.
    const onlyOne = summarizeDiagnostics(
      registry({
        documentId: "app_folder.6587.dpe_file",
        nomFichier: "diagnostics.pdf",
        empreinte: "aaaa",
        diagnostics: citing(["dpe", "amiante"]),
        decoupe: summarySplit(["dpe", "amiante"]),
      }),
      PROPERTY,
      THE_DAY
    );
    expect(onlyOne.manquants.filter((l) => l.completude === "synthese_seule" && !l.dejaReclameParLaSynthese)).toHaveLength(1);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * SEVENTH REVIEW ROUND (15/09/2026): scope decisions 17, 18 and 21.
 * ═══════════════════════════════════════════════════════════════════════════ */

describe("⚠⚠ the expired rail keeps the REASON in the email (decision 17: lead, asbestos)", () => {
  // A 1930 house in co-ownership: the lead report (before 1949) and the asbestos file (permit before 1997) are required.
  const HOUSE_1930: DiagnosticPropertyContext = {
    anneeConstruction: 1930,
    copropriete: true,
    gazFixe: false,
    vefa: false,
    ville: "LILLE",
  };
  const reading = (presentDiagnostics: unknown[]) => ({
    diagnosticsPresents: presentDiagnostics,
    dpe: null,
    erp: null,
    alertes: [],
  });
  const document = (diagnostics: unknown) =>
    ({ documentId: "app_folder.9001.crep", nomFichier: "diagnostics.pdf", diagnostics }) satisfies DocumentEntry;
  const email = (missing: ReturnType<typeof summarizeDiagnostics>["manquants"]) =>
    buildMissingDocumentsRequest(
      { cases: [] },
      missing.map((l) => ({ libelle: l.libelle, motif: l.motifExigence, lignes: l.lignesBailleur })),
      { attendues: 10, traitees: 8 }
    ).texte;
  const DASH = String.fromCharCode(0x2014);

  it('⚠⚠ an expired positive lead report: "presence of lead: 6 years" stays in the missing reason and in the email', () => {
    const s = summarizeDiagnostics(
      registry(
        document(
          reading([{ type: "plomb", dateRealisation: "2018-02-20", presence: true, resume: "Plomb positif", localisations: [] }])
        )
      ),
      HOUSE_1930,
      THE_DAY
    );
    const lead = s.lignes.find((l) => l.code === "plomb")!;
    expect(lead.validite).toBe("perime");
    expect(lead.motifValiditeBailleur).toBe("Constat plomb périmé depuis le 20/02/2024 (présence de plomb : 6 ans).");
    const requested = s.manquants.find((l) => l.code === "plomb")!;
    expect(requested.motifExigence).toContain(
      "Vous nous l'avez bien transmis, mais il n'est plus valable : Constat plomb périmé depuis le 20/02/2024 (présence de plomb : 6 ans). Il faut en faire établir un nouveau avant la mise en location."
    );
    expect(requested.motifExigence).not.toContain(DASH);
    expect(email(s.manquants)).toContain("présence de plomb : 6 ans");
    // The attention point (GP1 report, for the property manager) keeps the card's full reason.
    expect(s.pointsDAttention.find((p) => p.code === "plomb" && /périmé/.test(p.texte))?.texte).toContain(
      "présence de plomb : 6 ans"
    );
  });

  it('⚠⚠ an asbestos survey from before 2013: "even if negative (incomplete material lists)" stays in the email', () => {
    const s = summarizeDiagnostics(
      registry(
        document(
          reading([
            { type: "amiante", dateRealisation: "2010-03-03", presence: false, resume: "Absence d'amiante", materiaux: [] },
          ])
        )
      ),
      HOUSE_1930,
      THE_DAY
    );
    const asbestos = s.lignes.find((l) => l.code === "amiante")!;
    expect(asbestos.exige).toBe(true);
    expect(asbestos.validite).toBe("perime");
    const requested = s.manquants.find((l) => l.code === "amiante")!;
    expect(requested.motifExigence).toContain(
      "antérieur au 01/04/2013, à refaire même si négatif (listes de matériaux incomplètes). Il faut en faire établir un nouveau"
    );
    expect(email(s.manquants)).toContain("même si négatif (listes de matériaux incomplètes)");
  });

  it('⚠⚠ an overdue periodic asbestos assessment: the reason "3 years since the survey" stays, the instruction "to have issued" goes', () => {
    const s = summarizeDiagnostics(
      registry(
        document(
          reading([
            {
              type: "amiante",
              dateRealisation: "2019-12-28",
              presence: true,
              resume: "Présence d'amiante",
              materiaux: [{ materiau: "dalles", localisation: "séjour", etat: "non_degrade" }],
            },
          ])
        )
      ),
      HOUSE_1930,
      THE_DAY
    );
    const requested = s.manquants.find((l) => l.code === "amiante")!;
    expect(requested.motifExigence).toContain(
      "il n'est plus valable : Amiante en place : l'évaluation périodique de l'état de conservation devait être refaite avant le 28/12/2022 (3 ans depuis le repérage). Il faut en faire établir un nouveau"
    );
    expect(requested.motifExigence).not.toContain("à faire établir");
    expect(requested.motifExigence).not.toContain(DASH);
  });

  it("the void DPE, the expired ERP and electrical statement keep their reason, without repeated instruction", () => {
    const s = summarizeDiagnostics(
      registry(
        document(
          reading([
            { type: "dpe", dateRealisation: "2019-04-23", resume: "DPE D" },
            { type: "erp", dateRealisation: "2024-12-28", resume: "Zone sismique 1" },
            { type: "elec", dateRealisation: "2018-05-23", resume: "Anomalies", conclusion: "comporte une ou des anomalies" },
          ])
        )
      ),
      HOUSE_1930,
      THE_DAY
    );
    const reason = (code: string) => s.manquants.find((l) => l.code === code)!.motifExigence;
    expect(reason("dpe")).toContain("il n'est plus valable : DPE du 23/04/2019 (ancienne méthode) : caduc");
    expect(reason("dpe")).toContain("ont expiré. Il faut en faire établir un nouveau");
    expect(reason("erp")).toContain(
      "il n'est plus valable : ERP périmé depuis le 28/06/2025 (6 mois). Il faut en faire établir un nouveau"
    );
    expect((reason("erp").match(/errial\.georisques\.gouv\.fr/g) ?? []).length).toBe(1);
    expect(reason("elec")).toContain(
      "il n'est plus valable : État périmé depuis le 23/05/2024 (6 ans en location). Il faut en faire établir un nouveau"
    );
  });
});

describe("⚠⚠ a report recognised by the split but never returned by the reading has a card (decision 21, 6587)", () => {
  /** The nested ENSA of page 41, in the shape the 6587 index carries it. */
  const ENSA_41: ReportSegmentForCompleteness = {
    type: "ensa",
    debut: 41,
    fin: 41,
    nombrePages: 1,
    pageTitre: 41,
    nomFichier: "6587-ensa.pdf",
    imbrique: true,
    faits: {
      numerotation: null,
      ordreCasse: false,
      numerosDansLeDesordre: null,
      rubriques: { profil: "ensa", vues: ["formulaire du plan d'exposition au bruit"], absentes: [] },
      pagesAnnoncees: null,
      gabaritVide: null,
      datesImprimees: null,
      identifiant: null,
      pageTitre: 41,
      imbrique: true,
      serieHeritee: false,
      tronque: false,
      nombrePages: 1,
      pagesAvecTexte: 1,
      caracteresParPage: 2650,
      scanne: false,
      numeroAdeme: null,
      titreSansLogement: false,
      numeroIsole: null,
      plusGrandTotalLu: null,
    },
  };
  const withEnsa = (split: DocumentReportSplit = SPLIT_6587) =>
    ({
      ...THE_6587(),
      empreinte: "6587f00d6587f00d6587f00d6587f00d",
      morceaux: [...OTHER_CHUNKS, COMPLETE_DPE, ENSA_41],
      decoupe: split,
    }) satisfies DocumentEntry;
  // The municipality is forced into the noise exposure plan table: the ENSA is then required.
  const NEAR_AN_AIRFIELD: DiagnosticPropertyContext = { ...PROPERTY, ville: "BLAGNAC" };

  it('⚠⚠ the 6587 reading does not return the ENSA, the index carries it: the row is present, as monitoring, never "missing"', () => {
    const s = summarizeDiagnostics(registry(withEnsa()), PROPERTY, THE_DAY);
    const ensa = s.lignes.find((l) => l.code === "ensa")!;
    expect(ensa.present).toBe(true);
    expect(ensa.documentId).toBe("app_folder.6587.dpe_file");
    expect(ensa.nomFichier).toBe(FILE);
    expect(ensa.morceau).toEqual({ type: "ensa", nomFichier: "6587-ensa.pdf" });
    expect(ensa.pageDebut).toBe(41);
    expect(ensa.pageFin).toBe(41);
    expect(ensa.completude).toBe("complet_par_rubriques");
    expect(ensa.graviteCompletude).toBe("aucune");
    expect(ensa.pieceCompletude).toEqual({ documentId: "app_folder.6587.dpe_file", nomFichier: FILE });
    expect(ensa.origineCompletude?.lignePages).toBe(
      `page 41 de ${FILE} (numérotation partagée avec l'état des risques, rubriques attendues présentes : le formulaire du plan d'exposition au bruit)`
    );
    // Nothing was read: no finding, no date, no validity.
    expect(ensa.constat).toBeNull();
    expect(ensa.dateRealisation).toBeNull();
    expect(ensa.validite).toBeNull();
    expect(ensa.motifValidite).toBeNull();
    // ⚠ The subject agrees: "Rapport « Nuisances sonores aériennes (ENSA) » présent", never "Nuisances ... présent" (minor of the eighth round).
    expect(ensa.problemes).toEqual([
      {
        gravite: "surveillance",
        sujet: "completude",
        texte: `Rapport « Nuisances sonores aériennes (ENSA) » présent dans le fichier (page 41 de ${FILE}), pas encore lu par la lecture : relisez la pièce ou ouvrez le rapport.`,
      },
    ]);
    expect(s.pointsDAttention.filter((p) => p.code === "ensa").map((p) => p.texte)).toEqual([ensa.problemes[0].texte]);
    expect(s.pointsDAttention.some((p) => p.code === "ensa" && /absent/.test(p.texte))).toBe(false);
    expect(s.manquants.some((l) => l.code === "ensa")).toBe(false);
    // The five read reports do not change.
    for (const code of ["dpe", "amiante", "elec", "surface", "erp"] as const) {
      expect(s.lignes.find((l) => l.code === code)?.completude, code).toBe("complet");
    }
  });

  it("⚠⚠ required (municipality with a noise exposure plan), it is NOT requested from the owner as missing, and the email does not name it", () => {
    const s = summarizeDiagnostics(registry(withEnsa()), NEAR_AN_AIRFIELD, THE_DAY);
    const ensa = s.lignes.find((l) => l.code === "ensa")!;
    expect(ensa.exige).toBe(true);
    expect(ensa.present).toBe(true);
    expect(s.manquants.some((l) => l.code === "ensa")).toBe(false);
    expect(s.pointsDAttention.some((p) => p.code === "ensa" && /exigé pour cette location et absent/.test(p.texte))).toBe(false);
    expect(s.presents).toBe(s.exiges);
    const m = buildMissingDocumentsRequest(
      { cases: [] },
      s.manquants.map((l) => ({ libelle: l.libelle, motif: l.motifExigence, lignes: l.lignesBailleur })),
      { attendues: 10, traitees: 8 }
    );
    expect(m.texte).not.toContain("Nuisances sonores");
    // Without the index (the reading alone, as before 14/09): absent and requested, as before.
    const without = summarizeDiagnostics(registry({ ...THE_6587(), morceaux: null, decoupe: null }), NEAR_AN_AIRFIELD, THE_DAY);
    expect(without.lignes.find((l) => l.code === "ensa")?.present).toBe(false);
    expect(without.manquants.some((l) => l.code === "ensa")).toBe(true);
  });

  it("an outdated index (version 3) makes no card: the row stays missing until the re-split", () => {
    const s = summarizeDiagnostics(registry(withEnsa({ ...SPLIT_6587, version: 3 })), PROPERTY, THE_DAY);
    expect(s.lignes.find((l) => l.code === "ensa")?.present).toBe(false);
    const failure = summarizeDiagnostics(registry(withEnsa({ ...SPLIT_6587, raison: "echec" })), PROPERTY, THE_DAY);
    expect(failure.lignes.find((l) => l.code === "ensa")?.present).toBe(false);
  });

  /**
   * ⚠⚠ NINTH ROUND (15/09/2026, second facet of the false silence): a report
   * recognised by the split without numbering, section or date ("not
   * checked" verdict) proves nothing; making it present credited it in
   * "present / required" and silenced its request. The row stays absent,
   * with a single monitoring point saying where the split recognised it.
   */
  it("⚠⚠ a split report of which nothing could be checked does not become present: the row stays missing, with a single monitoring point; the property manager's validation holds for this document", () => {
    const ensaTruncated: ReportSegmentForCompleteness = {
      ...ENSA_41,
      faits: {
        ...ENSA_41.faits!,
        rubriques: { profil: "ensa", vues: [], absentes: ["formulaire du plan d'exposition au bruit"] },
      },
    };
    const document: DocumentEntry = { ...withEnsa(), morceaux: [...OTHER_CHUNKS, COMPLETE_DPE, ensaTruncated] };
    const s = summarizeDiagnostics(registry(document), PROPERTY, THE_DAY);
    const ensa = s.lignes.find((l) => l.code === "ensa")!;
    expect(ensa.present).toBe(false);
    expect(ensa.completude).toBeNull();
    expect(ensa.documentId).toBeNull();
    expect(ensa.morceau).toBeNull();
    expect(ensa.problemes).toEqual([
      {
        gravite: "surveillance",
        sujet: "completude",
        texte: `Un rapport « Nuisances sonores aériennes (ENSA) » a été reconnu par le découpage (page 41 de ${FILE}), mais rien n'a pu y être vérifié : relisez la pièce ou ouvrez le rapport.`,
      },
    ]);
    expect(s.pointsDAttention.filter((p) => p.code === "ensa").map((p) => p.texte)).toEqual([ensa.problemes[0].texte]);
    expect(s.manquants.some((l) => l.code === "ensa")).toBe(false);
    // Required (municipality with a noise exposure plan): requested as missing, as before the work, and the count does not credit it.
    const required = summarizeDiagnostics(registry(document), NEAR_AN_AIRFIELD, THE_DAY);
    expect(required.lignes.find((l) => l.code === "ensa")!.present).toBe(false);
    expect(required.manquants.some((l) => l.code === "ensa")).toBe(true);
    expect(required.presents).toBe(required.exiges - 1);
    expect(required.pointsDAttention.some((p) => p.code === "ensa" && /exigé pour cette location et absent/.test(p.texte))).toBe(
      true
    );
    expect(
      required.pointsDAttention.filter((p) => p.code === "ensa" && p.gravite === "surveillance").map((p) => p.texte)
    ).toEqual([ensa.problemes[0].texte]);
    // The property manager's validation holds for this document: the row is then present, checked.
    const validated = summarizeDiagnostics(registry(document), PROPERTY, THE_DAY, {
      "diagCompletude#ensa#app_folder.6587.dpe_file": { valeur: "verifie", quand: "2026-09-15T08:00:00.000Z" },
    });
    expect(validated.lignes.find((l) => l.code === "ensa")?.present).toBe(true);
    expect(validated.lignes.find((l) => l.code === "ensa")?.completude).toBe("verifie_par_la_gestionnaire");
  });

  /**
   * ⚠⚠ NINTH ROUND (15/09/2026, false silence): a report recognised by the
   * split and never read by the reading became PRESENT without its validity
   * being judged, whereas its facts carry the printed dates. A required risk
   * statement, issued in 2020, was no longer requested nor flagged expired;
   * before the work it was requested (as missing). The same validity judge
   * as for a read card, on the printed issue date.
   */
  describe("⚠⚠ the validity of a split report never read is judged on its printed date", () => {
    const withoutErpRead = {
      ...READING_6587,
      diagnosticsPresents: READING_6587.diagnosticsPresents.filter((d) => d.type !== "erp"),
      erp: null,
    };
    const ERP_6587 = OTHER_CHUNKS.find((m) => m.type === "erp")!;
    const erpSplit = (dateList: ReportSegmentFacts["datesImprimees"]) =>
      ({ ...ERP_6587, faits: facts({ ...ERP_6587.faits!, datesImprimees: dateList }) }) satisfies ReportSegmentForCompleteness;
    const documentWith = (erp: ReportSegmentForCompleteness) =>
      ({
        ...THE_6587(),
        empreinte: "6587f00d6587f00d6587f00d6587f00d",
        diagnostics: withoutErpRead,
        morceaux: [...OTHER_CHUNKS.filter((m) => m.type !== "erp"), COMPLETE_DPE, erp],
      }) satisfies DocumentEntry;

    it("⚠⚠ a risk statement issued on 23/10/2020, recognised by the split and never read: present, expired, requested as received but no longer valid", () => {
      const s = summarizeDiagnostics(
        registry(documentWith(erpSplit({ etabliLe: "2020-10-23", valableJusquAu: "2021-04-23", page: 37 }))),
        PROPERTY,
        THE_DAY
      );
      const erp = s.lignes.find((l) => l.code === "erp")!;
      expect(erp.exige).toBe(true);
      expect(erp.present).toBe(true);
      expect(erp.completude).toBe("complet");
      expect(erp.validite).toBe("perime");
      expect(erp.finValidite).toBe("2021-04-23");
      expect(erp.origineFinValidite).toBe("imprimee");
      expect(erp.dateImprimeeCherchee).toBe(true);
      expect(erp.motifValidite).toBe(
        "ERP périmé depuis le 23/04/2021 (6 mois ; date imprimée sur le rapport, page 37) : à refaire (gratuit sur errial.georisques.gouv.fr)."
      );
      expect(erp.motifValiditeBailleur).toBe(
        "ERP périmé depuis le 23/04/2021 (6 mois) : à refaire (gratuit sur errial.georisques.gouv.fr)."
      );
      // Nothing was read: no finding, no completion date; the "not read yet" monitoring stays.
      expect(erp.constat).toBeNull();
      expect(erp.dateRealisation).toBeNull();
      expect(
        erp.problemes.some(
          (p) =>
            p.texte ===
            `État des risques (ERP) présent dans le fichier (pages 37 à 46 de ${FILE}), pas encore lu par la lecture : relisez la pièce ou ouvrez le rapport.`
        )
      ).toBe(true);
      // The expired rail requests it from the owner, saying it was received, without the date's origin (decision 11).
      const requested = s.manquants.find((l) => l.code === "erp")!;
      expect(requested.motifExigence).toContain(
        "Vous nous l'avez bien transmis, mais il n'est plus valable : ERP périmé depuis le 23/04/2021 (6 mois). Il faut en faire établir un nouveau avant la mise en location."
      );
      expect(requested.motifExigence).not.toContain("date imprimée");
      expect(s.manquants.filter((l) => l.code === "erp")).toHaveLength(1);
      // The "expired" attention point, as alert, with the full reason; never "missing".
      expect(
        s.pointsDAttention.some(
          (p) =>
            p.code === "erp" &&
            p.gravite === "alerte" &&
            p.texte.startsWith("État des risques (ERP) périmé : ERP périmé depuis le 23/04/2021")
        )
      ).toBe(true);
      expect(s.pointsDAttention.some((p) => p.code === "erp" && /absent du dossier/.test(p.texte))).toBe(false);
      // The email to the owner requests it.
      const m = buildMissingDocumentsRequest(
        { cases: [] },
        s.manquants
          .filter((l) => !l.dejaReclameParLaSynthese)
          .map((l) => ({ libelle: l.libelle, motif: l.motifExigence, lignes: l.lignesBailleur })),
        { attendues: 10, traitees: 8 }
      );
      expect(m.texte).toContain(
        "Vous nous l'avez bien transmis, mais il n'est plus valable : ERP périmé depuis le 23/04/2021 (6 mois)."
      );
    });

    it("the same, valid until 23/02/2027: present, valid, nothing is requested", () => {
      const s = summarizeDiagnostics(
        registry(documentWith(erpSplit({ etabliLe: "2026-08-23", valableJusquAu: "2027-02-23", page: 37 }))),
        PROPERTY,
        THE_DAY
      );
      const erp = s.lignes.find((l) => l.code === "erp")!;
      expect(erp.present).toBe(true);
      expect(erp.validite).toBe("valide");
      expect(erp.finValidite).toBe("2027-02-23");
      expect(erp.origineFinValidite).toBe("imprimee");
      expect(erp.motifValidite).toBe(
        "ERP valable jusqu'au 23/02/2027 (6 mois ; date imprimée sur le rapport, page 37) ; devra avoir moins de 6 mois à la signature du bail."
      );
      expect(s.manquants.some((l) => l.code === "erp")).toBe(false);
      expect(s.pointsDAttention.some((p) => p.code === "erp" && p.gravite !== "surveillance")).toBe(false);
    });

    it("without a printed issue date: the validity stays unknown, as before, and nothing is requested", () => {
      const s = summarizeDiagnostics(
        registry(documentWith(erpSplit({ etabliLe: null, valableJusquAu: "2027-02-23", page: 37 }))),
        PROPERTY,
        THE_DAY
      );
      const erp = s.lignes.find((l) => l.code === "erp")!;
      expect(erp.present).toBe(true);
      expect(erp.validite).toBeNull();
      expect(erp.motifValidite).toBeNull();
      expect(erp.finValidite).toBeNull();
      expect(erp.dateImprimeeCherchee).toBe(false);
      expect(s.manquants.some((l) => l.code === "erp")).toBe(false);
      const withoutDate = summarizeDiagnostics(registry(documentWith(erpSplit(null))), PROPERTY, THE_DAY);
      expect(withoutDate.lignes.find((l) => l.code === "erp")!.validite).toBeNull();
      expect(withoutDate.manquants.some((l) => l.code === "erp")).toBe(false);
    });

    it("⚠⚠ a March 2021 DPE recognised by the split and never read: void, requested", () => {
      const withoutDpeRead = {
        ...READING_6587,
        diagnosticsPresents: READING_6587.diagnosticsPresents.filter((d) => d.type !== "dpe"),
        dpe: null,
      };
      const dpe2021: ReportSegmentForCompleteness = {
        ...COMPLETE_DPE,
        faits: facts({ datesImprimees: { etabliLe: "2021-03-06", valableJusquAu: "2031-03-05", page: 23 } }),
      };
      const document: DocumentEntry = {
        ...THE_6587(dpe2021),
        empreinte: "6587f00d6587f00d6587f00d6587f00d",
        diagnostics: withoutDpeRead,
      };
      const s = summarizeDiagnostics(registry(document), PROPERTY, THE_DAY);
      const dpe = s.lignes.find((l) => l.code === "dpe")!;
      expect(dpe.present).toBe(true);
      expect(dpe.completude).toBe("complet");
      expect(dpe.validite).toBe("perime");
      expect(dpe.motifValidite).toContain("DPE du 06/03/2021 (ancienne méthode) : caduc");
      expect(dpe.finValidite).toBeNull();
      expect(dpe.dateImprimeeCherchee).toBe(true);
      expect(s.manquants.find((l) => l.code === "dpe")?.motifExigence).toContain(
        "Vous nous l'avez bien transmis, mais il n'est plus valable : DPE du 06/03/2021 (ancienne méthode) : caduc"
      );
      // A DPE issued on 22/08/2026 is valid until the printed date.
      const recent = summarizeDiagnostics(
        registry({ ...document, morceaux: [...OTHER_CHUNKS, COMPLETE_DPE] }),
        PROPERTY,
        THE_DAY
      ).lignes.find((l) => l.code === "dpe")!;
      expect(recent.validite).toBe("valide");
      expect(recent.finValidite).toBe("2036-08-21");
      expect(recent.origineFinValidite).toBe("imprimee");
    });

    it("the 6587 ENSA (no regulatory duration) is unchanged: present, without validity, never requested", () => {
      const s = summarizeDiagnostics(registry(withEnsa()), NEAR_AN_AIRFIELD, THE_DAY);
      const ensa = s.lignes.find((l) => l.code === "ensa")!;
      expect(ensa.present).toBe(true);
      expect(ensa.validite).toBeNull();
      expect(ensa.motifValidite).toBeNull();
      expect(ensa.dateImprimeeCherchee).toBe(false);
      expect(s.manquants.some((l) => l.code === "ensa")).toBe(false);
    });
  });
});

describe("⚠⚠ the card of an expired lead report whose file carries a newer report: the reason stays, the instruction goes (decision 17)", () => {
  const HOUSE_1930: DiagnosticPropertyContext = {
    anneeConstruction: 1930,
    copropriete: false,
    gazFixe: false,
    vefa: false,
    ville: "LILLE",
  };
  const lead = (start: number, end: number, issuedOn: string, fileName: string) =>
    ({
      type: "plomb",
      debut: start,
      fin: end,
      nombrePages: end - start + 1,
      pageTitre: start,
      nomFichier: fileName,
      faits: facts({
        numerotation: numbering(14, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14], start, { forme: "k /N" }),
        rubriques: {
          profil: "plomb",
          vues: ["conclusion", "notice d'information", "unités de diagnostic", "classement (classe 0 à 3)"],
          absentes: [],
        },
        datesImprimees: { etabliLe: issuedOn, valableJusquAu: null, page: start },
        identifiant: null,
        pageTitre: start,
        nombrePages: end - start + 1,
      }),
    }) satisfies ReportSegmentForCompleteness;

  it('the card\'s reason keeps "(présence de plomb : 6 ans)", without "à refaire", and nothing is requested', () => {
    const s = summarizeDiagnostics(
      registry({
        documentId: "app_folder.9002.crep",
        nomFichier: "crep_deux_constats.pdf",
        diagnostics: {
          diagnosticsPresents: [
            { type: "plomb", dateRealisation: "2018-02-20", presence: true, resume: "Plomb positif", localisations: [] },
          ],
          dpe: null,
          erp: null,
          alertes: [],
        },
        morceaux: [lead(1, 14, "2018-02-20", "9002-plomb.pdf"), lead(15, 28, "2025-06-01", "9002-plomb-2.pdf")],
        decoupe: {
          version: VERIFIABLE_REPORT_SPLIT_VERSION,
          raison: "decoupe",
          pagesTotal: 28,
          pagesLues: 28,
          enveloppe: { pages: [], typesCites: [], missionsAnnoncees: [] },
        },
      }),
      HOUSE_1930,
      THE_DAY
    );
    const l = s.lignes.find((x) => x.code === "plomb")!;
    expect(l.validite).toBe("perime");
    expect(l.rapportPlusRecentNonLu).toMatchObject({
      morceau: "9002-plomb-2.pdf",
      page: 15,
      etabliLe: "2025-06-01",
      completude: "complet",
      valide: null,
    });
    expect(l.perimeMaisPlusRecentAuDossier).toBe(true);
    expect(l.motifValidite).toContain(
      "Constat plomb périmé depuis le 20/02/2024 (présence de plomb : 6 ans) ; le fichier crep_deux_constats.pdf porte un Constat plomb (CREP) plus récent (page 15, établi le 01/06/2025)"
    );
    expect(l.motifValidite).not.toContain("à refaire");
    expect(s.manquants.some((x) => x.code === "plomb")).toBe(false);
    const item = s.pointsDAttention.find((p) => p.code === "plomb" && /lu périmé/.test(p.texte));
    expect(item?.gravite).toBe("surveillance");
    expect(item?.texte).toContain("(présence de plomb : 6 ans)");
    expect(item?.texte).not.toContain("à refaire");
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
 * EIGHTH REVIEW ROUND (15/09/2026): scope decision 23.
 * ═══════════════════════════════════════════════════════════════════════════ */

/**
 * ⚠⚠ THE CARD COMES FROM A SINGLE DOCUMENT (decision 23). On the 6312,
 * two different FILES (amiante.pdf and dpe_file.pdf) carry the same asbestos
 * file; the most severe reading is in the second. The card opened the second
 * (finding, "Ouvrir ce rapport seul", "Ouvrir le dossier complet") and said
 * "pages 14 à 23 de amiante_...pdf": the pages line, the document validated
 * by "Le rapport est complet, je l'ai vérifié" and the printed date came
 * from the registry's first document (rule 16: every displayed value
 * carries ITS origin; reviewer probe 1, lens 2).
 */
describe("⚠⚠ two different files carry the same report: the card borrows nothing from the other file (decision 23)", () => {
  const asbestos = (fileName: string) =>
    ({
      type: "amiante",
      debut: 14,
      fin: 23,
      nombrePages: 10,
      pageTitre: 14,
      nomFichier: fileName,
      faits: facts({
        numerotation: numbering(10, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 14, { forme: "k /N" }),
        rubriques: { profil: "amiante", vues: ["conclusion"], absentes: [] },
        datesImprimees: null,
        identifiant: null,
        pageTitre: 14,
        nombrePages: 10,
      }),
    }) satisfies ReportSegmentForCompleteness;
  const split: DocumentReportSplit = {
    version: VERIFIABLE_REPORT_SPLIT_VERSION,
    raison: "decoupe",
    pagesTotal: 48,
    pagesLues: 48,
    enveloppe: { pages: [], typesCites: [], missionsAnnoncees: [] },
  };
  const reassuring = {
    diagnosticsPresents: [
      {
        type: "amiante",
        dateRealisation: "2026-01-28",
        conclusion: "Présence d'amiante non dégradé",
        presence: true,
        resume: "Amiante non dégradé",
      },
    ],
    dpe: null,
    erp: null,
    alertes: [],
  };
  const severe = {
    diagnosticsPresents: [
      {
        type: "amiante",
        dateRealisation: "2026-01-28",
        conclusion: "Amiante dégradé",
        presence: true,
        resume: "Amiante dégradé (flocage)",
      },
    ],
    dpe: null,
    erp: null,
    alertes: ["Amiante dégradé : flocage en sous-sol."],
  };
  const A: DocumentEntry = {
    documentId: "app_folder.6312.amiante",
    nomFichier: "amiante_A.pdf",
    empreinte: "AAAA",
    diagnostics: reassuring,
    morceaux: [asbestos("6312-amiante.pdf")],
    decoupe: split,
  };
  const B: DocumentEntry = {
    documentId: "app_folder.6312.dpe_file",
    nomFichier: "dpe_file_B.pdf",
    empreinte: "BBBB",
    diagnostics: severe,
    morceaux: [asbestos("6312-amiante-B.pdf")],
    decoupe: split,
  };

  it("⚠⚠ the most severe reading is in the second file: finding, buttons, pages line, validated document and verdict come from that file", () => {
    for (const order of [
      [A, B],
      [B, A],
    ]) {
      const s = summarizeDiagnostics(registry(...order), PROPERTY, THE_DAY);
      const asb = s.lignes.find((l) => l.code === "amiante")!;
      expect(asb.constat).toBe("Amiante dégradé (flocage)");
      expect(asb.documentId).toBe("app_folder.6312.dpe_file");
      expect(asb.nomFichier).toBe("dpe_file_B.pdf");
      expect(asb.morceau).toEqual({ type: "amiante", nomFichier: "6312-amiante-B.pdf" });
      expect(asb.completude).toBe("complet");
      expect(asb.pieceCompletude).toEqual({ documentId: "app_folder.6312.dpe_file", nomFichier: "dpe_file_B.pdf" });
      expect(asb.origineCompletude?.nomFichier).toBe("dpe_file_B.pdf");
      expect(asb.origineCompletude?.lignePages).toBe("pages 14 à 23 de dpe_file_B.pdf (numérotées k /N, 1 à 10)");
      // A single file on the card.
      expect(asb.nomFichier).toBe(asb.origineCompletude?.nomFichier);
      expect(asb.nomFichier).toBe(asb.pieceCompletude?.nomFichier);
      // The other document, complete too, is stated; nothing is requested.
      expect(asb.autresPieces).toEqual([
        expect.objectContaining({ documentId: "app_folder.6312.amiante", completude: "complet" }),
      ]);
      expect(s.manquants.some((l) => l.code === "amiante")).toBe(false);
    }
  });

  it('the validation "The report is complete, I checked it" targets the card\'s document, and an entry on the other document does not count', () => {
    const validated = summarizeDiagnostics(registry(A, B), PROPERTY, THE_DAY, {
      "diagCompletude#amiante#app_folder.6312.dpe_file": { valeur: "verifie", quand: "2026-09-15T08:00:00.000Z" },
    });
    expect(validated.lignes.find((l) => l.code === "amiante")?.completude).toBe("verifie_par_la_gestionnaire");
    expect(validated.lignes.find((l) => l.code === "amiante")?.pieceCompletude?.documentId).toBe("app_folder.6312.dpe_file");
    // Entry on the other document: the rank (validated) comes before the preference, and the card says so.
    const other = summarizeDiagnostics(registry(A, B), PROPERTY, THE_DAY, {
      "diagCompletude#amiante#app_folder.6312.amiante": { valeur: "verifie", quand: "2026-09-15T08:00:00.000Z" },
    });
    const asb = other.lignes.find((l) => l.code === "amiante")!;
    expect(asb.completude).toBe("verifie_par_la_gestionnaire");
    expect(asb.pieceCompletude?.documentId).toBe("app_folder.6312.amiante");
    expect(asb.documentId).toBe("app_folder.6312.dpe_file");
  });

  it("⚠ the printed date and the validity come from the card's document (the most severe reading), never from the registry's first", () => {
    const electricalIn = (fileName: string, validUntil: string) =>
      ({
        type: "elec",
        debut: 16,
        fin: 22,
        nombrePages: 7,
        pageTitre: 16,
        nomFichier: fileName,
        faits: facts({
          numerotation: numbering(7, [1, 2, 3, 4, 5, 6, 7], 16, { forme: "k /N" }),
          rubriques: { profil: "elec", vues: [], absentes: [] },
          datesImprimees: { etabliLe: "2026-08-22", valableJusquAu: validUntil, page: 16 },
          identifiant: null,
          pageTitre: 16,
          nombrePages: 7,
        }),
      }) satisfies ReportSegmentForCompleteness;
    const reading = (conclusion: string) => ({
      diagnosticsPresents: [
        { type: "elec", dateRealisation: "2026-08-22", resume: conclusion, conclusion, validiteAffichee: null },
      ],
      dpe: null,
      erp: null,
      alertes: [],
    });
    // The registry's first document reads an installation without anomaly; the second, more severe, flags some.
    const first: DocumentEntry = {
      documentId: "a",
      nomFichier: "premier.pdf",
      empreinte: "aaaa",
      diagnostics: reading("L'installation ne comporte aucune anomalie"),
      morceaux: [electricalIn("a-elec.pdf", "2032-08-21")],
      decoupe: SPLIT_6587,
    };
    const second: DocumentEntry = {
      documentId: "b",
      nomFichier: "second.pdf",
      empreinte: "bbbb",
      diagnostics: reading("L'installation intérieure d'électricité comporte une ou des anomalies"),
      morceaux: [electricalIn("b-elec.pdf", "2031-04-22")],
      decoupe: SPLIT_6587,
    };
    const electrical = summarizeDiagnostics(registry(first, second), PROPERTY, THE_DAY).lignes.find((l) => l.code === "elec")!;
    expect(electrical.documentId).toBe("b");
    expect(electrical.constat).toContain("comporte une ou des anomalies");
    expect(electrical.finValidite).toBe("2031-04-22");
    expect(electrical.origineFinValidite).toBe("imprimee");
    expect(electrical.motifValidite).toContain(
      "État valable jusqu'au 22/04/2031 (6 ans en location ; date imprimée sur le rapport, page 16"
    );
    expect(electrical.origineCompletude?.nomFichier).toBe("second.pdf");
    expect(electrical.pieceCompletude?.documentId).toBe("b");
  });

  it("at equal severity, the reading of the document the verdict comes from makes the card: a summary under one box, the full file under the other", () => {
    const summaryDoc: DocumentEntry = {
      documentId: "app_folder.6587.synthese",
      nomFichier: "synthese.pdf",
      empreinte: "ssss",
      decoupe: { ...SPLIT_6587, raison: "synthese-seule", pagesTotal: 5, pagesLues: 5 },
    };
    const complete: DocumentEntry = { ...THE_6587(), empreinte: "cccc" };
    // The summary first in the registry: both readings have the same severity, the full file's makes the card.
    const s = summarizeDiagnostics(registry(summaryDoc, complete), PROPERTY, THE_DAY);
    const dpe = s.lignes.find((l) => l.code === "dpe")!;
    expect(dpe.completude).toBe("complet");
    expect(dpe.documentId).toBe("app_folder.6587.dpe_file");
    expect(dpe.pieceCompletude?.documentId).toBe("app_folder.6587.dpe_file");
    expect(dpe.morceau).toEqual({ type: "dpe", nomFichier: "6587-dpe.pdf" });
    expect(dpe.origineCompletude?.nomFichier).toBe(FILE);
    expect(dpe.finValidite).toBe("2036-08-21");
    expect(dpe.origineFinValidite).toBe("imprimee");
    expect(s.manquants.some((l) => l.code === "dpe")).toBe(false);
  });

  /**
   * ⚠ THE ONLY CARD THAT STAYS ON TWO DOCUMENTS: the most severe reading is
   * in an INCOMPLETE document and another document carries the complete
   * report. The most severe reading is authoritative (report, never
   * decide), the verdict is the complete document's (section 5.2: nothing is
   * requested), and the monitoring names the document carrying the complete
   * report.
   */
  it("a more severe reading in an incomplete document keeps the card; the verdict comes from the complete document, which is named", () => {
    const electricalFacts = (p: Partial<ReportSegmentFacts>) =>
      facts({
        rubriques: { profil: "elec", vues: [], absentes: [] },
        datesImprimees: null,
        identifiant: null,
        pageTitre: 16,
        ...p,
      });
    const whole: ReportSegmentForCompleteness = {
      type: "elec",
      debut: 16,
      fin: 22,
      nombrePages: 7,
      pageTitre: 16,
      nomFichier: "entier-elec.pdf",
      faits: electricalFacts({ numerotation: numbering(7, [1, 2, 3, 4, 5, 6, 7], 16, { forme: "k /N" }), nombrePages: 7 }),
    };
    const truncated: ReportSegmentForCompleteness = {
      type: "elec",
      debut: 16,
      fin: 19,
      nombrePages: 4,
      pageTitre: 16,
      nomFichier: "tronque-elec.pdf",
      faits: electricalFacts({
        numerotation: numbering(7, [1, 2, 3, 4], 16, { forme: "k /N", manque: 3, ou: ["après la page 4 sur 7"] }),
        rubriques: { profil: "elec", vues: [], absentes: ["phrase de conclusion (comporte ou ne comporte aucune anomalie)"] },
        nombrePages: 4,
      }),
    };
    const reading = (conclusion: string) => ({
      diagnosticsPresents: [
        { type: "elec", dateRealisation: "2026-08-22", resume: conclusion, conclusion, validiteAffichee: null },
      ],
      dpe: null,
      erp: null,
      alertes: [],
    });
    const wholeOne: DocumentEntry = {
      documentId: "app_folder.6587.amiante",
      nomFichier: "entier.pdf",
      empreinte: "eeee",
      diagnostics: reading("L'installation ne comporte aucune anomalie"),
      morceaux: [whole],
      decoupe: SPLIT_6587,
    };
    const incompleteOne: DocumentEntry = {
      documentId: "app_folder.6587.dpe_file",
      nomFichier: "tronque.pdf",
      empreinte: "tttt",
      diagnostics: reading("L'installation intérieure d'électricité comporte une ou des anomalies"),
      morceaux: [truncated],
      decoupe: SPLIT_6587,
    };
    const s = summarizeDiagnostics(registry(wholeOne, incompleteOne), PROPERTY, THE_DAY);
    const electrical = s.lignes.find((l) => l.code === "elec")!;
    // The card: the most severe reading (report, never decide), with its document and chunk.
    expect(electrical.documentId).toBe("app_folder.6587.dpe_file");
    expect(electrical.nomFichier).toBe("tronque.pdf");
    expect(electrical.morceau).toEqual({ type: "elec", nomFichier: "tronque-elec.pdf" });
    expect(electrical.constat).toContain("comporte une ou des anomalies");
    // The verdict: the complete document's (section 5.2), named by the monitoring; nothing is requested.
    expect(electrical.completude).toBe("complet");
    expect(electrical.pieceCompletude).toEqual({ documentId: "app_folder.6587.amiante", nomFichier: "entier.pdf" });
    expect(electrical.origineCompletude?.nomFichier).toBe("entier.pdf");
    expect(
      electrical.problemes.some(
        (p) =>
          p.texte.includes("Une autre pièce du dossier porte ce rapport incomplet") &&
          p.texte.includes("Le rapport complet est dans entier.pdf : rien n'est réclamé.")
      )
    ).toBe(true);
    expect(s.manquants.some((l) => l.code === "elec")).toBe(false);
  });
});

describe('⚠ a document whose reading returned nothing stays "with nothing" with its fingerprint and split (minor of the eighth round)', () => {
  it("the fingerprint, the split and the chunks are not content drawn from the document", () => {
    // The 6312 Géorisques, returned as "{ typeReel: 'autre' }" by the reading, as the page has stored it since 14/09/2026.
    let r: DocumentReadingRegistry = {};
    r = registerDocumentReading(r, {
      documentId: "app_folder.6312.etat_risques",
      libelleGed: "État des risques",
      nomFichier: "georisques.pdf",
      nature: "autre",
      champs: {
        typeReel: "autre",
        empreinte: "gggg",
        decoupe: { version: VERIFIABLE_REPORT_SPLIT_VERSION, raison: "aucun-marqueur" },
        morceauxDecoupes: [],
      },
      luLe: "2026-09-14T09:00:00.000Z",
    });
    expect(summarizeDiagnostics(r, PROPERTY, THE_DAY).piecesSansRien.map((p) => p.documentId)).toEqual([
      "app_folder.6312.etat_risques",
    ]);
  });
});
