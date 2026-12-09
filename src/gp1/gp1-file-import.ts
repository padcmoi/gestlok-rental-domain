/**
 * IMPORT OF A GP1 FILE: what the partner has already filled in.
 *
 * The partner opens GP1, creates the record, ticks the boxes and uploads the
 * documents. The application imports these settings instead of asking the
 * landlord again: the question stays on screen, but it arrives prefilled and
 * the landlord only has to confirm.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * THIS FILE IS PURE DOMAIN LOGIC: it translates GP1 vocabulary into ours,
 * and nothing else. No network call, no dependency: this is what makes it
 * testable to the cent without touching GP1.
 *
 * ⚠ THREE TRAPS FOUND ON REAL DATA (file 6647, 03/08/2026):
 *
 * 1. `location_type` IS NOT a lease type. It holds « Appartement T3 »: it is
 *    the kind of property. The lease type is in `type_of_lease`
 *    (« Habitation vide »). Mixing them up would produce a wrong lease.
 * 2. The owner ACCOUNT and RECORD carry different first names: on 6647 the
 *    record says « Ryan » and the account « nadia », same last name and same
 *    email address. The RECORD is authoritative: the account would point to
 *    the wrong principal.
 * 3. Amounts are sometimes TEXT (`owner_rental_fees` holds « 735 »).
 *    Everything goes through `numberOf()`, never through a direct Number().
 */

import type { Decisions } from "../owner-file/owner-file-types";
import { compareGp1LettingFeesToCaps } from "../fees/letting-fee-legal-caps";
import {
  buildServiceChargeBreakdown,
  serviceChargeListForMandate,
  type ServiceChargeBreakdown,
} from "../rent/service-charge-provision";

/** A GP1 row, as the API returns it. */
export type Gp1Row = Record<string, unknown>;

/**
 * IS THE CHECK-IN INVENTORY INCLUDED IN THE LANDLORD'S FEES?
 *
 * GP1 carries it in `state_of_play_owner`: "state of play" is the word for
 * word translation of « état des lieux », so the column is not about progress.
 *
 * ⚠ MEANING ESTABLISHED ON FILE 6273, with a GP1 screenshot: the button
 * « État des lieux NON inclus » is ticked there and the column holds 0. So
 * 1 = included, 0 = NOT included, empty = not filled in.
 *
 * Measured on 2026-08-20 on the most RECENT files (those the module
 * handles): all three states occur, empty included.
 *
 * ⚠⚠ THREE STATES, NEVER TWO. Folding empty into "included" would sign a
 * mandate where the agency gives up billing the inventory without anyone
 * deciding it; folding it into "not included" would bill the landlord for a
 * service they thought was included. Empty stays a question.
 */
export type Gp1InventoryInclusion = "inclus" | "nonInclus" | "nonRenseigne";

/**
 * THE LEASE DRAFTING TERMS, AS GP1 WRITES THEM (`bail_price`).
 *
 * ⚠ THE COLUMN NAME IS MISLEADING: `bail_price` carries NO price, but an
 * enumeration saying what happens to the drafting fees. The rate itself
 * exists nowhere in GP1: it is an agency setting (see
 * `HONORAIRES_BAILLEUR_REDACTION_TTC` in mynotary-agence).
 *
 * Four values found: « non_inclus », « inclus », « offert »,
 * « reprise_gestion ». On the most RECENT files (measured on 2026-08-20),
 * all occur except « offert », which no longer appears there but exists on
 * older files; some files are empty.
 *
 * ⚠⚠ AN EMPTY FIELD IS NOT A DATA ENTRY OMISSION. The option was introduced
 * about a year ago: an empty file is a file OLDER THAN THE OPTION. Presenting
 * it as an omission would blame the manager for a mistake they did not make,
 * and teach them to stop reading the real gaps.
 *
 * ⚠ AN UNKNOWN VALUE IS NOT GUESSED: it comes out as « inconnu » with its
 * original spelling, and the question goes back to the manager.
 */
export type Gp1LeaseDraftingTerms = {
  forme: "inclus" | "nonInclus" | "offert" | "repriseGestion" | "inconnu";
  /** The GP1 spelling as is: even when recognized, it follows the reading. */
  brut: string;
};

/** The two agency structures. The same number exists on both sides. */
export type Gp1AgencyStructure = "GEST" | "BEE";

/**
 * What GP1 brings to the file. Each field COMES WITH its provenance so the
 * screen can say where the value comes from: same rule as the « diag »
 * mention of the diagnostics.
 */
export type Gp1FileImport = {
  /** Structure + number: the file key. The number alone is not enough. */
  structure: Gp1AgencyStructure | null;
  numero: number | null;

  /** Landlord identity, taken from the RECORD and not from the account. */
  bailleur: {
    civilite: string | null;
    prenom: string | null;
    nom: string | null;
    /**
     * ⚠⚠ THE COMPANY NAME, when the owner is a company.
     *
     * GP1 stores it in `authentication_owner.society` and sets the title to
     * « SCI »; the last and first name fields stay EMPTY. The agency's finding of
     * 04/09/2026 on 6455: the screen said « GP1 ne nomme aucun propriétaire »
     * while GP1 displayed « SCI KAN IMMOBILIER ».
     */
    societe: string | null;
    telephone: string | null;
    email: string | null;
    adresse: string | null;
    codePostal: string | null;
    ville: string | null;
    situationFamiliale: string | null;
    regimeMatrimonial: string | null;
    /**
     * Spouse name, as GP1 writes it (« Mr Amar HAMIDI »).
     * ⚠ Required by MyNotary as soon as the marital status is « marié »:
     * their screen shows « Ajouter un conjoint (obligatoire) » and the mandate
     * prints « mariée à ______ ».
     */
    nomConjoint: string | null;
  };

  /**
   * The other PRINCIPALS of the file (owner 2, 3…).
   *
   * ⚠⚠ Two owners = two principals, never one principal and their spouse
   * (the agency, 27/08/2026). Each gets a LANDLORD record at MyNotary and signs
   * the mandate.
   */
  coBailleurs: Array<{
    civilite: string | null;
    prenom: string | null;
    nom: string | null;
    email: string | null;
    telephone: string | null;
    dateNaissance: string | null;
    adresse: string | null;
    codePostal: string | null;
    ville: string | null;
  }>;

  /** The property as GP1 describes it. */
  bien: {
    adresse: string | null;
    codePostal: string | null;
    ville: string | null;
    /** Kind of property (« Appartement T3 »), NOT the lease type. */
    nature: string | null;
    surface: number | null;
    copropriete: boolean | null;
    /** Free text of the entrusted outbuildings, e.g. « Cave, Garage ». */
    annexes: string | null;
    identifiantFiscal: string | null;
  };

  /** What prefills the landlord's decisions. */
  decisions: Partial<Decisions>;

  /** Mandate items only GP1 holds. */
  mandat: {
    numero: string | null;
    honorairesGestionPourcent: number | null;
    honorairesLocationBailleur: number | null;
    /** Fee scale label, e.g. « Zone tendue (13€/m2) ». NEVER a rate. */
    libelleHonorairesLocation: string | null;
    /**
     * `rental_fee_amount`: what the TENANT pays, in GP1's words. Imported
     * since the audit of 25/08/2026: the MyNotary mandate carries the fees
     * READ in GP1 (the agency's instruction), for both parties.
     */
    libelleHonorairesLocataire: string | null;
    /**
     * `type_of_lease_choice`: the security deposit rule, in GP1's words
     * (« 2 mois de loyer hors charges »). It is THE source of the deposit
     * amount in the mandate; the legal rule (1 month unfurnished / 2 months
     * furnished) is only a fallback when the column is empty.
     */
    depotGarantieChoix: string | null;
    /**
     * ⚠ ADDED ON 16/08/2026 (audit): without them, `ventilerHonorairesGestion`
     * could not run and EVERY mandate went out at one fixed agency rate.
     * `vacance_locative` (1 = option taken) moves part of the total to
     * insurance; `taux_gli`, very rare but taking precedence when present,
     * sets the insurance share of the FILE.
     */
    vacanceLocative: boolean;
    tauxGli: number | null;
    /**
     * `is_bee` / `is_gest`: which company carries the mandate. Null when GP1
     * does not decide: the flag PROPOSES, it never decides (some mandates are
     * drafted by a partner on their own account).
     */
    estBee: boolean | null;
    /**
     * `state_of_play_owner`: is the inventory INCLUDED in the landlord's
     * letting fees? See `Gp1InventoryInclusion` for the meaning of the column
     * and the three states.
     *
     * ⚠ THE COLUMN AND THE LABEL SOMETIMES CONTRADICT EACH OTHER, measured:
     * an amount followed by « EDL inclus » carries 0, while an amount followed
     * by « + 3€m2 EDL » (so the inventory ON TOP) carries sometimes 1,
     * sometimes 0. The
     * manager types the amount in the « Autre » field and forgets to switch
     * the button. The module FLAGS the gap, it does not decide: see
     * `phraseContradictionEtatDesLieux` in conditions-gp.
     *
     * ⚠ `state_of_play_renter`, `rental_fee_amount_with_edl` and
     * `owner_rental_fees_with_edl` also exist and their meaning is NOT
     * established: they are not imported until someone has checked them on a
     * GP1 screenshot.
     */
    etatDesLieux: Gp1InventoryInclusion;
    /**
     * `bail_price`: what happens to the LEASE DRAFTING fees. null when GP1 is
     * silent, and silence is not « inclus ». See `Gp1LeaseDraftingTerms`.
     */
    redactionBail: Gp1LeaseDraftingTerms | null;
  };

  /**
   * WHAT THE SERVICE CHARGE PROVISION COVERS, cross-checked on BOTH GP1 tables.
   *
   * The agency's request of 27/08/2026: « tu dois évoquer ce qu'il y a dans la
   * provision pour charges, et notamment l'eau froide ». The items had always
   * been in GP1 and were read nowhere.
   */
  provisionCharges: ServiceChargeBreakdown;

  /** What GP1 says about the diagnostics, to check against the documents read. */
  diagnostics: {
    classeDpe: string | null;
    dateDpe: string | null;
    validiteDpe: string | null;
    /** Non-applicability reasons entered by the partner. */
    motifs: Array<{ diagnostic: string; motif: string }>;
  };

  /** What could not be imported, and why. Never silence. */
  reserves: string[];

  /**
   * What GP1 DID PROVIDE, and what to make of it.
   *
   * ⚠⚠ NOT TO BE CONFUSED WITH A CAVEAT (the agency's correction, 2026-08-16).
   * The tenant fees fell under « what GP1 could not provide » while GP1 does
   * provide them. Filing a success among the gaps teaches people to misread
   * this banner: the day it carries a real gap, it will no longer be read.
   */
  constats: string[];

  /**
   * ═════════════════════════════════════════════════════════════════════════
   * ⚠⚠ THE SITTING TENANTS, AS GP1 CARRIES THEM (`app_tenant`).
   * ═════════════════════════════════════════════════════════════════════════
   *
   * Added on 11/09/2026 after the agency's finding on 6718: the property showed
   * « non loué » while GP1 carried Céline VERNET, employee, attached to the
   * file. This is where the tenant's NAME and STATUS live, the status that
   * drives the list of documents to request when the lease is less than six
   * months old.
   *
   * ⚠ Empty array when GP1 carries none: that is not a caveat, it is an
   * answer (the property has no sitting tenant).
   */
  locatairesEnPlace: Array<{
    prenom: string | null;
    nom: string | null;
    /** As GP1 writes it: « Salarié », « Retraité », « Étudiant »… */
    statutPro: string | null;
    /** As GP1 writes it: « Célibataire », « Marié(e) »… */
    situationFamiliale: string | null;
    /** True if GP1 carries an upload date for the identity document. */
    pieceIdentiteDeposee: boolean;
  }>;

  /**
   * ═════════════════════════════════════════════════════════════════════════
   * ⚠⚠ WHERE "THE PROPERTY IS LET" COMES FROM, AND WHETHER THE FILE RECORD
   * CONTRADICTS IT.
   * ═════════════════════════════════════════════════════════════════════════
   *
   * The agency's finding, 14/09/2026, file 6718: « le dossier est noté non loué en
   * provenance de GP1, alors qu'il est loué, tu as même analysé le bail avec
   * les pages manquantes. » The « loué » answer came from the tenants table
   * (Céline VERNET), but the screen box kept showing « non » because one of
   * the two places assembling the GP1 blocks did not pass that table (see
   * `gp1SourcesFromBlocks`).
   *
   * Rule 16: the box says WHERE its value comes from. And when the file record
   * (`tenant_id`, `already_rented`) says the opposite of its own tenants
   * table, we say so in red to get GP1 fixed, we do not choose silently.
   */
  location: {
    /** What answered "is the property let?". Null when GP1 is silent. */
    dApres: "table des locataires" | "fiche du dossier" | null;
    /**
     * True when the tenants table carries someone while the file record says
     * « non loué » (or says nothing): GP1 contradicts itself.
     */
    ficheContredite: boolean;
  };
};

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ ONE SINGLE ASSEMBLY OF THE GP1 BLOCKS, FOR ALL SCREENS (rule 13 bis).
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * The API returns the file in four blocks (`dossier`, `proprietaire`, `bien`,
 * `location`), and several blocks carry SEVERAL tables, tagged by `__table`.
 * Two places assembled these blocks each in their own way: the shared
 * component (`useGp1.ts`) and the GP owner file page. On 11/09/2026 the
 * tenants table was added to the first and not to the second, which on top
 * of that took the TENANT row for a LEASE row (`location[0]`). On 14/09
 * the agency therefore still saw « non loué » on 6718. Two copies of the same
 * rule always diverge: there is only one left, here.
 *
 * ⚠ A row without `__table` in the `location` block is a lease: this is the
 * shape the API returned before 11/09, and a registry kept in the browser may
 * still carry it.
 */
export function gp1SourcesFromBlocks(blocks: Record<string, Gp1Row[] | undefined>) {
  const table = (l: Gp1Row) => (typeof l.__table === "string" ? l.__table : null);
  const owners = blocks.proprietaire ?? [];
  const propertyRows = blocks.bien ?? [];
  const rentalRows = blocks.location ?? [];
  const fromProperty = (name: string) => propertyRows.find((l) => table(l) === name) ?? null;
  return {
    folder: blocks.dossier?.[0] ?? null,
    owner: owners.find((l) => table(l) === "authentication_owner") ?? owners[0] ?? null,
    coProprietaires: owners.filter((l) => table(l) === "authentication_otherowner"),
    typePropriete: fromProperty("app_foldertypepropriete"),
    charges: fromProperty("app_foldercharges"),
    bail: rentalRows.find((l) => table(l) === "app_bail" || table(l) === null) ?? null,
    locataires: rentalRows.filter((l) => table(l) === "app_tenant"),
  };
}

/* --------------------------------------------------------- small helpers */

function textOf(l: Gp1Row, key: string) {
  const v = l[key];
  if (typeof v === "string") {
    const t = v.trim();
    return t ? t : null;
  }
  if (typeof v === "number") return String(v);
  return null;
}

/**
 * A number, whatever form GP1 stores it in.
 *
 * ⚠ Number("") is 0 and not NaN: without this guard, an empty box turned
 * into « 0 € » shown as a reliable value.
 */
function numberOf(l: Gp1Row, key: string) {
  const v = l[key];
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  const t = v.trim().replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** A GP1 yes/no: 1, "1", true… GP1 mixes all three. */
function yesValueOf(v: unknown) {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  if (typeof v === "string") return v.trim() !== "" && v.trim() !== "0";
  return null;
}

function yesOf(l: Gp1Row, key: string) {
  return yesValueOf(l[key]);
}

/**
 * `state_of_play_owner` translated into three states.
 *
 * ⚠ GOES THROUGH THE SAME READING AS ALL GP1 YES/NO VALUES: the column comes
 * sometimes as a number (0/1), sometimes as text ("0"/"1"). A direct
 * `Boolean(v)` would read the string "0" as yes, and an inventory billed on
 * top would pass for included.
 */
export function inventoryInclusionFromGp1(value: unknown) {
  const v = yesValueOf(value);
  if (v === null) return "nonRenseigne";
  return v ? "inclus" : "nonInclus";
}

/**
 * `bail_price` translated into our vocabulary. null when GP1 is silent:
 * silence is not « inclus », and it is not filled in by the agency rule (see
 * the header of `Gp1LeaseDraftingTerms`).
 */
export function parseGp1LeaseDraftingTerms(raw: string | null | undefined) {
  if (raw === null || raw === undefined) return null;
  const t = String(raw).trim();
  if (!t) return null;
  // Accents stripped and separators turned into underscores: GP1 writes
  // « non_inclus », but nothing guarantees the case or the spacing.
  const n = t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  if (n === "non_inclus") return { forme: "nonInclus", brut: t } satisfies Gp1LeaseDraftingTerms;
  if (n === "inclus") return { forme: "inclus", brut: t } satisfies Gp1LeaseDraftingTerms;
  if (n === "offert") return { forme: "offert", brut: t } satisfies Gp1LeaseDraftingTerms;
  if (n === "reprise_gestion") return { forme: "repriseGestion", brut: t } satisfies Gp1LeaseDraftingTerms;
  return { forme: "inconnu", brut: t } satisfies Gp1LeaseDraftingTerms;
}

/** The structure carrying the file. The two registers are distinct. */
export function agencyStructureOf(folder: Gp1Row) {
  if (yesOf(folder, "is_bee")) return "BEE";
  if (yesOf(folder, "is_gest")) return "GEST";
  return null;
}

/**
 * The lease type, inferred from `type_of_lease` (« Habitation vide »,
 * « Habitation meublée »). null when GP1 does not decide: a lease type is
 * never guessed, it changes the legal durations and the contract content.
 */
export function leaseTypeFromGp1(value: string | null) {
  if (!value) return null;
  const t = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (t.includes("meuble")) return "meuble";
  if (t.includes("vide") || t.includes("nu")) return "nu";
  return null;
}

/* ------------------------------------------------------- lot matching */

/**
 * ⚠ `nature` may be EMPTY: the deed does not always name what the lot is
 * (description cut at the end of a page). Matching with GP1 must then rely on
 * the number and the written description, never on a reconstructed nature.
 */
export type DeedLotToMatch = { num: string; nature: string | null; description?: string };

/**
 * Which lots of the deed did the partner entrust to management?
 *
 * GP1 knows the outbuildings only through a phrase: « Cave, Garage ». It is
 * checked against the lots the deed details. The rules, in order:
 *
 *  1. the DWELLING is always kept: it is the subject of the lease;
 *  2. a deed outbuilding is kept if its name appears in the phrase;
 *  3. a deed outbuilding missing from the phrase is DISCARDED: the partner
 *     did not put it in the mandate;
 *  4. an outbuilding cited by GP1 and not found in the deed is FLAGGED,
 *     never invented.
 *
 * ⚠ We search the nature AND the description. On file 6647, the parking
 * lot is called « Stationnement couvert »: the word « garage » is only in its
 * description (« dans le garage, au niveau -1 »). Searching the nature alone
 * would miss the lot.
 */
/** What GP1 writes in `bien.annexes` to say there is no outbuilding, accents removed and lower-cased. */
const NO_OUTBUILDING_WORDS = new Set(["non", "aucun", "aucune", "neant", "sans", "sans objet", "sans annexe", "pas d'annexe"]);

export function lotsEntrustedPerGp1(
  lots: DeedLotToMatch[],
  gp1Annexes: string | null,
  /** Decides whether a lot is the dwelling (same criterion as separerLots). */
  isDwelling: (lot: DeedLotToMatch) => boolean
) {
  const stripAccents = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();

  // No outbuildings filled in: nothing is presumed, everything stays kept.
  // The manager will untick: better one lot too many, which shows, than a
  // forgotten lot, which does not.
  if (!gp1Annexes || !gp1Annexes.trim()) {
    return { retenus: [...lots], ecartes: [], introuvables: [] };
  }

  // "non", "aucun", "néant": GP1 SAYS there is no outbuilding, it does not name one called "non". Read as a
  // word, "non" was an outbuilding nobody found in the deed, and "no annex lot" was never declared (file 3313).
  const words = gp1Annexes
    .split(/[,;/]| et /i)
    .map((m) => stripAccents(m).trim())
    .filter((m) => m.length >= 3 && !NO_OUTBUILDING_WORDS.has(m));

  const kept: DeedLotToMatch[] = [];
  const discarded: DeedLotToMatch[] = [];
  const served = new Set<string>();

  for (const lot of lots) {
    if (isDwelling(lot)) {
      kept.push(lot);
      continue;
    }
    const haystack = stripAccents(`${lot.nature ?? ""} ${lot.description ?? ""}`);
    const match = words.find((m) => haystack.includes(m));
    if (match) {
      served.add(match);
      kept.push(lot);
    } else {
      discarded.push(lot);
    }
  }

  const unmatched = words.filter((m) => !served.has(m));
  return { retenus: kept, ecartes: discarded, introuvables: unmatched };
}

/* ------------------------------------------------------- the full import */

export type Gp1Sources = {
  folder: Gp1Row | null;
  owner: Gp1Row | null;
  /**
   * `authentication_otherowner`: the OWNER(S) 2.
   *
   * ⚠⚠ THEY ARE PRINCIPALS, NOT SPOUSES (the agency, 27/08/2026): « ici on a 2
   * propriétaires, ce sont donc 2 mandants ». They sign the mandate just like
   * the first one. On 6273, conversely, there was a single owner, married:
   * their spouse is mentioned, they do not grant the mandate.
   *
   * ⚠ The table is linked by `owner_id`, never by `folder_id`: it follows the
   * owner, not the file.
   */
  coProprietaires?: Gp1Row[] | null;
  typePropriete: Gp1Row | null;
  charges: Gp1Row | null;
  bail: Gp1Row | null;
  /**
   * ═════════════════════════════════════════════════════════════════════════
   * ⚠⚠ `app_tenant`: THE SITTING TENANT(S), WHERE GP1 STORES THEM.
   * ═════════════════════════════════════════════════════════════════════════
   *
   * ⚠⚠ THE AGENCY'S FINDING, 11/09/2026, screen in hand: « tu continues d'afficher
   * que le bien est non loué alors qu'il est loué, je le vois dans 2 cases. »
   *
   * ⚠ THE IMPORT ONLY LOOKED AT TWO FILE COLUMNS, `tenant_id` and
   * `already_rented`, both EMPTY on 6718. Meanwhile the tenants table carried
   * a row for this file: Céline VERNET, employee, single, identity document
   * uploaded. GP1 KNEW, and we did not read the table where it says so.
   * Checked read-only on 11/09.
   *
   * ⚠ This table also carries `status_pro`, the tenant's STATUS: it drives the
   * list of documents to request when the lease is less than six months old
   * (the agency's rule of 09/09/2026).
   */
  locataires?: Gp1Row[] | null;
};

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ TWO "OTHER OWNERS" WITH THE SAME NAME ARE NEARLY ALWAYS ONE PERSON.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠⚠ THE AGENCY'S FINDING, 11/09/2026, file 6587: the screen showed « Mandant
 * 2 : Louise BRUNET » then « Mandant 3 : Louise BRUNET », each with an address
 * in a different commune. GP1 does carry TWO "other owner" records attached
 * to Hugo BRUNET, both with the same last and first name, with two
 * addresses. Both were imported faithfully, and THREE identity
 * documents would have been requested.
 *
 * ⚠⚠ THE AGENCY'S RULING, 11/09/2026, on the proposal to only flag it:
 * « 2 adresses différentes ne font pas 2 personnes différentes !! » Same last
 * name, same first name: it is ONE person, and only ONE record is kept. The
 * duplicate is flagged so GP1 gets fixed, but the screen shows only one
 * principal and requests only one identity document.
 *
 * ⚠ WHICH OF THE TWO RECORDS IS KEPT, AND WE SAY SO (rule 16): the one whose
 * address is the FILE's or the main owner's, when there is one: a spouse
 * usually lives at the same place, and the other address is the old one.
 * Otherwise the first. The finding names the discarded address so the
 * manager can dispute it.
 */
function flagHomonyms(s: Gp1Sources, findings: string[]) {
  const records = s.coProprietaires ?? [];
  const norm = (v: string | null | undefined) =>
    (v ?? "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/gi, " ")
      .trim()
      .toUpperCase();
  const key = (l: Gp1Row) => `${norm(textOf(l, "last_name"))}|${norm(textOf(l, "first_name"))}`;
  const addressOf = (l: Gp1Row) => [textOf(l, "address"), textOf(l, "zip_code"), textOf(l, "city")].filter(Boolean).join(" ");
  const referenceAddresses = new Set(
    [s.folder, s.owner]
      .filter((l) => !!l)
      .map((l) => norm(addressOf(l)))
      .filter(Boolean)
  );
  const isAtHome = (l: Gp1Row) => referenceAddresses.has(norm(addressOf(l)));

  const keptRecords = new Map<string, Gp1Row>();
  for (const l of records) {
    const k = key(l);
    if (k === "|") continue;
    const existing = keptRecords.get(k);
    if (!existing) {
      keptRecords.set(k, l);
      continue;
    }
    // ⚠ Same person: keep the one living at the file address.
    const keptRecord = !isAtHome(existing) && isAtHome(l) ? l : existing;
    const droppedRecord = keptRecord === l ? existing : l;
    keptRecords.set(k, keptRecord);
    findings.push(
      `${textOf(l, "first_name")} ${textOf(l, "last_name")} figure DEUX FOIS dans GP1 comme ` +
        `autre propriétaire, avec deux adresses. Une seule personne est retenue, à ` +
        `« ${addressOf(keptRecord)} » ; l'adresse « ${addressOf(droppedRecord)} » est écartée comme ancienne. ` +
        `Faites corriger la fiche GP1 pour supprimer le doublon.`
    );
  }
  return [...keptRecords.values()];
}

/** Translates a GP1 file into the application vocabulary. */
export function importGp1File(s: Gp1Sources) {
  const caveats: string[] = [];
  const findings: string[] = [];
  const f = s.folder ?? {};
  const o = s.owner ?? {};

  if (!s.folder) caveats.push("Le dossier n'a pas été trouvé dans GP1.");
  if (s.folder && !s.owner) {
    caveats.push("La fiche du propriétaire est introuvable : identité non reprise.");
  }

  const leaseType = leaseTypeFromGp1(textOf(f, "type_of_lease"));
  if (textOf(f, "type_of_lease") && !leaseType) {
    caveats.push(`Type de bail non reconnu dans GP1 (« ${textOf(f, "type_of_lease")} ») - à choisir à la main.`);
  }

  const decisions: Partial<Decisions> = {};
  if (leaseType) decisions.typeBail = leaseType;

  const rent = numberOf(f, "rent_price_excluding_charges");
  if (rent !== null) decisions.loyerMensuel = String(rent);

  const charges = numberOf(f, "rent_charges_price");
  if (charges !== null) {
    /**
     * ═══════════════════════════════════════════════════════════════════════
     * ⚠⚠ A EURO AMOUNT HAS TWO DECIMALS, AND AN IMPLAUSIBLE FIGURE IS
     * REPORTED.
     * ═══════════════════════════════════════════════════════════════════════
     *
     * ⚠⚠ THE AGENCY'S FINDING, 11/09/2026, file 6587, screen in hand: the
     * « provision pour charges » box showed an amount with eight decimals.
     * « Est-ce que tu vois l'erreur ? Et surtout dis-moi pourquoi tu as fait
     * ça. »
     *
     * ⚠ THE VALUE IS GP1's, copied as is in `rent_charges_price`. Measured on
     * the GP1 files the same day: such a value is exceptional. It was exactly
     * a round yearly amount divided by 12: something turned a yearly amount
     * into a monthly one, or an entry was made in the wrong place.
     *
     * ⚠ BUT THE DISPLAY FAULT WAS OURS, and twofold. A euro amount is never
     * shown with eight decimals. And charges worth about 1 % of the rent are
     * a figure the rule "cross the two sources" forbids letting through
     * without a word.
     *
     * ⚠ WE DO NOT FIX THE VALUE, WE ROUND IT AND FLAG IT (rule 22).
     */
    const rounded = Math.round(charges * 100) / 100;
    decisions.chargesMensuelles = String(rounded);
    const rawValue = f["rent_charges_price"];
    const raw = typeof rawValue === "string" ? rawValue : typeof rawValue === "number" ? String(rawValue) : "";
    const decimals = (raw.split(".")[1] ?? "").length;
    if (decimals > 2) {
      findings.push(
        `Provision pour charges : GP1 porte « ${raw} », un montant à ${decimals} décimales. ` +
          `C'est la trace d'un calcul (${rounded} € vaut ${Math.round(charges * 12 * 100) / 100} € ` +
          `divisés par 12), pas d'une saisie : vérifiez la fiche GP1 avant de reprendre ce montant.`
      );
    }
    if (rent !== null && rent > 0 && charges > 0 && charges / rent < 0.02) {
      findings.push(
        `Provision pour charges de ${rounded} € pour un loyer de ${rent} €, soit moins de 2 % : ` +
          `un montant aussi faible est rare, vérifiez qu'il n'est pas annuel ou mal saisi dans GP1.`
      );
    }
  }

  const chargesOption = textOf(f, "rent_charges_options");
  if (chargesOption) {
    decisions.typeCharges = /forfait/i.test(chargesOption) ? "forfait" : "provision";
  }

  // ---- WHAT THE PROVISION COVERS. Two GP1 tables on the same subject: the
  // ticked boxes of the file say WHICH items, `app_foldercharges` says HOW
  // MUCH. See `buildServiceChargeBreakdown` for what the 27/08/2026 measure
  // established, including the free field polluted by « False ».
  const chargesProvision = buildServiceChargeBreakdown(f, s.charges);
  const chargesList = serviceChargeListForMandate(chargesProvision);
  if (chargesList) {
    decisions.listeDesCharges = chargesList;
    findings.push(
      `Ce que couvre la provision : ${chargesList}${
        chargesProvision.concorde ? ", soit le montant des charges du bail" : ""
      } (cases cochées du dossier GP1, montants de sa table des charges).`
    );
  }

  const permit = yesOf(f, "permis_louer");
  if (permit !== null) decisions.permisLouerDeclare = permit;
  /**
   * ⚠⚠ TWO DISTINCT REGIMES IN THE SAME BOX (the agency, 14/09/2026): « dans la
   * case permis de louer, il peut y avoir 2 cas de figure distincts : le permis
   * de louer, la déclaration de mise en location. Si c'est non c'est non pour
   * les 2, mais si c'est oui tu dois dire lequel. » GP1 carries them in two
   * columns: `permis_louer` (the prior authorization, to obtain BEFORE
   * letting) and `declaration_location` (the declaration to file at the town
   * hall within fifteen days of signing the lease). Checked on production on
   * 14/09: neither column is ever empty.
   */
  const declaration = yesOf(f, "declaration_location");
  if (declaration !== null) decisions.declarationMiseEnLocationDeclaree = declaration;

  const rentControl = yesOf(f, "encadrement_loyer");
  if (rentControl !== null) decisions.encadrementLoyerDeclare = rentControl;

  // « Bien actuellement loué »: GP1 has three columns about it, and they do
  // not say the same thing. `tenant_id` is the only proof that a tenant is
  // really attached: the other two are step indicators of the GP1 journey.
  const tenant = numberOf(f, "tenant_id");
  const alreadyLet = yesOf(f, "already_rented");
  /**
   * ⚠⚠ AND THE TENANTS TABLE IS AUTHORITATIVE, BEFORE THE TWO FILE COLUMNS.
   *
   * On 6718, `tenant_id` is empty and `already_rented` is 0, while
   * `app_tenant` carries Céline VERNET attached to this file. A row in the
   * tenants table is proof; a file box left at zero is only an omission.
   * The agency's finding of 11/09/2026: « tu continues d'afficher que le bien est
   * non loué alors qu'il est loué ».
   */
  const sittingTenants = (s.locataires ?? []).filter((l) => textOf(l, "last_name") || textOf(l, "first_name"));
  const recordSaysLet = tenant !== null || alreadyLet === true;
  const rentalRows: Gp1FileImport["location"] = { dApres: null, ficheContredite: false };
  if (sittingTenants.length > 0) {
    decisions.bienActuellementLoue = true;
    rentalRows.dApres = "table des locataires";
    // ⚠ The file record says « non loué » (or nothing) while its tenants
    // table carries someone: we report it, GP1 gets fixed.
    if (!recordSaysLet) {
      rentalRows.ficheContredite = true;
      const names = sittingTenants
        .map((l) => [textOf(l, "first_name"), textOf(l, "last_name")].filter(Boolean).join(" "))
        .join(", ");
      findings.push(
        `Anomalie dans les données GP1 : le bien est loué d'après la table des locataires ` +
          `(${names}), alors que la fiche du dossier dit « non loué ». Ce n'est pas normal : ` +
          `la table fait foi ici, et la fiche du dossier est à corriger dans GP1.`
      );
    }
  } else if (tenant !== null || alreadyLet !== null) {
    decisions.bienActuellementLoue = recordSaysLet;
    rentalRows.dApres = "fiche du dossier";
  }

  const procedures = textOf(f, "procedures_en_cours");
  if (procedures) decisions.proceduresEnCours = procedures;

  const pinel = yesOf(f, "pinel");
  if (pinel !== null) decisions.dispositifFiscal = pinel;

  // Non-applicability reasons, typed by hand by the partner. They are
  // reported to CHECK them against the rules engine, never to take them at
  // face value.
  const reasons: Array<{ diagnostic: string; motif: string }> = [];
  for (const [key, label] of [
    ["amiante_comments", "amiante"],
    ["crep_comments", "plomb"],
    ["etat_gaz_comments", "gaz"],
    ["etat_electrique_comments", "électricité"],
  ] as const) {
    const m = textOf(f, key);
    if (m) reasons.push({ diagnostic: label, motif: m });
  }

  // ⚠ GP1 GIVES A VALUE IN €/m², AND WE COMPARE IT INSTEAD OF COMMENTING ON IT.
  // The caps table is kept up to date; it says whether the gap is a mere
  // indexation lag or an overrun. See `letting-fee-legal-caps`.
  // ⚠⚠ TWO DIFFERENT FEES, TWO DIFFERENT COLUMNS. The agency's finding of
  // 17/08/2026: « tu indiques les montants locataires, pas propriétaire ».
  //   `rental_fee_amount`  = what the TENANT pays (« Zone tendue (13€/m2) »),
  //     capped by law: this is the one compared to the scale, below.
  //   `owner_rental_fees`  = what the LANDLORD pays (« 735 »), the MANDATE
  //     term, hence the one sent to MyNotary.
  // Mixing them up wrote the tenant fees into the mandate.
  const tenantFeeLabel = textOf(f, "rental_fee_amount");
  if (tenantFeeLabel) {
    findings.push(compareGp1LettingFeesToCaps(tenantFeeLabel).phrase);
  }
  // ⚠ `owner_rental_fees` is almost never a number: `lireHonorairesLocation`
  // was written for IT (see the header of this module).
  const feeLabel = textOf(f, "owner_rental_fees");

  // ⚠ WHAT THE AMOUNT COVERS MATTERS AS MUCH AS THE AMOUNT. A bare « 735 »
  // does not say whether the inventory and the lease drafting are included:
  // the mandate was thus written without knowing what the landlord really
  // paid. These two columns say it, and they cannot be guessed.
  const leaseDrafting = parseGp1LeaseDraftingTerms(textOf(f, "bail_price"));
  if (leaseDrafting?.forme === "inconnu") {
    caveats.push(
      `Rédaction du bail : GP1 porte « ${leaseDrafting.brut} », valeur absente des quatre relevées (non_inclus, inclus, offert, reprise_gestion). À trancher par le gestionnaire.`
    );
  }

  const result: Gp1FileImport = {
    structure: agencyStructureOf(f),
    numero: numberOf(f, "id"),
    bailleur: {
      // The RECORD first, the file next. Never the account.
      civilite: textOf(o, "civility") ?? textOf(f, "civility"),
      prenom: textOf(o, "first_name") ?? textOf(f, "owner_first_name"),
      /**
       * ═════════════════════════════════════════════════════════════════════
       * ⚠⚠ A COMPANY HAS NEITHER LAST NOR FIRST NAME: ITS NAME IS IN `society`.
       * ═════════════════════════════════════════════════════════════════════
       *
       * The agency's finding, 04/09/2026, on file 6455: GP1 shows
       * « Propriétaire N°1 : SCI KAN IMMOBILIER », and our screen answered
       * « GP1 ne le dit pas - la fiche ne nomme aucun propriétaire ».
       *
       * ⚠ MEASURED ON THE REAL RECORD. For this file, GP1 carries:
       *
       *     authentication_owner.society ..... « KAN IMMOBILIER »
       *     authentication_owner.civility .... « SCI »
       *     first_name, last_name ............ EMPTY
       *
       * Only the last two were read. A file held by a company therefore showed
       * NO principal, and the dashboard could not say how many identity
       * documents to expect nor in whose name.
       *
       * ⚠ ORDER MATTERS: the last name first when it exists, the company
       * next. An individual who also manages an SCI keeps their own name.
       */
      nom: textOf(o, "last_name") ?? textOf(f, "owner_last_name") ?? textOf(o, "society") ?? textOf(f, "society"),
      /**
       * ⚠ THE COMPANY NAME, SEPARATELY, because it is not handled like a
       * name: it makes the Kbis extract required and fills the « société
       * mandante » block of the mandate.
       */
      societe: textOf(o, "society") ?? textOf(f, "society"),
      telephone: textOf(o, "phone_number") ?? textOf(f, "owner_number"),
      email: textOf(f, "owner_email"),
      adresse: textOf(o, "address"),
      codePostal: textOf(o, "zip_code"),
      ville: textOf(o, "city"),
      situationFamiliale: textOf(o, "situation_familiale"),
      regimeMatrimonial: textOf(o, "regime_matrimonial"),
      // ⚠ THE SPOUSE BECOMES MANDATORY AS SOON AS THE MARITAL STATUS SAYS
      // « MARIÉ » (the agency's finding of 26/08/2026): the MyNotary screen then
      // asks « Ajouter un conjoint », and the mandate prints « mariée à ______ ».
      // GP1 knows it (column `nom_conjoint`, « Mr Amar HAMIDI » on 6273):
      // leaving it asleep in the database would mean retyping it by hand on
      // every married person's file.
      nomConjoint: textOf(o, "nom_conjoint"),
    },

    /**
     * THE OTHER PRINCIPALS, when the property is jointly held.
     *
     * ⚠⚠ On 6836, GP1 carries Lan XU as owner 1 and Hao CHEN as owner 2, AND
     * the first one's record says « conjoint : CHEN HAO ». It is the same
     * person: a principal, not only a spouse. Creating a spouse record ON TOP
     * of the principal record would make a duplicate at MyNotary: see
     * `conjointDejaMandant`.
     */
    coBailleurs: flagHomonyms(s, findings).map((c) => ({
      civilite: textOf(c, "civility"),
      prenom: textOf(c, "first_name"),
      nom: textOf(c, "last_name"),
      email: textOf(c, "email"),
      telephone: textOf(c, "phone_number"),
      dateNaissance: textOf(c, "birth_date"),
      adresse: textOf(c, "address"),
      codePostal: textOf(c, "zip_code"),
      ville: textOf(c, "city"),
    })),
    bien: {
      adresse: textOf(f, "address"),
      codePostal: textOf(f, "zip_code"),
      ville: textOf(f, "city"),
      nature: textOf(f, "location_type"),
      surface: numberOf(f, "area"),
      copropriete: s.typePropriete ? textOf(s.typePropriete, "type_propriete") === "copropriete" : null,
      annexes: textOf(f, "annexes"),
      identifiantFiscal: textOf(f, "identifiant_fiscal"),
    },
    decisions,
    mandat: {
      numero: textOf(f, "numero_mandat_gestion"),
      honorairesGestionPourcent: numberOf(f, "management_fees"),
      honorairesLocationBailleur: numberOf(f, "owner_rental_fees"),
      libelleHonorairesLocation: feeLabel,
      libelleHonorairesLocataire: tenantFeeLabel,
      depotGarantieChoix: textOf(f, "type_of_lease_choice"),
      vacanceLocative: yesOf(f, "vacance_locative") === true,
      tauxGli: numberOf(f, "taux_gli"),
      estBee: yesOf(f, "is_bee") === true ? true : yesOf(f, "is_gest") === true ? false : null,
      etatDesLieux: inventoryInclusionFromGp1(f["state_of_play_owner"]),
      redactionBail: leaseDrafting,
    },
    provisionCharges: chargesProvision,
    diagnostics: {
      classeDpe: textOf(f, "dpe"),
      dateDpe: textOf(f, "date_dpe"),
      validiteDpe: textOf(f, "date_limit_dpe"),
      motifs: reasons,
    },
    reserves: caveats,
    constats: findings,
    /**
     * ⚠ The columns are those found on GP1 read-only on 11/09/2026
     * (`first_name`, `last_name`, `status_pro`, `family_situation`,
     * `identite_date`). A tenant with neither last nor first name is not one.
     */
    locatairesEnPlace: sittingTenants.map((l) => ({
      prenom: textOf(l, "first_name"),
      nom: textOf(l, "last_name"),
      statutPro: textOf(l, "status_pro"),
      situationFamiliale: textOf(l, "family_situation"),
      pieceIdentiteDeposee: !!textOf(l, "identite_date"),
    })),
    location: rentalRows,
  };
  return result;
}
