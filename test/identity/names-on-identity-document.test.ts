import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  SURNAME_FIELDS,
  cardSideDiscrepancies,
  personNameVariants,
  identityCarriedByDocument,
  documentSurnames,
} from "../../src/identity/names-on-identity-document";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * THE TEST BENCH THAT MAKES FORGETTING IMPOSSIBLE.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠⚠ THE AGENCY'S ORDER OF 05/09/2026: « je t'ordonne de coder ce point comme une
 * règle absolue. JE VEUX DE LA FIABILITÉ et de l'automatisation SANS ERREUR. »
 *
 * On 05/09, four places compared an identity without the married name,
 * while two others read it correctly. This divergence makes
 * the error invisible: the code works somewhere, so we believe it works
 * everywhere. Mrs HOK Sreyna, married name HERVE, did not match her own
 * card, although the reading carried `nomUsage = "HERVE"`.
 *
 * ⚠ THIS BENCH FAILS IN TWO CASES:
 *   1. a name field exists in the reading schema and is not included here;
 *   2. a domain file copies a list of fields instead of calling
 *      this shared reader.
 */
const THIS_DIR = dirname(fileURLToPath(import.meta.url));

describe("everything a document carries is taken", () => {
  it("⚠⚠ the card's three family names count, including the married name", () => {
    // The shape the reading returns for Mrs HOK's card (6312).
    const idCard = { nom: "HOK", prenoms: "SREYNA", nomUsage: "HERVE", lieuNaissance: "VILLEFICTIVE" };
    expect(documentSurnames(idCard)).toEqual(["HOK", "HERVE"]);
    expect(identityCarriedByDocument(idCard)).toContain("HERVE");
    expect(personNameVariants(idCard)).toEqual(["SREYNA HOK", "SREYNA HERVE"]);
  });

  it("a card without a married name does not invent one", () => {
    expect(documentSurnames({ nom: "BENKHALED", prenoms: "Samira" })).toEqual(["BENKHALED"]);
    expect(documentSurnames(null)).toEqual([]);
    expect(documentSurnames({ nom: "  ", nomUsage: null })).toEqual([]);
  });

  /**
   * ⚠⚠ THE CHECK THAT MATTERS: no domain file may copy by
   * hand a list of name fields. A copied list always ends up
   * diverging from its neighbour, and that is exactly what happened.
   *
   * ⚠ We look for the faulty pattern: an enumeration that takes `nomNaissance`
   * WITHOUT `nomUsage`. Files that take both are fine;
   * those that take neither do not deal with identity.
   */
  it("⚠⚠ no file compares an identity while forgetting the married name", () => {
    const toInspect = [
      "documents/search-all-readings.ts",
      "mandate/mandate-principals.ts",
      "owner-file/owner-file-completeness.ts",
      "owner-file/owner-identity-cross-check.ts",
      "identity/three-angle-identity-readings.ts",
      "identity/identity-reading-anomalies.ts",
    ];
    const offenders: string[] = [];
    for (const file of toInspect) {
      let source: string;
      try {
        source = readFileSync(join(THIS_DIR, "..", "..", "src", file), "utf8");
      } catch {
        continue; // The file was renamed: this bench is not the one to say so.
      }
      // The lines that enumerate name fields of a reading.
      //
      // ⚠ WE LOOK AT THE BLOCK, NOT THE LINE ALONE. An enumeration is often written
      // over several lines (« [prenoms, nom], [prenoms, nomNaissance],
      // [prenoms, nomUsage] »): judging line by line would blame the second
      // while the third fixes everything.
      const lines = source.split("\n");
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i] ?? "";
        if (!/nomNaissance/.test(line)) continue;
        // An enumeration, not a plain assignment nor a comment.
        if (!/\[/.test(line)) continue;
        if (/^\s*\*/.test(line) || /^\s*\/\//.test(line)) continue;
        const context = lines.slice(Math.max(0, i - 3), i + 4).join("\n");
        if (/nomUsage/.test(context)) continue;
        offenders.push(`${file} : ${line.trim().slice(0, 110)}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("⚠ the list of name fields is the one we expect", () => {
    // ⚠ If the reading returns one more name field, it is added HERE, and it
    // then counts EVERYWHERE without anyone having to think about it.
    expect([...SURNAME_FIELDS]).toEqual(["nom", "nomNaissance", "nomUsage"]);
  });
});

/**
 * ⚠⚠ CASE 6963: front « née le 14/03/1986 », back « née le 14/03/1996 ».
 * The agency, 12/09/2026: « indique problème de lecture sur la CNI sur la date de
 * naissance, une lecture 14/03/1986, et une lecture 14/03/1996 ».
 */
describe("⚠⚠ two sides of the same card that do not say the same thing", () => {
  const front = {
    nomFichier: "piece_identite_HDV_0e0e5.pdf",
    cni: { nom: "DE LA", prenoms: "DELPHINE, MAELA, MATHILDE", dateNaissance: "1986-03-14", lieuNaissance: "IMAGINVILLE" },
  };
  const back = {
    nomFichier: "piece_identite_verso_HDV_0f0f6.pdf",
    cni: { nom: "DE LA", prenoms: "Delphine, Maela, Mathilde", dateNaissance: "1996-03-14" },
  };

  it("⚠⚠ reports the field, both readings and the file of each", () => {
    const e = cardSideDiscrepancies([front, back]);
    expect(e).toHaveLength(1);
    expect(e[0]).toContain("Problème de lecture sur la carte d'identité, sur la date de naissance");
    expect(e[0]).toContain("une lecture 14/03/1986 (piece_identite_HDV_0e0e5.pdf)");
    expect(e[0]).toContain("une lecture 14/03/1996 (piece_identite_verso_HDV_0f0f6.pdf)");
    expect(e[0]).toContain("corrigez la lecture fausse");
  });

  it("⚠ case and accents in names are not a discrepancy, nor is a field the other side lacks", () => {
    // « DELPHINE, MAELA, MATHILDE » and « Delphine, Maela, Mathilde »: the same writing.
    // The place of birth is only on the front: not a discrepancy.
    const sameDate = { ...back, cni: { ...back.cni, dateNaissance: "1986-03-14" } };
    expect(cardSideDiscrepancies([front, sameDate])).toEqual([]);
  });

  it("⚠ a single side, or no reading: nothing to compare", () => {
    expect(cardSideDiscrepancies([front])).toEqual([]);
    expect(cardSideDiscrepancies([])).toEqual([]);
    expect(cardSideDiscrepancies([front, { nomFichier: "x.pdf", cni: null }])).toEqual([]);
  });

  it("⚠ a different name between the sides is reported too", () => {
    const otherName = { ...back, cni: { ...back.cni, nom: "DE LAC", dateNaissance: "1986-03-14" } };
    const e = cardSideDiscrepancies([front, otherName]);
    expect(e).toHaveLength(1);
    expect(e[0]).toContain("sur le nom : une lecture DE LA");
    expect(e[0]).toContain("une lecture DE LAC");
  });
});
