import { describe, expect, it } from "vitest";
import {
  aggregateReportCompleteness,
  reportCompletenessValidationKey,
  assessReportCompleteness,
  mustRequestReportFromOwner,
  REGULATORY_SECTION_LABELS,
  pickSegmentMatchingReading,
  pickRetainedReportSegment,
  formatPageNumberRanges,
  REGULATORY_SECTION_PATTERNS,
  reportCompletenessValidationFromInputs,
  VERIFIABLE_REPORT_SPLIT_VERSION,
  type ReportCompleteness,
  type DocumentReportSplit,
  type ReportCompletenessInput,
  type ReportCompletenessStatus,
  type ReportSegmentFacts,
  type ReportSegmentForCompleteness,
} from "../../src/diagnostics/diagnostic-report-completeness";
import type { ReportPageNumbering, MissingPageZone } from "../../src/documents/printed-page-numbering";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ THE COMPLETENESS JUDGE, CASE BY CASE (design of 14/09/2026, 5.1).
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * The agency's order of 14/09/2026, in front of the DPE of 6587 reduced to its
 * summary: « tu dois absolument vérifier la complétude de tous les diags et
 * créer une alerte en cas de diag incomplet. » This bench freezes the decision
 * table, the texts meant for the manager and the owner, the aggregation across
 * documents and the choice of the report to open. Pure functions: nothing is
 * read, nothing is paid.
 */

const FILE_NAME = "dpe_file_HugoBRUNET_c7d31.pdf";
/** The em dash (U+2014), forbidden everywhere: named by its code so as not to write it. */
const LONG_DASH = String.fromCharCode(0x2014);

/**
 * Zones in code, derived from the fixture's sentences: the real index ALWAYS
 * carries `zones` (the shared reader writes them, bounds included, and derives
 * `ou` from them), the judge never re-reads sentences; the fixture rebuilds
 * them from the sentence to stay short (« entre les pages 3 et 9 sur 11 »
 * gives de 3, a 9, total 11).
 */
function zonesOf(where: string[], missing: number) {
  return where.map((o, i) => {
    const numbers = (o.match(/\d+/g) ?? []).map(Number);
    const total = numbers[numbers.length - 1] ?? 0;
    if (o.startsWith("avant"))
      return { position: "avant", manque: i === 0 ? missing : 0, de: null, a: numbers[0] ?? null, total };
    if (o.startsWith("après"))
      return { position: "apres", manque: i === 0 ? missing : 0, de: numbers[0] ?? null, a: null, total };
    return { position: "entre", manque: i === 0 ? missing : 0, de: numbers[0] ?? null, a: numbers[1] ?? null, total };
  }) satisfies MissingPageZone[];
}

function numbering(p: Omit<Partial<ReportPageNumbering>, "vus" | "total"> & { vus: number[]; total: number; page1?: number }) {
  const page1 = p.page1 ?? 23;
  return {
    total: p.total,
    vus: p.vus.map((number, i) => ({ numero: number, page: page1 + i })),
    forme: p.forme ?? "Page k/N",
    manque: p.manque ?? 0,
    ou: p.ou ?? [],
    illisibles: p.illisibles ?? [],
    modeOCR: p.modeOCR ?? false,
    imagesCreditees: p.imagesCreditees ?? 0,
    ordreCasse: false,
    serieAvantLeDebut: p.serieAvantLeDebut ?? false,
    serieApresLaFin: p.serieApresLaFin ?? false,
    zones: p.zones ?? zonesOf(p.ou ?? [], p.manque ?? 0),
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
    numerotation: numbering({ total: 11, vus: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] }),
    ordreCasse: false,
    rubriques: { profil: "dpe2021", vues: DPE_SECTIONS, absentes: [] },
    pagesAnnoncees: null,
    gabaritVide: null,
    datesImprimees: { etabliLe: "2026-08-22", valableJusquAu: "2036-08-21", page: 23 },
    identifiant: null,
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

function segment(p: Partial<ReportSegmentForCompleteness> = {}) {
  return {
    type: "dpe",
    debut: 23,
    fin: 33,
    nombrePages: 11,
    pageTitre: 23,
    nomFichier: "6587-dpe.pdf",
    faits: facts(),
    ...p,
  } satisfies ReportSegmentForCompleteness;
}

const SPLIT: DocumentReportSplit = {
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

function judge(p: Partial<ReportCompletenessInput> = {}) {
  return assessReportCompleteness({
    code: "dpe",
    libelle: "DPE",
    nomFichier: FILE_NAME,
    morceau: segment(),
    decoupe: SPLIT,
    validation: null,
    ...p,
  }) satisfies ReportCompleteness;
}

/** The DPE of 6587 truncated to its first five pages (case S4 of the design). */
const DPE_1_TO_5 = segment({
  fin: 27,
  nombrePages: 5,
  faits: facts({
    numerotation: numbering({ total: 11, vus: [1, 2, 3, 4, 5], manque: 6, ou: ["après la page 5 sur 11"] }),
    rubriques: {
      profil: "dpe2021",
      vues: DPE_SECTIONS.filter((r) => r !== "fiche technique du logement"),
      absentes: ["fiche technique du logement"],
    },
    nombrePages: 5,
  }),
});

describe("⚠⚠ the decision table, in order", () => {
  it("1. the manager's validation comes first, even on an incomplete report", () => {
    const c = judge({
      morceau: DPE_1_TO_5,
      validation: { quand: "2026-09-14T10:00:00.000Z", origine: "vérifié par la gestionnaire, pièce ouverte" },
    });
    expect(c.etat).toBe("verifie_par_la_gestionnaire");
    expect(c.gravite).toBe("aucune");
    expect(c.texte).toBe("Rapport vérifié complet par la gestionnaire le 14/09/2026, pièce ouverte.");
    expect(c.texteBailleur).toBeNull();
    // Without a timestamp, the sentence stays correct.
    expect(judge({ validation: { quand: null, origine: null } }).texte).toBe(
      "Rapport vérifié complet par la gestionnaire, pièce ouverte."
    );
  });

  it("2. a scan: not checked, and the text says what to look at", () => {
    const c = judge({
      nomFichier: "etat_electrique_HDV_4e8a6.pdf",
      morceau: null,
      decoupe: {
        version: VERIFIABLE_REPORT_SPLIT_VERSION,
        raison: "scanne",
        pagesTotal: 9,
        pagesLues: 9,
        enveloppe: { pages: [], typesCites: [], missionsAnnoncees: [] },
      },
    });
    expect(c.etat).toBe("non_verifie");
    expect(c.gravite).toBe("surveillance");
    expect(c.texte).toBe(
      "Complétude non vérifiée : etat_electrique_HDV_4e8a6.pdf est un scan sans texte lisible (9 pages), la numérotation " +
        "et les rubriques n'ont pas pu être contrôlées. Ouvrez la pièce et vérifiez que toutes les pages numérotées sont là " +
        "(par exemple « Page 1 sur 11 » à « Page 11 sur 11 »), puis confirmez ou réclamez le rapport entier."
    );
    expect(c.texteBailleur).toBeNull();
  });

  it("3. the summary page filed alone: requested, with the reports it cites", () => {
    const c = judge({
      morceau: null,
      decoupe: { ...SPLIT, raison: "synthese-seule", pagesTotal: 5, pagesLues: 5 },
    });
    expect(c.etat).toBe("synthese_seule");
    expect(c.gravite).toBe("alerte");
    // ⚠ « Aucune autre pièce du dossier ne porte ce rapport » is not written here: only the line, which sees
    // all documents, can say it (see the aggregation below).
    expect(c.constat).toBe(
      `Le fichier ${FILE_NAME} ne contient que la page de synthèse du dossier de diagnostics (avec sa couverture et ` +
        "l'attestation du diagnostiqueur) : elle cite Dossier amiante (DAPP), DPE, État de l'installation électrique, " +
        "État des risques (ERP) et Surface habitable (loi Boutin), mais aucun de ces rapports n'y est, et la synthèse dit " +
        "elle-même qu'elle ne peut pas être utilisée sans le rapport complet."
    );
    expect(c.geste).toBe("Ouvrez le fichier pour vérifier, puis réclamez le dossier complet au propriétaire.");
    expect(c.texte).toBe(`${c.constat} ${c.geste}`);
    expect(c.texte).not.toContain("Aucune autre pièce");
    expect(c.texteBailleur).toBe(
      "Vous nous avez transmis la page de synthèse de votre dossier de diagnostics, qui cite Dossier amiante (DAPP), DPE, " +
        "État de l'installation électrique, État des risques (ERP) et Surface habitable (loi Boutin). Cette synthèse ne " +
        "remplace pas les rapports : il nous faut chaque rapport complet, tel que remis par le diagnostiqueur."
    );
  });

  it("4. the file truncated at the reading cap: not checked, with both numbers", () => {
    const c = judge({
      code: "plomb",
      libelle: "Constat plomb (CREP)",
      nomFichier: "amiante_OdileHAN_2d9f4.pdf",
      morceau: segment({
        type: "plomb",
        debut: 589,
        fin: 600,
        pageTitre: 589,
        nomFichier: "6141-plomb-9.pdf",
        faits: facts({
          tronque: true,
          numerotation: numbering({
            total: 14,
            vus: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
            manque: 2,
            ou: ["après la page 12 sur 14"],
            page1: 589,
          }),
        }),
      }),
      decoupe: { ...SPLIT, pagesTotal: 804, pagesLues: 600 },
    });
    expect(c.etat).toBe("non_verifie");
    expect(c.texte).toBe(
      "Ce dossier (amiante_OdileHAN_2d9f4.pdf) fait 804 pages ; seules les 600 premières ont été examinées. Le Constat " +
        "plomb (CREP) qui commence page 589 n'a pas pu être vérifié en entier, et ce qui suit la page 600 n'a pas été lu."
    );
  });

  it("5. an unfilled template: empty, requested, the first three field names quoted", () => {
    const c = judge({
      code: "elec",
      libelle: "État de l'installation électrique",
      nomFichier: "dpe_file_Guillou_riouELISE_b3e72.pdf",
      morceau: segment({
        type: "elec",
        debut: 1,
        fin: 6,
        pageTitre: 2,
        nomFichier: "6520-elec.pdf",
        // The 6520: field names, and neither file number nor printed date (the three angles agree).
        faits: facts({
          gabaritVide: ["LI_DOSSIER", "LI_PIED_DE_PAGE_RAPPORTS", "LI_DATE", "LI_REPERAGE_DATE"],
          datesImprimees: null,
          identifiant: null,
        }),
      }),
    });
    expect(c.etat).toBe("vide");
    expect(c.gravite).toBe("alerte");
    expect(c.texte).toBe(
      "Ce document a la forme d'un État de l'installation électrique, mais ses champs ne sont pas remplis : on y lit " +
        "des noms de champs (LI_DOSSIER, LI_PIED_DE_PAGE_RAPPORTS, LI_DATE) à la place du numéro de dossier, de la date et " +
        "du nom du diagnostiqueur (pages 1 à 6 de dpe_file_Guillou_riouELISE_b3e72.pdf). Le résumé du dossier annonce " +
        "pourtant un résultat : ne pas s'y fier. Il ne vaut pas comme rapport. Ouvrez-le, puis réclamez le rapport " +
        "établi et signé au propriétaire."
    );
    expect(c.geste).toBe("Ouvrez-le, puis réclamez le rapport établi et signé au propriétaire.");
    expect(c.texteBailleur).toBe(
      "Vous nous avez transmis un État de l'installation électrique dont les champs ne sont pas remplis (c'est le modèle " +
        "vierge du diagnostiqueur, sans numéro de dossier, sans date ni signature). Pourriez-vous nous envoyer le rapport " +
        "établi et signé ?"
    );
    // The empty template comes before numbering: 6520 does number 1..5/5.
    expect(c.lignesBailleur).toEqual([]);
  });

  /**
   * ⚠⚠ NEVER « EMPTY » ON A SINGLE ANGLE (rule zero): field names on the title
   * page are not enough; no file number and no printed date must have been
   * read either. Otherwise: to check.
   */
  it("5 bis. field names but a printed date or file number: to check, never requested", () => {
    const template = ["LI_DOSSIER", "LI_PIED_DE_PAGE_RAPPORTS", "LI_DATE"];
    const withDate = judge({
      code: "elec",
      libelle: "État de l'installation électrique",
      morceau: segment({
        type: "elec",
        debut: 1,
        fin: 6,
        pageTitre: 2,
        faits: facts({
          gabaritVide: template,
          datesImprimees: { etabliLe: "2026-08-24", valableJusquAu: null, page: 2 },
          identifiant: null,
        }),
      }),
    });
    expect(withDate.etat).toBe("a_verifier");
    expect(withDate.gravite).toBe("surveillance");
    expect(withDate.texte).toBe(
      "Ce document a la forme d'un État de l'installation électrique et sa page de titre imprime des noms de champs " +
        "(LI_DOSSIER, LI_PIED_DE_PAGE_RAPPORTS, LI_DATE), comme un modèle non rempli, mais le rapport porte une date " +
        `(pages 1 à 6 de ${FILE_NAME}). Ouvrez-le pour vérifier s'il est rempli ; rien n'est réclamé au propriétaire tant que ce n'est pas confirmé.`
    );
    expect(withDate.texteBailleur).toBeNull();
    const withNumber = judge({
      code: "elec",
      libelle: "État de l'installation électrique",
      morceau: segment({
        type: "elec",
        faits: facts({ gabaritVide: template, datesImprimees: null, identifiant: "DOSSIER:=12345/26/00001" }),
      }),
    });
    expect(withNumber.etat).toBe("a_verifier");
    expect(withNumber.texte).toContain("mais le rapport porte un numéro de dossier (");
    const both = judge({
      code: "elec",
      libelle: "État de l'installation électrique",
      morceau: segment({ type: "elec", faits: facts({ gabaritVide: template, identifiant: "DOSSIER:=12345/26/00001" }) }),
    });
    expect(both.texte).toContain("mais le rapport porte un numéro de dossier et une date (");
    // Neither date nor number: empty (6520).
    expect(
      judge({
        code: "elec",
        libelle: "État",
        morceau: segment({ type: "elec", faits: facts({ gabaritVide: template, datesImprimees: null, identifiant: null }) }),
      }).etat
    ).toBe("vide");
  });

  it("6. A complete and B complete: complete, no badge, the pages line states the numbering", () => {
    const c = judge();
    expect(c.etat).toBe("complet");
    expect(c.gravite).toBe("aucune");
    expect(c.texte).toBeNull();
    expect(c.texteBailleur).toBeNull();
    expect(c.note).toBeNull();
    expect(c.origine).toEqual({
      nomFichier: FILE_NAME,
      pageDebut: 23,
      pageFin: 33,
      pageTitre: 23,
      numerotation: { total: 11, forme: "Page k/N", premier: 1, dernier: 11, nbVues: 11, illisibles: [] },
      lignePages: `pages 23 à 33 de ${FILE_NAME} (numérotées Page k/N, 1 à 11)`,
    });
  });

  it("6 bis. when cover pages precede the report, the line says where it really starts", () => {
    const c = judge({
      code: "amiante",
      libelle: "Dossier amiante (DAPP)",
      morceau: segment({
        type: "amiante",
        debut: 1,
        fin: 15,
        pageTitre: 6,
        nomFichier: "6587-amiante.pdf",
        faits: facts({
          numerotation: numbering({ total: 10, vus: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], forme: "k /N", page1: 6 }),
          rubriques: { profil: "amiante", vues: ["conclusion"], absentes: [] },
          pageTitre: 6,
        }),
      }),
    });
    expect(c.etat).toBe("complet");
    expect(c.origine.lignePages).toBe(
      `pages 1 à 15 de ${FILE_NAME} (numérotées k /N, 1 à 10) ; le rapport lui-même occupe les pages 6 à 15`
    );
  });

  it("6 ter. unread numbers of present pages are stated in the pages line (6520 ERP, page 1 without a number)", () => {
    const c = judge({
      code: "erp",
      libelle: "État des risques (ERP)",
      morceau: segment({
        type: "erp",
        debut: 20,
        fin: 46,
        pageTitre: 20,
        faits: facts({
          numerotation: numbering({ total: 11, vus: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11], illisibles: [1], page1: 21 }),
          rubriques: { profil: "erp", vues: ["date d'établissement"], absentes: [] },
        }),
      }),
    });
    expect(c.etat).toBe("complet");
    /**
     * ⚠ TRAILING pages that are not part of the report are stated too (review of 14/09/2026, third round):
     * « Page 11/11 » is page 30, pages 31 to 46 are the buyer-tenant information sheets.
     */
    expect(c.origine.lignePages).toBe(
      `pages 20 à 46 de ${FILE_NAME} (numérotées Page k/N, 2 à 11 ; pages présentes dont le numéro n'a pas été lu : 1) ; ` +
        "le rapport lui-même occupe les pages 20 à 30"
    );
  });

  it("6 quinquies. foreign trailing pages are stated (lead 73-95 of the 6141 bundle: 1 /15 to 15 /15 on 73 to 87, then the next building's cover)", () => {
    const c = judge({
      code: "plomb",
      libelle: "Constat plomb (CREP)",
      morceau: segment({
        type: "plomb",
        debut: 73,
        fin: 95,
        pageTitre: 73,
        faits: facts({
          numerotation: numbering({
            total: 15,
            vus: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
            forme: "k /N",
            page1: 73,
          }),
          rubriques: { profil: "plomb", vues: ["conclusion"], absentes: [] },
        }),
      }),
    });
    expect(c.origine.lignePages).toBe(
      `pages 73 à 95 de ${FILE_NAME} (numérotées k /N, 1 à 15) ; le rapport lui-même occupe les pages 73 à 87`
    );
    // An ENSA at the end carries the last numbers of the risk statement OUTSIDE its pages: never « occupe » beyond the end.
    const erp = judge({
      code: "erp",
      libelle: "État des risques (ERP)",
      morceau: segment({
        type: "erp",
        debut: 1,
        fin: 29,
        pageTitre: 1,
        faits: facts({
          numerotation: numbering({ total: 33, vus: Array.from({ length: 33 }, (_, i) => i + 1), forme: "k/N", page1: 1 }),
          rubriques: { profil: "erp", vues: ["date d'établissement"], absentes: [] },
        }),
      }),
    });
    expect(erp.origine.lignePages).toBe(
      `pages 1 à 29 de ${FILE_NAME} (numérotées k/N, 1 à 29 ; la numérotation se poursuit jusqu'à 33 sur les pages qui suivent)`
    );
  });

  it("7. A complete thanks to pages without text, B failing: to check, never requested (case SS)", () => {
    const c = judge({
      morceau: segment({
        faits: facts({
          numerotation: numbering({ total: 11, vus: [1, 2, 3, 4, 5, 6, 11], illisibles: [7, 8, 9, 10], imagesCreditees: 4 }),
          rubriques: { profil: "dpe2021", vues: [], absentes: ["fiche technique du logement"] },
        }),
      }),
    });
    expect(c.etat).toBe("a_verifier");
    expect(c.gravite).toBe("surveillance");
    expect(c.texte).toBe(
      `4 pages de ce rapport sont des images sans texte, et la fiche technique du logement n'a pas été lue (pages 23 à 33 de ${FILE_NAME}). ` +
        "Ouvrez le rapport pour vérifier que ces pages sont bien celles du rapport ; rien n'est réclamé au propriétaire tant que ce n'est pas confirmé."
    );
    expect(c.texteBailleur).toBeNull();
    expect(mustRequestReportFromOwner(c.etat)).toBe(false);
  });

  it("7 bis. a single image and two sections: the grammatical agreement follows", () => {
    const c = judge({
      morceau: segment({
        faits: facts({
          numerotation: numbering({ total: 11, vus: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], illisibles: [11], imagesCreditees: 1 }),
          rubriques: { profil: "dpe2021", vues: [], absentes: ["fiche technique du logement", "recommandations"] },
        }),
      }),
    });
    expect(c.texte).toContain(
      "1 page de ce rapport est une image sans texte, et la fiche technique du logement et les recommandations n'ont pas été lues"
    );
  });

  it("8. A complete, B failing without an image: complete, with a note (not a problem)", () => {
    const c = judge({
      morceau: segment({ faits: facts({ rubriques: { profil: "dpe2021", vues: [], absentes: ["recommandations"] } }) }),
    });
    expect(c.etat).toBe("complet");
    expect(c.gravite).toBe("aucune");
    expect(c.texte).toBeNull();
    expect(c.note).toBe("Rubriques attendues non reconnues dans le texte : les recommandations.");
  });

  it("9. ⚠⚠ A and B agree, C silent: INCOMPLETE, the exact design text, requested from the owner", () => {
    const c = judge({ morceau: DPE_1_TO_5 });
    expect(c.etat).toBe("incomplet");
    expect(c.gravite).toBe("alerte");
    expect(c.texte).toBe(
      "Ce rapport n'est pas complet dans le dossier : il annonce 11 pages (Page 1/11 à Page 11/11), nous en trouvons 5 " +
        "(pages 23 à 27 de dpe_file_HugoBRUNET_c7d31.pdf) ; il manque au moins 6 pages après la page 5 sur 11, et la fiche " +
        "technique du logement n'y figure pas. Ouvrez le dossier complet pour vérifier, puis réclamez le rapport entier au " +
        "propriétaire ou confirmez qu'il est complet."
    );
    expect(c.texteBailleur).toBe(
      "Vous nous avez bien transmis votre DPE, mais le document déposé n'en contient qu'une partie : 5 pages sur les 11 que " +
        "compte le rapport. Il nous faut le rapport complet, tel que votre diagnostiqueur vous l'a remis, toutes pages comprises."
    );
    expect(c.lignesBailleur).toEqual(["Pages reçues : 1 à 5 sur 11", "Il manque au moins 6 pages après la page 5 sur 11"]);
    expect(mustRequestReportFromOwner(c.etat)).toBe(true);
    expect(c.origine.lignePages).toBe(`pages 23 à 27 de ${FILE_NAME} (numérotées Page k/N, 1 à 5)`);
  });

  it("9 bis. two missing zones and two missing sections are listed", () => {
    const c = judge({
      morceau: segment({
        faits: facts({
          numerotation: numbering({
            total: 11,
            vus: [3, 4, 9],
            manque: 6,
            ou: ["avant la page 3 sur 11", "entre les pages 4 et 9 sur 11"],
            forme: "k /N",
          }),
          rubriques: { profil: "dpe2021", vues: [], absentes: ["fiche technique du logement", "recommandations"] },
        }),
      }),
    });
    expect(c.etat).toBe("incomplet");
    expect(c.texte).toContain("il annonce 11 pages (1 /11 à 11 /11), nous en trouvons 3");
    expect(c.texte).toContain(
      "il manque au moins 6 pages avant la page 3 sur 11 et entre les pages 4 et 9 sur 11, et la fiche technique du logement et les recommandations n'y figurent pas."
    );
    // ⚠ Zero wrong figure: the received pages are the numbers READ, as ranges, never « 3 à 9 ».
    expect(c.lignesBailleur[0]).toBe("Pages reçues : 3 à 4, 9 sur 11");
    expect(c.texteBailleur).toContain("3 pages sur les 11 que compte le rapport");
  });

  it("9 ter. a gap in the middle (case S3): « Pages reçues : 1 à 3, 9 à 11 sur 11 », not « 1 à 11 »", () => {
    const c = judge({
      morceau: segment({
        faits: facts({
          numerotation: numbering({ total: 11, vus: [1, 2, 3, 9, 10, 11], manque: 5, ou: ["entre les pages 3 et 9 sur 11"] }),
          rubriques: { profil: "dpe2021", vues: [], absentes: ["fiche technique du logement"] },
        }),
      }),
    });
    expect(c.etat).toBe("incomplet");
    expect(c.lignesBailleur).toEqual([
      "Pages reçues : 1 à 3, 9 à 11 sur 11",
      "Il manque au moins 5 pages entre les pages 3 et 9 sur 11",
    ]);
    // A single page received: « 1 page », not « 1 pages ».
    const alone = judge({
      morceau: segment({
        fin: 23,
        faits: facts({
          numerotation: numbering({ total: 11, vus: [1], manque: 10, ou: ["après la page 1 sur 11"] }),
          rubriques: { profil: "dpe2021", vues: [], absentes: ["recommandations", "fiche technique du logement"] },
        }),
      }),
    });
    expect(alone.etat).toBe("incomplet");
    expect(alone.texteBailleur).toContain("1 page sur les 11 que compte le rapport");
    expect(alone.lignesBailleur[0]).toBe("Pages reçues : 1 sur 11");
  });

  /**
   * ⚠⚠ THE THIRD ANGLE, DISTINCT (rule zero): A and B failing often have the
   * same cause, a title page attached to the neighbouring report by the split.
   * When the neighbouring page carries the rest of the numbering, it is not
   * the report that lacks pages: to check, never requested.
   */
  it("9 quater. A and B failing but the neighbouring page carries the rest of the numbering: to check, the split is at fault", () => {
    const before = judge({
      morceau: segment({
        debut: 24,
        pageTitre: 24,
        faits: facts({
          numerotation: numbering({
            total: 11,
            vus: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
            manque: 1,
            ou: ["avant la page 2 sur 11"],
            page1: 24,
            serieAvantLeDebut: true,
          }),
          rubriques: { profil: "dpe2021", vues: [], absentes: ["page de titre (Etabli le, Valable jusqu'au)"] },
        }),
      }),
    });
    expect(before.etat).toBe("a_verifier");
    expect(before.gravite).toBe("surveillance");
    expect(before.texte).toBe(
      `Il manque au moins 1 page avant la page 2 sur 11 à ce rapport tel qu'il a été délimité (pages 24 à 33 de ${FILE_NAME}), ` +
        "mais la page qui précède porte la suite de sa numérotation : les pages manquantes sont sans doute rattachées au " +
        "rapport voisin, et la page de titre (Etabli le, Valable jusqu'au) n'y figure pas pour la même raison. Ouvrez le " +
        "dossier complet pour vérifier ; rien n'est réclamé au propriétaire tant que ce n'est pas confirmé."
    );
    expect(before.texteBailleur).toBeNull();
    const after = judge({
      morceau: segment({
        fin: 27,
        faits: facts({
          numerotation: numbering({
            total: 11,
            vus: [1, 2, 3, 4, 5],
            manque: 6,
            ou: ["après la page 5 sur 11"],
            serieApresLaFin: true,
          }),
          rubriques: { profil: "dpe2021", vues: [], absentes: ["fiche technique du logement"] },
        }),
      }),
    });
    expect(after.etat).toBe("a_verifier");
    expect(after.texte).toContain("mais la page qui suit porte la suite de sa numérotation");
    // The neighbourhood only counts on the side where pages are missing: a continuation behind does not save a gap in front.
    const otherSide = judge({
      morceau: segment({
        debut: 24,
        faits: facts({
          numerotation: numbering({
            total: 11,
            vus: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
            manque: 1,
            ou: ["avant la page 2 sur 11"],
            page1: 24,
            serieApresLaFin: true,
          }),
          rubriques: { profil: "dpe2021", vues: [], absentes: ["page de titre (Etabli le, Valable jusqu'au)"] },
        }),
      }),
    });
    expect(otherSide.etat).toBe("incomplet");
  });

  it("10. A and B failing but the document itself announces the count found (C complete): to check", () => {
    const c = judge({
      code: "amiante",
      libelle: "Dossier amiante (DAPP)",
      morceau: segment({
        type: "amiante",
        faits: facts({
          numerotation: numbering({
            total: 10,
            vus: [1, 2, 3, 4, 8],
            manque: 3,
            ou: ["entre les pages 4 et 8 sur 10"],
            forme: "k /N",
          }),
          rubriques: { profil: "amiante", vues: [], absentes: ["conclusion"] },
          pagesAnnoncees: 5,
        }),
      }),
    });
    expect(c.etat).toBe("a_verifier");
    // ⚠ The missing section is NAMED (review of 14/09/2026, third round): the facts know it.
    expect(c.texte).toContain(
      "Le rapport annonce lui-même 5 pages et nous en trouvons autant, mais la conclusion n'y figure pas : ouvrez le rapport"
    );
    expect(c.texte).not.toContain("Les rubriques attendues sont toutes là");
    expect(c.texteBailleur).toBeNull();
  });

  it("11. A failing, B complete: to check, gaps only (cases SD, SK)", () => {
    const c = judge({
      code: "erp",
      libelle: "État des risques (ERP)",
      morceau: segment({
        type: "erp",
        debut: 1,
        fin: 18,
        pageTitre: 1,
        faits: facts({
          numerotation: numbering({ total: 11, vus: [2, 3, 4, 5, 6], manque: 4, ou: ["après la page 6 sur 11"], page1: 2 }),
          rubriques: { profil: "erp", vues: ["date d'établissement"], absentes: [] },
        }),
      }),
    });
    expect(c.etat).toBe("a_verifier");
    expect(c.texte).toBe(
      "La numérotation imprimée de ce rapport a des trous : Page 1/11 à Page 11/11 annonce 11 pages, nous en trouvons 5 " +
        `(pages 1 à 18 de ${FILE_NAME}), il manque au moins 4 pages après la page 6 sur 11. Les rubriques attendues sont toutes ` +
        "là : ouvrez le rapport pour vérifier s'il s'agit d'annexes. Rien n'est réclamé au propriétaire tant que ce n'est pas confirmé."
    );
  });

  it("11 bis. only the last page is missing: the « s'arrête à la page » form (case SR, 6963)", () => {
    const c = judge({
      nomFichier: "dpe_file_HDV_8c5d0.pdf",
      morceau: segment({
        debut: 1,
        fin: 12,
        pageTitre: 1,
        faits: facts({
          numerotation: numbering({
            total: 13,
            vus: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
            manque: 1,
            ou: ["après la page 12 sur 13"],
            page1: 1,
          }),
        }),
      }),
    });
    expect(c.etat).toBe("a_verifier");
    expect(c.texte).toBe(
      "La numérotation imprimée s'arrête à la page 12 sur 13 (pages 1 à 12 de dpe_file_HDV_8c5d0.pdf) alors que les " +
        "rubriques attendues sont toutes là : il manque peut-être la dernière page. Ouvrez le rapport pour vérifier ; rien " +
        "n'est réclamé au propriétaire tant que ce n'est pas confirmé."
    );
  });

  it("12. A unavailable, B complete: complete by sections (ENSA, OCR of 6718)", () => {
    const c = judge({
      code: "ensa",
      libelle: "Nuisances sonores aériennes (ENSA)",
      morceau: segment({
        type: "ensa",
        debut: 41,
        fin: 41,
        pageTitre: 41,
        imbrique: true,
        faits: facts({
          numerotation: null,
          imbrique: true,
          rubriques: { profil: "ensa", vues: ["formulaire du plan d'exposition au bruit"], absentes: [] },
          datesImprimees: null,
        }),
      }),
    });
    expect(c.etat).toBe("complet_par_rubriques");
    expect(c.gravite).toBe("aucune");
    expect(c.texte).toBeNull();
    /**
     * ⚠ ZERO WRONG FIGURE (fourth round): the ENSA nested in the risk statement
     * (6587 p.41 = « 5 / 10 » of the ERP) or at its end (6963 p.30-33 =
     * 30/33 to 33/33) has no numbering OF ITS OWN, but its pages ARE
     * numbered: the line says « partagée avec l'état des risques », never
     * « non lisible ».
     */
    expect(c.origine.lignePages).toBe(
      `page 41 de ${FILE_NAME} (numérotation partagée avec l'état des risques, rubriques attendues présentes : le formulaire du plan d'exposition au bruit)`
    );
    const inherited = judge({
      code: "ensa",
      libelle: "Nuisances sonores aériennes (ENSA)",
      nomFichier: "etat_risques_pollutions_HDV_6a1e9.pdf",
      morceau: segment({
        type: "ensa",
        debut: 30,
        fin: 33,
        pageTitre: 30,
        nombrePages: 4,
        serieHeritee: true,
        faits: facts({
          numerotation: null,
          serieHeritee: true,
          nombrePages: 4,
          rubriques: { profil: "ensa", vues: ["formulaire du plan d'exposition au bruit"], absentes: [] },
          datesImprimees: null,
        }),
      }),
    });
    expect(inherited.etat).toBe("complet_par_rubriques");
    expect(inherited.origine.lignePages).toBe(
      "pages 30 à 33 de etat_risques_pollutions_HDV_6a1e9.pdf (numérotation partagée avec l'état des risques, rubriques attendues présentes : le formulaire du plan d'exposition au bruit)"
    );
    // A report of another type inheriting the previous one's numbering: « partagée avec le rapport qui précède ».
    const other = judge({
      code: "surface",
      libelle: "Attestation de surface",
      morceau: segment({
        type: "surface",
        debut: 12,
        fin: 13,
        pageTitre: 12,
        nombrePages: 2,
        serieHeritee: true,
        faits: facts({
          numerotation: null,
          serieHeritee: true,
          nombrePages: 2,
          rubriques: { profil: "surface", vues: ["surface en m²"], absentes: [] },
          datesImprimees: null,
        }),
      }),
    });
    expect(other.origine.lignePages).toContain(
      "(numérotation partagée avec le rapport qui précède, rubriques attendues présentes"
    );
    // Without any numbering, neither inherited nor nested: « non lisible », as before.
    const single = judge({
      code: "surface",
      libelle: "Attestation de surface",
      morceau: segment({
        type: "surface",
        debut: 1,
        fin: 4,
        pageTitre: 1,
        nombrePages: 4,
        faits: facts({
          numerotation: null,
          nombrePages: 4,
          rubriques: { profil: "surface", vues: ["surface en m²"], absentes: [] },
          datesImprimees: null,
        }),
      }),
    });
    expect(single.origine.lignePages).toContain("(numérotation non lisible, rubriques attendues présentes");
  });

  /**
   * ⚠⚠ AN OCR REPORT CUT IN HALF came out « complete by sections »: without a
   * readable series, what it announces itself (« constitué de 10 pages ») is
   * compared with the number of physical pages. To check, never requested on
   * this angle alone.
   */
  it("12 bis. A unavailable, but the report announces more pages than it has: to check (truncated 6718)", () => {
    const c = judge({
      code: "amiante",
      libelle: "Dossier amiante (DAPP)",
      nomFichier: "amiante_SophieBOURGUIGNON_0f3c8.pdf",
      morceau: segment({
        type: "amiante",
        debut: 1,
        fin: 5,
        pageTitre: 1,
        nombrePages: 5,
        faits: facts({
          numerotation: null,
          pagesAnnoncees: 10,
          nombrePages: 5,
          rubriques: { profil: "amiante", vues: ["conclusion"], absentes: [] },
        }),
      }),
    });
    expect(c.etat).toBe("a_verifier");
    expect(c.gravite).toBe("surveillance");
    expect(c.texte).toBe(
      "Ce rapport annonce lui-même 10 pages, nous n'en trouvons que 5 (pages 1 à 5 de amiante_SophieBOURGUIGNON_0f3c8.pdf) et sa " +
        "numérotation n'a pas pu être lue. Ouvrez le rapport pour vérifier ; rien n'est réclamé au propriétaire tant que ce n'est pas confirmé."
    );
    expect(c.texteBailleur).toBeNull();
    // As many pages as announced: complete by sections, as before.
    expect(
      judge({
        code: "amiante",
        libelle: "Amiante",
        morceau: segment({
          type: "amiante",
          debut: 1,
          fin: 10,
          nombrePages: 10,
          faits: facts({
            numerotation: null,
            pagesAnnoncees: 10,
            nombrePages: 10,
            rubriques: { profil: "amiante", vues: [], absentes: [] },
          }),
        }),
      }).etat
    ).toBe("complet_par_rubriques");
    // A nested or inherited ENSA is never judged this way.
    expect(
      judge({
        code: "ensa",
        libelle: "ENSA",
        morceau: segment({
          type: "ensa",
          debut: 41,
          fin: 41,
          imbrique: true,
          faits: facts({
            numerotation: null,
            imbrique: true,
            pagesAnnoncees: 10,
            nombrePages: 1,
            rubriques: { profil: "ensa", vues: [], absentes: [] },
          }),
        }),
      }).etat
    ).toBe("complet_par_rubriques");
  });

  it("13. A unavailable, B failing: not checked, and a broken order is stated", () => {
    const withoutSeries = judge({
      morceau: segment({
        faits: facts({
          numerotation: null,
          rubriques: { profil: "dpe2021", vues: [], absentes: ["fiche technique du logement"] },
        }),
      }),
    });
    expect(withoutSeries.etat).toBe("non_verifie");
    expect(withoutSeries.texte).toBe(
      "Complétude non vérifiée : ce rapport ne numérote pas ses pages de façon lisible et la fiche technique du logement " +
        `n'a pas été lue (pages 23 à 33 de ${FILE_NAME}). Ouvrez la pièce pour vérifier.`
    );
    // An isolated number read on the title page (« 1 /4 » of a 6.B DPE reduced to its title page): we say what was read.
    const isolated = judge({
      morceau: segment({
        fin: 23,
        faits: facts({
          numerotation: null,
          numeroIsole: { numero: 1, total: 4, forme: "k /N" },
          rubriques: { profil: "dpe-ancien", vues: [], absentes: ["recommandations"] },
        }),
      }),
    });
    expect(isolated.etat).toBe("non_verifie");
    expect(isolated.texte).toBe(
      "Complétude non vérifiée : ce rapport n'a qu'une page dont le numéro se lit (« 1 /4 » sur sa page de titre) et les " +
        `recommandations n'ont pas été lues (page 23 de ${FILE_NAME}). Ouvrez la pièce pour vérifier.`
    );
    /**
     * ⚠ A BROKEN ORDER IS ALWAYS STATED (decision of the main session of 14/09/2026, after the second round), sections
     * there or not: to check, with the numbers read, never « numérotation non lisible ».
     */
    const outOfOrder = judge({
      morceau: segment({
        faits: facts({
          numerotation: null,
          ordreCasse: true,
          rubriques: { profil: "dpe2021", vues: [], absentes: ["recommandations"] },
        }),
      }),
    });
    expect(outOfOrder.etat).toBe("a_verifier");
    expect(outOfOrder.gravite).toBe("surveillance");
    expect(outOfOrder.texte).toBe(
      `Les numéros de page imprimés de ce rapport ne sont pas dans l'ordre (pages 23 à 33 de ${FILE_NAME}) : les pages ont ` +
        "peut-être été mélangées. Ouvrez la pièce pour vérifier ; rien n'est réclamé au propriétaire tant que ce n'est pas confirmé."
    );
    expect(outOfOrder.texteBailleur).toBeNull();
    // With all the sections there, the text still shows (before this round, « complete by sections » hid it).
    const outOfOrderSectionsPresent = judge({
      morceau: segment({
        faits: facts({
          numerotation: null,
          ordreCasse: true,
          numerosDansLeDesordre: { total: 13, forme: "Page k / N", numeros: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13] },
        }),
      }),
    });
    expect(outOfOrderSectionsPresent.etat).toBe("a_verifier");
    expect(outOfOrderSectionsPresent.texte).toBe(
      `Les numéros de page imprimés de ce rapport ne sont pas dans l'ordre (pages 23 à 33 de ${FILE_NAME} ; numéros lus : 1 à 13 sur 13) : ` +
        "les pages ont peut-être été mélangées. Ouvrez la pièce pour vérifier ; rien n'est réclamé au propriétaire tant que ce n'est pas confirmé."
    );
    // ⚠ Zero wrong figure: the pages line says the numbers were read, not « numérotation non lisible ».
    expect(outOfOrderSectionsPresent.origine.lignePages).toBe(
      `pages 23 à 33 de ${FILE_NAME} (numérotation lue mais pas dans l'ordre des pages : Page k / N, 1 à 13 sur 13)`
    );
    // Shuffled AND truncated (1-6, 13, 7-8): « il en manque peut-être », never « le reste de sa numérotation n'a pas pu être lu ».
    const truncatedOutOfOrder = judge({
      morceau: segment({
        fin: 31,
        faits: facts({
          numerotation: null,
          ordreCasse: true,
          numerosDansLeDesordre: { total: 13, forme: "Page k / N", numeros: [1, 2, 3, 4, 5, 6, 7, 8, 13] },
          plusGrandTotalLu: { numero: 1, total: 13, forme: "Page k / N", page: 23 },
          nombrePages: 9,
        }),
      }),
    });
    expect(truncatedOutOfOrder.etat).toBe("a_verifier");
    expect(truncatedOutOfOrder.texte).toContain(
      "numéros lus : 1 à 8, 13 sur 13) : les pages ont peut-être été mélangées, et il en manque peut-être."
    );
    expect(truncatedOutOfOrder.texte).not.toContain("n'a pas pu être lu");
  });

  it("13 ter. a single page of text without readable numbering: to check, never « complete by sections » (ERP title page alone)", () => {
    const erpSections = {
      profil: "erp",
      vues: ["date d'établissement", "déclaration de sinistres indemnisés", "bloc vendeur ou bailleur"],
      absentes: [],
    };
    // The title page of a LICIEL risk statement (numbered from « Page 2/11 ») filed alone.
    const alone = judge({
      code: "erp",
      libelle: "État des risques (ERP)",
      morceau: segment({
        type: "erp",
        debut: 20,
        fin: 20,
        pageTitre: 20,
        faits: facts({ numerotation: null, rubriques: erpSections, nombrePages: 1, pagesAvecTexte: 1, pageTitre: 20 }),
      }),
    });
    expect(alone.etat).toBe("a_verifier");
    expect(alone.gravite).toBe("surveillance");
    expect(alone.texte).toBe(
      `Ce rapport tient en une seule page de texte (page 20 de ${FILE_NAME}) et sa numérotation n'a pas pu être lue : un État des risques (ERP) ` +
        "en compte d'ordinaire plusieurs. Ouvrez la pièce pour vérifier ; rien n'est réclamé au propriétaire tant que ce n'est pas confirmé."
    );
    expect(alone.texteBailleur).toBeNull();
    // The same page followed by four image maps (6141 p.277 + p.286-289): a single page of TEXT, same result.
    const withImages = judge({
      code: "erp",
      libelle: "État des risques (ERP)",
      morceau: segment({
        type: "erp",
        debut: 277,
        fin: 281,
        pageTitre: 277,
        faits: facts({ numerotation: null, rubriques: erpSections, nombrePages: 5, pagesAvecTexte: 1, pageTitre: 277 }),
      }),
    });
    expect(withImages.etat).toBe("a_verifier");
    expect(withImages.texte).toContain(`(page 277 de ${FILE_NAME}, les 4 autres étant des images sans texte)`);
    // One extra image: « l'autre étant une image sans texte », never « les 1 autres » (fourth round).
    const oneImage = judge({
      code: "erp",
      libelle: "État des risques (ERP)",
      morceau: segment({
        type: "erp",
        debut: 277,
        fin: 278,
        pageTitre: 277,
        faits: facts({ numerotation: null, rubriques: erpSections, nombrePages: 2, pagesAvecTexte: 1, pageTitre: 277 }),
      }),
    });
    expect(oneImage.texte).toContain(`(page 277 de ${FILE_NAME}, l'autre étant une image sans texte)`);
    // Two pages of text: the rule no longer applies (complete by sections, known limit: X2).
    expect(
      judge({
        code: "erp",
        libelle: "État des risques (ERP)",
        morceau: segment({
          type: "erp",
          debut: 20,
          fin: 32,
          pageTitre: 20,
          faits: facts({ numerotation: null, rubriques: erpSections, nombrePages: 13, pagesAvecTexte: 12, pageTitre: 20 }),
        }),
      }).etat
    ).toBe("complet_par_rubriques");
    // A surface certificate and a noise exposure form fit on one page: never judged this way.
    expect(
      judge({
        code: "surface",
        libelle: "Surface habitable (loi Boutin)",
        morceau: segment({
          type: "surface",
          debut: 34,
          fin: 34,
          pageTitre: 34,
          faits: facts({
            numerotation: null,
            rubriques: { profil: "surface", vues: ["surface en m²"], absentes: [] },
            nombrePages: 1,
            pagesAvecTexte: 1,
          }),
        }),
      }).etat
    ).toBe("complet_par_rubriques");
    expect(
      judge({
        code: "ensa",
        libelle: "Nuisances sonores aériennes (ENSA)",
        morceau: segment({
          type: "ensa",
          debut: 41,
          fin: 41,
          pageTitre: 41,
          imbrique: true,
          faits: facts({
            numerotation: null,
            imbrique: true,
            rubriques: { profil: "ensa", vues: ["formulaire du plan d'exposition au bruit"], absentes: [] },
            nombrePages: 1,
            pagesAvecTexte: 1,
          }),
        }),
      }).etat
    ).toBe("complet_par_rubriques");
    // An index from before this fact (without pagesAvecTexte): the number of physical pages stands in.
    expect(
      judge({
        code: "erp",
        libelle: "État des risques (ERP)",
        morceau: segment({
          type: "erp",
          debut: 20,
          fin: 20,
          pageTitre: 20,
          faits: facts({ numerotation: null, rubriques: erpSections, nombrePages: 1, pagesAvecTexte: undefined }),
        }),
      }).etat
    ).toBe("a_verifier");
  });

  it("14. no segment, no up-to-date split: « pas encore vérifié », never scan nor incomplete", () => {
    const expected = `Complétude pas encore vérifiée : ${FILE_NAME} sera examiné à la prochaine ouverture du dossier, sans dépense.`;
    // A document read before 14/09/2026: neither split nor segment.
    expect(judge({ morceau: null, decoupe: null })).toMatchObject({
      etat: "non_verifie",
      gravite: "surveillance",
      texte: expected,
    });
    expect(judge({ morceau: null, decoupe: undefined }).texte).toBe(expected);
    // An old index (version 2, or without a version): same, even with a segment without facts.
    expect(judge({ morceau: segment({ faits: undefined }), decoupe: { version: 2, raison: "decoupe" } }).texte).toBe(expected);
    expect(judge({ morceau: null, decoupe: { raison: "decoupe" } }).texte).toBe(expected);
    /**
     * ⚠ DECISION 20 (seventh round): an index of a version older than the
     * current one (3: zones without bounds, facts of another shape; 4: cover
     * letter, mission order and consent form still taken for report pages,
     * file 6774 of 15/09/2026) is outdated and says « pas encore vérifié »
     * even when its segment carries complete facts.
     */
    expect(VERIFIABLE_REPORT_SPLIT_VERSION).toBe(5);
    expect(judge({ morceau: segment(), decoupe: { version: 3, raison: "decoupe" } })).toMatchObject({
      etat: "non_verifie",
      texte: expected,
    });
    expect(judge({ morceau: segment(), decoupe: { version: 4, raison: "decoupe" } })).toMatchObject({
      etat: "non_verifie",
      texte: expected,
    });
    expect(judge({ morceau: segment(), decoupe: { version: VERIFIABLE_REPORT_SPLIT_VERSION, raison: "decoupe" } }).etat).toBe(
      "complet"
    );
    expect(judge({ morceau: segment(), decoupe: { version: VERIFIABLE_REPORT_SPLIT_VERSION + 1, raison: "decoupe" } }).etat).toBe(
      "complet"
    );
    // A document filed as a diagnostic: the promise holds.
    expect(judge({ morceau: null, decoupe: null, natureDeLaPiece: "diagnostic" }).texte).toBe(expected);
    // ⚠ A document the reading did NOT file as a diagnostic will never be split: nothing is promised.
    const other = judge({ morceau: null, decoupe: null, natureDeLaPiece: "autre" });
    expect(other.etat).toBe("non_verifie");
    expect(other.texte).toBe(
      `Complétude non vérifiée : ${FILE_NAME} n'est pas rangé comme un dossier de diagnostics (la lecture l'a classé comme un document d'une autre nature), ` +
        "il ne sera donc pas examiné. Ouvrez la pièce pour vérifier ce qu'elle porte."
    );
  });

  /**
   * ⚠ A FAILED SPLIT (disk full, unreadable PDF) is retried at each opening:
   * the manager must know it, with the cause, rather than reading « pas
   * encore » every time.
   */
  it("14 bis. a failed split says so, with its cause: it is not « not yet »", () => {
    const c = judge({
      morceau: null,
      decoupe: { version: VERIFIABLE_REPORT_SPLIT_VERSION, raison: "echec", message: "ENOSPC: no space left on device" },
    });
    expect(c.etat).toBe("non_verifie");
    expect(c.texte).toBe(
      `Complétude non vérifiée : le découpage de ${FILE_NAME} n'a pas abouti (ENOSPC: no space left on device) ; il sera ` +
        "retenté à la prochaine ouverture du dossier, sans dépense. Ouvrez la pièce pour vérifier."
    );
    // On a kept reading whose re-split failed, the page stores the old index (version 0) with the failure message.
    expect(
      judge({ morceau: null, decoupe: { version: 0, raison: null, message: "Le dossier n'a pas pu être découpé." } }).texte
    ).toContain("n'a pas abouti (Le dossier n'a pas pu être découpé.)");
    expect(judge({ morceau: null, decoupe: { version: VERIFIABLE_REPORT_SPLIT_VERSION, raison: "echec" } }).texte).toContain(
      "n'a pas abouti ; il sera retenté"
    );
  });

  /**
   * ⚠⚠ THE REAL MESSAGES OF A FAILED SPLIT GO THROUGH THIS TEXT (review of
   * 14/09/2026, fourth round): the API said « l'index n'a pas pu être écrit »
   * and « aucun morceau n'a pu être écrit », and this bench passed a made-up
   * message (« disque plein »). The messages below are, word for word, those
   * `decouper()` returns (`echecResultatNonEnregistre`, `ECHEC_AUCUN_RAPPORT_ENREGISTRE`,
   * `causeLisible`); the API's bench also passes them through here from a
   * real disk failure.
   */
  it("14 bis 2. the API's real failure messages carry no code word once in the text", () => {
    const actual = [
      "le résultat du découpage n'a pas pu être enregistré sur le serveur : le disque du serveur est plein",
      "le résultat du découpage n'a pas pu être enregistré sur le serveur : le serveur n'a pas le droit d'écrire à cet endroit",
      "le résultat du découpage n'a pas pu être enregistré sur le serveur : le disque du serveur est en lecture seule",
      "le résultat du découpage n'a pas pu être enregistré sur le serveur : un dossier gêne l'enregistrement du résultat sur le serveur",
      "aucun des rapports reconnus n'a pu être enregistré sur le serveur",
      "le fichier n'est pas un PDF lisible",
      "la couche texte du PDF n'a pas pu être lue",
      "Le dossier n'a pas pu être découpé.",
    ];
    for (const message of actual) {
      const c = judge({ morceau: null, decoupe: { version: VERIFIABLE_REPORT_SPLIT_VERSION, raison: "echec", message } });
      expect(c.etat).toBe("non_verifie");
      expect(c.texte).toContain(`n'a pas abouti (${message})`);
      expect(c.texte).not.toMatch(/morceau|segment|cartograph|index/i);
      expect(c.texte).not.toContain(LONG_DASH);
    }
  });

  it("14 ter. up-to-date split but no report of this type recognised: not checked, we say what to open (6455 electrical report citing the DPE, Consuel certificate)", () => {
    const c = judge({
      nomFichier: "etat_electrique_KAN_IMMOBILIER_9b6d2.PDF",
      morceau: null,
      decoupe: { ...SPLIT, raison: "un-seul-diagnostic", pagesTotal: 11 },
    });
    expect(c.etat).toBe("non_verifie");
    expect(c.texte).toBe(
      "Complétude non vérifiée : aucun rapport titré « DPE » n'a été reconnu dans etat_electrique_KAN_IMMOBILIER_9b6d2.PDF " +
        "(11 pages). Ouvrez la pièce pour vérifier de quoi il s'agit (une page qui cite ce rapport, une attestation, un " +
        "document d'une autre forme)."
    );
    expect(c.origine.lignePages).toBeNull();
  });

  it("15. a DPE titled without the word « logement »: the verdict does not change, the card mentions it", () => {
    const c = judge({ morceau: segment({ faits: facts({ titreSansLogement: true }) }) });
    expect(c.etat).toBe("complet");
    expect(c.mentions).toEqual([
      "Ce rapport est titré « Diagnostic de performance énergétique » sans le mot « logement » (page 23 de " +
        `${FILE_NAME}) : ouvrez-le pour vérifier qu'il s'agit bien du DPE du logement loué, et non d'un DPE d'immeuble ou de local professionnel.`,
    ]);
    expect(judge().mentions).toEqual([]);
  });

  it("6 quater. « le rapport lui-même occupe les pages 3 à 15 »: the last page is that of the last number read (6141)", () => {
    const c = judge({
      nomFichier: "dpe_file_OdileHAN_5e2b7.pdf",
      morceau: segment({
        debut: 1,
        fin: 16,
        pageTitre: 3,
        nombrePages: 16,
        faits: facts({
          numerotation: numbering({ total: 13, vus: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], page1: 3 }),
          pageTitre: 3,
        }),
      }),
    });
    expect(c.origine.lignePages).toBe(
      "pages 1 à 16 de dpe_file_OdileHAN_5e2b7.pdf (numérotées Page k/N, 1 à 13) ; le rapport lui-même occupe les pages 3 à 15"
    );
    // When numbers are missing, the bound stays the end of the delimited report.
    const withGaps = judge({
      morceau: segment({
        debut: 1,
        fin: 16,
        pageTitre: 3,
        faits: facts({
          numerotation: numbering({
            total: 13,
            vus: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
            manque: 1,
            ou: ["après la page 12 sur 13"],
            page1: 3,
          }),
          pageTitre: 3,
        }),
      }),
    });
    expect(withGaps.origine.lignePages).toContain("le rapport lui-même occupe les pages 3 à 16");
  });
});

describe("⚠⚠ several documents carry the same report: the line's verdict", () => {
  const complete = {
    documentId: "a",
    nomFichier: "dossier_complet.pdf",
    completude: judge({ nomFichier: "dossier_complet.pdf" }),
  };
  const summary = {
    documentId: "b",
    nomFichier: "synthese.pdf",
    completude: judge({ nomFichier: "synthese.pdf", morceau: null, decoupe: { ...SPLIT, raison: "synthese-seule" } }),
  };
  const incomplete = {
    documentId: "c",
    nomFichier: "dpe_tronque.pdf",
    completude: judge({ nomFichier: "dpe_tronque.pdf", morceau: DPE_1_TO_5 }),
  };
  const toCheck = {
    documentId: "d",
    nomFichier: "dpe_images.pdf",
    completude: judge({
      nomFichier: "dpe_images.pdf",
      morceau: segment({
        faits: facts({
          numerotation: numbering({ total: 11, vus: [1, 2, 3], illisibles: [4, 5, 6, 7, 8, 9, 10, 11], imagesCreditees: 8 }),
          rubriques: { profil: "dpe2021", vues: [], absentes: ["recommandations"] },
        }),
      }),
    }),
  };

  it("a summary under one slot and the complete file under another: the line is complete, the other document is flagged WITHOUT ordering a request", () => {
    const a = aggregateReportCompleteness([summary, complete])!;
    expect(a.completude.etat).toBe("complet");
    expect(a.documentId).toBe("a");
    expect(a.autresPieces).toEqual([
      { documentId: "b", nomFichier: "synthese.pdf", completude: "synthese_seule", motifCompletude: summary.completude.texte },
    ]);
    expect(a.surveillances).toHaveLength(1);
    // ⚠ The finding alone, then what holds for the line: neither « Aucune autre pièce ne porte ce rapport » (false here),
    //   nor « réclamez le dossier complet » (contrary to the line's verdict).
    expect(a.surveillances[0]).toBe(
      `Une autre pièce du dossier porte ce rapport incomplet : ${summary.completude.constat} ` +
        "Le rapport complet est dans dossier_complet.pdf : rien n'est réclamé."
    );
    expect(a.surveillances[0]).not.toContain("Aucune autre pièce");
    expect(a.surveillances[0]).not.toContain("réclamez");
  });

  it("a summary alone with no other document: the line says no other document carries the report, then the action", () => {
    const a = aggregateReportCompleteness([summary])!;
    expect(a.completude.etat).toBe("synthese_seule");
    expect(a.completude.texte).toBe(
      `${summary.completude.constat} Aucune autre pièce du dossier ne porte ce rapport. ` +
        "Ouvrez le fichier pour vérifier, puis réclamez le dossier complet au propriétaire."
    );
    // Two summaries under two slots: that is true as well.
    const other = { ...summary, documentId: "b2", nomFichier: "synthese_bis.pdf" };
    expect(aggregateReportCompleteness([summary, other])!.completude.texte).toContain(
      "Aucune autre pièce du dossier ne porte ce rapport."
    );
    // A summary next to an incomplete report: another document carries (part of) this report, the sentence is not written.
    expect(aggregateReportCompleteness([summary, incomplete])!.completude.texte).not.toContain("Aucune autre pièce");
  });

  it("all documents requested: the line is requested, the least bad first, the other flagged by its finding", () => {
    const a = aggregateReportCompleteness([summary, incomplete])!;
    expect(a.completude.etat).toBe("incomplet");
    expect(a.documentId).toBe("c");
    expect(mustRequestReportFromOwner(a.completude.etat)).toBe(true);
    expect(a.surveillances).toEqual([`Une autre pièce du dossier porte ce rapport incomplet : ${summary.completude.constat}`]);
  });

  it("a document to check next to an incomplete one: nothing is requested, we do not know", () => {
    const a = aggregateReportCompleteness([incomplete, toCheck])!;
    expect(a.completude.etat).toBe("a_verifier");
    expect(a.documentId).toBe("d");
    expect(mustRequestReportFromOwner(a.completude.etat)).toBe(false);
    // And the incomplete one is flagged as a watch note, without ordering a request.
    expect(a.surveillances[0]).toBe(
      `Une autre pièce du dossier porte ce rapport incomplet : ${incomplete.completude.constat} ` +
        "Rien n'est réclamé tant que dpe_images.pdf n'a pas été vérifié."
    );
  });

  /**
   * ⚠ THE SAME FILE UNDER SEVERAL SLOTS IS ONE DOCUMENT (6520: four slots, same
   * file, recognised by its FINGERPRINT): a single verdict, no duplicate watch
   * note.
   */
  it("the same file filed under four slots: a single alert, no watch note, no other document", () => {
    const empty = judge({
      nomFichier: "dpe_file_Guillou_riouELISE_b3e72.pdf",
      code: "elec",
      libelle: "État de l'installation électrique",
      morceau: segment({
        type: "elec",
        faits: facts({ gabaritVide: ["LI_DOSSIER", "LI_DATE", "LI_REPERAGE_DATE"], datesImprimees: null }),
      }),
    });
    const cases = ["diagnostic_surface", "dpe_file", "etat_electrique", "etat_risques_pollutions"].map((c) => ({
      documentId: `app_folder.6520.${c}`,
      nomFichier: "dpe_file_Guillou_riouELISE_b3e72.pdf",
      empreinte: "b3e72b3e72b3e72b",
      completude: empty,
    }));
    const a = aggregateReportCompleteness(cases)!;
    expect(a.completude.etat).toBe("vide");
    expect(a.documentId).toBe("app_folder.6520.diagnostic_surface");
    expect(a.autresPieces).toEqual([]);
    expect(a.surveillances).toEqual([]);
  });

  it("a document validated by the manager beats a complete document", () => {
    const validated = {
      documentId: "e",
      nomFichier: "valide.pdf",
      completude: judge({ nomFichier: "valide.pdf", morceau: DPE_1_TO_5, validation: { quand: null, origine: null } }),
    };
    const a = aggregateReportCompleteness([complete, validated])!;
    expect(a.completude.etat).toBe("verifie_par_la_gestionnaire");
    expect(a.documentId).toBe("e");
    expect(a.surveillances).toEqual([]);
  });

  /**
   * ⚠⚠ ON EQUAL RANK, THE PREFERRED DOCUMENT (the one of the most serious
   * reading, whose card carries the finding) makes the line (decision 23,
   * eighth round): without it, two files both complete gave a card that opened
   * one and said « pages 14 à 23 » of the other (6312).
   */
  it("on equal rank, the preferred document makes the line; rank always comes before preference", () => {
    const otherComplete = {
      documentId: "a2",
      nomFichier: "autre_complet.pdf",
      completude: judge({ nomFichier: "autre_complet.pdf" }),
    };
    // Two complete documents: without a preference the first in the registry, with a preference the preferred one, in both orders.
    expect(aggregateReportCompleteness([complete, otherComplete])!.documentId).toBe("a");
    expect(aggregateReportCompleteness([complete, otherComplete], "a2")!.documentId).toBe("a2");
    expect(aggregateReportCompleteness([otherComplete, complete], "a")!.documentId).toBe("a");
    expect(aggregateReportCompleteness([complete, otherComplete], "a2")!.autresPieces.map((p) => p.documentId)).toEqual(["a"]);
    // Rank first: a preferred incomplete document does not make the line ahead of a complete one.
    expect(aggregateReportCompleteness([complete, incomplete], "c")!.documentId).toBe("a");
    // And a validated document beats the preferred complete one.
    const validated = {
      documentId: "e",
      nomFichier: "valide.pdf",
      completude: judge({ nomFichier: "valide.pdf", morceau: DPE_1_TO_5, validation: { quand: null, origine: null } }),
    };
    expect(aggregateReportCompleteness([complete, validated], "a")!.documentId).toBe("e");
    // The same file under two slots (same fingerprint): on equal rank, the preferred slot is the one kept.
    const twins = ["x", "y"].map((documentId) => ({
      documentId,
      nomFichier: `${documentId}.pdf`,
      empreinte: "memefichier",
      completude: judge({ nomFichier: `${documentId}.pdf` }),
    }));
    expect(aggregateReportCompleteness(twins)!.documentId).toBe("x");
    expect(aggregateReportCompleteness(twins, "y")!.documentId).toBe("y");
    expect(aggregateReportCompleteness(twins, "y")!.autresPieces).toEqual([]);
    // An unknown preference changes nothing.
    expect(aggregateReportCompleteness([complete, otherComplete], "inconnue")!.documentId).toBe("a");
  });

  it("no document, nothing", () => {
    expect(aggregateReportCompleteness([])).toBeNull();
  });
});

describe("⚠⚠ the texts: plain French, the file and the pages, never jargon", () => {
  const ALL: Array<{ nom: string; c: ReportCompleteness }> = [
    { nom: "validé", c: judge({ validation: { quand: "2026-09-14T10:00:00.000Z", origine: null } }) },
    {
      nom: "scan",
      c: judge({ morceau: null, decoupe: { version: VERIFIABLE_REPORT_SPLIT_VERSION, raison: "scanne", pagesTotal: 9 } }),
    },
    { nom: "synthèse seule", c: judge({ morceau: null, decoupe: { ...SPLIT, raison: "synthese-seule" } }) },
    {
      nom: "tronqué",
      c: judge({ morceau: segment({ faits: facts({ tronque: true }) }), decoupe: { ...SPLIT, pagesTotal: 804, pagesLues: 600 } }),
    },
    {
      nom: "vide",
      c: judge({
        morceau: segment({
          faits: facts({ gabaritVide: ["LI_DOSSIER", "LI_DATE", "LI_REPERAGE_DATE"], datesImprimees: null, identifiant: null }),
        }),
      }),
    },
    { nom: "complet", c: judge() },
    {
      nom: "images",
      c: judge({
        morceau: segment({
          faits: facts({
            numerotation: numbering({ total: 11, vus: [1, 2], illisibles: [3, 4, 5, 6, 7, 8, 9, 10, 11], imagesCreditees: 9 }),
            rubriques: { profil: "dpe2021", vues: [], absentes: ["recommandations"] },
          }),
        }),
      }),
    },
    {
      nom: "note",
      c: judge({
        morceau: segment({ faits: facts({ rubriques: { profil: "dpe2021", vues: [], absentes: ["recommandations"] } }) }),
      }),
    },
    { nom: "incomplet", c: judge({ morceau: DPE_1_TO_5 }) },
    {
      nom: "trous",
      c: judge({
        morceau: segment({
          faits: facts({
            numerotation: numbering({ total: 11, vus: [1, 2, 3, 9, 10, 11], manque: 5, ou: ["entre les pages 3 et 9 sur 11"] }),
          }),
        }),
      }),
    },
    {
      nom: "dernière page",
      c: judge({
        morceau: segment({
          faits: facts({
            numerotation: numbering({
              total: 11,
              vus: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
              manque: 1,
              ou: ["après la page 10 sur 11"],
            }),
          }),
        }),
      }),
    },
    { nom: "par rubriques", c: judge({ morceau: segment({ faits: facts({ numerotation: null }) }) }) },
    {
      nom: "sans rien",
      c: judge({
        morceau: segment({
          faits: facts({ numerotation: null, rubriques: { profil: "dpe2021", vues: [], absentes: ["recommandations"] } }),
        }),
      }),
    },
    {
      nom: "désordre",
      c: judge({
        morceau: segment({
          faits: facts({
            numerotation: null,
            ordreCasse: true,
            rubriques: { profil: "dpe2021", vues: [], absentes: ["recommandations"] },
          }),
        }),
      }),
    },
    { nom: "pas encore", c: judge({ morceau: null, decoupe: null }) },
    {
      nom: "échec",
      c: judge({
        morceau: null,
        decoupe: { version: VERIFIABLE_REPORT_SPLIT_VERSION, raison: "echec", message: "disque plein" },
      }),
    },
    { nom: "non reconnu", c: judge({ morceau: null }) },
    {
      nom: "gabarit avec date",
      c: judge({ morceau: segment({ faits: facts({ gabaritVide: ["LI_DOSSIER", "LI_DATE", "LI_REPERAGE_DATE"] }) }) }),
    },
    {
      nom: "voisinage",
      c: judge({
        morceau: segment({
          debut: 24,
          faits: facts({
            numerotation: numbering({
              total: 11,
              vus: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
              manque: 1,
              ou: ["avant la page 2 sur 11"],
              page1: 24,
              serieAvantLeDebut: true,
            }),
            rubriques: { profil: "dpe2021", vues: [], absentes: ["recommandations"] },
          }),
        }),
      }),
    },
    {
      nom: "annonce",
      c: judge({
        morceau: segment({
          faits: facts({ numerotation: null, pagesAnnoncees: 20, rubriques: { profil: "dpe2021", vues: [], absentes: [] } }),
        }),
      }),
    },
    {
      nom: "numéro isolé",
      c: judge({
        morceau: segment({
          faits: facts({
            numerotation: null,
            numeroIsole: { numero: 1, total: 4, forme: "k /N" },
            rubriques: { profil: "dpe2021", vues: [], absentes: ["recommandations"] },
          }),
        }),
      }),
    },
    { nom: "sans logement", c: judge({ morceau: segment({ faits: facts({ titreSansLogement: true }) }) }) },
    {
      nom: "rapport scanné",
      c: judge({ morceau: segment({ faits: facts({ numerotation: null, scanne: true, caracteresParPage: 12 }) }) }),
    },
    {
      nom: "plus grand total",
      c: judge({
        morceau: segment({
          fin: 25,
          nombrePages: 3,
          faits: facts({ numerotation: null, nombrePages: 3, plusGrandTotalLu: { numero: 2, total: 6, forme: "k/N", page: 24 } }),
        }),
      }),
    },
    { nom: "type inconnu", c: judge({ code: "merule", libelle: "Mérule", morceau: null }) },
    {
      nom: "prolongé",
      c: judge({
        morceau: segment({
          fin: 30,
          faits: facts({ numerotation: numbering({ total: 11, vus: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] }) }),
        }),
      }),
    },
  ];

  it("no text carries an em dash nor the words morceau, segment, cartographe, index", () => {
    for (const { nom: name, c } of ALL) {
      for (const t of [
        c.texte,
        c.constat,
        c.geste,
        c.texteBailleur,
        c.note,
        c.origine.lignePages,
        ...c.lignesBailleur,
        ...c.mentions,
      ]) {
        if (!t) continue;
        expect(t, name).not.toContain(LONG_DASH);
        expect(t, name).not.toMatch(/\b(morceau|segment|cartographe|index)/i);
      }
    }
    for (const [key, l] of Object.entries(REGULATORY_SECTION_LABELS)) {
      expect(l.texte, key).not.toContain(LONG_DASH);
    }
  });

  it("every verdict text on a recognised report names the file and its pages", () => {
    for (const { nom: name, c } of ALL) {
      if (!c.texte || c.origine.pageDebut === null) continue;
      if (name === "validé") continue; // « Rapport vérifié complet par la gestionnaire... »: the card already carries the pages line.
      expect(c.texte, name).toContain(FILE_NAME);
      expect(c.texte, name).toMatch(/page/);
    }
    // Those without a recognised report at least name the file (« pas encore vérifié » included).
    for (const { nom: name, c } of ALL) {
      if (!c.texte || c.origine.pageDebut !== null) continue;
      if (name === "validé") continue;
      expect(c.texte, name).toContain(FILE_NAME);
    }
    for (const { nom: name, c } of ALL) {
      for (const m of c.mentions) expect(m, name).toContain(FILE_NAME);
    }
  });

  it("the text is always the finding followed by the action, when there is an action", () => {
    for (const { nom: name, c } of ALL) {
      if (c.texte === null) {
        expect(c.constat, name).toBeNull();
        expect(c.geste, name).toBeNull();
        continue;
      }
      expect(c.constat, name).toBeTruthy();
      expect(c.texte, name).toBe(c.geste ? `${c.constat} ${c.geste}` : c.constat);
    }
    // Requested statuses carry an action, so that the line can copy only the finding.
    for (const { nom: name, c } of ALL) {
      if (mustRequestReportFromOwner(c.etat)) expect(c.geste, name).toBeTruthy();
    }
  });

  /**
   * ⚠⚠ ONE SINGLE LIST OF SECTIONS (rule 13 bis): every section the split can
   * write into the facts has its label for the manager.
   */
  it("every regulatory section has its label, and no label is orphaned", () => {
    const keys = new Set<string>();
    for (const [type, sections] of Object.entries(REGULATORY_SECTION_PATTERNS)) {
      expect(Object.keys(sections).length, type).toBeGreaterThan(0);
      for (const [key, pattern] of Object.entries(sections)) {
        expect(REGULATORY_SECTION_LABELS[key], `${type} / ${key}`).toBeDefined();
        expect(pattern, key).toBeInstanceOf(RegExp);
        keys.add(key);
      }
    }
    for (const key of Object.keys(REGULATORY_SECTION_LABELS)) expect(keys.has(key), key).toBe(true);
    expect(Object.keys(REGULATORY_SECTION_PATTERNS).sort()).toEqual([
      "amiante",
      "dpe",
      "elec",
      "ensa",
      "erp",
      "gaz",
      "plomb",
      "surface",
      "termites",
    ]);
  });

  it("every status is covered by the bench", () => {
    const statuses = new Set<ReportCompletenessStatus>(ALL.map((t) => t.c.etat));
    for (const e of [
      "complet",
      "complet_par_rubriques",
      "incomplet",
      "vide",
      "synthese_seule",
      "a_verifier",
      "non_verifie",
      "verifie_par_la_gestionnaire",
    ] as const) {
      expect(statuses.has(e), e).toBe(true);
    }
  });

  it("a section unknown to the dictionary renders without breaking", () => {
    const c = judge({
      morceau: segment({ faits: facts({ rubriques: { profil: "dpe2021", vues: [], absentes: ["rubrique nouvelle"] } }) }),
    });
    expect(c.note).toBe("Rubriques attendues non reconnues dans le texte : la rubrique « rubrique nouvelle ».");
  });

  it("ranges: numbers grouped into readable ranges", () => {
    expect(formatPageNumberRanges([7, 8, 9])).toBe("7 à 9");
    expect(formatPageNumberRanges([1, 2, 3, 5, 6, 7, 9, 10])).toBe("1 à 3, 5 à 7, 9 à 10");
    expect(formatPageNumberRanges([12])).toBe("12");
    expect(formatPageNumberRanges([3, 1, 2, 2])).toBe("1 à 3");
    expect(formatPageNumberRanges([])).toBe("");
  });
});

describe("⚠ two reports of the same type in one document: which one to open", () => {
  const context = { code: "dpe", libelle: "DPE", nomFichier: "dpe_file_BenjaminPELLAN_a8f03.pdf", decoupe: SPLIT };
  const dpe2020 = segment({
    debut: 73,
    fin: 76,
    pageTitre: 73,
    nomFichier: "6029-dpe.pdf",
    faits: facts({
      numerotation: numbering({ total: 4, vus: [1, 2, 3, 4], forme: "k /N", page1: 73 }),
      rubriques: { profil: "dpe-ancien", vues: [], absentes: [] },
      datesImprimees: { etabliLe: null, valableJusquAu: "2030-10-21", page: 73 },
    }),
  });
  const dpe2025 = segment({
    debut: 88,
    fin: 99,
    pageTitre: 88,
    nomFichier: "6029-dpe-2.pdf",
    faits: facts({
      numerotation: numbering({ total: 12, vus: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], page1: 88 }),
      datesImprimees: { etabliLe: "2025-12-10", valableJusquAu: "2035-12-09", page: 88 },
    }),
  });

  it("⚠⚠ the most recent by its printed date (6029: the 2025 DPE on page 88, not the 6.B on page 73)", () => {
    expect(pickRetainedReportSegment([dpe2020, dpe2025], context)?.nomFichier).toBe("6029-dpe-2.pdf");
    expect(pickRetainedReportSegment([dpe2025, dpe2020], context)?.nomFichier).toBe("6029-dpe-2.pdf");
  });

  it("on an equal or unknown date, the most complete verdict; on a tie, the first in the file", () => {
    const cutShort = segment({ ...DPE_1_TO_5, nomFichier: "x-dpe.pdf" });
    const whole = segment({ nomFichier: "x-dpe-2.pdf" });
    expect(pickRetainedReportSegment([cutShort, whole], context)?.nomFichier).toBe("x-dpe-2.pdf");
    const withoutDate = (name: string) => segment({ nomFichier: name, faits: facts({ datesImprimees: null }) });
    expect(pickRetainedReportSegment([withoutDate("premier.pdf"), withoutDate("second.pdf")], context)?.nomFichier).toBe(
      "premier.pdf"
    );
    expect(pickRetainedReportSegment([], context)).toBeNull();
  });

  /**
   * ⚠⚠ THE SEGMENT MATCHING THE DISPLAYED READING, NEVER ANOTHER (6029, review
   * of 14/09/2026): the paid reading of 6029 describes the 2020 DPE (done on
   * 22/10/2020, expired); the 2025 DPE on page 88, never read, must not be
   * opened nor described on this card: it is flagged separately.
   */
  it("⚠⚠ the reading of the 2020 DPE retains the 2020 report, and flags the unread 2025 DPE (6029)", () => {
    const r = pickSegmentMatchingReading([dpe2020, dpe2025], "2020-10-22", context);
    expect(r.morceau?.nomFichier).toBe("6029-dpe.pdf");
    expect(r.plusRecent).toEqual({
      nomFichier: "dpe_file_BenjaminPELLAN_a8f03.pdf",
      morceau: "6029-dpe-2.pdf",
      page: 88,
      etabliLe: "2025-12-10",
      valableJusquAu: "2035-12-09",
      // Judged on its facts: complete, nothing to request.
      completude: "complet",
      constat: null,
      texteBailleur: null,
      lignesBailleur: [],
    });
    // The reading of the 2025 DPE retains the 2025 report, nothing more recent.
    const r2025 = pickSegmentMatchingReading([dpe2020, dpe2025], "2025-12-10", context);
    expect(r2025.morceau?.nomFichier).toBe("6029-dpe-2.pdf");
    expect(r2025.plusRecent).toBeNull();
    /**
     * ⚠ FOR A DPE, THE DATE READ IS OFTEN THE VISIT DATE (6141: « Réalisé le
     * 16/06/2024 », issued on 30/06/2024): forty-five days of tolerance between
     * the date read and the printed issue date, three for the other types.
     */
    expect(pickSegmentMatchingReading([dpe2020, dpe2025], "2025-12-08", context).morceau?.nomFichier).toBe("6029-dpe-2.pdf");
    expect(pickSegmentMatchingReading([dpe2020, dpe2025], "2025-11-01", context).morceau?.nomFichier).toBe("6029-dpe-2.pdf");
    expect(pickSegmentMatchingReading([dpe2020, dpe2025], "2025-09-22", context).morceau?.nomFichier).toBe("6029-dpe.pdf");
    const erp = { ...context, code: "erp", libelle: "État des risques (ERP)" };
    const erp2020 = segment({
      type: "erp",
      debut: 41,
      fin: 68,
      pageTitre: 41,
      nomFichier: "6029-erp.pdf",
      faits: facts({ datesImprimees: { etabliLe: "2020-10-23", valableJusquAu: null, page: 41 } }),
    });
    const erp2025 = segment({
      type: "erp",
      debut: 106,
      fin: 134,
      pageTitre: 106,
      nomFichier: "6029-erp-2.pdf",
      faits: facts({ datesImprimees: { etabliLe: "2025-11-30", valableJusquAu: null, page: 106 } }),
    });
    expect(pickSegmentMatchingReading([erp2020, erp2025], "2025-11-28", erp).morceau?.nomFichier).toBe("6029-erp-2.pdf");
    expect(pickSegmentMatchingReading([erp2020, erp2025], "2025-11-22", erp).morceau?.nomFichier).toBe("6029-erp.pdf");
    // Without a completion date read: the usual rule (the most recent), nothing to flag.
    const withoutDate = pickSegmentMatchingReading([dpe2020, dpe2025], null, context);
    expect(withoutDate.morceau?.nomFichier).toBe("6029-dpe-2.pdf");
    expect(withoutDate.plusRecent).toBeNull();
    /**
     * ⚠⚠ A SINGLE REPORT OF THE TYPE IS THE READING'S ONE, whatever the dates
     * say (decision of the main session of 14/09/2026, after the second
     * round): « another, more recent report » is only said if there are two.
     */
    const single = pickSegmentMatchingReading([dpe2025], "2020-10-22", context);
    expect(single.morceau?.nomFichier).toBe("6029-dpe-2.pdf");
    expect(single.plusRecent).toBeNull();
    expect(pickSegmentMatchingReading([], "2020-10-22", context)).toEqual({ morceau: null, plusRecent: null });
  });

  /**
   * ⚠⚠ FALSE POSITIVE ON A REAL FILE (review of 14/09/2026, third round): the
   * DPE of 6141, the only DPE of the file (p.1-16, title p.3), read by the
   * engine with its VISIT date (« Réalisé le : 16/06/2024 », p.1) while the
   * title page prints « Etabli le : 30/06/2024 », fourteen days later: the card
   * said the file « porte aussi un DPE plus récent (page 3, établi le
   * 30/06/2024) que la lecture n'a pas lu », and it was the same one. Three
   * angles: a single segment; the end date read by the engine (2034-06-29) is
   * the one the report prints; the ADEME number read (2400E7654321K) is on the
   * title page.
   */
  it("⚠⚠ 6141: a single DPE read with its visit date is never « another, more recent report »", () => {
    const ctx6141 = {
      code: "dpe",
      libelle: "DPE",
      nomFichier: "dpe_file_OdileHAN_5e2b7.pdf",
      decoupe: { ...SPLIT, raison: "un-seul-diagnostic", pagesTotal: 16, pagesLues: 16 },
    };
    const dpe6141 = segment({
      debut: 1,
      fin: 16,
      nombrePages: 16,
      pageTitre: 3,
      nomFichier: "6141-dpe.pdf",
      fichierEntier: true,
      faits: facts({
        numerotation: numbering({ total: 13, vus: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], page1: 3 }),
        datesImprimees: { etabliLe: "2024-06-30", valableJusquAu: "2034-06-29", page: 3 },
        numeroAdeme: "2400E7654321K",
        pageTitre: 3,
        nombrePages: 16,
      }),
    });
    // The kept reading: dateRealisation 2024-06-16, validiteAffichee 2034-06-29, ADEME number 2400E7654321K.
    const r = pickSegmentMatchingReading(
      [dpe6141],
      { dateRealisation: "2024-06-16", validiteAffichee: "2034-06-29", numeroAdeme: "2400E7654321K" },
      ctx6141
    );
    expect(r.morceau?.nomFichier).toBe("6141-dpe.pdf");
    expect(r.plusRecent).toBeNull();
    // Even with the date alone (a single report of the type): never « more recent ».
    expect(pickSegmentMatchingReading([dpe6141], "2024-06-16", ctx6141).plusRecent).toBeNull();
    // With TWO DPEs, the second angle recognises the reading's one: by the printed end date, or by the ADEME number.
    const dpe2014 = segment({
      debut: 20,
      fin: 27,
      pageTitre: 20,
      nomFichier: "6141-dpe-2.pdf",
      faits: facts({
        datesImprimees: { etabliLe: "2014-04-23", valableJusquAu: "2024-04-22", page: 20 },
        numeroAdeme: "1400E0000001A",
        pageTitre: 20,
      }),
    });
    const byEnd = pickSegmentMatchingReading(
      [dpe2014, dpe6141],
      { dateRealisation: "2024-06-16", validiteAffichee: "2034-06-29" },
      ctx6141
    );
    expect(byEnd.morceau?.nomFichier).toBe("6141-dpe.pdf");
    expect(byEnd.plusRecent).toBeNull();
    const byAdeme = pickSegmentMatchingReading(
      [dpe2014, dpe6141],
      { dateRealisation: "2024-06-16", numeroAdeme: "2400 E 7654321 K" },
      ctx6141
    );
    expect(byAdeme.morceau?.nomFichier).toBe("6141-dpe.pdf");
    expect(byAdeme.plusRecent).toBeNull();
    // And if no report relates to the reading (all dates more than 45 days later), nothing is said about « another ».
    const none = pickSegmentMatchingReading([dpe2014, dpe6141], "2012-12-23", ctx6141);
    expect(none.morceau?.nomFichier).toBe("6141-dpe.pdf");
    expect(none.plusRecent).toBeNull();
  });

  /**
   * ⚠⚠ FALSE POSITIVE OF THE NINTH ROUND (15/09/2026, case built on the
   * texts of 6587): a TRUNCATED copy of the DPE (pages 1 to 5 of 11) bound
   * BEFORE the whole report carries the same printed end date and the same
   * ADEME number; both are recognised as the reading's one. The FIRST
   * recognised in page order was retained: the card said « Rapport
   * incomplet » and the DPE was REQUESTED from the owner while the whole
   * report was in the file. Among the recognised ones, the usual rule
   * decides: latest printed date, then the most complete verdict, then the
   * first in the file.
   */
  it("⚠⚠ two reports recognised as the reading's one (same ADEME, same end date), the truncated one first: the complete one is retained, nothing « more recent »", () => {
    const truncated = segment({
      ...DPE_1_TO_5,
      nomFichier: "6587-dpe.pdf",
      faits: facts({ ...DPE_1_TO_5.faits!, numeroAdeme: "2600E1234567X" }),
    });
    const whole = segment({
      debut: 28,
      fin: 38,
      pageTitre: 28,
      nomFichier: "6587-dpe-2.pdf",
      faits: facts({
        numeroAdeme: "2600E1234567X",
        pageTitre: 28,
        datesImprimees: { etabliLe: "2026-08-22", valableJusquAu: "2036-08-21", page: 28 },
      }),
    });
    const identity = { dateRealisation: "2026-08-22", validiteAffichee: "2036-08-21", numeroAdeme: "2600E1234567X" };
    // Recognised by the ADEME number and by the end date: the complete one, whatever the order.
    const byBoth = pickSegmentMatchingReading([truncated, whole], identity, context);
    expect(byBoth.morceau?.nomFichier).toBe("6587-dpe-2.pdf");
    expect(byBoth.plusRecent).toBeNull();
    // Recognised by the ADEME number alone (the reading did not record the end date): same.
    const byAdeme = pickSegmentMatchingReading(
      [truncated, whole],
      { dateRealisation: "2026-08-22", numeroAdeme: "2600 E 1234567 X" },
      context
    );
    expect(byAdeme.morceau?.nomFichier).toBe("6587-dpe-2.pdf");
    expect(byAdeme.plusRecent).toBeNull();
    // Recognised by the printed end date alone: same.
    const byEnd = pickSegmentMatchingReading(
      [truncated, whole],
      { dateRealisation: "2026-08-22", validiteAffichee: "2036-08-21" },
      context
    );
    expect(byEnd.morceau?.nomFichier).toBe("6587-dpe-2.pdf");
    expect(byEnd.plusRecent).toBeNull();
    // The reverse (the whole one first): unchanged, the complete one is retained.
    const inverse = pickSegmentMatchingReading([whole, truncated], identity, context);
    expect(inverse.morceau?.nomFichier).toBe("6587-dpe-2.pdf");
    expect(inverse.plusRecent).toBeNull();
    // A single recognised report (the other carries another ADEME number and another date): unchanged, it is that one.
    const other = segment({
      debut: 40,
      fin: 50,
      pageTitre: 40,
      nomFichier: "6587-dpe-3.pdf",
      faits: facts({
        numeroAdeme: "1400E0000001A",
        pageTitre: 40,
        datesImprimees: { etabliLe: "2026-08-24", valableJusquAu: "2036-08-23", page: 40 },
      }),
    });
    const onlyOne = pickSegmentMatchingReading([truncated, other], identity, context);
    expect(onlyOne.morceau?.nomFichier).toBe("6587-dpe.pdf");
    // Nothing is said about a « more recent » report: the other is not more than 45 days more recent.
    expect(onlyOne.plusRecent).toBeNull();
    // And an unrecognised report, more than 45 days more recent, is still flagged separately (the 6029 rule holds).
    const later = segment({
      debut: 40,
      fin: 50,
      pageTitre: 40,
      nomFichier: "6587-dpe-3.pdf",
      faits: facts({
        numeroAdeme: "1400E0000001A",
        pageTitre: 40,
        datesImprimees: { etabliLe: "2026-11-14", valableJusquAu: "2036-11-13", page: 40 },
      }),
    });
    const flagged = pickSegmentMatchingReading([truncated, whole, later], identity, context);
    expect(flagged.morceau?.nomFichier).toBe("6587-dpe-2.pdf");
    expect(flagged.plusRecent?.morceau).toBe("6587-dpe-3.pdf");
  });
});

describe("validation goes through the manager's inputs", () => {
  /**
   * ⚠⚠ A VALIDATION HOLDS FOR ONE DOCUMENT, NEVER FOR A TYPE (second round of
   * 14/09/2026): « je l'ai vérifié » is said document open. A key by code alone
   * would have covered every document filed afterwards, never opened.
   */
  it("key diagCompletude#<code>#<documentId>, value verifie, with the time and the provenance", () => {
    expect(reportCompletenessValidationKey("dpe", "app_folder.6587.dpe_file")).toBe(
      "diagCompletude#dpe#app_folder.6587.dpe_file"
    );
    const inputs = {
      "diagCompletude#dpe#A": {
        cle: "diagCompletude#dpe#A",
        valeur: "verifie",
        quand: "2026-09-14T10:00:00.000Z",
        reprisDe: "vérifié par la gestionnaire, pièce ouverte",
      },
      "diagCompletude#erp#A": { cle: "diagCompletude#erp#A", valeur: "annule", quand: "2026-09-14T10:01:00.000Z" },
    };
    expect(reportCompletenessValidationFromInputs(inputs, "dpe", "A")).toEqual({
      quand: "2026-09-14T10:00:00.000Z",
      origine: "vérifié par la gestionnaire, pièce ouverte",
    });
    // The same validation does not hold for another document of the same type.
    expect(reportCompletenessValidationFromInputs(inputs, "dpe", "B")).toBeNull();
    expect(reportCompletenessValidationFromInputs(inputs, "erp", "A")).toBeNull();
    expect(reportCompletenessValidationFromInputs(inputs, "amiante", "A")).toBeNull();
    expect(reportCompletenessValidationFromInputs(null, "dpe", "A")).toBeNull();
    expect(reportCompletenessValidationFromInputs(undefined, "dpe", "A")).toBeNull();
    // Without a provenance, the default origin is the button's.
    expect(reportCompletenessValidationFromInputs({ "diagCompletude#gaz#A": { valeur: "verifie" } }, "gaz", "A")).toEqual({
      quand: null,
      origine: "vérifié par la gestionnaire, pièce ouverte",
    });
    // An old key without a document is worth nothing: it does not say which document was opened.
    expect(reportCompletenessValidationFromInputs({ "diagCompletude#dpe": { valeur: "verifie" } }, "dpe", "A")).toBeNull();
  });
});

describe("⚠⚠ the findings of the second round (14/09/2026)", () => {
  /**
   * ⚠ A SINGLE IMAGE REPORT IN A TEXT FILE: the text speaks of ITS pages, not
   * of the whole file (« F est un scan (46 pages) » for three image pages was a
   * wrong figure and a file wrongly called scanned).
   */
  it("a scanned report in a readable file is stated on its pages, not on the file", () => {
    const c = judge({
      code: "surface",
      libelle: "Attestation de surface",
      morceau: segment({
        type: "surface",
        debut: 34,
        fin: 36,
        nombrePages: 3,
        pageTitre: 34,
        nomFichier: "6587-surface.pdf",
        faits: facts({
          numerotation: null,
          scanne: true,
          caracteresParPage: 32,
          nombrePages: 3,
          rubriques: { profil: "surface", vues: [], absentes: ["surface en m²"] },
        }),
      }),
    });
    expect(c.etat).toBe("non_verifie");
    expect(c.texte).toBe(
      `Complétude non vérifiée : les pages 34 à 36 de ${FILE_NAME}, où ce rapport devrait se trouver, sont des images sans texte ` +
        "lisible (3 pages) ; la numérotation et les rubriques n'ont pas pu être contrôlées. Ouvrez la pièce et vérifiez que toutes " +
        "les pages numérotées du rapport sont là, puis confirmez ou réclamez le rapport entier."
    );
    expect(c.texte).not.toContain("46 pages");
    expect(c.texte).not.toContain("est un scan");
    // A single image page: the grammatical agreement follows.
    const oneItem = judge({
      code: "ensa",
      libelle: "ENSA",
      morceau: segment({
        type: "ensa",
        debut: 41,
        fin: 41,
        nombrePages: 1,
        pageTitre: 41,
        faits: facts({ numerotation: null, scanne: true, nombrePages: 1, rubriques: { profil: "ensa", vues: [], absentes: [] } }),
      }),
    });
    expect(oneItem.texte).toContain(
      `la page 41 de ${FILE_NAME}, où ce rapport devrait se trouver, est une image sans texte lisible ;`
    );
    // The whole scanned file keeps its own text (the split said so).
    expect(
      judge({ morceau: null, decoupe: { version: VERIFIABLE_REPORT_SPLIT_VERSION, raison: "scanne", pagesTotal: 9 } }).texte
    ).toContain("est un scan sans texte lisible (9 pages)");
  });

  /**
   * ⚠ THE LARGEST TOTAL READ WITHOUT A SERIES (6718: the OCR electrical report
   * reduced to its first three pages out of six prints « 2/6 » on page 2, the
   * only readable number): the report itself says six pages, to check, never
   * requested.
   */
  it("13 bis. without a series, a page prints « k/N » with N beyond the physical pages: to check", () => {
    const base = {
      code: "elec",
      libelle: "État de l'installation électrique",
      nomFichier: "etat_electrique_SophieBOURGUIGNON_7d4e1.pdf",
    };
    const electricitySections = {
      profil: "elec",
      vues: [
        "phrase de conclusion (comporte ou ne comporte aucune anomalie)",
        "parties non visitées",
        "date de visite ou d'établissement",
      ],
      absentes: [],
    };
    const c = judge({
      ...base,
      morceau: segment({
        type: "elec",
        debut: 1,
        fin: 3,
        nombrePages: 3,
        pageTitre: 1,
        nomFichier: "6718-elec.pdf",
        faits: facts({
          numerotation: null,
          nombrePages: 3,
          rubriques: electricitySections,
          datesImprimees: null,
          plusGrandTotalLu: { numero: 2, total: 6, forme: "k/N", page: 2 },
        }),
      }),
    });
    expect(c.etat).toBe("a_verifier");
    expect(c.gravite).toBe("surveillance");
    expect(c.texte).toBe(
      "Une page de ce rapport imprime « 2/6 » (page 2 de etat_electrique_SophieBOURGUIGNON_7d4e1.pdf) alors que nous n'en " +
        "trouvons que 3 pages (pages 1 à 3 de etat_electrique_SophieBOURGUIGNON_7d4e1.pdf) ; le reste de sa numérotation n'a pas " +
        "pu être lu. Ouvrez le rapport pour vérifier ; rien n'est réclamé au propriétaire tant que ce n'est pas confirmé."
    );
    expect(c.texteBailleur).toBeNull();
    // A single page (a CREP reduced to its title page « 1 /14 »): « c'est la seule page trouvée », never « que 1 page (page 1 de ...) » (fourth round).
    const alone = judge({
      ...base,
      code: "plomb",
      libelle: "Constat de risque d'exposition au plomb (CREP)",
      morceau: segment({
        type: "plomb",
        debut: 1,
        fin: 1,
        nombrePages: 1,
        pageTitre: 1,
        faits: facts({
          numerotation: null,
          nombrePages: 1,
          pagesAvecTexte: 1,
          rubriques: { profil: "plomb", vues: ["conclusion"], absentes: [] },
          datesImprimees: null,
          plusGrandTotalLu: { numero: 1, total: 14, forme: "k /N", page: 1 },
        }),
      }),
    });
    expect(alone.etat).toBe("a_verifier");
    expect(alone.texte).toContain(
      "imprime « 1 /14 » (page 1 de etat_electrique_SophieBOURGUIGNON_7d4e1.pdf) alors que c'est la seule page trouvée ;"
    );
    expect(alone.texte).not.toContain("que 1 page");
    // As many pages as the largest total: complete by sections, as before.
    const whole = judge({
      ...base,
      morceau: segment({
        type: "elec",
        debut: 1,
        fin: 6,
        nombrePages: 6,
        pageTitre: 1,
        faits: facts({
          numerotation: null,
          nombrePages: 6,
          rubriques: electricitySections,
          datesImprimees: null,
          plusGrandTotalLu: { numero: 2, total: 6, forme: "k/N", page: 2 },
        }),
      }),
    });
    expect(whole.etat).toBe("complet_par_rubriques");
    // A nested report or one inheriting the numbering is never judged this way.
    expect(
      judge({
        code: "ensa",
        libelle: "ENSA",
        morceau: segment({
          type: "ensa",
          debut: 41,
          fin: 41,
          nombrePages: 1,
          faits: facts({
            numerotation: null,
            imbrique: true,
            nombrePages: 1,
            rubriques: { profil: "ensa", vues: ["formulaire du plan d'exposition au bruit"], absentes: [] },
            plusGrandTotalLu: { numero: 5, total: 10, forme: "k / N pages", page: 41 },
          }),
        }),
      }).etat
    ).toBe("complet_par_rubriques");
  });

  it("a type the split does not recognise (dry rot) does not say « aucun rapport titré » forever", () => {
    const c = judge({
      code: "merule",
      libelle: "Mérule",
      morceau: null,
      decoupe: { ...SPLIT, raison: "un-seul-diagnostic", pagesTotal: 11 },
    });
    expect(c.etat).toBe("non_verifie");
    expect(c.texte).toBe(
      `Complétude non vérifiée : le découpage ne sait pas encore reconnaître un rapport « Mérule » (${FILE_NAME}) ; ce que la ` +
        "lecture en a tiré se vérifie pièce ouverte."
    );
    // A known type keeps the text « aucun rapport titré ».
    expect(judge({ morceau: null }).texte).toContain("aucun rapport titré « DPE » n'a été reconnu");
  });

  /**
   * ⚠ ZERO WRONG FIGURE: when the trailing ENSA continues the numbering of the
   * risk statement (6029: pages 41 to 68 numbered 1/32 to 28/32, numbers 29
   * to 32 on pages 69 to 72), the line gives the last number carried by the
   * report's pages, and says the numbering goes on.
   */
  it("the pages line of a risk statement extended by the ENSA stops at the last number of its pages", () => {
    const c = judge({
      code: "erp",
      libelle: "État des risques (ERP)",
      nomFichier: "amiante_BenjaminPELLAN_3c9a5.pdf",
      morceau: segment({
        type: "erp",
        debut: 41,
        fin: 68,
        nombrePages: 28,
        pageTitre: 41,
        nomFichier: "6029-erp.pdf",
        faits: facts({
          numerotation: numbering({ total: 32, vus: Array.from({ length: 32 }, (_, i) => i + 1), forme: "k/N", page1: 41 }),
          rubriques: { profil: "erp", vues: [], absentes: [] },
          pageTitre: 41,
          nombrePages: 28,
        }),
      }),
    });
    expect(c.etat).toBe("complet");
    expect(c.origine.lignePages).toBe(
      "pages 41 à 68 de amiante_BenjaminPELLAN_3c9a5.pdf (numérotées k/N, 1 à 28 ; la numérotation se poursuit jusqu'à 32 sur les pages qui suivent)"
    );
    // A report reduced to its title page behind cover pages: « occupe la page 7 », not « les pages 7 à 7 ».
    const alone = judge({
      nomFichier: "dpe_file_SandraDESCHAMPS_d61b8.pdf",
      morceau: segment({
        debut: 1,
        fin: 7,
        nombrePages: 7,
        pageTitre: 7,
        faits: facts({
          numerotation: numbering({ total: 11, vus: [1], manque: 10, ou: ["après la page 1 sur 11"], page1: 7 }),
          pageTitre: 7,
          nombrePages: 7,
          rubriques: { profil: "dpe2021", vues: [], absentes: ["recommandations"] },
        }),
      }),
    });
    expect(alone.etat).toBe("incomplet");
    expect(alone.origine.lignePages).toBe(
      "pages 1 à 7 de dpe_file_SandraDESCHAMPS_d61b8.pdf (numérotées Page k/N, 1 à 1) ; le rapport lui-même occupe la page 7"
    );
  });

  /**
   * ⚠ ZONES ARE READ IN CODE, and an older index (without `zones`) is re-read
   * from its sentences: the third angle and « last page only » hold in both
   * cases.
   */
  it("missing zones are read in code, never from the sentences (an index without them is outdated since version 4)", () => {
    const withCode = judge({
      morceau: segment({
        debut: 24,
        faits: facts({
          numerotation: numbering({
            total: 11,
            vus: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
            manque: 1,
            ou: ["avant la page 2 sur 11"],
            zones: [{ position: "avant", manque: 1, de: null, a: 2, total: 11 }],
            page1: 24,
            serieAvantLeDebut: true,
          }),
          rubriques: { profil: "dpe2021", vues: [], absentes: ["recommandations"] },
        }),
      }),
    });
    expect(withCode.etat).toBe("a_verifier");
    /**
     * ⚠ Without zones in code (an index that should not exist), the sentence is
     * NOT re-read (review of 14/09/2026, third round: a second reader that
     * depended on a stored text): neither « split at fault » nor « last page
     * only », the report is judged on A, B and C, here incomplete.
     */
    const withoutCode = judge({
      morceau: segment({
        debut: 24,
        faits: facts({
          numerotation: {
            ...numbering({
              total: 11,
              vus: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
              manque: 1,
              ou: ["avant la page 2 sur 11"],
              page1: 24,
              serieAvantLeDebut: true,
            }),
            zones: undefined,
          },
          rubriques: { profil: "dpe2021", vues: [], absentes: ["recommandations"] },
        }),
      }),
    });
    expect(withoutCode.etat).toBe("incomplet");
    const last = judge({
      morceau: segment({
        faits: facts({
          numerotation: numbering({
            total: 11,
            vus: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
            manque: 1,
            ou: ["après la page 10 sur 11"],
            zones: [{ position: "apres", manque: 1, de: 10, a: null, total: 11 }],
          }),
        }),
      }),
    });
    expect(last.texte).toContain("s'arrête à la page 10 sur 11");
    const lastWithoutCode = judge({
      morceau: segment({
        faits: facts({
          numerotation: {
            ...numbering({ total: 11, vus: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], manque: 1, ou: ["après la page 10 sur 11"] }),
            zones: undefined,
          },
        }),
      }),
    });
    expect(lastWithoutCode.etat).toBe("a_verifier");
    expect(lastWithoutCode.texte).not.toContain("s'arrête à la page");
  });

  /**
   * ⚠⚠ COMPUTED, NEVER STORED (sixth round): « il manque au moins 6 pages
   * après la page 5 sur 11 » is built from the zone's BOUNDS in code (`de`,
   * `a`, `total`), never from the sentence the index carries (`ou`). A stored
   * sentence that is wrong or empty changes nothing in the manager's text nor
   * in the owner's lines; a wording fix benefits indexes already written.
   */
  it("⚠⚠ where pages are missing is built from the zones in code, never from the stored sentence", () => {
    const zones: MissingPageZone[] = [
      { position: "entre", manque: 5, de: 3, a: 9, total: 11 },
      { position: "apres", manque: 1, de: 10, a: null, total: 11 },
    ];
    // The stored sentence says something else (an index with an older wording): the code speaks.
    const pageNumbering = numbering({
      total: 11,
      vus: [1, 2, 3, 9, 10],
      manque: 6,
      ou: ["ancienne formulation, entre 3 et 9", "ancienne, après 10"],
      zones,
    });
    const c = judge({
      morceau: segment({
        fin: 27,
        nombrePages: 5,
        faits: facts({
          numerotation: pageNumbering,
          rubriques: { profil: "dpe2021", vues: [], absentes: ["fiche technique du logement"] },
          nombrePages: 5,
        }),
      }),
    });
    expect(c.etat).toBe("incomplet");
    expect(c.texte).toContain("il manque au moins 6 pages entre les pages 3 et 9 sur 11 et après la page 10 sur 11");
    expect(c.texte).not.toContain("ancienne");
    expect(c.lignesBailleur).toEqual([
      "Pages reçues : 1 à 3, 9 à 10 sur 11",
      "Il manque au moins 6 pages entre les pages 3 et 9 sur 11 et après la page 10 sur 11",
    ]);
    // Without any stored sentence, the text is the same.
    const withoutSentence = judge({
      morceau: segment({
        fin: 27,
        nombrePages: 5,
        faits: facts({
          numerotation: { ...pageNumbering, ou: [] },
          rubriques: { profil: "dpe2021", vues: [], absentes: ["fiche technique du logement"] },
          nombrePages: 5,
        }),
      }),
    });
    expect(withoutSentence.texte).toBe(c.texte);
    // The three positions, each with its bounds.
    const before = judge({
      morceau: segment({
        faits: facts({
          numerotation: numbering({
            total: 11,
            vus: [3, 4, 5, 6, 7, 8, 9, 10, 11],
            manque: 2,
            zones: [{ position: "avant", manque: 2, de: null, a: 3, total: 11 }],
            page1: 25,
          }),
          rubriques: { profil: "dpe2021", vues: [], absentes: ["recommandations"] },
        }),
      }),
    });
    expect(before.texte).toContain("il manque au moins 2 pages avant la page 3 sur 11");
  });

  /**
   * ⚠⚠ NEVER « undefined » IN A TEXT (decision 20 of the scope, seventh
   * round). An index written by an intermediate state of the work carried
   * zones WITHOUT bounds ({ position, manque } only): the sentence said
   * « entre les pages undefined et undefined sur undefined » to the manager
   * and the owner (T7-6). A zone without bounds is said « dans le rapport »,
   * once; an index without any zone says how many pages are missing, without
   * an orphan space before the comma. (These indexes are moreover outdated by
   * version 4; the judge tolerates them anyway.)
   */
  it("⚠⚠ a zone without bounds is said « dans le rapport », never « undefined »; without a zone, the sentence has no orphan space", () => {
    const missingSections = ["fiche technique du logement"];
    const withoutBounds = [
      { position: "entre", manque: 2 },
      { position: "entre", manque: 3 },
    ] as unknown as MissingPageZone[];
    const pageNumbering = numbering({
      total: 11,
      vus: [1, 2, 5, 6, 10, 11],
      manque: 5,
      ou: ["entre les pages 2 et 5 sur 11", "entre les pages 6 et 10 sur 11"],
      zones: withoutBounds,
    });
    const c = judge({
      morceau: segment({
        fin: 28,
        nombrePages: 6,
        faits: facts({
          numerotation: pageNumbering,
          rubriques: { profil: "dpe2021", vues: [], absentes: missingSections },
          nombrePages: 6,
        }),
      }),
    });
    expect(c.etat).toBe("incomplet");
    expect(c.texte).toContain("il manque au moins 5 pages dans le rapport, et la fiche technique du logement n'y figure pas");
    expect(c.texte).not.toContain("undefined");
    expect(c.lignesBailleur).toEqual([
      "Pages reçues : 1 à 2, 5 à 6, 10 à 11 sur 11",
      "Il manque au moins 5 pages dans le rapport",
    ]);
    // A zone with partial bounds (a single missing number) is also said « dans le rapport ».
    const partial = [{ position: "avant", manque: 2, de: null, a: null, total: 11 }] as MissingPageZone[];
    const p = judge({
      morceau: segment({
        faits: facts({
          numerotation: numbering({ total: 11, vus: [3, 4, 5, 6, 7, 8, 9, 10, 11], manque: 2, zones: partial, page1: 25 }),
          rubriques: { profil: "dpe2021", vues: [], absentes: missingSections },
        }),
      }),
    });
    expect(p.texte).toContain("il manque au moins 2 pages dans le rapport, et");
    expect(p.texte).not.toContain("undefined");
    // Without any zone (index without `zones`): « il manque au moins 5 pages, et ... », no space before the comma.
    const withoutZones = judge({
      morceau: segment({
        fin: 28,
        nombrePages: 6,
        faits: facts({
          numerotation: { ...pageNumbering, zones: undefined },
          rubriques: { profil: "dpe2021", vues: [], absentes: missingSections },
          nombrePages: 6,
        }),
      }),
    });
    expect(withoutZones.texte).toContain("il manque au moins 5 pages, et la fiche technique du logement n'y figure pas");
    expect(withoutZones.texte).not.toMatch(/ ,/);
    expect(withoutZones.lignesBailleur).toEqual(["Pages reçues : 1 à 2, 5 à 6, 10 à 11 sur 11", "Il manque au moins 5 pages"]);
    expect(withoutZones.lignesBailleur.every((l) => !/\s$/.test(l))).toBe(true);
    // The present sections: the « to check » form too.
    const gaps = judge({
      morceau: segment({
        fin: 28,
        nombrePages: 6,
        faits: facts({ numerotation: { ...pageNumbering, zones: undefined }, nombrePages: 6 }),
      }),
    });
    expect(gaps.texte).toContain("il manque au moins 5 pages. Les rubriques attendues sont toutes là");
  });

  /**
   * ⚠⚠ THE MORE RECENT UNREAD REPORT IS JUDGED ON ITS FACTS: if it is
   * incomplete, the line knows it and it is the one requested (6029 with the
   * 2025 DPE missing its last six pages).
   */
  it("the more recent unread report carries its own verdict", () => {
    const context = { code: "dpe", libelle: "DPE", nomFichier: "dpe_file_BenjaminPELLAN_a8f03.pdf", decoupe: SPLIT };
    const dpe2020 = segment({
      debut: 73,
      fin: 76,
      pageTitre: 73,
      nomFichier: "6029-dpe.pdf",
      faits: facts({
        numerotation: numbering({ total: 4, vus: [1, 2, 3, 4], forme: "k /N", page1: 73 }),
        rubriques: { profil: "dpe-ancien", vues: [], absentes: [] },
        datesImprimees: { etabliLe: null, valableJusquAu: "2030-10-21", page: 73 },
      }),
    });
    const dpe2025Truncated = segment({
      debut: 88,
      fin: 93,
      nombrePages: 6,
      pageTitre: 88,
      nomFichier: "6029-dpe-2.pdf",
      faits: facts({
        numerotation: numbering({
          total: 12,
          vus: [1, 2, 3, 4, 5, 6],
          manque: 6,
          ou: ["après la page 6 sur 12"],
          zones: [{ position: "apres", manque: 6, de: 6, a: null, total: 12 }],
          page1: 88,
        }),
        rubriques: { profil: "dpe2021", vues: [], absentes: ["fiche technique du logement"] },
        datesImprimees: { etabliLe: "2025-12-10", valableJusquAu: "2035-12-09", page: 88 },
        nombrePages: 6,
      }),
    });
    const r = pickSegmentMatchingReading([dpe2020, dpe2025Truncated], "2020-10-22", context);
    expect(r.morceau?.nomFichier).toBe("6029-dpe.pdf");
    expect(r.plusRecent).toMatchObject({ morceau: "6029-dpe-2.pdf", page: 88, etabliLe: "2025-12-10", completude: "incomplet" });
    expect(r.plusRecent?.constat).toContain("il annonce 12 pages (Page 1/12 à Page 12/12), nous en trouvons 6");
    expect(r.plusRecent?.texteBailleur).toContain("6 pages sur les 12 que compte le rapport");
    expect(r.plusRecent?.lignesBailleur).toEqual([
      "Pages reçues : 1 à 6 sur 12",
      "Il manque au moins 6 pages après la page 6 sur 12",
    ]);
    // Complete: the verdict says so, nothing to request.
    const dpe2025 = segment({
      debut: 88,
      fin: 99,
      pageTitre: 88,
      nomFichier: "6029-dpe-2.pdf",
      faits: facts({
        numerotation: numbering({ total: 12, vus: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], page1: 88 }),
        datesImprimees: { etabliLe: "2025-12-10", valableJusquAu: "2035-12-09", page: 88 },
      }),
    });
    expect(pickSegmentMatchingReading([dpe2020, dpe2025], "2020-10-22", context).plusRecent).toMatchObject({
      completude: "complet",
      constat: null,
      texteBailleur: null,
      lignesBailleur: [],
    });
  });

  /**
   * ⚠⚠ THE SAME FILE IS RECOGNISED BY ITS CONTENT, NEVER BY ITS NAME (rules 20
   * and 21): two DIFFERENT documents with the same name are two documents; two
   * documents with the same fingerprint under different names (6029) are one.
   */
  it("two different files with the same name are two documents: the complete file is not ignored", () => {
    const cutShort = {
      documentId: "case-dpe",
      nomFichier: "diagnostics.pdf",
      empreinte: "aaaa",
      completude: judge({ nomFichier: "diagnostics.pdf", morceau: DPE_1_TO_5 }),
    };
    const whole = {
      documentId: "case-amiante",
      nomFichier: "diagnostics.pdf",
      empreinte: "bbbb",
      completude: judge({ nomFichier: "diagnostics.pdf" }),
    };
    const a = aggregateReportCompleteness([cutShort, whole])!;
    expect(a.completude.etat).toBe("complet");
    expect(a.documentId).toBe("case-amiante");
    expect(a.autresPieces.map((p) => p.documentId)).toEqual(["case-dpe"]);
    // Without a fingerprint (older readings), nothing is deduplicated either.
    const without = aggregateReportCompleteness([
      { ...cutShort, empreinte: null },
      { ...whole, empreinte: undefined },
    ])!;
    expect(without.completude.etat).toBe("complet");
    // The same content under seven different names (6029): one single document.
    const seven = [
      "amiante",
      "crep",
      "diagnostic_surface",
      "etat_gaz",
      "dpe_file",
      "etat_electrique",
      "etat_risques_pollutions",
    ].map((c) => ({
      documentId: `app_folder.6029.${c}`,
      nomFichier: `${c}_BenjaminPELLAN_xxxxx.pdf`,
      empreinte: "6029f00d6029f00d",
      completude: judge({ nomFichier: `${c}_BenjaminPELLAN_xxxxx.pdf`, morceau: DPE_1_TO_5 }),
    }));
    const one = aggregateReportCompleteness(seven)!;
    expect(one.documentId).toBe("app_folder.6029.amiante");
    expect(one.autresPieces).toEqual([]);
    expect(one.surveillances).toEqual([]);
  });
});
