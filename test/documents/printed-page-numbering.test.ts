import { describe, expect, it } from "vitest";
import {
  pageNumberCandidates,
  computePhysicalPageShortfall,
  missingZoneLabel,
  hasGarbledPageNumber,
  findOutOfOrderNumbering,
  isPageOrderBroken,
  pageSeriesOverflowsReport,
  findPrintedPageSeries,
  pageNumberingGaps,
  type PageNumberCandidate,
  type CreditablePage,
  type PrintedPageSeries,
  type MissingPageZone,
} from "../../src/documents/printed-page-numbering";
import { missingLeasePages } from "../../src/lease/lease-findings";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ THE PRINTED NUMBERING, READ ON THE TEXT SHAPES OF THE PORTFOLIO.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠⚠ THE AGENCY'S ORDER, 14/09/2026, in front of the DPE of 6587 whose card pointed
 * to the summary instead of the report: « tu dois absolument vérifier la
 * complétude de tous les diags et créer une alerte en cas de diag incomplet. »
 *
 * The strings below reproduce, with fictitious values, the shapes met in the
 * files of the corpus (dates, file numbers, risk scales, lots, shares, OCR
 * debris): no false pagination may make a series, and every real form must
 * give the right pair. The shortfall cases replay, page by page, the
 * measured reports (ERP of 6520 and 6141, truncated DPE of 6587).
 */

/**
 * The normalisation of the API's shared reader, reduced to what these strings
 * require (uppercase, no accents, collapsed whitespace): this module receives
 * already normalised text and never normalises itself.
 */
function normalize(s: string) {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase().replace(/\s+/g, " ").trim();
}

const pairs = (s: string) => pageNumberCandidates(normalize(s)).map((c) => `${c.numero}/${c.total}`);

/** The « k/N » candidates of a page, in the corpus form. */
const candidate = (...pairs: Array<[number, number]>) =>
  pairs.map(
    ([printedNumber, total]) => ({ numero: printedNumber, total, ou: "page", forme: "Page k/N" }) satisfies PageNumberCandidate
  );

describe("false paginations of the corpus make no series", () => {
  /** Zero candidates: what comes before or after says it is not a page number. */
  const ZERO = [
    "établi le 05/08/2026",
    "DOSSIER : 12345/26/67890",
    "Réf. 25/07/DIAG0001/XYZ",
    "DOSSIER : QC HADDOUCHE 01234 03/25",
    "N° 2025/12345/DP",
    "police 12345678904 / 01/11/2026",
    "le potentiel radon est de 2/3",
    "zone 3/4",
    "lot n°1/2E",
    "Lot 2/3A",
    "100/10000 tantièmes",
    "loi n° 96/1107",
    "NITON XLp 300 / 12345",
    "échelle 1/1000",
    "2/L0",
    "3/2",
    "NIVEAU 2/4",
    "CLASSE 3/7",
    "NUMERO 7/12",
    "N°ADEME : 2600E1234567A",
    "REF : 5K/OO8T/XYZ",
    "SIRET : 12345678900011",
    // The risk scales of a risk report and an ADEME number (review of 14/09/2026).
    "SISMICITÉ : 2/5",
    "RADON : 3/3",
    "N°ADEME 2/9",
    // Annex, photo, figure and map numbers (fifth round): attachments, not pages.
    "Annexe photos 1/3",
    "Annexes : 1/2 plan",
    "Figure 2/3",
    "Cartes 1/2",
    "Photo 3/3",
    // Plans, diagrams, tables, sketches and attachments, and the clay hazard of ERRIAL sheets
    // (« L'IAL ARGILE : 1/3 », the only false candidates surviving in the portfolio, seventh round).
    "L'IAL ARGILE : 1/3",
    "L'IAL ARGILE : 2/3",
    "Plan 2/3",
    "Plans 1/3",
    "Schéma 1/4",
    "Tableau 2/5",
    "Tableaux 1/2",
    "Croquis 1/2",
    "Pièce jointe 1/3",
    "Pièces jointes 2/3",
  ];
  it.each(ZERO)("⚠ « %s » ne rend aucun candidat", (s) => {
    expect(pairs(s)).toEqual([]);
  });

  it("forbidden words only hold back the bare « x/y »: « Page 3/11 » and « 3 / 10 pages » stay page numbers", () => {
    expect(pairs("Annexe : voir Page 3/11")).toEqual(["3/11"]);
    expect(pairs("Carte des aléas 3 / 10 pages")).toEqual(["3/10"]);
    expect(pairs("Plan de prévention Page 4/11")).toEqual(["4/11"]);
    // The forbidden word must be right before: a real page number after another word stays a candidate.
    expect(pairs("Tableau de synthèse du rapport 3 /7")).toEqual(["3/7"]);
  });

  /**
   * An ISOLATED candidate: the page carries it, but no other page
   * continues it, and a series requires at least two numbers on two pages. A
   * plain header « 1 /20 » does not make a single-number series either
   * (reserved for the explicit « Page 1/N » on the title page).
   */
  const ISOLATED = ["5/201", "1 /20"];
  it.each(ISOLATED)("⚠ « %s » yields an isolated candidate, which does not make a series", (s) => {
    const c = pageNumberCandidates(normalize(s));
    expect(c.length).toBe(1);
    // Repeated on five pages, it still does not make a series: a single number.
    const pages = Array.from({ length: 5 }, () => c);
    expect(findPrintedPageSeries(pages, 1, 5, 1)).toBeNull();
  });

  /**
   * ⚠ THE ANNEX LIST OF 6141 (« Assurance XY 2024 1/2 », « 2/2 »): two
   * numbers, but on ONE single page. And repeated on every page, it still
   * numbers nothing: the physical page must grow with the number.
   */
  it("« 1/2 » and « 2/2 » on the same page make no series, even repeated", () => {
    const c = pageNumberCandidates(normalize("ANNEXE : ASSURANCE XY 2024 1/2 ASSURANCE XY 2024 2/2"));
    expect(c.map((x) => `${x.numero}/${x.total}`)).toEqual(["1/2", "2/2"]);
    expect(findPrintedPageSeries([c], 1, 1, 1)).toBeNull();
    expect(
      findPrintedPageSeries(
        Array.from({ length: 5 }, () => c),
        1,
        5,
        1
      )
    ).toBeNull();
    // Nor is it disorder (its numbers 1 and 2 alternate page after page: a list, not shuffled pages).
    expect(
      isPageOrderBroken(
        Array.from({ length: 5 }, () => c),
        1,
        5
      )
    ).toBe(false);
  });

  /**
   * ⚠ A PAGE CARRIES ONLY ONE NUMBER PER TOTAL: THE ONE CONTINUING THE SERIES
   * (decision 13 of 14/09/2026, fifth round). A contents page that
   * cites « Page 3/11, Page 4/11, Page 8/11 » next to its own « Page
   * 2/11 » broke the monotony of the only series (a complete DPE came out
   * « pages mélangées »); keeping the smallest number (fourth round) made
   * a page referring to an earlier page lose its number (« voir
   * Page 1/11 » on page 5), and triggered OCR mode on a native
   * report.
   */
  it("a contents or cross-reference page keeps its own number (the one continuing the series): the series stays whole", () => {
    const pages = Array.from({ length: 11 }, (_, i) => pageNumberCandidates(normalize(`PAGE ${i + 1}/11 DPE texte`)));
    pages[1] = pageNumberCandidates(
      normalize(
        "PAGE 2/11 DPE SOMMAIRE : synthese Page 2/11, descriptif Page 3/11, equipements Page 4/11, recommandations Page 8/11"
      )
    );
    expect(pages[1].map((x) => `${x.numero}/${x.total}`)).toEqual(["2/11", "3/11", "4/11", "8/11"]);
    const series = findPrintedPageSeries(pages, 1, 11, 1);
    expect(series).toMatchObject({ total: 11, manquants: [] });
    expect(series!.vus.map((v) => `${v.numero}@${v.page}`)).toEqual(Array.from({ length: 11 }, (_, i) => `${i + 1}@${i + 1}`));
    expect(isPageOrderBroken(pages, 1, 11)).toBe(false);
    // The reference to a page coming BEFORE (« voir Page 1/11 » on page 5): page 5 keeps 5, nothing is missing.
    const crossReference = pages.map((p) => [...p]);
    crossReference[4] = pageNumberCandidates(normalize("voir aussi Page 1/11. PAGE 5/11 DPE"));
    expect(findPrintedPageSeries(crossReference, 1, 11, 1)!.vus.map((v) => `${v.numero}@${v.page}`)).toEqual(
      Array.from({ length: 11 }, (_, i) => `${i + 1}@${i + 1}`)
    );
    expect(isPageOrderBroken(crossReference, 1, 11)).toBe(false);
    // The reference at the top of the LAST page: it keeps 11 (it came out « il manque peut-être la dernière page »).
    const lastPage = pages.map((p) => [...p]);
    lastPage[10] = pageNumberCandidates(normalize("voir Page 1/11 pour la synthese. PAGE 11/11 DPE"));
    expect(findPrintedPageSeries(lastPage, 1, 11, 1)!.manquants).toEqual([]);
    // A page citing two larger numbers at the top (« Page 2/11 et Page 9/11 » on page 6) keeps 6.
    const citations = pages.map((p) => [...p]);
    citations[5] = pageNumberCandidates(normalize("voir Page 2/11 et Page 9/11. PAGE 6/11 DPE"));
    expect(findPrintedPageSeries(citations, 1, 11, 1)!.vus.find((v) => v.page === 6)?.numero).toBe(6);
    // Truly shuffled pages (one number per page) stay out of order.
    const shuffled = pages.map((p) => [...p]);
    [shuffled[3], shuffled[4]] = [shuffled[4], shuffled[3]];
    expect(isPageOrderBroken(shuffled, 1, 11)).toBe(true);
    expect(findPrintedPageSeries(shuffled, 1, 11, 1)).toBeNull();
  });

  /**
   * ⚠ KNOWN LIMIT of the « celui qui continue la série » rule: a CONTENTS
   * page moved out of place (page 2, citing 3, 4 and 8, bound
   * after page 3) takes the first continuing number (4) instead of its own
   * (2): the disorder is not seen, page 2 is called « numéro non lu ».
   * No case in the portfolio; the portfolio bench would catch it.
   */
  it("limit: a moved contents page is not seen as disorder (it takes the continuing number)", () => {
    const pages = Array.from({ length: 11 }, (_, i) => pageNumberCandidates(normalize(`PAGE ${i + 1}/11 DPE texte`)));
    pages[1] = pageNumberCandidates(
      normalize(
        "PAGE 2/11 DPE SOMMAIRE : synthese Page 2/11, descriptif Page 3/11, equipements Page 4/11, recommandations Page 8/11"
      )
    );
    const shuffled = pages.map((p) => [...p]);
    [shuffled[1], shuffled[2]] = [shuffled[2], shuffled[1]];
    expect(isPageOrderBroken(shuffled, 1, 11)).toBe(false);
    expect(findPrintedPageSeries(shuffled, 1, 11, 1)!.manquants).toEqual([2]);
  });

  /**
   * ⚠⚠ A CONTENTS PAGE WITHOUT ITS OWN NUMBER TAKES NO NUMBER
   * (sixth round, T6-B1): page 2 of the DPE of 6587, whose « Page 2/11 » was
   * not read and which cites 3, 4 and 8, took 3 (the first continuing
   * number); the real page 3 became a duplicate and a complete report
   * came out « il manque au moins 1 page entre les pages 1 et 3 sur 11 ». It
   * is now a text page between two read numbers: credited, « numéro
   * non lu : 2 », nothing is missing.
   */
  it("a contents page WITHOUT its own number takes no number: the series stays whole, the page is « numéro non lu »", () => {
    const pages = Array.from({ length: 11 }, (_, i) => pageNumberCandidates(normalize(`PAGE ${i + 1}/11 DPE texte`)));
    pages[1] = pageNumberCandidates(
      normalize("DPE SOMMAIRE : descriptif Page 3/11, equipements Page 4/11, recommandations Page 8/11")
    );
    expect(pages[1].map((x) => `${x.numero}/${x.total}`)).toEqual(["3/11", "4/11", "8/11"]);
    const series = findPrintedPageSeries(pages, 1, 11, 1)!;
    expect(series.vus.map((v) => `${v.numero}@${v.page}`)).toEqual([
      "1@1",
      "3@3",
      "4@4",
      "5@5",
      "6@6",
      "7@7",
      "8@8",
      "9@9",
      "10@10",
      "11@11",
    ]);
    expect(series.manquants).toEqual([2]);
    expect(isPageOrderBroken(pages, 1, 11)).toBe(false);
    // And page 2, a text page between 1 and 3, counts: nothing is missing.
    const judgedPages: CreditablePage[] = Array.from({ length: 11 }, (_, i) => ({
      page: i + 1,
      numerotee: i !== 1,
      creditable: false,
    }));
    const d = computePhysicalPageShortfall(series, judgedPages);
    expect(d.manque).toBe(0);
    expect(d.illisibles).toEqual([2]);
    // A page carrying only ONE candidate always keeps it, even far from the last number (a page is missing before it).
    const gap = pages.map((p) => [...p]);
    gap[1] = pageNumberCandidates(normalize("PAGE 2/11 DPE texte"));
    const withoutPage4 = [gap[0], gap[1], gap[2], gap[4], gap[5]];
    expect(findPrintedPageSeries(withoutPage4, 1, 5, 1)!.vus.map((v) => `${v.numero}@${v.page}`)).toEqual([
      "1@1",
      "2@2",
      "3@3",
      "5@4",
      "6@5",
    ]);
    // A reference to an earlier page next to the following number keeps that number (the fifth-round rule).
    const crossReference = gap.map((p) => [...p]);
    crossReference[4] = pageNumberCandidates(normalize("voir aussi Page 1/11. PAGE 5/11 DPE"));
    expect(findPrintedPageSeries(crossReference, 1, 11, 1)!.manquants).toEqual([]);
  });

  /**
   * ⚠ A PAGE DUPLICATED IN BINDING DOES NOT HIDE A BROKEN ORDER (sixth round):
   * a report whose pages are shuffled AND one page of which appears twice
   * was no longer held as « ordre cassé » (a number on two pages
   * meant « liste répétée »): no series, no disorder flagged, « complet
   * par rubriques » silently. A number recurring on two
   * CONSECUTIVE pages is a duplicated page; a repeated list brings its
   * numbers back on non-consecutive pages.
   */
  it("shuffled pages with one duplicated stay « order broken »; a repeated list stays a list", () => {
    const page = (k: number) => pageNumberCandidates(normalize(`PAGE ${k}/6 DPE texte`));
    // 1, 3, 2, 4, 4, 5, 6: page 4 bound twice, and pages 2 and 3 swapped.
    const shuffledWithDuplicate = [page(1), page(3), page(2), page(4), page(4), page(5), page(6)];
    expect(isPageOrderBroken(shuffledWithDuplicate, 1, 7)).toBe(true);
    expect(findOutOfOrderNumbering(shuffledWithDuplicate, 1, 7)).toEqual({
      total: 6,
      forme: "Page k/N",
      numeros: [1, 2, 3, 4, 5, 6],
    });
    expect(findPrintedPageSeries(shuffledWithDuplicate, 1, 7, 1)).toBeNull();
    // A duplicated page without shuffling: the series is whole, it is not disorder.
    const duplicated = [page(1), page(2), page(3), page(3), page(4), page(5), page(6)];
    expect(isPageOrderBroken(duplicated, 1, 7)).toBe(false);
    expect(findPrintedPageSeries(duplicated, 1, 7, 1)!.manquants).toEqual([]);
    // A « 1/2, 2/2 » list repeated on five pages: its numbers recur on non-consecutive pages, it is not disorder.
    const list = pageNumberCandidates(normalize("ANNEXE : ASSURANCE XY 2024 1/2 ASSURANCE XY 2024 2/2"));
    expect(
      isPageOrderBroken(
        Array.from({ length: 5 }, () => list),
        1,
        5
      )
    ).toBe(false);
  });

  it("« 03/25 » repeated on every page (6273) makes no series", () => {
    const page = pageNumberCandidates(normalize("DOSSIER : QC HADDOUCHE 01234 03/25 CETTE PAGE"));
    expect(page).toEqual([]);
    expect(
      findPrintedPageSeries(
        Array.from({ length: 12 }, () => page),
        1,
        12,
        1
      )
    ).toBeNull();
  });

  it("an « x/y » in the middle of a long page is neither header nor footer: ignored", () => {
    const t = `${"A ".repeat(300)}3 /7 ${"B ".repeat(300)}`;
    expect(pairs(t)).toEqual([]);
  });
});

/**
 * ⚠⚠ A PAGE NUMBER EATEN BY OCR (fifth round, decision 13): the most
 * direct OCR sign. The strings reproduce, with fictitious values, the
 * footers of the electrical report and the OCR asbestos report of 6718.
 */
describe("hasGarbledPageNumber: the numbers OCR swallowed", () => {
  const footer = (s: string) =>
    `${"TEXTE DU RAPPORT ".repeat(40)}COMPAGNIE D'ASSURANCE : ASSUREUR EXEMPLE N' 12345678 ${s} RAPPORT DU : 17/02/2021`;
  it.each([
    ["L/6", 6],
    ["3/O", 6],
    ["S/6", 6],
    ["6/O", 6],
    ["2/L0", 10],
    ["5/L0", 10],
    ["1O/10", 10],
  ])("⚠ « %s » en pied d'une page du rapport (total %i) est un numéro mangé", (s, total) => {
    expect(hasGarbledPageNumber(normalize(footer(s)), total)).toBe(true);
    // And it is not a candidate: no series uses it.
    expect(pairs(footer(s))).toEqual([]);
  });

  it("what is not one: another total, a letter outside O I L S, a real number, the middle of the page, a forbidden word before", () => {
    expect(hasGarbledPageNumber(normalize(footer("L/8")), 6)).toBe(false);
    expect(hasGarbledPageNumber(normalize(footer("3/TO")), 10)).toBe(false);
    expect(hasGarbledPageNumber(normalize(footer("E/RO")), 10)).toBe(false);
    expect(hasGarbledPageNumber(normalize(footer("3/6")), 6)).toBe(false);
    expect(hasGarbledPageNumber(normalize(footer("9/O")), 6)).toBe(false);
    expect(hasGarbledPageNumber(normalize(`${"A ".repeat(300)}3/O ${"B ".repeat(300)}`), 6)).toBe(false);
    expect(hasGarbledPageNumber(normalize(footer("ZONE S/6")), 6)).toBe(false);
    // A page of a native report never carries one (measured on the portfolio: only 6718).
    expect(
      hasGarbledPageNumber(normalize("PAGE 3/11 DPE DIAGNOSTIC DE PERFORMANCE ENERGETIQUE (LOGEMENT) ETABLI LE : 05/08/2026"), 11)
    ).toBe(false);
  });
});

describe("real forms give the right pair", () => {
  it.each([
    ["Page 3 sur 11", "3/11", "Page k sur N"],
    ["Page 3/11", "3/11", "Page k/N"],
    ["PAGE 3 / 16", "3/16", "Page k / N"],
    ["3 / 10 pages", "3/10", "k / N pages"],
    ["3 /7", "3/7", "k /N"],
    ["3/17", "3/17", "k/N"],
    ["3 / 10", "3/10", "k / N"],
    ["1 2 3 4 5 / 10", "5/10", "k / N"],
    ["Page   1 / 13", "1/13", "Page k / N"],
    ["1 / 9 pages", "1/9", "k / N pages"],
    ["Réf. 001XY123456 Page 2/11", "2/11", "Page k/N"],
  ])("⚠ « %s » rend %s (%s)", (s, expected, form) => {
    const c = pageNumberCandidates(normalize(s));
    expect(c.map((x) => `${x.numero}/${x.total}`)).toEqual([expected]);
    expect(c[0].forme).toBe(form);
  });

  it("« 1 /10 » around character 430 is in the page header", () => {
    const t = `${"MOT ".repeat(107)}1 /10 ${"X ".repeat(400)}`;
    const c = pageNumberCandidates(normalize(t));
    expect(c.map((x) => `${x.numero}/${x.total}`)).toEqual(["1/10"]);
    expect(c[0].ou).toBe("tete");
  });

  it("« 1/32 » in the footer of a long page is read", () => {
    const t = `${"X ".repeat(900)}1/32`;
    const c = pageNumberCandidates(normalize(t));
    expect(c.map((x) => `${x.numero}/${x.total}`)).toEqual(["1/32"]);
    expect(c[0].ou).toBe("pied");
  });

  it("the same pair read twice on a page counts once", () => {
    expect(pairs("Page 1/11 ... 1/11")).toEqual(["1/11"]);
  });
});

describe("the series of a report", () => {
  /**
   * ⚠⚠ THE DPE OF 6141: the report's « Page 1/13 » and the bound file's « PAGE k / 16 »
   * live together on the same pages. The report's series is not the longest
   * one, it is the one whose number 1 is on the title
   * page (p.3, under « Diagnostic de performance énergétique (logement) »).
   */
  const DPE_6141: PageNumberCandidate[][] = [
    candidate([1, 16]),
    candidate([2, 16]),
    ...Array.from({ length: 13 }, (_, i) => candidate([i + 1, 13], [i + 3, 16])),
    candidate([16, 16]),
  ];

  it("two series (13 and 16): the title page picks the report's", () => {
    const s = findPrintedPageSeries(DPE_6141, 1, 16, 3);
    expect(s).not.toBeNull();
    expect(s!.total).toBe(13);
    expect(s!.vus.map((v) => v.numero)).toEqual(Array.from({ length: 13 }, (_, i) => i + 1));
    expect(s!.vus[0]).toEqual({ numero: 1, page: 3 });
    expect(s!.pagePremiere).toBe(3);
    expect(s!.pageDerniere).toBe(15);
    expect(s!.manquants).toEqual([]);
  });

  it("without a title page to break the tie, the longest series wins", () => {
    const s = findPrintedPageSeries(DPE_6141, 1, 16, 1);
    expect(s!.total).toBe(16);
  });

  it("two numbers on two pages make a series; a single repeated number does not", () => {
    expect(findPrintedPageSeries([candidate([1, 4]), candidate([2, 4])], 1, 2, 1)?.total).toBe(4);
    expect(findPrintedPageSeries([candidate([2, 4]), candidate([2, 4])], 1, 2, 1)).toBeNull();
    expect(findPrintedPageSeries([candidate([1, 4], [2, 4])], 1, 1, 1)).toBeNull();
  });

  it("the series is read on the requested pages only", () => {
    const pages = [candidate([1, 3]), candidate([2, 3]), candidate([3, 3]), candidate([1, 5]), candidate([2, 5])];
    expect(findPrintedPageSeries(pages, 4, 5, 4)?.total).toBe(5);
    expect(findPrintedPageSeries(pages, 1, 3, 1)?.total).toBe(3);
  });

  it("missing numbers are those from 1 to the total that no page carries", () => {
    const s = findPrintedPageSeries([candidate([2, 11]), candidate([3, 11]), candidate([6, 11])], 1, 3, 1);
    expect(s!.manquants).toEqual([1, 4, 5, 7, 8, 9, 10, 11]);
    expect(s!.pagePremiere).toBe(1);
    expect(s!.pageDerniere).toBe(3);
  });

  it("the form is the one of the first page carrying number 1", () => {
    const pages: PageNumberCandidate[][] = [
      [{ numero: 1, total: 7, ou: "tete", forme: "k /N" }],
      [{ numero: 2, total: 7, ou: "tete", forme: "k /N" }],
    ];
    expect(findPrintedPageSeries(pages, 1, 2, 1)!.forme).toBe("k /N");
  });

  /**
   * ⚠ SHUFFLED PAGES: the numbers are there, but not in page
   * order. No series is kept, and the `ordreCasse` fact says so.
   */
  it("out-of-order numbers make no series, and isPageOrderBroken says so", () => {
    const shuffled = [candidate([1, 10]), candidate([3, 10]), candidate([2, 10]), candidate([4, 10])];
    expect(findPrintedPageSeries(shuffled, 1, 4, 1)).toBeNull();
    expect(isPageOrderBroken(shuffled, 1, 4)).toBe(true);
  });

  it("when another monotone series exists, it is kept and nothing is broken", () => {
    const pages = [candidate([1, 10], [1, 4]), candidate([3, 10], [2, 4]), candidate([2, 10], [3, 4])];
    expect(findPrintedPageSeries(pages, 1, 3, 1)?.total).toBe(4);
    expect(isPageOrderBroken(pages, 1, 3)).toBe(false);
  });

  /**
   * ⚠⚠ THE SECOND RISK REPORT OF THE 6141 BUNDLE (p.290-402) is followed
   * by a global technical diagnosis that the split does not separate: its
   * « 20 /102 » to « 102 /102 » (83 numbers) beat the « Page 2/11 »
   * to « 7/11 » of the risk report (6 numbers). A report's series
   * starts near its title page: proximity decides,
   * before the count of numbers.
   */
  it("the series closest to the title page beats the most numerous one (6141, second ERP)", () => {
    const erp: PageNumberCandidate[][] = [
      [], // p.290, title page without a number
      ...[2, 3, 4, 5, 6, 7].map((k) => candidate([k, 11])), // p.291-296
      [],
      [],
      [],
      [], // p.297-300, maps as images
      ...Array.from({ length: 19 }, () => [] as PageNumberCandidate[]), // p.301-319: the DTG, not numbered yet
      ...Array.from({ length: 83 }, (_, i) => [{ numero: 20 + i, total: 102, ou: "tete" as const, forme: "k /N" }]), // p.320-402
    ];
    const s = findPrintedPageSeries(erp, 1, erp.length, 1);
    expect(s!.total).toBe(11);
    expect(s!.vus.map((v) => v.numero)).toEqual([2, 3, 4, 5, 6, 7]);
    expect(s!.manquants).toEqual([1, 8, 9, 10, 11]);
  });

  it("at equal distance, the most distinct numbers; a series entirely before the title page loses", () => {
    // Two series starting on the title page: the longest.
    const two = [candidate([1, 2], [1, 5]), candidate([2, 2], [2, 5]), candidate([3, 5])];
    expect(findPrintedPageSeries(two, 1, 3, 1)?.total).toBe(5);
    // Cover pages numbered k/6 BEFORE the title page (6273) are not the report.
    const coverPage = [...[1, 2, 3, 4, 5, 6].map((k) => candidate([k, 6])), ...[1, 2, 3].map((k) => candidate([k, 11]))];
    expect(findPrintedPageSeries(coverPage, 1, 9, 7)?.total).toBe(11);
  });

  /**
   * ⚠⚠ A SERIES ENTIRELY BEFORE THE TITLE PAGE IS NEVER THE
   * REPORT'S (second round of 14/09/2026). 6273: six cover pages « 1 /6 »
   * to « 6 /6 », then the DPE reduced to its title page « Page 1/11 » (p.7); the
   * cover pages' series came out COMPLETE, and the DPE missing ten pages
   * with it. « Page 1/11 » numbers the report: ten pages are missing.
   */
  it("numbered cover pages BEFORE the title page do not make the series of a report reduced to its title (6273)", () => {
    const sixCoverPages = [1, 2, 3, 4, 5, 6].map((k) => [{ numero: k, total: 6, ou: "tete" as const, forme: "k /N" }]);
    const s = findPrintedPageSeries([...sixCoverPages, candidate([1, 11])], 1, 7, 7);
    expect(s).not.toBeNull();
    expect(s!.total).toBe(11);
    expect(s!.vus).toEqual([{ numero: 1, page: 7 }]);
    expect(s!.manquants).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    // Without an explicit « Page 1/N » on the title page, no series: the cover does not count, nor does the title.
    expect(findPrintedPageSeries([...sixCoverPages, [{ numero: 1, total: 11, ou: "tete", forme: "k /N" }]], 1, 7, 7)).toBeNull();
    expect(findPrintedPageSeries([...sixCoverPages, []], 1, 7, 7)).toBeNull();
  });

  /**
   * ⚠⚠ THE DPE OF 6141 REDUCED TO ITS TITLE PAGE (p.3), behind the cover
   * and the summary numbered « Page 1/16 », « Page 2/16 »: page 3 prints
   * « Page 1/13 » (the report) AND « Page 3/16 » (the bound file). Series
   * 16 (three numbers, monotone) won, and the card said « il annonce
   * 16 pages, nous en trouvons 3 »: right verdict, wrong figures. The
   * explicit series of the title page is what counts: « Page 1/13 », 12 pages
   * are missing.
   */
  it("an explicit « Page 1/13 » on the title page beats the bound file numbering that does not start on it (6141 p.1-3)", () => {
    const s = findPrintedPageSeries(DPE_6141.slice(0, 3), 1, 3, 3);
    expect(s!.total).toBe(13);
    expect(s!.vus).toEqual([{ numero: 1, page: 3 }]);
    expect(s!.manquants).toHaveLength(12);
    // The whole file: series 13 is a group starting on the title page, as before.
    expect(findPrintedPageSeries(DPE_6141, 1, 16, 3)!.vus).toHaveLength(13);
    // But if pages FOLLOW the title page with another total, we do not decide (series 16 stays).
    expect(
      findPrintedPageSeries(
        DPE_6141.slice(0, 4).map((c, i) => (i === 3 ? candidate([4, 16]) : c)),
        1,
        4,
        3
      )!.total
    ).toBe(16);
  });

  /**
   * ⚠ TWO SERIES ENTIRELY BEFORE THE TITLE PAGE: both are
   * discarded (and the criteria comparison stays a number, never
   * NaN: in the first round, insertion order chose).
   */
  it("two series entirely before the title page: none is kept, whatever the candidate order", () => {
    const pages: PageNumberCandidate[][] = [
      [
        { numero: 1, total: 2, ou: "tete", forme: "k/N" },
        { numero: 1, total: 3, ou: "page", forme: "Page k/N" },
      ],
      [
        { numero: 2, total: 2, ou: "tete", forme: "k/N" },
        { numero: 2, total: 3, ou: "page", forme: "Page k/N" },
      ],
      [{ numero: 3, total: 3, ou: "page", forme: "Page k/N" }],
      [],
    ];
    expect(findPrintedPageSeries(pages, 1, 4, 4)).toBeNull();
    expect(
      findPrintedPageSeries(
        pages.map((c) => [...c].reverse()),
        1,
        4,
        4
      )
    ).toBeNull();
    // With the title page first (p.1), the most numerous wins in both orders.
    expect(findPrintedPageSeries(pages, 1, 4, 1)!.total).toBe(3);
    expect(
      findPrintedPageSeries(
        pages.map((c) => [...c].reverse()),
        1,
        4,
        1
      )!.total
    ).toBe(3);
  });

  /**
   * ⚠⚠ THE REPORT REDUCED TO ITS TITLE PAGE (the case the agency feared): a
   * single page, « Page 1/11 ». A single number makes a series when the mention
   * is explicit, alone on the title page, with no other total in the
   * report; a plain header « 1 /4 » does not.
   */
  it("« Page 1/11 » alone on the title page makes a single-number series", () => {
    const single = findPrintedPageSeries([candidate([1, 11])], 1, 1, 1);
    expect(single).toEqual({
      total: 11,
      vus: [{ numero: 1, page: 1 }],
      manquants: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
      forme: "Page k/N",
      pagePremiere: 1,
      pageDerniere: 1,
    });
    // Followed by unnumbered pages: the series holds, the shortfall is counted elsewhere.
    expect(findPrintedPageSeries([candidate([1, 11]), [], []], 1, 3, 1)?.total).toBe(11);
    // « 1 / 10 pages » (ERRIAL) counts too.
    expect(findPrintedPageSeries([[{ numero: 1, total: 10, ou: "pages", forme: "k / N pages" }]], 1, 1, 1)?.total).toBe(10);
  });

  it("but not a bare « 1 /4 », nor two candidates on the title page, nor another total in the report", () => {
    expect(findPrintedPageSeries([[{ numero: 1, total: 4, ou: "tete", forme: "k /N" }]], 1, 1, 1)).toBeNull();
    expect(findPrintedPageSeries([candidate([1, 11], [1, 2])], 1, 1, 1)).toBeNull();
    expect(findPrintedPageSeries([candidate([1, 11]), candidate([1, 3])], 1, 2, 1)).toBeNull();
    // Number 1 must be on the title page, not elsewhere.
    expect(findPrintedPageSeries([[], candidate([1, 11])], 1, 2, 1)).toBeNull();
  });

  /**
   * ⚠⚠ THE SERIES OVERFLOWS THE DELIMITED REPORT: the page just before carries a
   * smaller number of the same series (a title page left in the previous
   * report), or the page just after carries a larger one. This is the
   * third angle of the « incomplet » verdict: the split is at fault.
   */
  it("pageSeriesOverflowsReport: the neighbouring page carries the rest of the numbering", () => {
    const pages = [candidate([1, 11]), ...[2, 3, 4].map((k) => candidate([k, 11])), candidate([5, 11]), candidate([1, 3])];
    const s = findPrintedPageSeries(pages, 2, 4, 2)!;
    expect(s.vus.map((v) => v.numero)).toEqual([2, 3, 4]);
    expect(pageSeriesOverflowsReport(pages, s, 2, 4)).toEqual({ avant: true, apres: true });
    // Another series behind (« 1/3 » of the next surface) does not count.
    expect(pageSeriesOverflowsReport(pages, s, 2, 5)).toEqual({ avant: true, apres: false });
    // At the start of the file, nothing before; a smaller number behind does not count.
    const lone = findPrintedPageSeries(pages, 1, 5, 1)!;
    expect(pageSeriesOverflowsReport(pages, lone, 1, 5)).toEqual({ avant: false, apres: false });
  });
});

describe("the physical shortfall, on creditable pages", () => {
  /** A « numbers → pages » series written out plainly. */
  const series = (total: number, seen: Array<[number, number]>, form = "Page k/N") => ({
    total,
    vus: seen.map(([printedNumber, page]) => ({ numero: printedNumber, page })),
    manquants: pageNumberingGaps(
      seen.map(([n]) => n),
      total
    ),
    forme: form,
    pagePremiere: seen[0][1],
    pageDerniere: seen[seen.length - 1][1],
  });
  const title = (page: number) => ({ page, numerotee: true, creditable: false }) satisfies CreditablePage;
  const numbered = (page: number) => ({ page, numerotee: true, creditable: false }) satisfies CreditablePage;
  const text = (page: number) => ({ page, numerotee: false, creditable: false }) satisfies CreditablePage;
  const image = (page: number) => ({ page, numerotee: false, creditable: false, sansTexte: true }) satisfies CreditablePage;
  const foreign = (page: number) => ({ page, numerotee: false, creditable: false, etrangere: true }) satisfies CreditablePage;
  const header = (page: number) => ({ page, numerotee: false, creditable: true }) satisfies CreditablePage;
  const rest = (from: number, a: number, f: (p: number) => CreditablePage) =>
    Array.from({ length: a - from + 1 }, (_, i) => f(from + i));

  /**
   * ⚠⚠ THE ERP OF 6520 (pages 20 to 46): page 1 of the report is not
   * numbered (it is the title page), « Page 2/11 » to « Page 11/11 » on
   * pages 21 to 30, then the IAL sheets, an image page (36), the certificates
   * (43, 46). Nothing is missing: the title page stands for page 1.
   */
  it("6520 ERP: the unnumbered title page is credited, shortfall 0", () => {
    const s = series(
      11,
      Array.from({ length: 10 }, (_, i) => [i + 2, i + 21] as [number, number])
    );
    const pages = [
      title(20),
      ...rest(21, 30, numbered),
      ...rest(31, 35, text),
      image(36),
      ...rest(37, 42, text),
      foreign(43),
      text(44),
      text(45),
      foreign(46),
    ];
    const d = computePhysicalPageShortfall(s, pages);
    expect(d.manque).toBe(0);
    expect(d.ou).toEqual([]);
    expect(d.illisibles).toEqual([1]);
    expect(d.modeOCR).toBe(false);
    // ⚠ The image of page 36 served no purpose: nothing was missing after 11/11.
    expect(d.imagesCreditees).toBe(0);
  });

  /**
   * ⚠⚠ THE ERP OF 6141 (pages 277 to 289): title p.277, « Page 2/10 » to
   * « 9/10 » p.278 to 285, then four image pages (the maps). Page 10
   * is one of those images: nothing is missing, one image was used.
   */
  it("6141 ERP: image pages are credited, shortfall 0", () => {
    const s = series(
      10,
      Array.from({ length: 8 }, (_, i) => [i + 2, i + 278] as [number, number])
    );
    const pages = [title(277), ...rest(278, 285, numbered), ...rest(286, 289, image)];
    const d = computePhysicalPageShortfall(s, pages);
    expect(d.manque).toBe(0);
    expect(d.illisibles).toEqual([1, 10]);
    expect(d.imagesCreditees).toBe(1);
  });

  /**
   * ⚠⚠ THE DPE OF 6587 CUT AT 5/11: this is the case the agency saw. Six pages
   * are missing after page 5.
   */
  it("DPE cut at 5/11: 6 pages missing after page 5", () => {
    const s = series(11, [
      [1, 1],
      [2, 2],
      [3, 3],
      [4, 4],
      [5, 5],
    ]);
    const d = computePhysicalPageShortfall(s, rest(1, 5, numbered));
    expect(d.manque).toBe(6);
    expect(d.ou).toEqual(["après la page 5 sur 11"]);
    expect(d.illisibles).toEqual([]);
  });

  /**
   * ⚠⚠ THE SAME DPE FOLLOWED BY SIX FOREIGN PAGES (certificates, insurance):
   * they do not replace pages 6 to 11. The judge of design 1 had
   * seen this case declared complete because sheets were counted.
   */
  it("following certificates do not fill the gap: still 6", () => {
    const s = series(11, [
      [1, 1],
      [2, 2],
      [3, 3],
      [4, 4],
      [5, 5],
    ]);
    const pages = [...rest(1, 5, numbered), text(6), text(7), foreign(8), foreign(9), text(10), text(11)];
    const d = computePhysicalPageShortfall(s, pages);
    expect(d.manque).toBe(6);
    expect(d.ou).toEqual(["après la page 5 sur 11"]);
  });

  it("pages carrying the report banner do fill the gap", () => {
    const s = series(11, [
      [1, 1],
      [2, 2],
      [3, 3],
      [4, 4],
      [5, 5],
    ]);
    const pages = [...rest(1, 5, numbered), ...rest(6, 11, header)];
    const d = computePhysicalPageShortfall(s, pages);
    expect(d.manque).toBe(0);
    expect(d.illisibles).toEqual([6, 7, 8, 9, 10, 11]);
  });

  it("a gap from 3 to 9: 5 pages missing between pages 3 and 9", () => {
    const s = series(11, [
      [1, 1],
      [2, 2],
      [3, 3],
      [9, 4],
      [10, 5],
      [11, 6],
    ]);
    const d = computePhysicalPageShortfall(s, rest(1, 6, numbered));
    expect(d.manque).toBe(5);
    expect(d.ou).toEqual(["entre les pages 3 et 9 sur 11"]);
  });

  /**
   * ⚠ THE TECHNICAL SHEET AS IMAGES: between « 6/11 » and « 11/11 », four pages
   * without text. Nothing is physically missing; four images were used, and that is
   * what the verdict will read to say « à vérifier » if the section is missing.
   */
  it("technical sheet as images: shortfall 0, four images credited", () => {
    const s = series(11, [
      [1, 1],
      [2, 2],
      [3, 3],
      [4, 4],
      [5, 5],
      [6, 6],
      [11, 11],
    ]);
    const pages = [...rest(1, 6, numbered), ...rest(7, 10, image), numbered(11)];
    const d = computePhysicalPageShortfall(s, pages);
    expect(d.manque).toBe(0);
    expect(d.imagesCreditees).toBe(4);
    expect(d.illisibles).toEqual([7, 8, 9, 10]);
  });

  it("text pages BETWEEN two read numbers are credited by position", () => {
    const s = series(11, [
      [1, 1],
      [2, 2],
      [3, 3],
      [4, 4],
      [9, 9],
      [10, 10],
      [11, 11],
    ]);
    const pages = [...rest(1, 4, numbered), ...rest(5, 8, text), ...rest(9, 11, numbered)];
    expect(computePhysicalPageShortfall(s, pages).manque).toBe(0);
  });

  it("but a foreign page between two numbers is never credited", () => {
    const s = series(11, [
      [1, 1],
      [2, 2],
      [3, 3],
      [4, 4],
      [9, 9],
      [10, 10],
      [11, 11],
    ]);
    const pages = [...rest(1, 4, numbered), text(5), foreign(6), foreign(7), text(8), ...rest(9, 11, numbered)];
    const d = computePhysicalPageShortfall(s, pages);
    expect(d.manque).toBe(2);
    expect(d.ou).toEqual(["entre les pages 4 et 9 sur 11"]);
  });

  /** A text page without ANY « x/y » candidate (an OCR sign when it sits between two read numbers). */
  const silentPage = (page: number) =>
    ({ page, numerotee: false, creditable: false, sansCandidat: true }) satisfies CreditablePage;
  /** A page whose number was eaten by OCR (« 3/O », « S/6 »): the most direct OCR sign. */
  const garbled = (page: number) =>
    ({ page, numerotee: false, creditable: false, sansCandidat: true, numeroMange: true }) satisfies CreditablePage;

  /**
   * ⚠⚠ THE ELECTRICAL REPORT OF 6718 (OCR): « 2/6 » and « 4/6 » read; pages 1,
   * 3, 5 and 6 carry « L/6 », « 3/O », « S/6 », « 6/O »: the numbers eaten
   * by OCR. A real report numbers all its pages: every page outside the
   * envelope counts.
   */
  it("6718 electrical: a number garbled by OCR sets OCR mode, which credits bannerless trailing pages", () => {
    const s = series(6, [
      [2, 2],
      [4, 4],
    ]);
    const pages = [{ ...title(1), numeroMange: true }, numbered(2), garbled(3), numbered(4), garbled(5), garbled(6)];
    const d = computePhysicalPageShortfall(s, pages);
    expect(d.modeOCR).toBe(true);
    expect(d.manque).toBe(0);
    expect(d.illisibles).toEqual([1, 3, 5, 6]);
  });

  /**
   * ⚠⚠ OCR MODE IS ONLY SET ON OCR SIGNS (decision 13 of
   * 14/09/2026, fifth round): a single missing number is not one.
   * Set as soon as an unnumbered text page sat between two read
   * numbers, it credited every text page outside the envelope, even the six pages
   * of another untitled document following a truncated report: nothing
   * was claimed any more (false silence, T5-M2b).
   */
  it("a single unnumbered page between two read numbers does not set OCR mode: following foreign pages fill nothing", () => {
    const s = series(11, [
      [1, 1],
      [2, 2],
      [4, 4],
      [5, 5],
    ]);
    // Page 3 lost its number (reference, number not read), then six text pages of another document.
    const pages = [title(1), numbered(2), text(3), numbered(4), numbered(5), ...rest(6, 11, text)];
    const d = computePhysicalPageShortfall(s, pages);
    expect(d.modeOCR).toBe(false);
    expect(d.manque).toBe(6);
    expect(d.ou).toEqual(["après la page 5 sur 11"]);
    // Even with a silent page (no candidate at all): a single number is missing, it is not an OCR sign.
    expect(
      computePhysicalPageShortfall(s, [title(1), numbered(2), silentPage(3), numbered(4), numbered(5), ...rest(6, 11, text)])
        .modeOCR
    ).toBe(false);
  });

  it("two text pages without any candidate between two read numbers: it is OCR (6718 asbestos, 4/10 and 8/10 read)", () => {
    const s = series(10, [
      [4, 4],
      [8, 8],
    ]);
    const pages = [
      title(1),
      text(2),
      text(3),
      numbered(4),
      silentPage(5),
      silentPage(6),
      silentPage(7),
      numbered(8),
      text(9),
      text(10),
    ];
    const d = computePhysicalPageShortfall(s, pages);
    expect(d.modeOCR).toBe(true);
    expect(d.manque).toBe(0);
    expect(d.illisibles).toEqual([1, 2, 3, 5, 6, 7, 9, 10]);
    // Two pages between two numbers, but carrying candidates (references): not an OCR sign.
    expect(
      computePhysicalPageShortfall(s, [
        title(1),
        text(2),
        text(3),
        numbered(4),
        text(5),
        text(6),
        text(7),
        numbered(8),
        text(9),
        text(10),
      ]).modeOCR
    ).toBe(false);
  });

  it("without a text page between two numbers, no OCR mode: the tail is missing", () => {
    const s = series(6, [
      [2, 2],
      [3, 3],
      [4, 4],
    ]);
    const pages = [title(1), numbered(2), numbered(3), numbered(4), text(5), text(6)];
    const d = computePhysicalPageShortfall(s, pages);
    expect(d.modeOCR).toBe(false);
    expect(d.manque).toBe(2);
    expect(d.ou).toEqual(["après la page 4 sur 6"]);
  });

  /**
   * ⚠ THE LAST PAGE COUNTING FOR THE REPORT (fifth round): when the
   * last numbers are credited to unnumbered pages, the report
   * stops at the last of those pages, and the line « le rapport lui-même
   * occupe les pages X à Y » is bounded by it (the risk report p.290-300 of the
   * 6141 bundle is followed by 151 pages of another document).
   */
  it("lastCreditedPage: the last number read, or the last image used", () => {
    // 6141 second ERP: title 290, Page 2/11 to 7/11 on 291-296, four map images 297-300, then another document (text).
    const s = series(
      11,
      Array.from({ length: 6 }, (_, i) => [i + 2, i + 291] as [number, number])
    );
    const pages = [title(290), ...rest(291, 296, numbered), ...rest(297, 300, image), ...rest(301, 310, text)];
    const d = computePhysicalPageShortfall(s, pages);
    expect(d.manque).toBe(0);
    expect(d.dernierePageCreditee).toBe(300);
    expect(
      computePhysicalPageShortfall(s, [
        title(290),
        ...rest(291, 296, numbered),
        ...rest(297, 300, image),
        ...rest(301, 310, foreign),
      ]).dernierePageCreditee
    ).toBe(300);
    // Complete numbering up to the total: the page of the last number.
    expect(
      computePhysicalPageShortfall(
        series(
          11,
          Array.from({ length: 11 }, (_, i) => [i + 1, i + 23] as [number, number])
        ),
        rest(23, 33, numbered)
      ).dernierePageCreditee
    ).toBe(33);
    // Pages are missing after the last number read: we do not know where the report stops.
    expect(
      computePhysicalPageShortfall(
        series(11, [
          [1, 1],
          [2, 2],
          [3, 3],
        ]),
        rest(1, 3, numbered)
      ).dernierePageCreditee
    ).toBeNull();
    // A single image is enough to fill « 10/10 », but we do not know which of the four carries it: the report runs
    // up to the last image following without interruption (6141 first ERP, maps on 286 to 289).
    const s10 = series(
      10,
      Array.from({ length: 8 }, (_, i) => [i + 2, i + 278] as [number, number])
    );
    expect(
      computePhysicalPageShortfall(s10, [title(277), ...rest(278, 285, numbered), ...rest(286, 289, image)]).dernierePageCreditee
    ).toBe(289);
    expect(
      computePhysicalPageShortfall(s10, [title(277), ...rest(278, 285, numbered), image(286), text(287), image(288)])
        .dernierePageCreditee
    ).toBe(286);
  });

  it("electrical report pages 3 to 11 of 11: 2 pages missing before page 3", () => {
    const s = series(
      11,
      Array.from({ length: 9 }, (_, i) => [i + 3, i + 1] as [number, number])
    );
    const d = computePhysicalPageShortfall(s, rest(1, 9, numbered));
    expect(d.manque).toBe(2);
    expect(d.ou).toEqual(["avant la page 3 sur 11"]);
  });

  /**
   * ⚠ THE ERP OF 6520 TRUNCATED AT 6/11, followed by the IAL sheets (pages 31 to 42 of the
   * file, page 36 being an image): the sheets fill nothing, the
   * single image counts for one page. At least 4 pages are missing.
   */
  it("ERP truncated at 6/11 followed by IAL sheets: 4 pages missing after page 6", () => {
    const s = series(
      11,
      Array.from({ length: 5 }, (_, i) => [i + 2, i + 2] as [number, number])
    );
    const pages = [title(1), ...rest(2, 6, numbered), ...rest(7, 11, text), image(12), ...rest(13, 18, text)];
    const d = computePhysicalPageShortfall(s, pages);
    expect(d.manque).toBe(4);
    expect(d.ou).toEqual(["après la page 6 sur 11"]);
    expect(d.imagesCreditees).toBe(1);
  });

  it("a shortfall can spread over several zones, each named, and stored as code for the judge", () => {
    const s = series(10, [
      [3, 1],
      [4, 2],
      [8, 3],
    ]);
    const d = computePhysicalPageShortfall(s, rest(1, 3, numbered));
    expect(d.manque).toBe(2 + 3 + 2);
    expect(d.ou).toEqual(["avant la page 3 sur 10", "entre les pages 4 et 8 sur 10", "après la page 8 sur 10"]);
    // ⚠ Computed, never stored: the judge rereads the zone as code, BOUNDS included, never the sentence (sixth round).
    expect(d.zones).toEqual([
      { position: "avant", manque: 2, de: null, a: 3, total: 10 },
      { position: "entre", manque: 3, de: 4, a: 8, total: 10 },
      { position: "apres", manque: 2, de: 8, a: null, total: 10 },
    ]);
    expect(
      computePhysicalPageShortfall(
        series(11, [
          [1, 1],
          [2, 2],
        ]),
        rest(1, 2, numbered)
      ).zones
    ).toEqual([{ position: "apres", manque: 9, de: 2, a: null, total: 11 }]);
    expect(
      computePhysicalPageShortfall(
        series(2, [
          [1, 1],
          [2, 2],
        ]),
        rest(1, 2, numbered)
      ).zones
    ).toEqual([]);
  });

  /**
   * ⚠⚠ A SINGLE FUNCTION PUTS A ZONE INTO WORDS (sixth round, rule 13 bis):
   * the sentence stored in the index (`ou`) and the one the judge builds from
   * the bounds as code are the same, because they come from the same function.
   */
  it("missingZoneLabel is the only wording of a zone, and `ou` is only its trace", () => {
    expect(missingZoneLabel({ position: "avant", manque: 2, de: null, a: 3, total: 11 })).toBe("avant la page 3 sur 11");
    expect(missingZoneLabel({ position: "entre", manque: 5, de: 3, a: 9, total: 11 })).toBe("entre les pages 3 et 9 sur 11");
    expect(missingZoneLabel({ position: "apres", manque: 6, de: 5, a: null, total: 11 })).toBe("après la page 5 sur 11");
    const d = computePhysicalPageShortfall(
      series(10, [
        [3, 1],
        [4, 2],
        [8, 3],
      ]),
      rest(1, 3, numbered)
    );
    expect(d.ou).toEqual(d.zones.map(missingZoneLabel));
  });

  /**
   * ⚠⚠ NEVER « undefined » (decision 20, seventh round): a zone stored by
   * an intermediate state of the work, without its bounds, reads « dans le
   * rapport », whatever its position; one expected bound that is not
   * a number is enough.
   */
  it("a zone without bounds reads « dans le rapport », never « undefined »", () => {
    const unbounded = { position: "entre", manque: 2 } as unknown as MissingPageZone;
    expect(missingZoneLabel(unbounded)).toBe("dans le rapport");
    expect(missingZoneLabel({ position: "avant", manque: 2 } as unknown as MissingPageZone)).toBe("dans le rapport");
    expect(missingZoneLabel({ position: "apres", manque: 2 } as unknown as MissingPageZone)).toBe("dans le rapport");
    expect(missingZoneLabel({ position: "avant", manque: 2, de: null, a: null, total: 11 })).toBe("dans le rapport");
    expect(missingZoneLabel({ position: "entre", manque: 2, de: 3, a: null, total: 11 })).toBe("dans le rapport");
    expect(missingZoneLabel({ position: "apres", manque: 2, de: null, a: null, total: 11 })).toBe("dans le rapport");
    expect(missingZoneLabel({ position: "entre", manque: 2, de: 3, a: 9, total: Number.NaN })).toBe("dans le rapport");
    // Legitimately null bounds (before the first number, after the last) keep their sentence.
    expect(missingZoneLabel({ position: "avant", manque: 2, de: null, a: 3, total: 11 })).toBe("avant la page 3 sur 11");
    expect(missingZoneLabel({ position: "apres", manque: 6, de: 5, a: null, total: 11 })).toBe("après la page 5 sur 11");
  });
});

describe("the gaps of a numbering (the lease computation, unchanged)", () => {
  it("THE 6718 LEASE: « PAGE 1 » then « PAGE 8 », 2 to 7 are missing", () => {
    expect(pageNumberingGaps([1, 8])).toEqual([2, 3, 4, 5, 6, 7]);
  });

  it("a continuous sequence lacks nothing, even cut at the end", () => {
    expect(pageNumberingGaps([1, 2, 3, 4, 5, 6])).toEqual([]);
  });

  it("fewer than two numbers: unknown, nothing said", () => {
    expect(pageNumberingGaps([])).toEqual([]);
    expect(pageNumberingGaps([1])).toEqual([]);
    expect(pageNumberingGaps([0, -1])).toEqual([]);
  });

  it("with an announced total, gaps are searched from 1 to the total", () => {
    expect(pageNumberingGaps([2, 3, 4], 5)).toEqual([1, 5]);
    expect(pageNumberingGaps([2], 4)).toEqual([1, 3, 4]);
    expect(pageNumberingGaps([], 4)).toEqual([]);
  });

  it("pagesManquantesDuBail returns exactly the same as before", () => {
    const lease = (printedPages: Array<number | null> | null) =>
      ({ pagesImprimees: printedPages }) as unknown as Parameters<typeof missingLeasePages>[0];
    expect(missingLeasePages(lease([1, 8]))).toEqual([2, 3, 4, 5, 6, 7]);
    expect(missingLeasePages(lease([1, 2, 3, 4, 5, 6]))).toEqual([]);
    expect(missingLeasePages(lease([3, null, 1]))).toEqual([2]);
    expect(missingLeasePages(lease([]))).toEqual([]);
    expect(missingLeasePages(lease(null))).toEqual([]);
    expect(missingLeasePages(null)).toEqual([]);
  });
});
