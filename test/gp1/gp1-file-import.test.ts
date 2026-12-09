/**
 * Import of a GP1 file.
 *
 * The cases reproduce file 6647, read through the API on 2026-08-03, with
 * fictitious values. The odd shapes are not invented: GP1 really stores an
 * amount as text and a property kind in a column that looks like a lease
 * type.
 */
import { describe, expect, it } from "vitest";
import {
  inventoryInclusionFromGp1,
  parseGp1LeaseDraftingTerms,
  lotsEntrustedPerGp1,
  importGp1File,
  gp1SourcesFromBlocks,
  agencyStructureOf,
  leaseTypeFromGp1,
} from "../../src/gp1/gp1-file-import";

/** File 6647, reduced to the columns we care about (fictitious values). */
const FOLDER_6647 = {
  id: 6647,
  is_gest: 1,
  is_bee: 0,
  civility: "M",
  owner_first_name: "YANN",
  owner_last_name: "MORVANT",
  owner_number: "06 12 34 56 78",
  owner_email: "y.morvant@example.com",
  location_type: "Appartement T3",
  type_of_lease: "Habitation vide",
  address: "7 Rue des Acacias",
  zip_code: "00001",
  city: "Exampleville",
  area: 68.37,
  rent_price_excluding_charges: 1420,
  rent_charges_price: 85,
  rent_charges_options: "Provision sur charges",
  annexes: "Cave, Garage",
  identifiant_fiscal: "000123456789",
  numero_mandat_gestion: "2468",
  management_fees: 9,
  owner_rental_fees: "735",
  rental_fee_amount: "Zone tendue (13€/m2)",
  permis_louer: 0,
  encadrement_loyer: 0,
  pinel: 0,
  already_rented: 0,
  tenant_id: 90412,
  dpe: "C",
  date_dpe: "2023-05-17",
  date_limit_dpe: "2033-05-17",
  amiante_comments: "Construction après 1997",
  crep_comments: "Construction après 1949",
  etat_gaz_comments: "Installation gaz qui a moins de 15 ans",
};

/** The owner record. It says « Yann » where the ACCOUNT says « nadia ». */
const OWNER_90318 = {
  user_id: 90318,
  first_name: "Yann",
  last_name: "morvant",
  civility: "M",
  phone_number: "06 12 34 56 78",
  address: "7 Rue des Acacias",
  city: "Exampleville",
  zip_code: "00001",
  situation_familiale: "Célibataire",
  regime_matrimonial: "Séparation de biens",
};

describe("import of a GP1 file", () => {
  it("tells the two structures apart: the same number exists on both sides", () => {
    expect(agencyStructureOf(FOLDER_6647)).toBe("GEST");
    expect(agencyStructureOf({ is_bee: 1, is_gest: 0 })).toBe("BEE");
    expect(agencyStructureOf({})).toBeNull();
  });

  it("does not mistake the kind of property for the lease type", () => {
    // `location_type` holds « Appartement T3 »: it is NOT a lease type.
    const r = importGp1File({
      folder: FOLDER_6647,
      owner: OWNER_90318,
      typePropriete: null,
      charges: null,
      bail: null,
    });
    expect(r.bien.nature).toBe("Appartement T3");
    expect(r.decisions.typeBail).toBe("nu");
  });

  it("reads the lease type both ways", () => {
    expect(leaseTypeFromGp1("Habitation vide")).toBe("nu");
    expect(leaseTypeFromGp1("Habitation meublée")).toBe("meuble");
    // No guessing: a wrong lease type changes the legal durations.
    expect(leaseTypeFromGp1("Local commercial")).toBeNull();
    expect(leaseTypeFromGp1(null)).toBeNull();
  });

  it("takes the identity from the RECORD, never from the account", () => {
    const r = importGp1File({
      folder: FOLDER_6647,
      owner: OWNER_90318,
      typePropriete: null,
      charges: null,
      bail: null,
    });
    // The account of this file is under the first name « nadia »: keeping it
    // would point to the wrong principal.
    expect(r.bailleur.prenom).toBe("Yann");
    expect(r.bailleur.situationFamiliale).toBe("Célibataire");
  });

  it("converts amounts stored as text", () => {
    const r = importGp1File({
      folder: FOLDER_6647,
      owner: OWNER_90318,
      typePropriete: null,
      charges: null,
      bail: null,
    });
    // `owner_rental_fees` holds the string « 735 » in GP1.
    expect(r.mandat.honorairesLocationBailleur).toBe(735);
    expect(r.mandat.honorairesGestionPourcent).toBe(9);
    expect(r.decisions.loyerMensuel).toBe("1420");
    expect(r.decisions.chargesMensuelles).toBe("85");
    expect(r.decisions.typeCharges).toBe("provision");
  });

  it("never turns an empty box into zero", () => {
    const r = importGp1File({
      folder: { id: 9, owner_rental_fees: "", management_fees: null },
      owner: null,
      typePropriete: null,
      charges: null,
      bail: null,
    });
    expect(r.mandat.honorairesLocationBailleur).toBeNull();
    expect(r.mandat.honorairesGestionPourcent).toBeNull();
  });

  it("compares GP1 fees to the legal table, without treating them as missing", () => {
    // ⚠⚠ THE AGENCY'S CORRECTION, 2026-08-16. This line fell under « what GP1
    // could not provide », with the note « it is a label, not a rate ». Both
    // were wrong: GP1 DOES give a value, and a value is indeed what we expect.
    // What had to be done was to compare it.
    const r = importGp1File({
      folder: FOLDER_6647,
      owner: OWNER_90318,
      typePropriete: null,
      charges: null,
      bail: null,
    });
    // ⚠⚠ TWO FEES, TWO COLUMNS (the agency's correction of 17/08/2026: « tu
    // indiques les montants locataires, pas propriétaire »). The MANDATE term
    // carries what the LANDLORD pays: `owner_rental_fees`, here « 735 ». The
    // comparison with the legal scale is about what the TENANT pays:
    // `rental_fee_amount`, capped by law (findings below).
    expect(r.mandat.libelleHonorairesLocation).toBe("735");
    expect(r.mandat.honorairesLocationBailleur).toBe(735);
    // It is NOT a caveat.
    expect(r.reserves.join(" ")).not.toContain("honoraires du locataire");
    // It is a quantified finding, carrying the gap and the applicable amount.
    const finding = r.constats.join(" ");
    expect(finding).toContain("13,00 €/m²");
    expect(finding).toContain("13,12 €/m²");
    expect(finding).toContain("0,12 €/m² EN DESSOUS");
  });

  it("reports the non-applicability reasons to check them", () => {
    const r = importGp1File({
      folder: FOLDER_6647,
      owner: OWNER_90318,
      typePropriete: null,
      charges: null,
      bail: null,
    });
    expect(r.diagnostics.motifs.map((m) => m.diagnostic)).toEqual(["amiante", "plomb", "gaz"]);
    expect(r.diagnostics.classeDpe).toBe("C");
  });

  it("says when the file is not found instead of returning nothing", () => {
    const r = importGp1File({
      folder: null,
      owner: null,
      typePropriete: null,
      charges: null,
      bail: null,
    });
    expect(r.reserves.join(" ")).toContain("pas été trouvé");
  });
});

describe("what the fee amount does not say", () => {
  /**
   * ⚠ MEANING ESTABLISHED ON FILE 6273, with a GP1 screenshot: the button
   * « État des lieux NON inclus » is ticked there and `state_of_play_owner`
   * holds 0.
   */
  it("reads the inventory in its THREE states, never two", () => {
    expect(inventoryInclusionFromGp1(1)).toBe("inclus");
    expect(inventoryInclusionFromGp1(0)).toBe("nonInclus");
    expect(inventoryInclusionFromGp1(null)).toBe("nonRenseigne");
    expect(inventoryInclusionFromGp1(undefined)).toBe("nonRenseigne");
    expect(inventoryInclusionFromGp1("")).toBe("nonRenseigne");
  });

  it("reads « 0 » as TEXT as a no, not a yes", () => {
    // GP1 returns the column sometimes as a number, sometimes as text. A
    // direct Boolean() would read the string « 0 » as yes, and an inventory
    // billed on top would pass for included.
    expect(inventoryInclusionFromGp1("0")).toBe("nonInclus");
    expect(inventoryInclusionFromGp1("1")).toBe("inclus");
  });

  it("imports the inventory of file 6273: NOT included", () => {
    const r = importGp1File({
      folder: { id: 6273, state_of_play_owner: 0 },
      owner: null,
      typePropriete: null,
      charges: null,
      bail: null,
    });
    expect(r.mandat.etatDesLieux).toBe("nonInclus");
  });

  it("assumes nothing when the inventory box is missing", () => {
    // It happens on recent files too. Folding into « inclus » would give up
    // billing a service without anyone deciding it.
    const r = importGp1File({
      folder: { id: 9 },
      owner: null,
      typePropriete: null,
      charges: null,
      bail: null,
    });
    expect(r.mandat.etatDesLieux).toBe("nonRenseigne");
  });

  it("reads the four known values of `bail_price`", () => {
    expect(parseGp1LeaseDraftingTerms("non_inclus")?.forme).toBe("nonInclus");
    expect(parseGp1LeaseDraftingTerms("inclus")?.forme).toBe("inclus");
    expect(parseGp1LeaseDraftingTerms("offert")?.forme).toBe("offert");
    expect(parseGp1LeaseDraftingTerms("reprise_gestion")?.forme).toBe("repriseGestion");
  });

  it("keeps the original spelling even when the value is recognized", () => {
    expect(parseGp1LeaseDraftingTerms(" Non_Inclus ")).toEqual({
      forme: "nonInclus",
      brut: "Non_Inclus",
    });
  });

  it("returns null on an empty field, and that is NOT « inclus »", () => {
    // ⚠ The option was introduced about a year ago: an empty file is a file
    // older than the option, not a data entry omission.
    expect(parseGp1LeaseDraftingTerms(null)).toBeNull();
    expect(parseGp1LeaseDraftingTerms("")).toBeNull();
    expect(parseGp1LeaseDraftingTerms("   ")).toBeNull();
  });

  it("flags an unknown value instead of interpreting it", () => {
    const parsed = parseGp1LeaseDraftingTerms("a_la_carte");
    expect(parsed).toEqual({ forme: "inconnu", brut: "a_la_carte" });
    const r = importGp1File({
      folder: { id: 9, bail_price: "a_la_carte" },
      owner: null,
      typePropriete: null,
      charges: null,
      bail: null,
    });
    expect(r.mandat.redactionBail?.forme).toBe("inconnu");
    expect(r.reserves.join(" ")).toContain("a_la_carte");
  });

  it("imports the lease drafting of file 6273: included", () => {
    const r = importGp1File({
      folder: { id: 6273, bail_price: "inclus" },
      owner: null,
      typePropriete: null,
      charges: null,
      bail: null,
    });
    expect(r.mandat.redactionBail).toEqual({ forme: "inclus", brut: "inclus" });
    // A recognized value is not a caveat.
    expect(r.reserves.join(" ")).not.toContain("Rédaction du bail");
  });

  it("file 6647 has neither: two questions, no default", () => {
    const r = importGp1File({
      folder: FOLDER_6647,
      owner: OWNER_90318,
      typePropriete: null,
      charges: null,
      bail: null,
    });
    expect(r.mandat.etatDesLieux).toBe("nonRenseigne");
    expect(r.mandat.redactionBail).toBeNull();
  });
});

describe("lots entrusted to management", () => {
  const LOTS_6647 = [
    { num: "24", nature: "Appartement T3", description: "au deuxième étage, un Appartement T3" },
    { num: "61", nature: "Cave", description: "au sous-sol, une Cave, portant le N°B12" },
    { num: "137", nature: "Stationnement couvert", description: "Dans le garage, au niveau -1" },
  ];
  // The nature may be missing when the deed does not name the lot: the
  // written description of the same lot is read instead.
  const isDwelling = (l: { nature: string | null; description?: string }) =>
    /appartement|maison|studio/i.test(`${l.nature ?? ""} ${l.description ?? ""}`);

  it("keeps the dwelling and the outbuildings cited by GP1", () => {
    const r = lotsEntrustedPerGp1(LOTS_6647, "Cave, Garage", isDwelling);
    expect(r.retenus.map((l) => l.num)).toEqual(["24", "61", "137"]);
    expect(r.ecartes).toEqual([]);
    expect(r.introuvables).toEqual([]);
  });

  it("finds « garage » in the DESCRIPTION when the nature does not say it", () => {
    // Lot 137 is called « Stationnement couvert ». Searching the word in the
    // nature alone would miss the lot: that is the trap of the real file.
    const r = lotsEntrustedPerGp1(LOTS_6647, "Garage", isDwelling);
    expect(r.retenus.map((l) => l.num)).toEqual(["24", "137"]);
    expect(r.ecartes.map((l) => l.num)).toEqual(["61"]);
  });

  it("drops from the mandate a lot the partner did not entrust", () => {
    const r = lotsEntrustedPerGp1(LOTS_6647, "Cave", isDwelling);
    expect(r.retenus.map((l) => l.num)).toEqual(["24", "61"]);
    expect(r.ecartes.map((l) => l.num)).toEqual(["137"]);
  });

  it("flags an outbuilding cited by GP1 and missing from the deed", () => {
    const r = lotsEntrustedPerGp1(LOTS_6647, "Cave, Jardin", isDwelling);
    expect(r.introuvables).toEqual(["jardin"]);
  });

  it("keeps everything when GP1 says nothing: a forgotten lot does not show", () => {
    const r = lotsEntrustedPerGp1(LOTS_6647, null, isDwelling);
    expect(r.retenus).toHaveLength(3);
    expect(r.ecartes).toEqual([]);
  });

  it("keeps the dwelling even when not cited in the outbuildings", () => {
    // The outbuildings ONLY speak of outbuildings: the dwelling goes without saying.
    const r = lotsEntrustedPerGp1(LOTS_6647, "Cave, Garage", isDwelling);
    expect(r.retenus[0]?.num).toBe("24");
  });
});

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ THE SITTING TENANT IS IN `app_tenant`, NOT IN THE FILE.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠⚠ THE AGENCY'S FINDING, 11/09/2026, screen in hand: « tu continues d'afficher
 * que le bien est non loué alors qu'il est loué, je le vois dans 2 cases. »
 *
 * The import only looked at `tenant_id` and `already_rented`, two file
 * columns, EMPTY on 6718. Meanwhile the tenants table carried a row for this
 * file. GP1 knew, we did not read the table where it says so.
 *
 * ⚠ THE VALUES BELOW ARE FICTITIOUS, IN THE SHAPE GP1 GAVE THEM read-only on
 * 11/09/2026.
 */
describe("⚠⚠ the sitting tenant is authoritative, before the file columns", () => {
  /** File 6718 as GP1 carries it: nothing says it is let. */
  const FOLDER_6718_WITHOUT_TENANT = {
    id: 6718,
    tenant_id: null,
    already_rented: 0,
    tenant_or_not: 0,
    rent_price_excluding_charges: 702,
    rent_charges_price: 75,
  };
  /** The `app_tenant` row of the same file. */
  const TENANT_2264 = {
    id: 2264,
    first_name: "Agathe",
    last_name: "BOUVET",
    folder_id: 6718,
    status_pro: "Salarié",
    family_situation: "Célibataire",
    identite_date: "2026-09-04 10:20:31.000000",
  };

  it("⚠⚠ THE REAL CASE: the file columns say no, the tenants table says yes", () => {
    const r = importGp1File({
      folder: FOLDER_6718_WITHOUT_TENANT,
      owner: null,
      typePropriete: null,
      charges: null,
      bail: null,
      locataires: [TENANT_2264],
    });
    expect(r.decisions.bienActuellementLoue).toBe(true);
  });

  it("⚠ and the tenant comes up with their STATUS, the one driving the documents", () => {
    const r = importGp1File({
      folder: FOLDER_6718_WITHOUT_TENANT,
      owner: null,
      typePropriete: null,
      charges: null,
      bail: null,
      locataires: [TENANT_2264],
    });
    expect(r.locatairesEnPlace).toHaveLength(1);
    expect(r.locatairesEnPlace[0]).toMatchObject({
      prenom: "Agathe",
      nom: "BOUVET",
      statutPro: "Salarié",
      situationFamiliale: "Célibataire",
      pieceIdentiteDeposee: true,
    });
  });

  it("⚠ without a tenant row, the file columns stay in charge", () => {
    const r = importGp1File({
      folder: FOLDER_6718_WITHOUT_TENANT,
      owner: null,
      typePropriete: null,
      charges: null,
      bail: null,
      locataires: [],
    });
    expect(r.decisions.bienActuellementLoue).toBe(false);
    expect(r.locatairesEnPlace).toEqual([]);
  });

  it("⚠ a row with neither last nor first name is not a tenant", () => {
    const r = importGp1File({
      folder: FOLDER_6718_WITHOUT_TENANT,
      owner: null,
      typePropriete: null,
      charges: null,
      bail: null,
      locataires: [{ id: 1, folder_id: 6718, first_name: "", last_name: "" }],
    });
    expect(r.decisions.bienActuellementLoue).toBe(false);
  });

  /**
   * ⚠⚠ 14/09/2026, THE AGENCY, SCREEN IN HAND: « le dossier 6718 est noté non loué
   * en provenance de GP1, alors qu'il est loué ». The domain logic above was
   * right since 11/09; it is the ASSEMBLY of the blocks, done in two places,
   * that had diverged: the page passed `location[0]` (the TENANT row) as the
   * lease and did not pass `locataires`. This suite takes the blocks AS THE
   * API RETURNS THEM (checked on the server on 14/09: `app_tenant : BOUVET`,
   * no lease) and requires the single assembly to get the right answer.
   */
  describe("⚠⚠ one single assembly of the GP1 blocks (6718 as the API returns it)", () => {
    const BLOCKS_6718 = {
      dossier: [FOLDER_6718_WITHOUT_TENANT],
      proprietaire: [{ __table: "authentication_owner", id: 7, last_name: "BOURGUIGNON" }],
      bien: [
        { __table: "app_foldertypepropriete", id: 1, property_type: "Appartement" },
        { __table: "app_foldercharges", id: 2 },
      ],
      location: [{ __table: "app_tenant", ...TENANT_2264 }],
    };

    it("the tenant row is NOT a lease, and it lands in `locataires`", () => {
      const s = gp1SourcesFromBlocks(BLOCKS_6718);
      expect(s.bail).toBeNull();
      expect(s.locataires).toHaveLength(1);
      expect(s.locataires?.[0]?.last_name).toBe("BOUVET");
      expect(s.owner?.last_name).toBe("BOURGUIGNON");
      expect(s.typePropriete?.property_type).toBe("Appartement");
    });

    it("⚠⚠ and the import says let, from the table, flagging the record ANOMALY", () => {
      const r = importGp1File(gp1SourcesFromBlocks(BLOCKS_6718));
      expect(r.decisions.bienActuellementLoue).toBe(true);
      expect(r.location).toEqual({ dApres: "table des locataires", ficheContredite: true });
      const anomaly = r.constats.find((c) => /^Anomalie dans les données GP1/.test(c));
      expect(anomaly).toContain("Agathe BOUVET");
      expect(anomaly).toContain("non loué");
      expect(anomaly).toContain("pas normal");
    });

    it("when the file record itself links the tenant, no anomaly", () => {
      const r = importGp1File(
        gp1SourcesFromBlocks({
          ...BLOCKS_6718,
          dossier: [{ ...FOLDER_6718_WITHOUT_TENANT, tenant_id: 2264 }],
        })
      );
      expect(r.decisions.bienActuellementLoue).toBe(true);
      expect(r.location).toEqual({ dApres: "table des locataires", ficheContredite: false });
      expect(r.constats.some((c) => /Anomalie dans les données GP1/.test(c))).toBe(false);
    });

    it("an untagged lease (registry kept from before 11/09) stays a lease", () => {
      const s = gp1SourcesFromBlocks({ location: [{ id: 3391, folder_id: 6273 }] });
      expect(s.bail?.id).toBe(3391);
      expect(s.locataires).toEqual([]);
    });

    it("both owners arrive: the first through its table, the others as co-principals", () => {
      const s = gp1SourcesFromBlocks({
        proprietaire: [
          { __table: "authentication_otherowner", id: 2, last_name: "SHEN" },
          { __table: "authentication_owner", id: 1, last_name: "XU" },
        ],
      });
      expect(s.owner?.last_name).toBe("XU");
      expect(s.coProprietaires?.map((l) => l.last_name)).toEqual(["SHEN"]);
    });
  });

  it("⚠ the letting declaration is read, distinct from the permit (the agency, 14/09)", () => {
    const r = importGp1File({
      folder: { id: 1, permis_louer: 0, declaration_location: 1 },
      owner: null,
      typePropriete: null,
      charges: null,
      bail: null,
    });
    expect(r.decisions.permisLouerDeclare).toBe(false);
    expect(r.decisions.declarationMiseEnLocationDeclaree).toBe(true);
  });
});

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ FILE 6587: TWO DEFECTS SEEN BY THE AGENCY ON A SINGLE SCREEN (11/09).
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * « Est-ce que tu vois l'erreur ? Et surtout dis-moi pourquoi tu as fait ça. »
 *
 * The values below are fictitious, in the shape GP1 gave them on 11/09/2026.
 */
describe("⚠⚠ 6587: a provision with eight decimals, and Louise BRUNET twice", () => {
  const FOLDER_6587 = {
    id: 6587,
    address: "12 Allée des Exemples",
    zip_code: "00002",
    city: "Villexemple les Bains",
    rent_price_excluding_charges: 746,
    rent_charges_price: 7.41666667,
    rent_charges_options: "Provision sur charges",
    already_rented: 0,
    tenant_id: null,
  };
  const OWNER_90527 = {
    user_id: 90527,
    first_name: "Hugo",
    last_name: "BRUNET",
    address: "12 Allée des Exemples",
    zip_code: "00002",
    city: "Villexemple les Bains",
    situation_familiale: "Célibataire",
  };
  const LOUISE_EXAMPLEVILLE = {
    first_name: "Louise",
    last_name: "BRUNET",
    address: "4 RUE DES CHARMES",
    zip_code: "00003",
    city: "EXAMPLEVILLE",
  };
  const LOUISE_AT_FILE_ADDRESS = {
    first_name: "Louise",
    last_name: "BRUNET",
    address: "12 Allée des Exemples",
    zip_code: "00002",
    city: "Villexemple-les-Bains",
  };
  const imported = () =>
    importGp1File({
      folder: FOLDER_6587,
      owner: OWNER_90527,
      coProprietaires: [LOUISE_EXAMPLEVILLE, LOUISE_AT_FILE_ADDRESS],
      typePropriete: null,
      charges: null,
      bail: null,
    });

  /**
   * ⚠⚠ « 7.41666667 € » ON SCREEN. The value is GP1's, copied as is; such a
   * value is exceptional in GP1. But a euro amount gets rounded, and a figure
   * at 1 % of the rent gets flagged.
   */
  it("⚠⚠ the provision shows two decimals, never eight", () => {
    expect(imported().decisions.chargesMensuelles).toBe("7.42");
  });

  it("⚠⚠ and GP1 is blamed, with the computation that betrays the origin (89 / 12)", () => {
    const c = imported().constats.join("\n");
    expect(c).toContain("7.41666667");
    expect(c).toContain("8 décimales");
    expect(c).toContain("89");
  });

  it("⚠ a provision under 2 % of the rent is flagged, without being corrected", () => {
    const c = imported().constats.join("\n");
    expect(c).toContain("moins de 2 %");
    // ⚠ The value is not replaced: it is shown, and we say it is doubtful.
    expect(imported().decisions.chargesMensuelles).toBe("7.42");
  });

  it("⚠ a normal provision produces neither of these findings", () => {
    const r = importGp1File({
      folder: { ...FOLDER_6587, rent_charges_price: 65 },
      owner: OWNER_90527,
      coProprietaires: [],
      typePropriete: null,
      charges: null,
      bail: null,
    });
    expect(r.decisions.chargesMensuelles).toBe("65");
    expect(r.constats.join("\n")).not.toContain("décimales");
    expect(r.constats.join("\n")).not.toContain("moins de 2 %");
  });

  /**
   * ⚠⚠ THE AGENCY'S RULING, 11/09/2026: « 2 adresses différentes ne font pas
   * 2 personnes différentes !! » Same last name, same first name: ONE person,
   * ONE record, ONE identity document requested.
   */
  it("⚠⚠ Louise BRUNET is imported only ONCE", () => {
    const r = imported();
    expect(r.coBailleurs).toHaveLength(1);
    expect(r.coBailleurs[0].prenom).toBe("Louise");
  });

  it("⚠ the record at the file address is kept, and we say so", () => {
    const r = imported();
    expect(r.coBailleurs[0].adresse).toBe("12 Allée des Exemples");
    const c = r.constats.join("\n");
    expect(c).toContain("DEUX FOIS");
    expect(c).toContain("EXAMPLEVILLE");
    expect(c).toContain("écartée");
  });

  it("⚠ the order of the records in GP1 does not change the choice", () => {
    const r = importGp1File({
      folder: FOLDER_6587,
      owner: OWNER_90527,
      coProprietaires: [LOUISE_AT_FILE_ADDRESS, LOUISE_EXAMPLEVILLE],
      typePropriete: null,
      charges: null,
      bail: null,
    });
    expect(r.coBailleurs).toHaveLength(1);
    expect(r.coBailleurs[0].adresse).toBe("12 Allée des Exemples");
  });

  it("⚠ two people with DIFFERENT names stay two principals", () => {
    const r = importGp1File({
      folder: FOLDER_6587,
      owner: OWNER_90527,
      coProprietaires: [LOUISE_AT_FILE_ADDRESS, { ...LOUISE_EXAMPLEVILLE, first_name: "Marie" }],
      typePropriete: null,
      charges: null,
      bail: null,
    });
    expect(r.coBailleurs).toHaveLength(2);
    expect(r.constats.join("\n")).not.toContain("DEUX FOIS");
  });
});

describe("GP1 saying there is no outbuilding", () => {
  const isDwelling = (l: { nature: string | null; description?: string }) =>
    /appartement/i.test(`${l.nature ?? ""} ${l.description ?? ""}`);
  const ONE_LOT = [{ num: "7", nature: "Appartement T2", description: "au deuxième étage, un Appartement T2" }];

  it("reads « non », « aucune », « néant » as no outbuilding, never as an outbuilding missing from the deed", () => {
    for (const said of ["non", "Non", "aucune", "Néant", "NON"]) {
      const r = lotsEntrustedPerGp1(ONE_LOT, said, isDwelling);
      expect(r.introuvables, said).toEqual([]);
      expect(
        r.retenus.map((l) => l.num),
        said
      ).toEqual(["7"]);
    }
  });
});
