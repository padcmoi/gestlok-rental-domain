/**
 * Import of a GP1 file.
 *
 * The cases reproduce file 6647, read through the API on 2026-08-03, with
 * fictitious values. The odd shapes are not invented: GP1 really stores an
 * amount as text and a property kind in a column that looks like a lease
 * type.
 */
import { describe, expect, it } from "vitest";
import { lotsEntrustedPerGp1, importGp1File } from "../../src/gp1/gp1-file-import";

describe("lots entrusted to management", () => {
  // The nature may be missing when the deed does not name the lot: the
  // written description of the same lot is read instead.
  const isDwelling = (l: { nature: string | null; description?: string }) =>
    /appartement|maison|studio/i.test(`${l.nature ?? ""} ${l.description ?? ""}`);

  it("⚠⚠ A LOT WHOSE DEED GIVES NEITHER NATURE NOR DESCRIPTION is discarded, it does not break the matching", () => {
    // The nature MAY be empty (description cut, missing page: 6381).
    // So may the description: some readings kept from before 16/08/2026 lack
    // the column. A silent lot is entrusted by no GP1 word: it is discarded,
    // and the manager will tick it again if it must go. It must ABOVE ALL not
    // be kept on the benefit of the doubt: an extra lot goes into the mandate
    // at the notary without anyone seeing it.
    const lots = [
      { num: "24", nature: "Appartement T3", description: "au deuxième étage" },
      { num: "99", nature: null },
    ];
    const r = lotsEntrustedPerGp1(lots, "Cave", isDwelling);
    expect(r.retenus.map((l) => l.num)).toEqual(["24"]);
    expect(r.ecartes.map((l) => l.num)).toEqual(["99"]);
    // And the cellar GP1 announces stays flagged as missing from the deed.
    expect(r.introuvables).toEqual(["cave"]);
  });
});

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ WHAT GP1 STORES IN A COLUMN DOES NOT ALWAYS HAVE THE COLUMN'S TYPE.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * GP1 stores an amount as text, a yes/no as a number, a boolean or a string,
 * and sometimes a number where the import expects a phrase (the header of
 * this suite already says so for 6647). Each guard of `textOf`, `numberOf`
 * and `yesValueOf` exists for a column that arrived in another shape than
 * the one assumed: this block replays those shapes.
 */
describe("⚠⚠ the shapes GP1 stores its values in", () => {
  const RECORD = { user_id: 1, first_name: "Yann", last_name: "MORVANT" };
  const imported = (folder: Record<string, unknown>, charges: Record<string, unknown> | null = null) =>
    importGp1File({ folder: { id: 4500, ...folder }, owner: RECORD, typePropriete: null, charges, bail: null });

  it("⚠ A LEASE TYPE STORED AS A NUMBER is read, and if unrecognized the caveat QUOTES it", () => {
    // The `type_of_lease` column carries a phrase on the portfolio files, but
    // nothing stops GP1 from putting a table id there. Hiding it ("empty
    // column") would pick the lease type blindly; importing it as a label
    // would pick a wrong lease, and a wrong lease changes the LEGAL DURATIONS
    // of the mandate. We quote it and hand over.
    const r = imported({ type_of_lease: 3 });
    expect(r.decisions.typeBail).toBeUndefined();
    expect(r.reserves.join("\n")).toContain("Type de bail non reconnu dans GP1 (« 3 »)");
  });

  it("⚠⚠ A RENT THAT IS NOT A NUMBER NEVER BECOMES ZERO", () => {
    // `Number("")` is 0, `Number("à définir")` is NaN, and a numeric GP1
    // column may carry either. A 0 € rent sent to the mandate reads as a free
    // letting; a displayed NaN reads as a failure. In both cases the decision
    // stays NOT TAKEN.
    expect(imported({ rent_price_excluding_charges: "à définir" }).decisions.loyerMensuel).toBeUndefined();
    expect(imported({ rent_price_excluding_charges: "" }).decisions.loyerMensuel).toBeUndefined();
    // And a number that is not one (a division by zero passed through as is
    // by a GP1 computation) does not get through either.
    expect(imported({ rent_price_excluding_charges: Number.POSITIVE_INFINITY }).decisions.loyerMensuel).toBeUndefined();
    expect(imported({ taux_gli: Number.NaN }).mandat.tauxGli).toBeNull();
    // The French decimal comma, however, is read.
    expect(imported({ rent_price_excluding_charges: "1420,50" }).decisions.loyerMensuel).toBe("1420.5");
  });

  it("⚠ A BOOLEAN YES/NO reads like a 1, and what is NEITHER decides nothing", () => {
    // GP1 mixes 1, « 1 » and true on the same column depending on the screen
    // that wrote it. The boolean was the only one of the three never played.
    expect(imported({ permis_louer: true }).decisions.permisLouerDeclare).toBe(true);
    expect(imported({ permis_louer: false }).decisions.permisLouerDeclare).toBe(false);
    expect(imported({ permis_louer: 1 }).decisions.permisLouerDeclare).toBe(true);
    expect(imported({ permis_louer: "1" }).decisions.permisLouerDeclare).toBe(true);
    // ⚠ And a STRUCTURED value (a join returned as an object, a list): it is
    // not "no", it is "we do not know". The decision stays to be taken on
    // screen, it does not go out as "no" in the mandate.
    expect(imported({ permis_louer: {} }).decisions.permisLouerDeclare).toBeUndefined();
    expect(imported({ permis_louer: [1] }).decisions.permisLouerDeclare).toBeUndefined();
  });

  it("⚠ AN ONGOING PROCEDURE STORED AS A NUMBER still goes through: what is written is imported", () => {
    // A procedure number entered alone in the text box. The notary must have
    // this information: losing it because the column does not have the
    // expected type would drop it from the mandate.
    expect(imported({ procedures_en_cours: 6094 }).decisions.proceduresEnCours).toBe("6094");
    expect(imported({ procedures_en_cours: "   " }).decisions.proceduresEnCours).toBeUndefined();
  });

  it("⚠ a TICKED `is_bee` means a mandate of the second agency, and it takes precedence over `is_gest`", () => {
    expect(imported({ is_bee: 1, is_gest: 1 }).mandat.estBee).toBe(true);
    expect(imported({ is_bee: 0, is_gest: 1 }).mandat.estBee).toBe(false);
    expect(imported({}).mandat.estBee).toBeNull();
  });

  it("⚠⚠ 6587: A CHARGES AMOUNT WITH EIGHT DECIMALS IS FLAGGED, whether it comes as a number OR AS TEXT", () => {
    // 6587 carries `rent_charges_price = 7.41666667` (89 / 12). GP1 also
    // stores amounts as TEXT (« 735 » for `owner_rental_fees`, 6647): the same
    // box may therefore arrive in both shapes, and the agency's finding of
    // 11/09/2026 applies to both. Flagging it on the number only would let
    // « 7.41666667 » through silently the day GP1 writes it in quotes.
    const r = imported({ rent_charges_price: "7.41666667", rent_price_excluding_charges: 746 });
    expect(r.decisions.chargesMensuelles).toBe("7.42");
    const c = r.constats.join("\n");
    expect(c).toContain("GP1 porte « 7.41666667 », un montant à 8 décimales");
    expect(c).toContain("89 € divisés par 12");
    // And 7.42 € for 746 € of rent is 1 %: the rule "cross the two sources"
    // forbids letting it through without a word.
    expect(c).toContain("moins de 2 %");
  });

  it("⚠ « FORFAIT » in the charges option is not a provision: the two are not reconciled the same way", () => {
    // A flat charges fee gives rise to NO yearly reconciliation; a provision
    // does. Filing them the same way in the mandate makes the tenant face a
    // reconciliation they do not owe.
    expect(imported({ rent_charges_options: "Forfait de charges" }).decisions.typeCharges).toBe("forfait");
    expect(imported({ rent_charges_options: "Provision sur charges" }).decisions.typeCharges).toBe("provision");
    expect(imported({ rent_charges_options: "" }).decisions.typeCharges).toBeUndefined();
  });

  it("⚠⚠ WHAT THE PROVISION COVERS is stated in the mandate, and the finding says whether it MATCHES the lease", () => {
    // Two GP1 tables on the same subject: the ticked boxes of the file say
    // WHICH items, `app_foldercharges` says HOW MUCH. The mandate carries the
    // sentence « soit le montant des charges du bail » only when both tables
    // agree: writing it unchecked would make the landlord sign a provision
    // breakdown that does not add up.
    const matches = imported(
      { eau_froide: 1, chauffage: 1, rent_charges_price: 7.42 },
      { charges_eau_froide: 5, charges_chauffage: 2.42 }
    );
    expect(matches.decisions.listeDesCharges).toBe("eau froide (5 €), chauffage (2.42 €)");
    expect(matches.constats.join("\n")).toContain("eau froide (5 €), chauffage (2.42 €), soit le montant des charges du bail");

    // Same items, a total that does not match: the list goes, the agreement
    // sentence does NOT, and the gap is reported elsewhere.
    const gap = imported({ eau_froide: 1, rent_charges_price: 12 }, { charges_eau_froide: 96 });
    expect(gap.decisions.listeDesCharges).toBe("eau froide (96 €)");
    const gapText = gap.constats.join("\n");
    expect(gapText).toContain("Ce que couvre la provision : eau froide (96 €) (cases cochées");
    expect(gapText).not.toContain("soit le montant des charges du bail");

    // No box ticked, no table: nothing to say, and nothing is invented.
    expect(imported({ rent_charges_price: 85 }).decisions.listeDesCharges).toBeUndefined();
  });
});

/**
 * ⚠⚠ OTHER OWNERS FOR WHOM GP1 GIVES ONLY HALF A NAME.
 *
 * `authentication_otherowner` is entered by hand: a record may hold only the
 * first name, or nothing at all. Name-based deduplication must handle both
 * without losing a principal or inventing one.
 */
describe("⚠ another owner half entered in GP1", () => {
  it("a record reduced to its FIRST NAME stays a principal; a record WITH NO NAME AT ALL is ignored", () => {
    // Without this filter, the empty record (a row left from an abandoned
    // entry) went out as an anonymous principal: one more person to get to
    // sign at the notary, with no name to give them.
    const r = importGp1File({
      folder: { id: 4600, address: "12 Allée des Exemples", zip_code: "00002", city: "Villexemple les Bains" },
      owner: { user_id: 1, first_name: "Hugo", last_name: "BRUNET" },
      coProprietaires: [{ first_name: "Louise" }, { first_name: null, last_name: null }, { last_name: "BRUNET" }],
      typePropriete: null,
      charges: null,
      bail: null,
    });
    expect(r.coBailleurs.map((c) => `${c.prenom ?? ""}|${c.nom ?? ""}`)).toEqual(["Louise|", "|BRUNET"]);
    // No duplicate reported: « Louise » and « BRUNET » are not the same
    // person, and the empty record is not one.
    expect(r.constats.join("\n")).not.toContain("DEUX FOIS");
  });
});
