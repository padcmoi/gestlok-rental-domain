/**
 * Shapes of the data extracted from each document of the file.
 *
 * These types lived in lib/extract-client.ts (a browser file) although they
 * describe pure DOMAIN: that is what prevented separating the front end from
 * the server. They now live here, shared by both sides - the API produces
 * them, the front end consumes them, and the contract is single.
 */

import type { EquipmentKey } from "../owner-file/owner-file-types";

/**
 * A property listed on the property tax notice ("Propriétés bâties" block:
 * Adresse / Base / Cotisation lines). A notice may list SEVERAL - the screen
 * picks the block matching the deed's property.
 */
export type TaxedProperty = {
  adresse: string;
  /** Total of the block's contributions, in euros/year. null = unreadable. */
  cotisation: number | null;
  /**
   * CONTRIBUTION of the block's "Taxe ordures ménagères" column, in
   * euros/year (never the rate nor the base). null = missing or unreadable -
   * NEVER 0 by default (the agency's rule 2026-07-21: invent nothing).
   */
  teom: number | null;
};

/**
 * ⚠ NO identifiantFiscal here (the agency's correction 2026-07-21): the number
 * printed at the top of the notice is the tax number of the TAXPAYER (the
 * person), not the tax identifier of the PROPERTY ("identifiant du local", 12
 * digits, not found on the notice). The latter is entered by hand in its own
 * slot, with the impots.gouv instructions.
 */
export type ExtractedPropertyTaxNotice = {
  /** Total of the contributions of the whole notice, in euros/year. */
  montantTotal: number | null;
  anneeAvis: number | null;
  nomRedevable: string | null;
  /** Postal address of the taxpayer (the notice's addressee) - not a property. */
  adresseRedevable: string | null;
  /** One element per property listed on the notice. */
  proprietes: TaxedProperty[];
};

export type ExtractedChargesDocument = {
  /**
   * Nature of the uploaded document - a common confusion: the call for funds
   * (forecast provisions) is NOT the service charge statement and does not
   * allow finalising the file.
   */
  typeDocument: "decompte_charges" | "appel_de_fonds" | "autre";
  /**
   * One line = one recoverable charge item, read in the statement's
   * "Charges locatives" column (NEVER the owner's share, which includes
   * non-recoverable amounts - error seen on 2026-07-26: the owner's share
   * announced instead of the amount actually recoverable).
   */
  lignes: Array<{
    label: string;
    /** Recoverable annual amount, as printed. */
    annuel?: number | null;
    mensuel: number;
    /** Lot it belongs to ("Lot n° 12 Appartement"), to total per lot. */
    lot?: string | null;
    /** Printed allocation fraction ("100/10000"), compared with the deed. */
    tantiemes?: string | null;
    /** Metered consumption FOR THIS DWELLING. */
    quantite?: number | null;
    /** Unit of that consumption (e.g. "m3"). */
    unite?: string | null;
    /** Printed unit price. */
    prixUnitaire?: number | null;
    /**
     * ═════════════════════════════════════════════════════════════════════
     * ⚠⚠ THE TWO COLUMNS, READ SEPARATELY.
     * ═════════════════════════════════════════════════════════════════════
     *
     * The agency's finding, 2026-09-09, file 6718: "you read the 'votre
     * quote-part' column instead of reading 'dont locatif', yet that amount is
     * what you must keep to compute the upcoming charges, because management
     * only retains the charges the tenant reimburses."
     *
     * ⚠ THE INSTRUCTION ALREADY FORBADE THE OWNER'S SHARE since 2026-07-27.
     * What was missing was not the rule but the MEANS TO CHECK it: a single
     * amount per line, without saying which column it came from. A reading
     * could follow the wrong one from top to bottom, copy its total, and the
     * sum check still came out right. A rule that cannot be checked is not a
     * rule.
     *
     * ⚠ `annuel` remains THE RETAINED AMOUNT, always filled: it is what the
     * application uses, and emptying it would make a reread look
     * "impoverished", and so get it thrown away after paying for it.
     */
    /** Co-owner's "quote-part" column, NEVER retained. A check. */
    quotePartAnnuel?: number | null;
    /** "dont locatif" / tenant charges column: the tenant's share. */
    dontLocatifAnnuel?: number | null;
  }>;
  /**
   * Total of the recoverable charges AS PRINTED on the document. Used as a
   * check: the screen compares the sum of the lines with this total and flags
   * any gap, rather than showing an uncheckable figure.
   */
  totalRecuperableAnnuel?: number | null;
  /** Printed total of the "quote-part" column, when present. */
  totalQuotePartAnnuel?: number | null;
  /** Printed total of the "dont locatif" column, when present. */
  totalDontLocatifAnnuel?: number | null;
  /**
   * ⚠⚠ WHAT MAKES THE READING CHECKABLE AFTERWARDS. Without this field, a
   * column error cannot be detected: lines and total are consistent with each
   * other in both cases. Missing on every reading before 2026-09-09: then we
   * do not know, and the screen must say so.
   */
  colonneRetenue?: "dont_locatif" | "quote_part" | "colonne_unique" | null;
  confiance: "haute" | "basse";
  periodeDecompte: string | null;
  /** Managing agent's details read on the document (to get the right one). */
  syndic: {
    nom: string | null;
    adresse: string | null;
    telephone: string | null;
    email: string | null;
  } | null;
  gestionnaire: string | null;
  /** Online customer area mentioned (e.g. the managing agent's website). */
  extranet: {
    site: string | null;
    identifiant: string | null;
    indications: string | null;
  } | null;
};

/**
 * Identity document - FULL READING (the agency's request 2026-07-21): every printed
 * field, plus the MACHINE READABLE ZONE (the chevron band at the bottom of the
 * document), copied character by character. That band carries official check
 * digits that `verifyMrz` (identity/mrz-reader) recomputes locally, for free,
 * to award the "CNI vérifiée" badge.
 */
export type ExtractedIdentityDocument = {
  typeDocument: "cni" | "passeport" | "titre_sejour" | "autre";
  paysEmetteur: string | null;
  nom: string | null;
  nomNaissance: string | null;
  /** Missing from readings stored before the API delivered it. */
  nomUsage?: string | null;
  prenoms: string | null;
  sexe: "M" | "F" | null;
  dateNaissance: string | null;
  lieuNaissance: string | null;
  nationalite: string | null;
  taille: string | null;
  adresse: string | null;
  dateDelivrance: string | null;
  dateExpiration: string | null;
  autoriteDelivrance: string | null;
  numeroDocument: string | null;
  numeroSupport: string | null;
  /** Machine readable zone (chevron lines), copied in full. */
  mrz: string | null;
  mentionTitreSejour: string | null;
  /** Any readable element that fits no planned field. */
  autresChamps?: Array<{ champ: string; valeur: string }>;
  resume?: string;
  /** Set by the server if issue/expiry dates were swapped at reading time. */
  datesReordonnees?: boolean;
};

export type ExtractedPnoInsurance = {
  /** "pno" = a real non-occupying owner policy; otherwise the wrong document. */
  typeContrat: "pno" | "habitation_occupant" | "autre";
  assureur: string | null;
  souscripteur: string | null;
  adresseLogement: string | null;
  dateDebut: string | null;
  dateFin: string | null;
  taciteReconduction: boolean | null;
  numeroContrat: string | null;
};

export type ExtractedBankDetails = {
  titulaire: string | null;
  /** Postal address of the holder if printed on the RIB. */
  adresse: string | null;
  iban: string | null;
  bic: string | null;
  banque: string | null;
};

export type ExtractedKbis = {
  raisonSociale: string | null;
  formeJuridique: string | null;
  siren: string | null;
  capital: string | null;
  siege: string | null;
  representants: Array<{ nom: string; qualite: string }>;
  dateExtrait: string | null;
  /**
   * ═════════════════════════════════════════════════════════════════════════
   * ⚠⚠ THE KBIS ITEMS A NOTARIAL DEED REQUIRES, which the reading did not ask
   * for.
   * ═════════════════════════════════════════════════════════════════════════
   *
   * The agency's order of 2026-09-04, in front of the principal block of SCI KAN
   * IMMOBILIER on 6455: "so here you adapt, you put the siret, the manager,
   * the court, the head office address, etc, in short the K BIS items".
   *
   * A company is not designated like a person: the notary identifies it by its
   * name, form, capital, head office, and above all by its REGISTRATION - the
   * number and the REGISTRY that recorded it. Without the registry, a deed's
   * sentence ("immatriculée au RCS de EXEMPLEVILLE sous le numéro...")
   * cannot be written.
   *
   * ⚠ THESE THREE FIELDS ARE OPTIONAL BECAUSE THEY MAY BE MISSING, and that
   * must be expressible: Kbis read BEFORE that date do not carry them, the
   * reading did not ask for them yet. `undefined` means "not asked at reading
   * time", `null` means "asked, missing from the document". The screen must
   * tell them apart: the first is repaired by rereading, the second is not.
   */
  siret?: string | null;
  /** The commercial court that registered the company ("RCS EXEMPLEVILLE"). */
  greffe?: string | null;
  /** The registry's management number, as printed ("2000 D 000"). */
  numeroGestion?: string | null;
};

export type DetectedDiagnostic = {
  type: "surface" | "dpe" | "erp" | "amiante" | "plomb" | "elec" | "gaz" | "termites" | "merule" | "ensa" | "autre";
  dateRealisation: string | null;
  validiteAffichee: string | null;
  /** The minimum to know: "DPE D, GES B", "Absence de plomb"... */
  resume: string | null;
  conclusion: string | null;
  /**
   * ⚠⚠ THE PAGES OF THIS DIAGNOSTIC IN THE BUNDLED FILE, set at reading time.
   *
   * The agency's order of 2026-09-04: "take all the diagnostics you have, read
   * them, and SPLIT THEM DIAGNOSTIC BY DIAGNOSTIC." The bundle is mapped into
   * segments and each one read separately; without these two numbers, the
   * result reached the screen without its origin, and each diagnostic pointed
   * to the bundle's forty pages instead of its own.
   *
   * ⚠ Missing when the report was uploaded alone: there is nothing to split.
   */
  pageDebut?: number | null;
  pageFin?: number | null;
  /**
   * ⚠ True when this diagnostic was returned by the segment of ANOTHER type
   * (2026-09-14): the summary of file 6587, attached to the asbestos segment,
   * quotes the DPE with its class and date; it is not the report, it is its
   * quotation. It loses priority to the diagnostic read on the pages of its
   * own report. Missing when the diagnostic comes from its own segment, or
   * from a reading before that date.
   */
  horsSegment?: boolean;
  /**
   * Presence of the substance looked for (asbestos, lead...), EXPLICIT.
   * Single source of truth for the verdict - fixes the inconsistency found by
   * the agency (2026-07-21) where the title said "absence" and the alert
   * "presence" because they relied on two separate text fields.
   * null = the report does not conclude clearly.
   */
  presence?: boolean | null;
  /** Lead: where lead above the threshold was found (units and rooms). */
  localisations?: string[];
  /** Asbestos: asbestos materials found, with their state of repair. */
  materiaux?: Array<{
    materiau: string;
    localisation: string | null;
    /** "degrade" = problematic (works/measures); "non_degrade" = monitoring. */
    etat: "degrade" | "non_degrade" | "inconnu";
  }>;
  /** Area (Boutin law): measured area in m². */
  surfaceMesuree?: number | null;
};

export type ExtractedDiagnostics = {
  diagnosticsPresents: DetectedDiagnostic[];
  dpe: {
    classeEnergie: string | null;
    classeGes: string | null;
    /** kWh/m²/year - shown on the energy label. */
    consommationEnergie: number | null;
    /** kg CO2/m²/year - shown on the climate label. */
    emissionsGes: number | null;
    surfaceHabitable: number | null;
    anneeConstruction: number | null;
    validite: string | null;
    numeroAdeme: string | null;
    /**
     * DWELLING equipment mentioned in the DPE report (heating and hot water
     * generators, air conditioning...) - they pre-tick "Équipements
     * disponibles" as the deed already does (the agency's request 2026-07-21).
     */
    equipements?: EquipmentKey[];
    /**
     * ═════════════════════════════════════════════════════════════════════
     * ⚠⚠ WHAT THE REPORT PROPOSES TO INSTALL, AND WHICH DOES NOT EXIST.
     * ═════════════════════════════════════════════════════════════════════
     *
     * The agency's finding, 2026-09-09, file 6718: "you pick up a heat pump water
     * heater because it is written, but it is written as a REPLACEMENT
     * PROPOSAL for the existing water heater to improve the dwelling's
     * performance. You absolutely must distinguish between what is there and
     * what is proposed as a change."
     *
     * ⚠ THEY ARE KEPT RATHER THAN THROWN AWAY: without a slot to put them in,
     * the model puts them back into `equipements` and the defect returns. And a
     * recommendation interests the landlord, it simply has no place in the
     * description of the let property.
     */
    equipementsProposes?: string[] | null;
    /**
     * ⚠ WHAT BELONGS TO THE BUILDING, NOT TO THE DWELLING. A shared heating is
     * not dwelling equipment, and it does not impose the same obligations: an
     * INDIVIDUAL gas boiler requires the indoor gas installation diagnostic, a
     * shared one does not.
     */
    equipementsCollectifs?: string[] | null;
    /** The heating description as copied, individual/shared mention included. */
    chauffageDescription?: string | null;
    /** The hot water description as copied, individual/shared mention included. */
    eauChaudeDescription?: string | null;
  } | null;
  erp: { risques: string | null } | null;
  alertes: string[];
};

/** Result of the universal reading: actual type + the group of fields. */
/**
 * Read residential lease (2026-07-26). Uploading a lease means the property is
 * LET: the application ticks the "bien actuellement loué" box and prefills the
 * block that appears, instead of making people re-enter what the contract
 * already says.
 */
export type ExtractedLease = {
  locataires?: Array<{
    prenom: string | null;
    nom: string | null;
    /** Required in the file: the lease almost always carries them. */
    telephone?: string | null;
    email?: string | null;
  }> | null;
  loyerMensuel: number | null;
  chargesMensuelles: number | null;
  typeCharges: "provision" | "forfait" | null;
  depotGarantie: number | null;
  /**
   * ⚠⚠ THE START DATE IS NOT ALWAYS WRITTEN. On a store-bought form, the
   * "date de prise d'effet" blank is often left empty. Measured on 6718 on
   * 2026-09-09: the reading had returned a start date that appears NOWHERE in
   * the contract.
   */
  dateEffet: string | null;
  /**
   * The signature date ("Fait à Exempleville le 12 février 2024"). It does not
   * replace the start date, but it is often the only date of the document,
   * and it is what places the lease in time.
   */
  dateSignature?: string | null;
  /**
   * ⚠⚠ A HANDWRITTEN LEASE IS CHECKED BY THE MANAGER.
   *
   * The agency's decision, 2026-09-09, on my question about escalating to a more
   * expensive model: "no, a handwritten lease will be checked by the manager,
   * write in the lease slot: bail manuscrit".
   *
   * ⚠ WHAT PROMPTED IT: on 6718, a digit of the handwritten rent was misread,
   * and the term was taken from the printed heading of an option that was not
   * chosen. We do not pay for a second reading: we NAME the risk.
   */
  manuscrit?: boolean | null;
  /**
   * The page numbers PRINTED on the document. A gap in the sequence proves the
   * lease was uploaded truncated: 6718 carried page 1 and page 8 of an
   * eight-page contract, with nothing in between.
   */
  pagesImprimees?: number[] | null;
  dureeMois: number | null;
  meuble: boolean | null;
  /**
   * HOUSE SHARE: the lease lets a PRIVATE ROOM in a shared dwelling. Two areas
   * then coexist and must never be confused - neither replaces the deed's
   * area (the agency's alert 2026-07-26: a lease carrying the area of the
   * dwelling and that of one "chambre", against a deed announcing yet another
   * area).
   */
  colocation?: boolean | null;
  /** Living area of the WHOLE DWELLING, as printed on the lease. */
  surfaceLogement?: number | null;
  /** Area of the let room ONLY (house share). */
  surfaceChambre?: number | null;
  /** Shared parts as copied (bathroom, WC, living room, kitchen...). */
  partiesCommunes?: string | null;
  /** Number of main rooms stated in the lease. */
  piecesPrincipales?: number | null;
  /** Construction year/period stated in the lease. */
  anneeConstruction?: number | null;
  /** Items covered by the flat fee/provision, as listed in the lease. */
  postesCharges?: string[] | null;
  /** "équipement d'accès aux TIC" heading, as copied ("Aucun" included). */
  equipementsTic?: string | null;
  /** Shared building equipment stated in the lease. */
  equipementsCollectifs?: string[] | null;
};

/**
 * DGFiP "INFORMATIONS SUR UN BIEN" sheet (impots.gouv.fr).
 * The ONLY document of the file carrying the tax identifier of the PROPERTY:
 * the property tax notice only prints the tax number of the TAXPAYER.
 */
export type ExtractedConditionReport = {
  /** "entree" or "sortie" - never guessed: null if the document does not say. */
  sens: "entree" | "sortie" | null;
  date: string | null;
  locataires?: string[] | null;
};

export type ExtractedPropertyInfoSheet = {
  /** Tax identifier OF THE PROPERTY (12 digits). */
  numeroFiscalLocal: string | null;
  /** Tax number of the PERSON - never to be confused with the previous one. */
  numeroFiscalTitulaire: string | null;
  adresse: string | null;
  ville: string | null;
  departement: string | null;
  numeroLot: string | null;
  referencesCadastrales: string | null;
  surface: number | null;
  pieces: number | null;
  natureLocal: string | null;
  titulaire: string | null;
  natureDroit: string | null;
};

export type DocumentReading = {
  typeReel: "cni" | "rib" | "kbis" | "taxe" | "charges" | "pno" | "diagnostic" | "acte" | "bail" | "edl" | "ficheBien" | "autre";
  cni?: ExtractedIdentityDocument | null;
  rib?: ExtractedBankDetails | null;
  kbis?: ExtractedKbis | null;
  taxe?: ExtractedPropertyTaxNotice | null;
  charges?: ExtractedChargesDocument | null;
  pno?: ExtractedPnoInsurance | null;
  bail?: ExtractedLease | null;
  edl?: ExtractedConditionReport | null;
  ficheBien?: ExtractedPropertyInfoSheet | null;
  /**
   * Diagnostic reports contained in the document, read BY THE SERVER right
   * after identification (2026-07-29).
   *
   * Previously the screen had to call the specialised reader itself for each
   * document recognised as "diagnostic". That call was silent when it failed -
   * file 6647 saw its DPE identified then dropped, without any trace - and,
   * when it worked, it reread the same document as many times as there were
   * files. A document now carries its data, like all the others.
   *
   * null together with `diagnosticsErreur` = the reading failed and says so.
   */
  diagnostics?: ExtractedDiagnostics | null;
  /** Set if the diagnostics reading failed - never a silence. */
  diagnosticsErreur?: string | null;
};
