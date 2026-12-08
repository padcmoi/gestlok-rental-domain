/**
 * Domain types of the owner file.
 * They mirror the extraction structure of the title deed (see specification § 7.3.1)
 * and the progressive state of the landlord journey.
 */

export type TitleHolderType = "physique" | "sci" | "societe";

/** Nature of the held right: a split ownership separates usufruct and bare ownership. */
export type HeldPropertyRight = "pleine-propriete" | "usufruit" | "nue-propriete";

export type TitleHolder = {
  type: TitleHolderType;
  // Natural person
  prenom?: string;
  nom?: string;
  /**
   * ⚠ THE USED NAME, when it differs from the birth name: that of a married
   * person. On file 6312, the deed writes « Madame Sophea KEO » in the
   * appearance clause and « Monsieur et Madame FAURE mariés » two lines below:
   * FAURE is the used name, the one GP1 holds and the mandate writes.
   * Without this field, the screen showed « nom d'usage KEO » (03/09/2026).
   */
  nomUsage?: string;
  /** Place of birth as the deed writes it (« VILLE-EXEMPLE PROVINCE-EXEMPLE (PAYS) »). */
  lieuNaissance?: string;
  /** Occupation as stated in the deed (almost always present). */
  profession?: string;
  /** Marital status / matrimonial regime as stated in the deed. */
  statutMatrimonial?: string;
  /**
   * Place and date of the wedding, as the deed writes them
   * (« VILLE-EXEMPLE (00000) », « 14 juin 1986 »).
   *
   * ⚠ Measured on 28/08/2026 over the title deeds of the portfolio: when the
   * deed says an owner is married, it almost always gives the place AND the
   * date. They feed the marriage civil status pushed to MyNotary, which was
   * otherwise retyped by hand.
   */
  mariageLieu?: string;
  mariageDate?: string;
  /**
   * WHAT GP1 HOLDS ON THIS OWNER, and the deed never writes.
   *
   * ⚠ The agency's finding of 28/08/2026: the MyNotary record of the co-owner of
   * 6836 asked for title, date of birth and email ("are you sure you don't
   * have the info?"). GP1 holds them all, on its own record. A notarial deed
   * carries neither email nor mobile number, and those are what electronic
   * signature depends on.
   */
  civilite?: string;
  dateNaissance?: string;
  email?: string;
  telephone?: string;
  /**
   * Protection measure found in the deed (guardianship, curatorship,
   * family authorisation…). Triggers the request for the court ruling
   * and the "signing in a representative capacity" alert.
   */
  protection?: string;
  // Company / SCI
  raisonSociale?: string;
  siret?: string;
  adresseSiege?: string;
  capital?: string;
  gerant?: string;
  // Common
  /**
   * Home address stated in the deed (« demeurant … »).
   * Feeds the "Landlord address" card (cross-check of
   * deed / ID card / RIB / tax notice, the agency's request 2026-07-21).
   */
  domicile?: string | null;
  quotePart: string; // "100%", "1/2", "Usufruit"…
  droit?: HeldPropertyRight;
};

export type Lot = {
  /**
   * The share of general common parts attached TO THIS LOT, as written in
   * the deed (« 142/10000 »). ⚠ Missing from readings stored before
   * 16/08/2026: `lotCommonPartShares` can then recover it from the description
   * when it stands alone there.
   */
  tantiemes?: string | null;
  num: string;
  /**
   * Nature of the lot as written in the deed.
   *
   * ⚠ IT CAN BE EMPTY, AND THE SCREEN MUST BE ABLE TO SHOW IT. When the
   * description is cut (missing page, end of page), the deed does not say
   * what the lot is. A mandatory field forced the engine to write a word
   * anyway: file 6381 announced « Cave » for a flat. An empty box
   * gets corrected, an invented value goes into the mandate without anyone
   * questioning it.
   */
  nature: string | null;
  description?: string;
};

/**
 * Type of document filed as the title deed.
 * Lesson from the training corpus: most real files arrive with a 2-3 page
 * certificate, not the full deed; the certificate never contains the year
 * of construction, the property manager, the easements, and sometimes
 * neither the price nor the shares.
 */
export type TitleDocumentType = "acte_complet" | "attestation" | "attestation_sans_prix" | "certificat_carrez" | "vefa";

export type TitleDeedExtraction = {
  /** Nature of the document read (drives the request for the full deed). */
  typeTitre: TitleDocumentType;
  /**
   * If the deed holds several distinct properties (inheritance case),
   * labels of the detected properties: the landlord chooses which one to
   * let. Missing or a single item = no choice to make.
   */
  biensDetectes?: string[];
  /**
   * Points of attention raised by the full pass: statements contradicting
   * the description (e.g. « parking couvert » in the description but
   * declared uncovered: the lease will have to say uncovered) and internal
   * contradictions of the deed.
   */
  signauxGestionnaire?: string[];
  adresse: string;
  complement?: string;
  cp: string;
  ville: string;
  surface: number | null;
  surfaceCarrez: number | null;
  pieces: number | null;
  anneeConstruction: number | null;
  copropriete: boolean;
  /**
   * Name of the co-ownership as the deed names it
   * (« Résidence Le Clos des Cèdres »). Used to create the co-ownership record at
   * MyNotary, which treats it as an entity of its own.
   */
  coproprieteNom?: string;
  /** Registration number of the owners' association in the national register (AAxxxxxxx). */
  coproprieteImmatriculation?: string;
  lots: Lot[];
  cadastre: { section: string; numero: string } | null;
  natureDetention: "physique" | "indivision" | "sci" | "societe" | "demembrement";
  detenteurs: TitleHolder[];
  dateAcquisition: string; // YYYY-MM-DD
  origineProp: "achat" | "donation" | "succession" | "echange" | "autre";
  notaire: string | null;
  /**
   * Equipment of the dwelling whose presence the deed asserts (air
   * conditioning installed by the seller, boiler, fireplace…): pre-ticks the
   * "Available equipment" section with an origin badge.
   */
  equipementsDetectes?: EquipmentKey[];
};

/**
 * One recoverable charge line extracted from the statement. Headings are
 * free text (UX mock-up 2026-07): « Ascenseurs et monte-charges »,
 * « Chauffage collectif »… the landlord can add some by hand.
 */
export type RecoverableChargeLine = {
  label: string;
  mensuel: number;
  /** Recoverable yearly amount as printed ("charges locatives" column). */
  annuel?: number | null;
  /** Lot it belongs to, to total flat and cellar separately. */
  lot?: string | null;
  /** Printed apportionment share (« 87/9800 »), compared with the deed. */
  tantiemes?: string | null;
  /** Metered consumption FOR THIS DWELLING (e.g. 25). */
  quantite?: number | null;
  /** Unit of that consumption (e.g. « m3 »). */
  unite?: string | null;
  /** Printed unit price (e.g. 4.20). */
  prixUnitaire?: number | null;
};

export type RecoverableCharges = {
  lignes: RecoverableChargeLine[];
  total: number;
  confiance: "haute" | "basse";
  /**
   * Recoverable total AS PRINTED on the statement. The screen compares the
   * sum of the lines with this total: a gap is reported instead of being
   * silently absorbed ("zero wrong figure" rule).
   */
  totalImprimeAnnuel?: number | null;
};

export type PropertyTaxSummary = {
  identifiantFiscal: string | null;
  surfaceCadastrale: number;
  montantTotal: number;
  /** null = TEOM unreadable on the notice: an amount is NEVER invented. */
  teom: number | null;
  teomMensuel: number | null;
};

export type EquipmentKey =
  | "climatisation"
  | "cheminee"
  | "chaudiereGaz"
  | "chaudiereFioul"
  | "chaudierePAC"
  | "chaudiereBois"
  | "ballonThermo"
  | "vmc"
  | "fosseSeptique"
  | "bacGraisse";

export type EquipmentPresence = Record<EquipmentKey, boolean>;

export type LeaseType = "nu" | "meuble" | "etudiant" | "mobilite" | null;

/**
 * The 11 mandatory furniture items of a furnished dwelling
 * (decree no. 2015-981 of 31 July 2015).
 */
export type MandatoryFurnitureKey =
  | "literie"
  | "occultation"
  | "plaques"
  | "four"
  | "refrigerateur"
  | "vaisselle"
  | "ustensiles"
  | "tableSieges"
  | "etageres"
  | "luminaires"
  | "entretien";

/**
 * Sitting tenant when the property arrives already let (UX mock-up 2026-07).
 * The landlord may legitimately lack the ID card → "I don't have this
 * document" toggle (non-blocking).
 */
export type SittingTenant = {
  prenom: string;
  nom: string;
  telephone: string;
  email: string;
  cniAbsente: boolean;
};

/**
 * Insurance status of the sitting tenant: drives the supporting documents
 * required to take over under rent guarantee insurance (the insurer's criteria).
 */
export type SittingTenantInsuranceStatus = "precedemment_assure" | "non_assure_plus_6mois" | "non_assure_moins_6mois";

export type Decisions = {
  /**
   * Declarations of the filer on local schemes (the agency's request
   * 2026-07-16): the embedded tables do not know sub-municipal perimeters,
   * so the landlord can tick "my property is concerned" himself. Ticking the
   * rental permit adds the "municipal authorisation" document to the
   * documents to provide.
   */
  permisLouerDeclare: boolean;
  /**
   * ⚠⚠ THE OTHER REGIME, distinct from the rental permit (the agency,
   * 14/09/2026): the rental DECLARATION, to file at the town hall within
   * fifteen days after the lease is signed (the permit, by contrast, is
   * obtained BEFORE). GP1 holds it in `declaration_location`. Optional: older
   * decisions did not know it, and silence is not a "no".
   */
  declarationMiseEnLocationDeclaree?: boolean;
  encadrementLoyerDeclare: boolean;
  /**
   * Applicable rent cap, in euros per m2 of living area (the agency's request
   * 2026-07-28). Entered by the filer when declaring the property in a
   * capped-rent zone, then correctable by the manager.
   *
   * Free string, not a number: the field comes from keyboard input, and a
   * « 12,75 » must be typeable without being eaten by a numeric field. The
   * conversion happens at computation time.
   */
  encadrementLoyerPlafondM2: string;
  /**
   * The filer confirmed a rent ABOVE the cap.
   *
   * Exceeding it is possible in some cases (rent supplement justified by
   * exceptional features), but it is a commitment: so we keep track of the
   * fact that the question was asked AND answered yes, instead of letting
   * the amount through silently.
   */
  loyerSuperieurPlafondConfirme: boolean;
  /**
   * Lots of the deed EXCLUDED from the mandate, by their marker (see `lotKey`).
   *
   * All lots are kept by default: so ONLY the exceptions are stored. The
   * landlord can entrust the flat to management without the garage (the agency's
   * request 2026-07-31). An excluded lot does not go into the mandate.
   *
   * Storing the EXCLUDED and not the kept ones is deliberate: if the deed is
   * re-read and a lot appears, it is kept by default rather than silently
   * forgotten; forgetting a lot is far worse than an extra lot, which shows
   * on screen.
   */
  lotsExclus: string[];
  /**
   * The bank account chosen when SEVERAL RIBs were filed, designated by its
   * IBAN (or, failing that, by the file name).
   *
   * Empty string = the question is not asked, or not settled yet. We never
   * choose for the landlord which account his rent goes to.
   */
  ribRetenu: string;

  typeBail: LeaseType;
  /** Furniture items ticked as present (if furnished lease) */
  mobilierMeuble: MandatoryFurnitureKey[];
  dureeBailMois: number | null;
  loyerMensuel: string;
  chargesMensuelles: string;
  /**
   * WHAT THE PROVISION COVERS, spelled out: « eau froide (35 €),
   * entretien des parties communes (15 €) ».
   *
   * Taken from GP1 (ticked boxes of the file crossed with `app_foldercharges`,
   * see `buildServiceChargeBreakdown`) and editable on screen: the manager sometimes
   * knows an item GP1 does not hold. When empty, the mandate writes nothing
   * rather than inventing a breakdown.
   */
  listeDesCharges: string;
  /**
   * Security deposit amount written in the MANDATE, in euros (string: it can
   * be entered or settled on screen). Distinct from `depotGarantie`, which is
   * the deposit HELD for a sitting tenant. Empty: the rule computes it
   * (GP1 `type_of_lease_choice`, otherwise 1 month unfurnished / 2 months
   * furnished). The agency's request of 25/08/2026: a box after the rent and the
   * charges, prefilled by the rule, editable.
   */
  depotGarantieMandat?: string;
  typeCharges: "provision" | "forfait";
  bienActuellementLoue: boolean;
  /**
   * Was the property let during the last 18 months? (ELAN law: in a tight
   * market zone, the re-letting rent is capped at the previous tenant's
   * rent). Asked when the property is not currently let.
   */
  loue18DerniersMois: boolean | null;
  /** Subscription to the rental vacancy insurance (the agency's insurance partner). */
  vacanceLocativeSouhaitee: boolean | null;
  // If the property is currently let:
  depotGarantie: string;
  locataires: SittingTenant[];
  proceduresEnCours: string;
  statutAssuranceLocataire: SittingTenantInsuranceStatus | null;
  locataireAJour: boolean | null;
  impayesPrecisions: string;
  // Decisions about the future lease:
  gliSouhaitee: boolean | null;
  locarecoursAdhesion: boolean;
  /**
   * TAX SCHEME or agreement with the State (Pinel, Denormandie,
   * Loc'Avantages, ANAH agreement…). Added on 2026-07-27 for the MyNotary
   * API, which requires it in the management mandate
   * (`mandat_gestion_dispositif_fiscal` + `mandat_gestion_dispositif_description`).
   * Only the landlord knows it: it cannot be inferred from any document of
   * the file, and it changes the obligations of the mandate (caps on rent
   * and on the tenant's income).
   */
  dispositifFiscal: boolean | null;
  /**
   * Key of the scheme chosen in RENTAL_TAX_SCHEMES (« pinel »,
   * « denormandie »…). Empty while nothing is chosen.
   */
  dispositifFiscalCle: string;
  /**
   * Free detail: mandatory when the key is « autre », optional otherwise
   * (Anah agreement number, year of commitment…).
   */
  dispositifFiscalLequel: string;
  pnoSouscrite: boolean | null;
  /**
   * "I have no PNO insurance", ticked IN the PNO upload box (the agency's request
   * 2026-07-26). Shows the agency's PNO contract membership right there,
   * instead of making the landlord look for it at the bottom of the page.
   */
  pnoAbsenteDeclaree: boolean;
  pnoGestlokAdhesion: boolean;
  notesLibres: string;
  /**
   * LEGAL CAPACITY, as the manager validated or unticked it on the sending
   * screen, per principal (since 15/09/2026, the MyNotary API links records:
   * "no protection regime" is DECLARED on the principal's record).
   * `declarer: true` = the line stayed ticked, the link is sent;
   * `declarer: false` = unticked, nothing is declared for them.
   *
   * Missing = no line sent (the file did not go through the screen):
   * NOTHING is declared for anyone, and the sending step sends back to the
   * screen (since 15/09/2026, fourth round: there is no "capable by default"
   * any more, a capacity link is only sent once validated by the manager).
   */
  capaciteJuridique?: Array<{ mandant: string; declarer: boolean }>;
  /**
   * THE POWER OF ATTORNEY, as the manager validated it or set it to "Declare
   * nothing" on the sending screen, per principal, natural person OR
   * principal company (decision 17 of 21/09/2026: "no power of attorney" is
   * DECLARED on the principal's record FOR THE CONTRACT of the mandate,
   * `AUCUN_PROCURATION` + `contractId`). `declarer: true` = "Power of
   * attorney: none (the principal signs personally)", the link is sent after
   * the contract is created; `declarer: false` = "Declare nothing". Missing =
   * no line sent: nothing is declared for anyone, the step sends back to the
   * screen (same logic as legal capacity). Never a PROCURATION towards an
   * agent: no source provides it.
   */
  procuration?: Array<{ mandant: string; declarer: boolean }>;
};

/**
 * Diagnostics of the letting file (rule engine in the diagnostics rules
 * module, legal research July 2026).
 * Electricity and gas are two DISTINCT reports (6 years each for lettings);
 * the ENSA is added in an airport noise zone.
 */
export type DiagKey = "surface" | "dpe" | "erp" | "amiante" | "plomb" | "elec" | "gaz" | "ensa" | "termites" | "merule";

export type GeoCheck = {
  applies: boolean;
  /**
   * Third "to check" state: a scheme exists in the municipality but its
   * perimeter is sub-municipal (rental permit down to the address, partial
   * rent control in Grenoble…): the manager decides.
   */
  aVerifier?: boolean;
  label: string;
  detail: string;
  /**
   * `doc`: a document will have to be provided by the landlord.
   * `info`: legal information that applies but requires no document
   *          (e.g. tight market zone → 1-month notice, rent control → cap).
   */
  kind: "doc" | "info";
};

/**
 * The purely GEOGRAPHICAL checks (the agency's decision 2026-07-15): only
 * rental permit, rent control and tight market zone. Asbestos, lead,
 * electricity and gas belong to the Diagnostics section (diagnostics rules
 * engine), never to this card.
 */
export type GeoVerifications = {
  permisLouer: GeoCheck;
  encadrementLoyer: GeoCheck;
  zoneTendue: GeoCheck;
};

export type Stage = "initial" | "zip" | "collecte" | "extracting" | "review" | "extracted";

export type FilesMap = Record<string, File>;
