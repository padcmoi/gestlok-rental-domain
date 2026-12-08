/**
 * ═══════════════════════════════════════════════════════════════════════════
 * THE ONLY READER OF A DOCUMENT'S PRINTED PAGE NUMBERING.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * The agency's order, 14/09/2026, facing the DPE card of file 6587 that pointed at
 * the first pages (the summary) of a bound file whose real DPE sits further
 * on: "you absolutely must check the completeness of every diagnostic
 * and raise an alert when one is incomplete."
 *
 * We do not count sheets, we read what the report prints. Counting the pages
 * of a file says nothing: a bound file holds several reports, our reading cap
 * cuts long files, and a cover page is not a report page. A report numbers its
 * pages (« Page 3/11 », « 3 /7 », « 3 / 10 pages »): a missing number can only
 * come from the document.
 *
 * A single reader (rule 13 bis). The lease already had its own
 * (`pagesManquantesDuBail`); the diagnostics needed one. Rather than two
 * diverging copies, everything goes through here: the lease delegates to
 * `pageNumberingGaps`, the diagnostics to `pageNumberCandidates`,
 * `findPrintedPageSeries` and `computePhysicalPageShortfall`.
 *
 * This module reads no PDF and calls nothing. It receives already normalized
 * text (upper case, no accents, collapsed whitespace) and per-page flags; it
 * returns facts (numbers seen, numbers missing, shortfall), never a verdict.
 * The verdict is computed at display time, elsewhere.
 *
 * Everything is measured. Each pattern below was replayed on the files of
 * the corpus before being kept: no false pagination of the
 * corpus (dates, file numbers, risk scales, lots, shares, OCR noise) makes a
 * series, and no complete report is declared incomplete.
 */

/* ═══════════════════════════════════════════════════════════════════════════
 * 1. The numbering candidates of a page
 * ═══════════════════════════════════════════════════════════════════════════ */

/**
 * Where a candidate comes from: the « Page x sur y » or « Page x/y » mention,
 * the « x / y pages » mention (ERRIAL), or a bare « x/y » read in the page
 * header or footer.
 */
export type PageCandidateSource = "page" | "pages" | "tete" | "pied";

/** An « x/y » read on a page: maybe a page number, maybe something else. */
export type PageNumberCandidate = {
  /** The printed number (x in « x/y »). */
  numero: number;
  /** The announced total (y in « x/y »). */
  total: number;
  ou: PageCandidateSource;
  /**
   * The printed form, digits replaced by letters: « Page k/N », « k /N »,
   * « k / N pages », « Page k sur N ». This is what the property manager reads
   * (« numérotées Page k/N, 1 à 11 »).
   */
  forme: string;
};

/** « Page 3 sur 11 ». */
const RX_PAGE_OF = /\bPAGE (\d{1,3}) SUR (\d{1,3})\b/g;
/** « Page 3/11 », « PAGE 3 / 16 ». */
const RX_PAGE_SLASH = /\bPAGE (\d{1,3}) ?\/ ?(\d{1,3})(?![\d/A-Z])/g;
/** « 3 / 10 pages » (ERRIAL), anywhere on the page. */
const RX_SLASH_PAGES = /(?<![\d/])(\d{1,3}) ?\/ ?(\d{1,3}) PAGES\b/g;
/**
 * « 3 /7 », « 3/17 », « 3 / 10 »: a bare x/y, accepted only in the HEADER
 * (first 500 characters) or FOOTER (last 250) of the page, where a report
 * prints its number. No leading zero (« 03/25 » is a date), no digit, slash,
 * letter, « ° » or « : » glued before or after (« 12345/26/67890 »,
 * « n°1/2E », « Lot 2/3A », « 1/1000 »).
 */
const RX_BARE_FRACTION = /(?<![\d/A-Z°:])(?!0)(\d{1,3}) ?\/ ?(?!0)(\d{1,3})(?![\d/A-Z])/g;
/**
 * Words that, right before an « x/y », say it is NOT a page number:
 * « zone 3/4 », « potentiel radon est de 2/3 », « loi n° 96/1107 »,
 * « Lot 2/3A », and the risk scales of a risk statement (« SISMICITÉ : 2/5 »,
 * « RADON : 3/3 », with their colon: a risk statement may print
 * « Sismicité 2 / 10 » where 2 / 10 IS the page number) or an ADEME number
 * (« N°ADEME 2/9 »), which still produced an isolated candidate; annex,
 * photo, figure and map numbers (« Annexe photos 1/3 », « Figure 2/3 », fifth
 * round), which count attachments rather than pages and opened a phantom
 * second report when they carried the report header; then plans, diagrams,
 * tables, sketches and attachments, and the clay hazard of ERRIAL sheets
 * (« L'IAL ARGILE : 1/3 », « 2/3 »: the only false candidates left in the
 * corpus, seventh round). Applied to the 12 characters preceding a
 * RX_BARE_FRACTION candidate. Measured on the corpus: no series changes.
 */
const FORBIDDEN_PREFIX =
  /(?:(?:N ?°|NUMERO|EST DE|NIVEAU|CLASSE|ZONE|LOT|ADEME|ANNEXES?|PHOTOS?|FIGURES?|CARTES?|PLANS?|SCHEMAS?|TABLEAUX?|CROQUIS|(?:PIECES? )?JOINTES?|ARGILE)\s*:?|(?:SISMICITE|RADON)\s*:)\s*$/;
const HEADER_CHARS = 500;
const FOOTER_CHARS = 250;
const PREFIX_CHARS = 12;
/** Beyond this, it is no longer a page count (shares, policy numbers). */
const MAX_TOTAL = 400;
/** OCR mode from silent pages: at least two text pages without any candidate between two read numbers. */
const OCR_MIN_PAGES_WITHOUT_CANDIDATE = 2;

/** « PAGE 3 SUR 11 » becomes « Page k sur N »: the form, without the digits. */
function printedFormOf(readText: string) {
  return readText
    .replace(/\d{1,3}/, "k")
    .replace(/\d{1,3}/, "N")
    .replace("PAGES", "pages")
    .replace("PAGE", "Page")
    .replace("SUR", "sur");
}

/**
 * THE « x/y » CANDIDATES OF A PAGE, deduplicated by (x, y) pair.
 *
 * @param normalizedText the page text, already normalized by the shared
 *   reader (upper case, no accents, collapsed whitespace). This module does
 *   not normalize itself: one normalization, shared with the title markers,
 *   otherwise two readers would diverge.
 *
 * Filters: x ≥ 1, x ≤ y, y ≤ 400, no leading zero. Checked one by one against
 * the false paginations of the corpus: « 05/08/2026 », « 12345/26/67890 »,
 * « 25/07/DIAG0001/XYZ », « QC HADDOUCHE 01234 03/25 », « 2025/12345/DP »,
 * « 12345678904 / 01/11/2026 », « SISMICITÉ : 2/5 », « RADON : 3/3 »,
 * « potentiel radon est de 2/3 », « zone 3/4 », « n°1/2E », « Lot 2/3A »,
 * « 100/10000 », « loi n° 96/1107 », « NITON XLp 300 / 12345 », « 1/1000 »,
 * « 2/L0 », « 3/2 », « 5/201 », « 1 /20 »: none makes a series (no candidate,
 * or an isolated candidate no other page extends).
 */
export function pageNumberCandidates(normalizedText: string) {
  const t = normalizedText;
  const byPair = new Map<string, PageNumberCandidate>();
  const add = (m: RegExpMatchArray, where: PageCandidateSource) => {
    const xs = m[1] ?? "";
    const ys = m[2] ?? "";
    if (xs.startsWith("0") || ys.startsWith("0")) return;
    const printedNumber = Number(xs);
    const total = Number(ys);
    if (!(printedNumber >= 1 && total >= 1 && printedNumber <= total && total <= MAX_TOTAL)) return;
    const key = `${printedNumber}/${total}`;
    if (!byPair.has(key)) byPair.set(key, { numero: printedNumber, total, ou: where, forme: printedFormOf(m[0]) });
  };
  for (const m of t.matchAll(RX_PAGE_OF)) add(m, "page");
  for (const m of t.matchAll(RX_PAGE_SLASH)) add(m, "page");
  for (const m of t.matchAll(RX_SLASH_PAGES)) add(m, "pages");
  /**
   * The bare « x/y » is searched in the WHOLE text, then kept by position: the
   * lookbehinds (no digit before) and the 12 forbidden characters must see what
   * really precedes, not the edge of an excerpt.
   */
  for (const m of t.matchAll(RX_BARE_FRACTION)) {
    const i = m.index ?? -1;
    if (i < 0) continue;
    const where: PageCandidateSource | null = i < HEADER_CHARS ? "tete" : i >= t.length - FOOTER_CHARS ? "pied" : null;
    if (!where) continue;
    if (FORBIDDEN_PREFIX.test(t.slice(Math.max(0, i - PREFIX_CHARS), i))) continue;
    add(m, where);
  }
  return [...byPair.values()];
}

/* ═══════════════════════════════════════════════════════════════════════════
 * 2. The series of a report
 * ═══════════════════════════════════════════════════════════════════════════ */

/** The printed numbering of a report, as read. */
export type PrintedPageSeries = {
  /** The announced total (the N of « k/N »). */
  total: number;
  /** The numbers read, ascending, each with the FIRST physical page carrying it. */
  vus: Array<{ numero: number; page: number }>;
  /** The numbers from 1 to `total` that no page carries. */
  manquants: number[];
  /** The printed form (« Page k/N », « k /N », « k / N pages »). */
  forme: string;
  /** The physical page of number 1, or of the first number read. */
  pagePremiere: number;
  /** The last physical page carrying the last number read. */
  pageDerniere: number;
};

/** A group of candidates sharing a total: a possible series. */
type PageGroup = {
  total: number;
  /** number → the pages carrying it (in page order). */
  parNumero: Map<number, Array<{ page: number; ou: PageCandidateSource; forme: string }>>;
  /** True when the physical page grows with the number. */
  monotone: boolean;
};

/**
 * A page carries only ONE number per total: the one that continues the
 * series (review of 14/09/2026, fifth round; scope decision 13). A table of
 * contents citing « Page 2/11, Page 3/11, Page 4/11, Page 8/11 » next to its
 * own « Page 2/11 » gave numbers 3, 4 and 8 to page 2: the report's only
 * series was no longer monotone, and a complete DPE came out as "the pages
 * may have been shuffled". The fourth round kept the SMALLEST number of the
 * page; but a reference to an earlier page (« voir Page 1/11 » on page 5)
 * then made page 5 lose its own number, turning it into an unnumbered text
 * page between two read numbers, which is the definition of OCR mode: on a
 * truncated report followed by untitled foreign pages, everything was
 * credited and nothing was claimed (false silence). Now, for each total, the
 * page keeps the first number strictly greater than the last one kept on
 * previous pages (the contents keeps 2, the reference on page 5 keeps 5, the
 * last page keeps 11), otherwise the smallest (the first page, or a page
 * truly out of order). Measured on the corpus: no series changes.
 *
 * Except when the page does not carry its own number (sixth round): an
 * unnumbered table of contents citing « Page 3/11, Page 4/11, Page 8/11 » on
 * page 2 took 3 (the first number that continues), the real page 3 became a
 * duplicate and a complete DPE came out as "at least 1 page missing between
 * pages 1 and 3 of 11" (T6-B1). When the page carries SEVERAL candidates of a
 * total, none is the next number (last + 1) and ALL cite later pages, the
 * page gets no number: it is a text page between two read numbers, credited
 * as such ("number not read: 2"). A page with a single candidate always keeps
 * it; a reference to an earlier page (« voir Page 1/11 » next to its
 * « Page 5/11 ») keeps the next number, as before. Measured: no page of the
 * corpus carries several candidates of its series' total.
 *
 * @param lastByTotal the last number kept per total on previous pages;
 *   updated here.
 */
function numbersPerTotal(candidates: ReadonlyArray<PageNumberCandidate>, lastByTotal: Map<number, number>) {
  const byTotal = new Map<number, PageNumberCandidate[]>();
  for (const c of candidates) byTotal.set(c.total, [...(byTotal.get(c.total) ?? []), c]);
  const kept: PageNumberCandidate[] = [];
  for (const [total, list] of byTotal) {
    const sorted = [...list].sort((a, b) => a.numero - b.numero);
    const last = lastByTotal.get(total);
    let keptCandidate: PageNumberCandidate | undefined;
    if (sorted.length === 1 || last === undefined) {
      keptCandidate = sorted[0];
    } else if (sorted[0].numero > last + 1) {
      // Several candidates, all beyond the next number: a table of contents without its own number.
      keptCandidate = undefined;
    } else {
      keptCandidate = sorted.find((c) => c.numero > last) ?? sorted[0];
    }
    if (!keptCandidate) continue;
    lastByTotal.set(total, keptCandidate.numero);
    kept.push(keptCandidate);
  }
  return kept;
}

/**
 * The groups that CAN be a series: at least 2 distinct numbers on at least 2
 * pages. A « 1/2 » and a « 2/2 » on the same page (the insurance annexes of
 * 6141) do not make a series; neither does a repeated « 03/25 ».
 */
function groupsOf(candidatesByPage: ReadonlyArray<ReadonlyArray<PageNumberCandidate>>, start: number, end: number) {
  const byTotal = new Map<number, PageGroup["parNumero"]>();
  const lastByTotal = new Map<number, number>();
  for (let p = start; p <= end; p += 1) {
    for (const c of numbersPerTotal(candidatesByPage[p - 1] ?? [], lastByTotal)) {
      const byNumber = byTotal.get(c.total) ?? new Map<number, Array<{ page: number; ou: PageCandidateSource; forme: string }>>();
      const pages = byNumber.get(c.numero) ?? [];
      pages.push({ page: p, ou: c.ou, forme: c.forme });
      byNumber.set(c.numero, pages);
      byTotal.set(c.total, byNumber);
    }
  }
  const groups: PageGroup[] = [];
  for (const [total, byNumber] of byTotal) {
    const carryingPageCount = new Set([...byNumber.values()].flat().map((v) => v.page)).size;
    if (byNumber.size < 2 || carryingPageCount < 2) continue;
    /**
     * A true pagination goes from 1 to N in steps of 1: the physical page must
     * grow with the number, strictly: ALL pages carrying a number come before ALL
     * those carrying the next (a page duplicated at binding carries the same
     * number twice, still in order). Shuffled pages do not make a series; nor
     * does an annex list « 1/2, 2/2 » repeated on every page: its numbers 1 and 2
     * alternate page after page (see `numbersPerTotal`), so they interleave.
     * Measured: no series kept on the corpus has two numbers on one page.
     */
    let isMonotone = true;
    let lastOfPrevious = -1;
    for (const [, pages] of [...byNumber.entries()].sort((a, b) => a[0] - b[0])) {
      const firstPage = Math.min(...pages.map((v) => v.page));
      if (firstPage <= lastOfPrevious) {
        isMonotone = false;
        break;
      }
      lastOfPrevious = Math.max(...pages.map((v) => v.page));
    }
    groups.push({ total, parNumero: byNumber, monotone: isMonotone });
  }
  return groups;
}

/**
 * THE SERIES OF A REPORT on its pages `start` to `end` (up to the shared end
 * when a trailing ENSA continues the risk statement's numbering).
 *
 * @param candidatesByPage the candidates of each page of the FILE: entry 0 is
 *   page 1.
 * @param titlePage the page carrying the report title in its header. It
 *   breaks ties between two series: on the 6141 DPE, « Page 1/13 » (the
 *   report) and « PAGE 3 / 16 » (the bound file) share the same pages; the
 *   series whose number 1 is on the title page is the report's, and the one
 *   the property manager must read (« Page 1/13 à 13/13 »).
 *
 * Selection order: number 1 on the title page, then the series whose first
 * numbered page is CLOSEST to the title page, then the most distinct numbers,
 * then the presence of 1, then a series not only in the footer. A non
 * monotone series is never kept (see `isPageOrderBroken`).
 *
 * Why proximity comes before the number count (14/09/2026, review): the
 * second risk statement of the 6141 bundle (p.290-402) is followed by a
 * building-wide technical diagnosis, a document that is not a dwelling
 * diagnostic and that splitting does not separate. Its pages « 20 /102 » to
 * « 102 /102 » (83 numbers) beat the risk statement's « Page 2/11 » to
 * « 7/11 » (6 numbers), and the card would have said "numbered 20 to 102" for
 * a report that prints 2 to 11: a wrong figure with a wrong origin. A
 * report's series starts near its title page; another document's starts
 * further away. Measured on the whole corpus: only the two 6141 risk
 * statements change.
 *
 * A series entirely before the title page is never the report's (review of
 * 14/09/2026, second round). A report's numbering starts at its title page;
 * what precedes is cover material (the diagnostics company's summary of 6273
 * numbers its six pages « 1 /6 » to « 6 /6 », all before the DPE title). A
 * DPE reduced to its title page behind those six pages came out COMPLETE on
 * the cover pages' series, with "numbered k /N, 1 to 6": a false silence and
 * wrong figures. Those groups are discarded upfront. Measured on the corpus:
 * no kept series was entirely before its title page, nothing changes.
 *
 * A single printed number can make a series, in one case only: the title page
 * carries one explicit « Page 1/N » or « 1 / N pages » mention (just one;
 * never a bare header or footer « 1/N », too fragile), no group of that total
 * exists, and no other total is read on the pages FOLLOWING the title page
 * (on the title page itself the bound file's numbering may coexist: the 6141
 * DPE prints « Page 1/13 » and « Page 3/16 » on the same page). This is the
 * report reduced to its title page, the case the agency feared ("just the
 * summary, not the analysis"): without this rule it came out as "does not
 * number its pages legibly" while the page prints « Page 1/11 »; and behind
 * numbered cover pages, it came out complete on their series. This
 * single-number series beats any group whose number 1 is not on the title
 * page (the bound file's numbering, not the report's). Measured on the
 * corpus: no title page carries an explicit « Page 1/N » of another total than
 * the kept series, nothing changes.
 */
export function findPrintedPageSeries(
  candidatesByPage: ReadonlyArray<ReadonlyArray<PageNumberCandidate>>,
  start: number,
  end: number,
  titlePage: number
) {
  const allGroups = groupsOf(candidatesByPage, start, end);
  const groups = allGroups.filter((g) => Math.max(...[...g.parNumero.values()].flat().map((v) => v.page)) >= titlePage);
  const explicitSeries = singleNumberSeries(candidatesByPage, start, end, titlePage, allGroups);
  /**
   * Greater than any real distance: a series with no page after the title (it
   * ends on the title page) ranks behind all others, and the comparison stays
   * a number (an infinite distance gave NaN between two such series, and
   * insertion order decided).
   */
  const maxDistance = end - start + 1;
  let best: { groupe: PageGroup; cles: number[] } | null = null;
  for (const group of groups) {
    if (!group.monotone) continue;
    const entries = [...group.parNumero.values()].flat();
    const oneOnTitle = (group.parNumero.get(1) ?? []).some((v) => v.page === titlePage);
    const pagesAfterTitle = entries.map((v) => v.page).filter((p) => p >= titlePage);
    const distance = pagesAfterTitle.length ? Math.min(...pagesAfterTitle) - titlePage : maxDistance;
    // Criterion by criterion comparison, in order: the first one that differs wins.
    const keys = [
      oneOnTitle ? 1 : 0,
      -distance,
      group.parNumero.size,
      group.parNumero.has(1) ? 1 : 0,
      entries.some((v) => v.ou !== "pied") ? 1 : 0,
    ];
    if (!best || compareKeys(keys, best.cles) > 0) best = { groupe: group, cles: keys };
  }
  // The title page says « Page 1/N » and no group starts on it: it numbers the report.
  if (explicitSeries && (!best || best.cles[0] === 0)) return explicitSeries;
  if (!best) return null;
  const { total, parNumero: byNumber } = best.groupe;
  const numbers = [...byNumber.keys()].sort((a, b) => a - b);
  const pagesOf = (printedNumber: number) => (byNumber.get(printedNumber) ?? []).map((v) => v.page);
  const seen = numbers.map((printedNumber) => ({ numero: printedNumber, page: Math.min(...pagesOf(printedNumber)) }));
  const firstNumber = byNumber.has(1) ? 1 : numbers[0];
  const lastNumber = numbers[numbers.length - 1];
  const firstCarrier = (byNumber.get(firstNumber) ?? []).reduce<{ page: number; forme: string } | null>(
    (acc, v) => (acc && acc.page <= v.page ? acc : { page: v.page, forme: v.forme }),
    null
  );
  return {
    total,
    vus: seen,
    manquants: pageNumberingGaps(numbers, total),
    forme: firstCarrier?.forme ?? "k/N",
    pagePremiere: Math.min(...pagesOf(firstNumber)),
    pageDerniere: Math.max(...pagesOf(lastNumber)),
  };
}

/** Compares two criteria lists from first to last: positive when `a` wins. */
function compareKeys(a: ReadonlyArray<number>, b: ReadonlyArray<number>) {
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/**
 * The series of a report reduced to its title page: that page carries ONE
 * explicit candidate numbered 1 (« Page 1/N », « 1 / N pages »; a bare header
 * or footer « 1 /4 » does not count), no group of that total exists on the
 * report pages, and no other total appears on the pages FOLLOWING the title
 * page (those before are cover material, and the title page itself may carry
 * the bound file's numbering). Otherwise null.
 */
function singleNumberSeries(
  candidatesByPage: ReadonlyArray<ReadonlyArray<PageNumberCandidate>>,
  start: number,
  end: number,
  titlePage: number,
  groups: ReadonlyArray<PageGroup>
) {
  if (titlePage < start || titlePage > end) return null;
  const onTitle = candidatesByPage[titlePage - 1] ?? [];
  const explicitCandidates = onTitle.filter((x) => x.numero === 1 && x.total >= 2 && (x.ou === "page" || x.ou === "pages"));
  if (explicitCandidates.length !== 1) return null;
  const c = explicitCandidates[0];
  // « Page 1/4 » and « Page 2/4 » on the same page: these are not page numbers.
  if (onTitle.some((x) => x.total === c.total && x.numero !== 1)) return null;
  if (groups.some((g) => g.total === c.total)) return null;
  for (let p = titlePage + 1; p <= end; p += 1) {
    if ((candidatesByPage[p - 1] ?? []).some((x) => x.total !== c.total)) return null;
  }
  return {
    total: c.total,
    vus: [{ numero: 1, page: titlePage }],
    manquants: pageNumberingGaps([1], c.total),
    forme: c.forme,
    pagePremiere: titlePage,
    pageDerniere: titlePage,
  };
}

/**
 * Does the series overflow the report as delimited? The third angle of the
 * "incomplete" verdict (rule zero, review of 14/09/2026): when the physical
 * page right BEFORE the report carries a number of the same series smaller
 * than the first one read, or the page right AFTER carries one greater than
 * the last one read, it is not the report that lacks pages, it is the
 * splitting that attached them to the neighbouring report (a title page
 * without the word « logement » stayed with the previous report). The judge
 * then says "to check", never "incomplete".
 *
 * @param end the last judged page of the report (the shared end when there is
 *   a trailing ENSA).
 */
export function pageSeriesOverflowsReport(
  candidatesByPage: ReadonlyArray<ReadonlyArray<PageNumberCandidate>>,
  series: PrintedPageSeries,
  start: number,
  end: number
) {
  const first = series.vus[0]?.numero ?? 1;
  const last = series.vus[series.vus.length - 1]?.numero ?? series.total;
  const pageBefore = start - 1 >= 1 ? (candidatesByPage[start - 2] ?? []) : [];
  const pageAfter = candidatesByPage[end] ?? [];
  return {
    avant: pageBefore.some((c) => c.total === series.total && c.numero < first),
    apres: pageAfter.some((c) => c.total === series.total && c.numero > last),
  };
}

/**
 * The numbers are there but out of order: a single possible series, and it
 * is not monotone (pages shuffled or duplicated at binding). No series is
 * kept; the screen says "the printed page numbers are not in order"
 * (monitoring, never "incomplete").
 */
export function isPageOrderBroken(
  candidatesByPage: ReadonlyArray<ReadonlyArray<PageNumberCandidate>>,
  start: number,
  end: number
) {
  return findOutOfOrderNumbering(candidatesByPage, start, end) !== null;
}

/** What an out-of-order numbering still delivered: the total, the form, the numbers read. */
export type OutOfOrderNumbering = { total: number; forme: string; numeros: number[] };

/**
 * The numbers read from an out-of-order numbering (review of 14/09/2026,
 * third round). When the order is broken no series is kept, but the numbers
 * WERE read: the screen said "numbering not legible" for thirteen numbers
 * actually read out of order (a wrong figure). Returns the total, the form
 * and the numbers read, sorted; null when the order is not broken (no group,
 * several groups, or a monotone group: `findPrintedPageSeries` speaks then).
 */
export function findOutOfOrderNumbering(
  candidatesByPage: ReadonlyArray<ReadonlyArray<PageNumberCandidate>>,
  start: number,
  end: number
) {
  const groups = groupsOf(candidatesByPage, start, end);
  if (groups.length !== 1 || groups[0].monotone) return null;
  const { total, parNumero: byNumber } = groups[0];
  /**
   * Shuffled pages each carry ONE number, once. When the same number comes back
   * on pages that do NOT follow each other and the order is broken, it is not a
   * shuffled report: it is a list (« Annexes 1/2, 2/2 ») repeated page after
   * page, which numbers nothing and says nothing about page order. A number
   * repeated on two CONSECUTIVE pages is a page duplicated at binding (sixth
   * round): it does not hide the disorder of the other pages.
   */
  const repeatedList = [...byNumber.values()].some((pages) => pages.some((v, i) => i > 0 && v.page !== pages[i - 1].page + 1));
  if (repeatedList) return null;
  const numbers = [...byNumber.keys()].sort((a, b) => a - b);
  const form = [...byNumber.values()].flat()[0]?.forme ?? "k/N";
  return { total, forme: form, numeros: numbers };
}

/* ═══════════════════════════════════════════════════════════════════════════
 * 3. The physical shortfall: what is really missing, on creditable pages
 * ═══════════════════════════════════════════════════════════════════════════ */

/**
 * What the file reader established about a report page. The flags are
 * computed by it (it has the text); here we only count.
 */
export type CreditablePage = {
  page: number;
  /** The report title page, or a page carrying a number of the series: always credited. */
  numerotee: boolean;
  /**
   * Creditable from its content, regardless of position: its header banner
   * looks like the report's. (OCR mode and the position between two read
   * numbers are decided here, not by the caller.)
   */
  creditable: boolean;
  /** Under 120 characters (maps, image annexes): credited, and counted when it is used. */
  sansTexte?: boolean;
  /**
   * Foreign to the report: envelope page (cover, summary, certificate,
   * insurance, attestation) or a page whose header carries the title of
   * ANOTHER type. Never credited, even between two read numbers.
   */
  etrangere?: boolean;
  /**
   * The page carries NO « x/y » candidate (see `pageNumberCandidates`): neither
   * its number, nor a reference, nor an annex list. This is what counts for OCR
   * mode; a page carrying a reference whose number was not kept is not an OCR
   * sign. Absent = false (unknown).
   */
  sansCandidat?: boolean;
  /**
   * The page carries a page number GARBLED by OCR (see `hasGarbledPageNumber`):
   * « L/6 », « 3/O », « S/6 ». The most direct OCR sign there is. Absent =
   * false.
   */
  numeroMange?: boolean;
};

/**
 * A page number garbled by OCR: in the page header or footer, an « x/y » where
 * one side carries a letter OCR confuses with a digit (O for 0, I or L for 1,
 * S for 5), and whose other side matches the report's series (the total read
 * is the series total, or the number read is within the series and the total
 * is garbled). The OCR electrical report of 6718 prints « L/6 », « 3/O »,
 * « S/6 », « 6/O » on the pages whose number could not be read; its asbestos
 * report « 2/L0 », « 5/L0 », « 1O/10 ». Measured on the corpus: no page of a
 * native report carries one.
 *
 * @param normalizedText the page, normalized by the shared reader
 * @param total the total of the series kept for the report
 */
/** « L/6 », « 3/O », « 1O/10 »: digits or letters OCR confuses with them, with no letter or digit glued on. */
const RX_GARBLED_NUMBER = /(?<![\dA-Z/°:])([\dOILS]{1,3}) ?\/ ?([\dOILS]{1,3})(?![\dA-Z/])/g;
export function hasGarbledPageNumber(normalizedText: string, total: number) {
  const t = normalizedText;
  const zones = [t.slice(0, HEADER_CHARS), t.slice(Math.max(0, t.length - FOOTER_CHARS))];
  const offsets = [0, Math.max(0, t.length - FOOTER_CHARS)];
  for (let z = 0; z < zones.length; z += 1) {
    for (const m of zones[z].matchAll(RX_GARBLED_NUMBER)) {
      const xs = m[1] ?? "";
      const ys = m[2] ?? "";
      if (!/[OILS]/.test(xs + ys)) continue;
      const i = (m.index ?? 0) + offsets[z];
      if (FORBIDDEN_PREFIX.test(t.slice(Math.max(0, i - PREFIX_CHARS), i))) continue;
      const readTotal = /^\d+$/.test(ys) ? Number(ys) : null;
      const readNumber = /^\d+$/.test(xs) ? Number(xs) : null;
      if (readTotal !== null && readTotal === total) return true;
      if (readTotal === null && readNumber !== null && readNumber >= 1 && readNumber <= total) return true;
    }
  }
  return false;
}

/**
 * A zone where pages are missing, as CODE (not a sentence): before the first
 * number read, between two read numbers, after the last. This is what the
 * judge reads back, bounds included, to compose the sentence for the property
 * manager and the landlord (« il manque au moins 6 pages après la page 5 sur
 * 11 »).
 *
 * Computed, never stored (review of 14/09/2026, sixth round): the sentence was
 * composed here, written into the chunk index (`ou`) and copied word for word
 * by the judge into the property manager's text AND the owner's lines. A
 * wording fix would never have reached already written indexes. So the bounds
 * are code, and `missingZoneLabel` is the ONLY function that puts the zone
 * into words: `ou` only serves the log and the benches, the judge does not
 * read it.
 */
export type MissingPageZone = {
  position: "avant" | "entre" | "apres";
  manque: number;
  /** The read number bounding the zone upstream; null before the first number read. */
  de: number | null;
  /** The read number bounding the zone downstream; null after the last number read. */
  a: number | null;
  /** The total announced by the series (« sur 11 »). */
  total: number;
};

/** What a zone whose bounds were not stored says: it is somewhere in the report. */
export const UNBOUNDED_ZONE_LABEL = "dans le rapport";

/**
 * The zone in words, for the property manager and the owner: « avant la page
 * 3 sur 11 », « entre les pages 3 et 9 sur 11 », « après la page 5 sur 11 ».
 * The only function that composes this sentence (rule 13 bis); the judge
 * calls it on the code zones of the index, never on a stored sentence.
 *
 * Never "undefined" in a text (scope decision 20, seventh review round): an
 * index written by an intermediate state of the work carried zones without
 * bounds ({ position, manque } only), and the sentence said « entre les pages
 * undefined et undefined sur undefined » to the property manager and the
 * owner. A zone whose expected bound is not a number reads « dans le
 * rapport ». Those indexes are also outdated (version 4) and re-split on the
 * next opening.
 */
export function missingZoneLabel(zone: MissingPageZone) {
  const isNumber = (n: unknown) => typeof n === "number" && Number.isFinite(n);
  if (!isNumber(zone.total)) return UNBOUNDED_ZONE_LABEL;
  switch (zone.position) {
    case "avant":
      return isNumber(zone.a) ? `avant la page ${zone.a} sur ${zone.total}` : UNBOUNDED_ZONE_LABEL;
    case "entre":
      return isNumber(zone.de) && isNumber(zone.a)
        ? `entre les pages ${zone.de} et ${zone.a} sur ${zone.total}`
        : UNBOUNDED_ZONE_LABEL;
    default:
      return isNumber(zone.de) ? `après la page ${zone.de} sur ${zone.total}` : UNBOUNDED_ZONE_LABEL;
  }
}

export type PhysicalPageShortfall = {
  /** The number of pages certainly missing, all zones combined. */
  manque: number;
  /**
   * The zones in words (`missingZoneLabel`), for the log and the benches:
   * « après la page 5 sur 11 ». The judge never reads them back, it composes
   * from `zones` (computed, never stored).
   */
  ou: string[];
  /** The zones as code, bounds included: what the judge reads back. */
  zones: MissingPageZone[];
  /** When nothing is missing: the unread numbers whose page is nevertheless present. */
  illisibles: number[];
  /**
   * True on OCR SIGNS (scope decision 13, 14/09/2026): at least two TEXT pages
   * without ANY candidate between two read numbers (a real report numbers all
   * its pages: these are the numbers OCR swallowed, 6718 asbestos and risk
   * statement), or a page whose number is visibly garbled (« L/6 », « 3/O »,
   * 6718 electrical report). Never as soon as a single number is missing. Every
   * non-envelope page is then credited.
   */
  modeOCR: boolean;
  /** The number of textless pages that WERE USED to fill a need. */
  imagesCreditees: number;
  /**
   * The last physical page that counts for the report when nothing is missing:
   * the page of the last number read or, if the last numbers were credited to
   * unnumbered pages (image maps of a risk statement), the last of those pages.
   * Null when pages are missing after the last number read (we do not know
   * where the report ends). This bounds "the report itself spans pages X to Y"
   * (fifth round: the risk statement p.290-300 of the 6141 bundle, followed by
   * a 151-page building technical diagnosis, said "pages 290 to 451").
   */
  dernierePageCreditee: number | null;
};

/**
 * THE PHYSICAL SHORTFALL, computed on creditable pages only.
 *
 * Why not simply "the missing numbers": a DPE truncated at 5/11 FOLLOWED by
 * six pages of certificates would be declared complete if sheets were counted
 * (the certificates would "fill" numbers 6 to 11), and a DPE truncated at
 * 6/13 in 6312 was too, because the « 13 /13 » of the following CREP served as
 * its last page. Here, a page counts for an unread number only if it CAN be a
 * page of the report:
 *
 *   1. the title page or a numbered page of the series; otherwise
 *   2. not a foreign page (envelope, title of another type); and
 *   3. textless (image), or BETWEEN two read numbers, or in OCR mode, or
 *      carrying the report header banner.
 *
 * Shortfall = sum over three zones of max(0, need - creditable pages): before
 * the first number read, between two read numbers, after the last.
 *
 * @param series the series kept by `findPrintedPageSeries`
 * @param pages the judged pages of the report (up to the shared end), with
 *   their flags; a page absent from the list is never credited.
 */
export function computePhysicalPageShortfall(series: PrintedPageSeries, pages: ReadonlyArray<CreditablePage>) {
  const byPage = new Map<number, CreditablePage>();
  for (const p of pages) byPage.set(p.page, p);
  const start = Math.min(...pages.map((p) => p.page));
  const end = Math.max(...pages.map((p) => p.page));

  /**
   * OCR mode is only set on OCR signs (fifth review round, decision 13). It
   * credits every non-envelope text page, untitled foreign pages included: set
   * as soon as a single number was missing, it silenced a truncated report
   * followed by six pages of another document (false silence). Two distinct
   * signs, one is enough: (1) at least two text pages without ANY candidate
   * between two read numbers; (2) a page whose number is garbled by OCR
   * (« 3/O », « S/6 »), the case of the 6718 electrical report, which has only
   * one page between its two read numbers. A page whose number simply was not
   * kept (a reference, a table of contents) is not a sign.
   */
  const textPagesWithoutCandidate = pages.filter(
    (p) => p.page > series.pagePremiere && p.page < series.pageDerniere && !p.numerotee && !p.sansTexte && !!p.sansCandidat
  ).length;
  const modeOCR =
    textPagesWithoutCandidate >= OCR_MIN_PAGES_WITHOUT_CANDIDATE ||
    pages.some((p) => !p.numerotee && !p.sansTexte && !!p.numeroMange);

  /** True if the page counts for an unread number; also tells whether an image counted. */
  const creditFor = (page: number, betweenTwoNumbers: boolean) => {
    const p = byPage.get(page);
    if (!p) return { oui: false, image: false };
    if (p.numerotee) return { oui: true, image: false };
    if (p.etrangere) return { oui: false, image: false };
    if (p.sansTexte) return { oui: true, image: true };
    if (betweenTwoNumbers || modeOCR || p.creditable) return { oui: true, image: false };
    return { oui: false, image: false };
  };

  let missing = 0;
  let creditedImages = 0;
  const where: string[] = [];
  const zones: MissingPageZone[] = [];
  /** The last page that counted in the "after" zone (see `lastCreditedPage`). */
  const afterZone: { lastPage: number | null } = { lastPage: null };
  /**
   * A zone: `needed` unread numbers between two physical bounds. Text pages
   * count first; images only "serve" for what the others do not cover, and
   * only those are counted. The bounds as read NUMBERS (`numberBefore`,
   * `numberAfter`) are stored as code with the zone; the sentence is only a
   * rendering of it (`missingZoneLabel`).
   */
  const addZone = (
    from: number,
    to: number,
    needed: number,
    position: MissingPageZone["position"],
    numberBefore: number | null,
    numberAfter: number | null
  ) => {
    if (needed <= 0) return;
    const betweenTwoNumbers = position === "entre";
    let textPages = 0;
    let images = 0;
    for (let page = Math.max(from, start); page <= Math.min(to, end); page += 1) {
      const c = creditFor(page, betweenTwoNumbers);
      if (!c.oui) continue;
      if (c.image) images += 1;
      else textPages += 1;
      // The page where the need is covered, in page order: the report ends there.
      if (position === "apres" && afterZone.lastPage === null && textPages + images >= needed) afterZone.lastPage = page;
    }
    creditedImages += Math.max(0, Math.min(images, needed - textPages));
    const available = textPages + images;
    if (needed > available) {
      missing += needed - available;
      const z: MissingPageZone = { position, manque: needed - available, de: numberBefore, a: numberAfter, total: series.total };
      zones.push(z);
      where.push(missingZoneLabel(z));
    }
  };

  const seen = [...series.vus].sort((a, b) => a.numero - b.numero);
  const first = seen[0];
  const last = seen[seen.length - 1];
  if (!first || !last) {
    return { manque: 0, ou: [], zones: [], illisibles: [], modeOCR, imagesCreditees: 0, dernierePageCreditee: null };
  }

  addZone(start, first.page - 1, first.numero - 1, "avant", null, first.numero);
  for (let i = 0; i + 1 < seen.length; i += 1) {
    const a = seen[i];
    const b = seen[i + 1];
    addZone(a.page + 1, b.page - 1, b.numero - a.numero - 1, "entre", a.numero, b.numero);
  }
  const neededAfter = series.total - last.numero;
  addZone(last.page + 1, end, neededAfter, "apres", last.numero, null);

  const unreadable = missing === 0 ? [...series.manquants] : [];
  /**
   * When the last numbers are credited to textless pages, we do not know which
   * of those images carries the last number: if other images follow without a
   * break, the report may extend to the last of them (the first risk statement
   * of the 6141 bundle: « 9/10 » on page 285, four image maps on 286 to 289).
   * We only stop at the first page that is no longer an image of the report.
   */
  // (Set inside the `addZone` closure through a holder object, so the compiler does not narrow it to null.)
  let creditedEnd: number | null = afterZone.lastPage;
  if (creditedEnd !== null) {
    let nextPage = byPage.get(creditedEnd + 1);
    while (nextPage && !nextPage.numerotee && nextPage.sansTexte && !nextPage.etrangere) {
      creditedEnd = nextPage.page;
      nextPage = byPage.get(creditedEnd + 1);
    }
  }
  const lastCreditedPage = missing > 0 ? null : neededAfter <= 0 ? series.pageDerniere : creditedEnd;
  return {
    manque: missing,
    ou: where,
    zones,
    illisibles: unreadable,
    modeOCR,
    imagesCreditees: creditedImages,
    dernierePageCreditee: lastCreditedPage,
  };
}

/**
 * THE FACT STORED IN THE CHUNK INDEX, per report: the series and its
 * shortfall, as the file reader established them. Never a verdict.
 */
export type ReportPageNumbering = {
  total: number;
  vus: Array<{ numero: number; page: number }>;
  forme: string;
  manque: number;
  /** The zones in words, for the log and the benches; the judge composes from `zones`. */
  ou: string[];
  /** The missing zones as code, bounds included (see `MissingPageZone`); absent from indexes predating this rule. */
  zones?: MissingPageZone[];
  illisibles: number[];
  modeOCR: boolean;
  imagesCreditees: number;
  /** The last page that counts for the report (see `PhysicalPageShortfall`); absent from indexes predating this rule. */
  dernierePageCreditee?: number | null;
  /** True when the numbers read are not in page order (see `isPageOrderBroken`). */
  ordreCasse: boolean;
  /**
   * The page right BEFORE the report carries a smaller number of the same
   * series (see `pageSeriesOverflowsReport`): the pages missing before the first
   * number read are probably attached to the previous report. Absent from
   * indexes predating this rule: means false.
   */
  serieAvantLeDebut?: boolean;
  /** The page right AFTER the last judged page carries a greater number of the same series. */
  serieApresLaFin?: boolean;
};

/* ═══════════════════════════════════════════════════════════════════════════
 * 4. The gaps of a numbering (the lease computation, unchanged)
 * ═══════════════════════════════════════════════════════════════════════════ */

/**
 * THE MISSING NUMBERS in a sequence of printed numbers.
 *
 * Without `total`: the lease computation, unchanged. At least two numbers are
 * needed; gaps are searched between the first and last numbers read, never
 * after (a continuous sequence lacks nothing, even cut at the end: our
 * reading cap also cuts long documents). Measured on the 6718 lease:
 * « PAGE 1 » then « PAGE 8 », 2 to 7 are missing.
 *
 * With `total` (a report announcing « k/N »): gaps are searched from 1 to
 * `total`, including before the first and after the last numbers read.
 */
export function pageNumberingGaps(seenNumbers: ReadonlyArray<number>, total?: number | null) {
  const pages = seenNumbers.filter((n) => typeof n === "number" && Number.isFinite(n) && n >= 1);
  const sortedNumbers = [...new Set(pages)].sort((a, b) => a - b);
  const missingNumbers: number[] = [];
  if (typeof total === "number" && Number.isFinite(total) && total >= 1) {
    if (sortedNumbers.length === 0) return [];
    const readNumbers = new Set(sortedNumbers);
    for (let n = 1; n <= total; n += 1) if (!readNumbers.has(n)) missingNumbers.push(n);
    return missingNumbers;
  }
  if (pages.length < 2) return [];
  const first = sortedNumbers[0];
  const last = sortedNumbers[sortedNumbers.length - 1];
  for (let n = first; n <= last; n += 1) {
    if (!sortedNumbers.includes(n)) missingNumbers.push(n);
  }
  return missingNumbers;
}
