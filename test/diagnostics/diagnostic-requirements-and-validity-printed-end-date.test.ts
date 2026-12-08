import { describe, expect, it } from "vitest";
import { assessDiagnosticValidity } from "../../src/diagnostics/diagnostic-requirements-and-validity";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ THE END DATE: READ ON THE REPORT, NEVER COMPUTED WHEN IT IS
 * PRINTED (the agency's go-ahead of 14/09/2026: « oui pour la date imprimée »).
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * On 6587, the DPE printed its « Valable jusqu'au » date and the screen
 * said the next day, computed by the 10-year rule. And the paid reading
 * had picked up a date years away: the diagnostician's certification
 * expiry, read on his certificate. Three dates for a single one: the report's is
 * authoritative, the computation is the fallback, the reading never is.
 */

const REFERENCE_DAY = new Date("2026-09-14T08:00:00Z");
/** The em dash (U+2014), forbidden everywhere: named by its code so as not to write it. */
const EM_DASH = String.fromCharCode(0x2014);

describe("⚠⚠ the DPE: the printed date is authoritative, the computation is the fallback", () => {
  it('with the printed date: "11/05/2036 (date imprimée sur le rapport, page 19)"', () => {
    const v = assessDiagnosticValidity("dpe", "2026-05-12", null, REFERENCE_DAY, null, { date: "2036-05-11", page: 19 }, null);
    expect(v.valide).toBe(true);
    expect(v.motif).toBe("DPE valable jusqu'au 11/05/2036 (date imprimée sur le rapport, page 19).");
    expect(v.fin).toBe("2036-05-11");
    expect(v.origineFin).toBe("imprimee");
    expect(v.ecartLecture).toBeUndefined();
  });

  it(`without a printed date: "12/05/2036 (date calculée : 10 ans après le rapport ..., la date imprimée n'a pas été lue)"`, () => {
    const v = assessDiagnosticValidity("dpe", "2026-05-12", null, REFERENCE_DAY, null, null, null);
    expect(v.valide).toBe(true);
    expect(v.motif).toBe(
      "DPE valable jusqu'au 12/05/2036 (date calculée : 10 ans après le rapport du 12/05/2026, la date imprimée n'a pas été lue)."
    );
    expect(v.fin).toBe("2036-05-12");
    expect(v.origineFin).toBe("calculee");
    // An unreadable printed date (OCR of 6718) counts as « pas lue ».
    expect(assessDiagnosticValidity("dpe", "2026-05-12", null, REFERENCE_DAY, null, { date: null, page: 1 }).origineFin).toBe(
      "calculee"
    );
    expect(
      assessDiagnosticValidity("dpe", "2026-05-12", null, REFERENCE_DAY, null, { date: "1234567890", page: 1 }).origineFin
    ).toBe("calculee");
    // And without the two new parameters, the previous signature still holds.
    expect(assessDiagnosticValidity("dpe", "2026-05-12", null, REFERENCE_DAY).fin).toBe("2036-05-12");
  });

  /**
   * ⚠ « NON FOURNI » IS NOT « NON LU » (review of 14/09/2026): the
   * callers that did not look for a printed date (standalone owner
   * journey, tenant diagnostics area) keep their previous reason, without
   * claiming that « la date imprimée n'a pas été lue ».
   */
  it("without the parameter (legacy callers): the previous reason, no printed date mention", () => {
    const dpe = assessDiagnosticValidity("dpe", "2026-05-12", null, REFERENCE_DAY, null);
    expect(dpe.motif).toBe("DPE valable jusqu'au 12/05/2036.");
    expect(dpe.fin).toBe("2036-05-12");
    expect(dpe.origineFin).toBe("calculee");
    expect(assessDiagnosticValidity("dpe", "2010-10-05", null, REFERENCE_DAY).motif).toContain("caduc");
    expect(assessDiagnosticValidity("dpe", "2021-10-05", null, new Date("2032-01-01")).motif).toBe(
      "DPE périmé depuis le 05/10/2031 : à refaire."
    );
    expect(assessDiagnosticValidity("elec", "2024-10-08", null, REFERENCE_DAY).motif).toBe(
      "État valable jusqu'au 08/10/2030 (6 ans en location)."
    );
    expect(assessDiagnosticValidity("gaz", "2018-10-08", null, REFERENCE_DAY).motif).toBe(
      "État périmé depuis le 08/10/2024 (6 ans en location) : à refaire."
    );
    expect(assessDiagnosticValidity("erp", "2026-05-13", null, REFERENCE_DAY).motif).toBe(
      "ERP valable jusqu'au 13/11/2026 (6 mois) ; devra avoir moins de 6 mois à la signature du bail."
    );
    expect(assessDiagnosticValidity("erp", "2025-08-19", null, REFERENCE_DAY).motif).toBe(
      "ERP périmé depuis le 19/02/2026 (6 mois) : à refaire (gratuit sur errial.georisques.gouv.fr)."
    );
    // Provided but not read (null): the mention is due.
    expect(assessDiagnosticValidity("dpe", "2026-05-12", null, REFERENCE_DAY, null, null).motif).toContain(
      "la date imprimée n'a pas été lue"
    );
  });

  it("⚠⚠ the paid reading found 03/04/2029 (aberrant): reported as a watch point, never kept, and the file is named", () => {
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
    expect(v.motif).toBe("DPE valable jusqu'au 11/05/2036 (date imprimée sur le rapport, page 19).");
    expect(v.ecartLecture).toBe(
      "La lecture avait relevé une autre date de fin (03/04/2029) ; c'est la date imprimée sur le rapport (11/05/2036) qui est retenue."
    );
    // Without a printed date, the computed date is kept (the reading is years away from the computation), and the gap says so too.
    const calc = assessDiagnosticValidity("dpe", "2026-05-12", null, REFERENCE_DAY, null, null, "2029-04-03");
    expect(calc.fin).toBe("2036-05-12");
    expect(calc.origineFin).toBe("calculee");
    expect(calc.ecartLecture).toBe(
      "La lecture avait relevé une autre date de fin (03/04/2029), qui ne concorde pas avec la règle des 10 ans ; " +
        "c'est la date calculée d'après le rapport (12/05/2036) qui est retenue."
    );
    // ⚠ The watch point NAMES the file when given one (rule 16: every displayed value carries its origin).
    const named = assessDiagnosticValidity(
      "dpe",
      "2026-05-12",
      null,
      REFERENCE_DAY,
      null,
      undefined,
      "2029-04-03",
      "dpe_file_HugoBRUNET_c7d31.pdf"
    );
    expect(named.ecartLecture).toBe(
      "La lecture de dpe_file_HugoBRUNET_c7d31.pdf avait relevé une autre date de fin (03/04/2029), qui ne concorde pas avec la règle des 10 ans ; " +
        "c'est la date calculée d'après le rapport (12/05/2036) qui est retenue."
    );
  });

  /**
   * ⚠⚠ DECISION 10 OF THE MAIN SESSION (14/09/2026, fifth round): when
   * no printed date is readable (document read before 14/09 not yet
   * reopened, or a scan), the date the reading found on the report is
   * KEPT if it agrees with the computation (45 days for a DPE: the
   * completion date is often the visit date), with its origin. 6141
   * prints « 16/04/2034 » on page 2, the reading had picked it up, and the screen said
   * 02/04/2034 (ten years after the visit of 02/04/2024) blaming the reading.
   */
  it('⚠⚠ the 6141 case: the reading said 16/04/2034, the visit was on 02/04/2024: 16/04/2034 is kept, "lue sur le rapport par la lecture"', () => {
    const v = assessDiagnosticValidity("dpe", "2024-04-02", null, REFERENCE_DAY, null, undefined, "2034-04-16");
    expect(v.valide).toBe(true);
    expect(v.fin).toBe("2034-04-16");
    expect(v.origineFin).toBe("lue");
    expect(v.motif).toBe("DPE valable jusqu'au 16/04/2034 (date lue sur le rapport par la lecture).");
    expect(v.ecartLecture).toBeUndefined();
    // Searched on the text layer and not read (scan of 6836: 07/03/2032 computed, 11/03/2032 read): the reading is kept too.
    const scan = assessDiagnosticValidity("dpe", "2022-03-07", null, REFERENCE_DAY, null, null, "2032-03-11");
    expect(scan.fin).toBe("2032-03-11");
    expect(scan.origineFin).toBe("lue");
    expect(scan.ecartLecture).toBeUndefined();
    // 6312: 16/03/2036 read, 17/03/2036 computed.
    const v6312 = assessDiagnosticValidity("dpe", "2026-03-17", null, REFERENCE_DAY, null, null, "2036-03-16");
    expect(v6312.fin).toBe("2036-03-16");
    expect(v6312.origineFin).toBe("lue");
    expect(v6312.ecartLecture).toBeUndefined();
    // An unreadable reading produces nothing.
    expect(assessDiagnosticValidity("dpe", "2026-03-17", null, REFERENCE_DAY, null, null, "n/a")).toMatchObject({
      fin: "2036-03-17",
      origineFin: "calculee",
    });
    expect(assessDiagnosticValidity("dpe", "2026-03-17", null, REFERENCE_DAY, null, null, "n/a").ecartLecture).toBeUndefined();
    // As soon as a printed date is read on the text layer, it is authoritative, as before.
    expect(
      assessDiagnosticValidity("dpe", "2024-04-02", null, REFERENCE_DAY, null, { date: "2034-04-16", page: 2 }, "2034-04-16")
    ).toMatchObject({ fin: "2034-04-16", origineFin: "imprimee" });
    // At the window limit (45 days): kept; beyond it: discarded and flagged.
    expect(assessDiagnosticValidity("dpe", "2024-04-02", null, REFERENCE_DAY, null, null, "2034-05-17").origineFin).toBe("lue");
    expect(assessDiagnosticValidity("dpe", "2024-04-02", null, REFERENCE_DAY, null, null, "2034-05-18").origineFin).toBe(
      "calculee"
    );
    expect(assessDiagnosticValidity("dpe", "2024-04-02", null, REFERENCE_DAY, null, null, "2034-05-18").ecartLecture).toContain(
      "18/05/2034"
    );
  });

  it("⚠ for a six year report and a risk report, the window is seven days", () => {
    expect(assessDiagnosticValidity("elec", "2024-10-08", null, REFERENCE_DAY, null, undefined, "2030-10-13")).toMatchObject({
      fin: "2030-10-13",
      origineFin: "lue",
    });
    expect(assessDiagnosticValidity("elec", "2024-10-08", null, REFERENCE_DAY, null, undefined, "2030-10-16")).toMatchObject({
      fin: "2030-10-08",
      origineFin: "calculee",
    });
    expect(assessDiagnosticValidity("erp", "2026-05-13", null, REFERENCE_DAY, null, undefined, "2026-11-16")).toMatchObject({
      fin: "2026-11-16",
      origineFin: "lue",
    });
    expect(assessDiagnosticValidity("erp", "2026-05-13", null, REFERENCE_DAY, null, undefined, "2026-11-24")).toMatchObject({
      fin: "2026-11-13",
      origineFin: "calculee",
    });
    expect(assessDiagnosticValidity("erp", "2026-05-13", null, REFERENCE_DAY, null, undefined, "2026-11-16").motif).toBe(
      "ERP valable jusqu'au 16/11/2026 (6 mois ; date lue sur le rapport par la lecture) ; devra avoir moins de 6 mois à la signature du bail."
    );
  });

  it("⚠ the printed date and the rule differ by more than a day: it is said, and the report wins", () => {
    const v = assessDiagnosticValidity("dpe", "2026-05-12", null, REFERENCE_DAY, null, { date: "2036-03-31", page: 1 }, null);
    expect(v.fin).toBe("2036-03-31");
    expect(v.motif).toBe(
      "DPE valable jusqu'au 31/03/2036 (date imprimée sur le rapport, page 1 ; la règle des 10 ans donnerait le 12/05/2036 : " +
        "c'est la date imprimée qui est retenue)."
    );
    // A one-day gap, as on 6587, does not warrant a mention.
    expect(
      assessDiagnosticValidity("dpe", "2026-05-12", null, REFERENCE_DAY, null, { date: "2036-05-11", page: 19 }).motif
    ).not.toContain("la règle des");
  });

  it("⚠⚠ statutory lapse comes first: a DPE of 17/02/2021 printing 16/02/2031 has lapsed", () => {
    const v = assessDiagnosticValidity(
      "dpe",
      "2021-02-17",
      null,
      REFERENCE_DAY,
      null,
      { date: "2031-02-16", page: 1 },
      "2031-02-16"
    );
    expect(v.valide).toBe(false);
    expect(v.motif).toContain("caduc");
    expect(v.motif).toContain("01/07/2021");
    expect(v.fin).toBeUndefined();
    expect(v.origineFin).toBeUndefined();
    expect(v.ecartLecture).toBeUndefined();
  });

  it("a DPE expired by its printed date says so with the origin (6587, seen from 2037)", () => {
    const IN_2037 = new Date("2037-01-01T08:00:00Z");
    const v = assessDiagnosticValidity("dpe", "2026-05-12", null, IN_2037, null, { date: "2036-05-11", page: 19 }, null);
    expect(v.valide).toBe(false);
    expect(v.motif).toBe("DPE périmé depuis le 11/05/2036 (date imprimée sur le rapport, page 19) : à refaire.");
    expect(v.fin).toBe("2036-05-11");
    // Without the page, the mention stays correct.
    expect(
      assessDiagnosticValidity("dpe", "2026-05-12", null, IN_2037, null, { date: "2036-05-11", page: null }).motif
    ).toContain("(date imprimée sur le rapport)");
  });

  it("without a survey date nothing is judged, even with a printed date (lapse cannot be checked)", () => {
    const v = assessDiagnosticValidity("dpe", null, null, REFERENCE_DAY, null, { date: "2036-05-11", page: 19 }, "2029-04-03");
    expect(v.valide).toBeNull();
    expect(v.fin).toBeUndefined();
    expect(v.ecartLecture).toBeUndefined();
  });
});

describe(`⚠⚠ the risk report: "Valide jusqu'au" read, otherwise 6 computed months`, () => {
  it(`6587 prints "Valide jusqu'au 13/11/2026"`, () => {
    const v = assessDiagnosticValidity("erp", "2026-05-13", null, REFERENCE_DAY, null, { date: "2026-11-13", page: 31 }, null);
    expect(v.valide).toBe(true);
    expect(v.motif).toBe(
      "ERP valable jusqu'au 13/11/2026 (6 mois ; date imprimée sur le rapport, page 31) ; devra avoir moins de 6 mois à la signature du bail."
    );
    expect(v.fin).toBe("2026-11-13");
    expect(v.origineFin).toBe("imprimee");
  });

  it("without a printed date (searched, not read): 6 computed months, and the reason says so", () => {
    const v = assessDiagnosticValidity("erp", "2026-05-13", null, REFERENCE_DAY, null, null);
    expect(v.motif).toBe(
      "ERP valable jusqu'au 13/11/2026 (6 mois ; date calculée : 6 mois après le rapport du 13/05/2026, la date imprimée n'a pas été lue) ; " +
        "devra avoir moins de 6 mois à la signature du bail."
    );
    expect(v.fin).toBe("2026-11-13");
    expect(v.origineFin).toBe("calculee");
  });

  it("an ERP expired by its printed date", () => {
    const v = assessDiagnosticValidity("erp", "2025-08-19", null, REFERENCE_DAY, null, { date: "2026-02-19", page: 1 }, null);
    expect(v.valide).toBe(false);
    expect(v.motif).toBe(
      "ERP périmé depuis le 19/02/2026 (6 mois ; date imprimée sur le rapport, page 1) : à refaire (gratuit sur errial.georisques.gouv.fr)."
    );
  });

  /**
   * ⚠⚠ ZERO WRONG FIGURE (review of 14/09/2026, fourth round): the end
   * date returned as code (`fin`, YYYY-MM-DD) must denote the SAME day as the one
   * in the reason. Six months added in local time cross a DST change
   * (November to May, February to August): returned in universal time, the
   * end fell on the day before (« périmé depuis le 20/05/2026 » and `fin` 2026-05-19
   * on the risk report of 20/11/2025 of 6029; 2021-08-16 versus 17/08/2021
   * on that of 6718). A single date, the calendar one.
   */
  it("the coded end date and the reason's date are the same day, even across a DST change", () => {
    const dayInReason = (reason: string) => {
      const m = reason.match(/(\d{2})\/(\d{2})\/(\d{4})/);
      return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
    };
    const testCase: Array<["erp" | "dpe" | "elec" | "gaz", string]> = [
      ["erp", "2025-11-20"],
      ["erp", "2021-02-17"],
      ["erp", "2026-01-22"],
      ["erp", "2026-05-13"],
      ["erp", "2026-04-30"],
      ["erp", "2026-10-31"],
      ["dpe", "2026-05-12"],
      ["dpe", "2021-07-01"],
      ["elec", "2024-10-08"],
      ["gaz", "2020-12-31"],
    ];
    for (const [code, date] of testCase) {
      const v = assessDiagnosticValidity(code, date, null, REFERENCE_DAY, null, null, null);
      expect(v.fin, `${code} ${date}`).toBe(dayInReason(v.motif.replace(/après le rapport du \d{2}\/\d{2}\/\d{4}/, "")));
    }
    // The two cases: the risk reports of 20/11/2025 (6029) and of 17/02/2021 (6718).
    const erp1 = assessDiagnosticValidity("erp", "2025-11-20", null, REFERENCE_DAY, null, null, null);
    expect(erp1).toMatchObject({ valide: false, fin: "2026-05-20" });
    expect(erp1.motif).toContain("ERP périmé depuis le 20/05/2026");
    const erp2 = assessDiagnosticValidity("erp", "2021-02-17", null, REFERENCE_DAY, null, null, null);
    expect(erp2).toMatchObject({ valide: false, fin: "2021-08-17" });
    expect(erp2.motif).toContain("ERP périmé depuis le 17/08/2021");
    // And a printed date is returned as is.
    expect(
      assessDiagnosticValidity("erp", "2025-11-20", null, REFERENCE_DAY, null, { date: "2026-05-19", page: 87 }, null).fin
    ).toBe("2026-05-19");
  });
});

describe("⚠⚠ electricity and gas reports: 6 years, and the reading is never authoritative", () => {
  it("the 6141 Consuel: the reading said 27/03/2025, the report stays valid 6 years", () => {
    const v = assessDiagnosticValidity("elec", "2024-10-08", null, REFERENCE_DAY, null, null, "2025-03-27");
    expect(v.valide).toBe(true);
    expect(v.fin).toBe("2030-10-08");
    expect(v.origineFin).toBe("calculee");
    expect(v.motif).toBe(
      "État valable jusqu'au 08/10/2030 (6 ans en location ; date calculée : 6 ans après le rapport du 08/10/2024, la date imprimée n'a pas été lue)."
    );
    expect(v.ecartLecture).toBe(
      "La lecture avait relevé une autre date de fin (27/03/2025), qui ne concorde pas avec la règle des 6 ans ; " +
        "c'est la date calculée d'après le rapport (08/10/2030) qui est retenue."
    );
  });

  it("6587: the reading said 21/02/2030 for the 12/05/2026 electricity report, 12/05/2032 is kept", () => {
    const v = assessDiagnosticValidity("elec", "2026-05-12", null, REFERENCE_DAY, null, null, "2030-02-21");
    expect(v.fin).toBe("2032-05-12");
    expect(v.ecartLecture).toContain("21/02/2030");
    expect(v.ecartLecture).toContain("12/05/2032");
  });

  it("a gas report with its printed date, and expired", () => {
    const v = assessDiagnosticValidity("gaz", "2019-02-26", null, REFERENCE_DAY, null, { date: "2025-02-25", page: 3 }, null);
    expect(v.valide).toBe(false);
    expect(v.motif).toBe(
      "État périmé depuis le 25/02/2025 (6 ans en location ; date imprimée sur le rapport, page 3) : à refaire."
    );
    expect(v.fin).toBe("2025-02-25");
    expect(v.origineFin).toBe("imprimee");
  });
});

/**
 * ⚠⚠ DECISION 11 OF THE MAIN SESSION (14/09/2026, fifth round): the
 * text meant for the OWNER NEVER carries the date's origin nor the
 * computation mention. On 6718, the email said « ERP périmé depuis
 * le 17/08/2021 (6 mois ; date calculée : 6 mois après le rapport du
 * 17/02/2021, la date imprimée n'a pas été lue) : à refaire ... » : du jargon
 * written for the manager, which makes the landlord believe we did not read
 * their document.
 */
describe("⚠⚠ the short reason for the owner (motifBailleur)", () => {
  it("the 6718 case: the ERP of 17/02/2021, printed date searched and not read", () => {
    const v = assessDiagnosticValidity("erp", "2021-02-17", null, REFERENCE_DAY, null, null, null);
    expect(v.motif).toBe(
      "ERP périmé depuis le 17/08/2021 (6 mois ; date calculée : 6 mois après le rapport du 17/02/2021, la date imprimée n'a pas été lue) : à refaire (gratuit sur errial.georisques.gouv.fr)."
    );
    expect(v.motifBailleur).toBe("ERP périmé depuis le 17/08/2021 (6 mois) : à refaire (gratuit sur errial.georisques.gouv.fr).");
    expect(v.motifBailleur).not.toContain("date calculée");
    expect(v.motifBailleur).not.toContain("la date imprimée n'a pas été lue");
  });

  it("the short reason never carries the origin, whatever it is (printed, read, computed)", () => {
    expect(
      assessDiagnosticValidity("dpe", "2026-05-12", null, REFERENCE_DAY, null, { date: "2036-05-11", page: 19 }, null)
        .motifBailleur
    ).toBe("DPE valable jusqu'au 11/05/2036.");
    expect(assessDiagnosticValidity("dpe", "2024-04-02", null, REFERENCE_DAY, null, undefined, "2034-04-16").motifBailleur).toBe(
      "DPE valable jusqu'au 16/04/2034."
    );
    expect(
      assessDiagnosticValidity("dpe", "2026-05-12", null, new Date("2037-01-01T08:00:00Z"), null, null, null).motifBailleur
    ).toBe("DPE périmé depuis le 12/05/2036 : à refaire.");
    expect(assessDiagnosticValidity("elec", "2018-10-08", null, REFERENCE_DAY, null, null, null).motifBailleur).toBe(
      "État périmé depuis le 08/10/2024 (6 ans en location) : à refaire."
    );
    expect(
      assessDiagnosticValidity("gaz", "2019-02-26", null, REFERENCE_DAY, null, { date: "2025-02-25", page: 3 }, null)
        .motifBailleur
    ).toBe("État périmé depuis le 25/02/2025 (6 ans en location) : à refaire.");
    expect(
      assessDiagnosticValidity("erp", "2026-05-13", null, REFERENCE_DAY, null, { date: "2026-11-13", page: 31 }, null)
        .motifBailleur
    ).toBe("ERP valable jusqu'au 13/11/2026 (6 mois) ; devra avoir moins de 6 mois à la signature du bail.");
  });

  it("for reasons without origin (lapsed, lead, asbestos, area...), the short reason is the reason itself", () => {
    for (const [code, date] of [
      ["dpe", "2021-02-17"],
      ["plomb", "2026-03-16"],
      ["amiante", "2026-03-16"],
      ["surface", "2026-03-16"],
      ["ensa", "2026-03-16"],
      ["termites", "2026-03-16"],
      ["merule", "2026-03-16"],
    ] as const) {
      const v = assessDiagnosticValidity(
        code,
        date,
        "Présence",
        REFERENCE_DAY,
        true,
        { date: "2029-06-18", page: 4 },
        "2029-06-18"
      );
      expect(v.motifBailleur, code).toBe(v.motif);
    }
    expect(assessDiagnosticValidity("dpe", null, null, REFERENCE_DAY).motifBailleur).toBe(
      assessDiagnosticValidity("dpe", null, null, REFERENCE_DAY).motif
    );
  });

  /**
   * ⚠⚠ THE SHORT REASON KEEPS THE CAUSE (scope decision 17, seventh round):
   * for lead and asbestos, the cause is written AFTER the instruction in the
   * card's reason, and a blind cut from « à refaire » dropped it
   * (« Constat plomb périmé depuis le 11/04/2024 » without « présence de plomb :
   * 6 ans » in the email, although it was there before the rework). The short
   * reason is written separately, the cause in plain words, without instruction.
   */
  it("⚠⚠ expired lead and asbestos: the short reason carries the reason, without instruction or dash", () => {
    const lead = assessDiagnosticValidity("plomb", "2018-04-11", "Présence de plomb", REFERENCE_DAY, true);
    expect(lead.valide).toBe(false);
    expect(lead.motif).toContain("à refaire (présence de plomb : 6 ans)");
    expect(lead.motifBailleur).toBe("Constat plomb périmé depuis le 11/04/2024 (présence de plomb : 6 ans).");
    expect(lead.motifBailleur).not.toContain(EM_DASH);

    const oldReport = assessDiagnosticValidity("amiante", "2011-05-23", "Absence d'amiante", REFERENCE_DAY, false);
    expect(oldReport.valide).toBe(false);
    expect(oldReport.motifBailleur).toBe(
      "Repérage amiante du 23/05/2011 : antérieur au 01/04/2013, à refaire même si négatif (listes de matériaux incomplètes)."
    );

    const assessment = assessDiagnosticValidity("amiante", "2020-02-04", "Présence d'amiante", REFERENCE_DAY, true);
    expect(assessment.valide).toBe(false);
    expect(assessment.motif).toContain("à faire établir");
    expect(assessment.motifBailleur).toBe(
      "Amiante en place : l'évaluation périodique de l'état de conservation devait être refaite avant le 04/02/2023 (3 ans depuis le repérage)."
    );
    expect(assessment.motifBailleur).not.toContain(EM_DASH);

    // DPE, ERP and electrical report: the previous short reason, unchanged.
    expect(assessDiagnosticValidity("dpe", "2019-06-24", null, REFERENCE_DAY).motifBailleur).toBe(
      assessDiagnosticValidity("dpe", "2019-06-24", null, REFERENCE_DAY).motif
    );
    expect(assessDiagnosticValidity("erp", "2025-01-29", null, REFERENCE_DAY).motifBailleur).toBe(
      "ERP périmé depuis le 29/07/2025 (6 mois) : à refaire (gratuit sur errial.georisques.gouv.fr)."
    );
    expect(assessDiagnosticValidity("elec", "2018-08-14", null, REFERENCE_DAY).motifBailleur).toBe(
      "État périmé depuis le 14/08/2024 (6 ans en location) : à refaire."
    );
  });
});

describe("the other diagnostics are untouched", () => {
  it("lead, asbestos, area, ENSA, termites: no chosen end date, no reading gap", () => {
    for (const code of ["plomb", "amiante", "surface", "ensa", "termites", "merule"] as const) {
      const v = assessDiagnosticValidity(
        code,
        "2026-03-16",
        "Présence",
        REFERENCE_DAY,
        true,
        { date: "2029-06-18", page: 4 },
        "2029-06-18"
      );
      expect(v.fin, code).toBeUndefined();
      expect(v.origineFin, code).toBeUndefined();
      expect(v.ecartLecture, code).toBeUndefined();
    }
  });

  it("no new reason carries an em dash character", () => {
    const reasons = [
      assessDiagnosticValidity("dpe", "2026-05-12", null, REFERENCE_DAY, null, { date: "2036-05-11", page: 19 }, "2029-04-03"),
      assessDiagnosticValidity("dpe", "2026-05-12", null, new Date("2037-01-01T08:00:00Z"), null, null, null),
      assessDiagnosticValidity("erp", "2026-05-13", null, REFERENCE_DAY, null, { date: "2026-11-13", page: 31 }, null),
      assessDiagnosticValidity("erp", "2025-08-19", null, REFERENCE_DAY),
      assessDiagnosticValidity("elec", "2024-10-08", null, REFERENCE_DAY, null, null, "2025-03-27"),
      assessDiagnosticValidity("gaz", "2019-02-26", null, REFERENCE_DAY),
    ];
    for (const v of reasons) {
      expect(v.motif).not.toContain(EM_DASH);
      expect(v.ecartLecture ?? "").not.toContain(EM_DASH);
    }
  });
});
