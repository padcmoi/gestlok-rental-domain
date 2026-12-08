/**
 * THE MYNOTARY LEGAL ENTITY RECORD: the corporate principal (SCI, SARL...).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * WHY THIS MODULE EXISTS
 *
 * Until 15/09/2026, a file whose owner is a company (6963 « SCI HDV », 6455
 * « KAN IMMOBILIER ») sent the corporate holder through the loop of natural
 * person landlords: a person record WITHOUT A NAME was attached as BAILLEUR,
 * and the manager had no record at all. The mandate could be neither reviewed
 * nor signed.
 *
 * Since then, the company has its `RECORD__PERSONNE__MORALE` record, its
 * manager has a natural person record, and the REPRESENTATION link
 * (« Représentant Légal ») ties them (`POST /records/{morale}/record-associations`).
 *
 * ⚠⚠ A SINGLE READER OF A COMPANY'S IDENTITY (rule 13 bis):
 * `corporatePrincipalOfDeedHolder` (Kbis and deed cross-checked, signing
 * manager, registry, registration). This module reads nothing again: it
 * TRANSLATES what that reader returns into MyNotary identifiers, nothing else.
 *
 * ⚠⚠ EVERY IDENTIFIER BELOW WAS RECORDED on 15/09/2026 from
 * `GET /records/description?type=RECORD__PERSONNE__MORALE&organizationId=<organisation>`
 * (146 flattened questions, frozen in `mynotary/schemas/legal-entity-record.json`) and the
 * `mynotary-legal-entity-record.test.ts` suite checks them all again: MyNotary
 * silently ignores an unknown identifier (pitfall no. 1 of 28/07/2026), and a
 * « successful » send may have filled nothing.
 *
 * RULE HELD EVERYWHERE HERE: only what was READ is sent. Nothing for
 * `fiche_renseignement_morale_pp_pieces` (a two-value list where we do not
 * know which one « wins »), nothing for `personne_morale_familiale`, nothing
 * for TRACFIN.
 */

import {
  splitAddressLine,
  setAnswerIfPresent,
  internationalPhoneNumber,
  type MynotaryQuestionFormat,
  type MynotaryAnswers,
} from "./mynotary-mandate-records";
import type { CorporatePrincipal } from "../mandate/corporate-principal";

/** Type of the legal entity record (recorded from GET /records/types). */
export const MYNOTARY_LEGAL_ENTITY_RECORD_TYPE = "RECORD__PERSONNE__MORALE";

export type LegalFormCode =
  "societe_sci" | "societe_sarl" | "societe_sa" | "societe_sas" | "societe_sasu" | "association" | "commune";

export type RepresentativeCapacityCode =
  | "representant_qualite_gerant"
  | "representant_qualite_pdg"
  | "representant_qualite_president"
  | "representant_qualite_directeur";

/** Without accents, lowercase, collapsed spaces: to compare a label. */
function bare(s: string | null | undefined) {
  return (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/**
 * The legal form as read (« Société civile immobilière », « SCI », « SASU ») ->
 * the code of the `personne_morale_forme_sociale` list.
 *
 * ⚠ SASU is tested BEFORE SAS: « Société par actions simplifiée unipersonnelle »
 * contains « par actions simplifiée ». A label that matches nothing returns
 * null: the caller then sets « autre » with the label as read, it does not
 * guess a form.
 */
export function legalFormCode(legalForm: string | null | undefined) {
  const t = bare(legalForm);
  if (!t) return null;
  if (/societe civile immobiliere|\bsci\b/.test(t)) return "societe_sci";
  if (/\bsasu\b|unipersonnelle/.test(t)) return "societe_sasu";
  if (/\bsas\b|par actions simplifiee/.test(t)) return "societe_sas";
  if (/\bsarl\b|\beurl\b|responsabilite limitee/.test(t)) return "societe_sarl";
  if (/\bsa\b|societe anonyme/.test(t)) return "societe_sa";
  if (/association/.test(t)) return "association";
  if (/\bcommune\b|\bmairie\b/.test(t)) return "commune";
  return null;
}

/**
 * The representative's capacity as the Kbis writes it (« Gérant - Associé
 * indéfiniment responsable », « Président ») -> the code of the
 * `representant_qualite` list.
 *
 * ⚠ « Président-directeur général » and « PDG » are tested BEFORE « président ».
 * An unknown capacity returns null: the caller sets « autre » with the label.
 */
export function representativeCapacityCode(capacity: string | null | undefined) {
  const t = bare(capacity);
  if (!t) return null;
  if (/president[\s-]*directeur|\bpdg\b/.test(t)) return "representant_qualite_pdg";
  if (/gerant/.test(t)) return "representant_qualite_gerant";
  if (/president/.test(t)) return "representant_qualite_president";
  if (/directeur general/.test(t)) return "representant_qualite_directeur";
  return null;
}

/** The type of the DATA record MyNotary returns for a REPRESENTATION link. */
export const MYNOTARY_REPRESENTATION_DATA_RECORD_TYPE = "RECORD__LIEN__REPRESENTATION__PERSONNE_MORALE";

/**
 * The codes of the `personne_morale_qualite_representant` question of the
 * REPRESENTATION link data record (recorded on 15/09/2026 from
 * `GET /records/description?type=RECORD__LIEN__REPRESENTATION__PERSONNE_MORALE`,
 * frozen in `mynotary/schemas/representation-link-record.json`).
 *
 * ⚠ THESE ARE NOT THE LEGAL ENTITY RECORD CODES (`representant_qualite_gerant`
 * versus `personne_morale_gerant`): same notion, two lists, two records. The
 * legal entity record carries the capacity on `representant_qualite`; the LINK,
 * which MyNotary reads for the mandate, carries it here. Until 15/09/2026 this
 * data record stayed empty, and the « gérant » capacity read on the Kbis had
 * to be typed again by hand on their side.
 */
export type RepresentationLinkCapacityCode =
  "personne_morale_gerant" | "personne_morale_president" | "personne_morale_directeur_general" | "personne_morale_pdg";

/** The « other » code of that same list, to send with the label as read. */
export const REPRESENTATION_LINK_OTHER_CAPACITY = "personne_morale_autre";

/**
 * ⚠⚠ ALL THE QUESTIONS OF THE REPRESENTATION LINK DATA RECORD (the five of
 * `mynotary/schemas/representation-link-record.json`), with their format and plain
 * label, for sending and for the post-send check (a single reader, rule
 * 13 bis). As for marriage (seventh round of 15/09/2026), a question the
 * record carries and the file does not set (set by hand, or by an earlier
 * send) is reported and compared; a text is cleared (`''`), a choice or a date
 * cannot be cleared through their API (see `clearableThroughMynotaryApi`).
 */
export const REPRESENTATION_LINK_QUESTIONS: ReadonlyArray<{ id: string; forme: MynotaryQuestionFormat; libelle: string }> = [
  { id: "personne_morale_qualite_representant", forme: "choix", libelle: "Qualité du représentant (lien)" },
  { id: "personne_morale_qualite_representant_autre", forme: "texte", libelle: "Qualité du représentant, en clair (lien)" },
  { id: "personne_morale_mode_designation_representant", forme: "choix", libelle: "Mode de désignation du représentant (lien)" },
  { id: "personne_morale_representant_duree", forme: "texte", libelle: "Durée de la nomination du représentant (lien)" },
  { id: "personne_morale_representant_date", forme: "date", libelle: "Date de la nomination du représentant (lien)" },
];

/**
 * ⚠⚠ THE REPRESENTATIVE QUESTIONS OF THE LEGAL ENTITY RECORD THAT ONE SEND SETS
 * AND THE NEXT ONE DOES NOT (twelfth round of 16/09/2026). Their PUT merges: on
 * a change of manager, the legal entity record naming « Sébastien LE GUÉNNEC »
 * as representative kept `representant_civilite = femme` and the former
 * manager's email (measured on the real server by review 12: the new manager,
 * with no ID card, was described with the former one's title). The formats are
 * those of `mynotary/schemas/legal-entity-record.json` (SELECT, TEXT, PHONE, EMAIL), and
 * what can be cleared is MEASURED (`mesure-put-vide-morale.txt`): a text and a
 * phone are cleared, an email and a choice stay (reported, one manual step).
 */
export const PERISHABLE_REPRESENTATIVE_QUESTIONS: ReadonlyArray<{ id: string; forme: MynotaryQuestionFormat; libelle: string }> =
  [
    { id: "representant_civilite", forme: "choix", libelle: "Civilité du représentant" },
    { id: "representant_prenom", forme: "texte", libelle: "Prénom du représentant" },
    { id: "representant_nom", forme: "texte", libelle: "Nom du représentant" },
    { id: "representant_qualite", forme: "choix", libelle: "Qualité du représentant" },
    { id: "representant_qualite_autre", forme: "texte", libelle: "Qualité du représentant, en clair" },
    { id: "representant_email", forme: "courriel", libelle: "Courriel du représentant" },
    { id: "representant_telephone", forme: "telephone", libelle: "Téléphone du représentant" },
  ];

/**
 * The plain label of the questions of the REPRESENTATION link data record,
 * derived from `REPRESENTATION_LINK_QUESTIONS`.
 */
export const REPRESENTATION_LINK_QUESTION_LABELS: Readonly<Record<string, string>> = Object.fromEntries(
  REPRESENTATION_LINK_QUESTIONS.map((q) => [q.id, q.libelle])
);

/**
 * The representative's capacity as the Kbis writes it -> the code of the
 * REPRESENTATION link data record. Same reading as `representativeCapacityCode`
 * (a single reader of the labels), another list of codes.
 */
export function representationLinkCapacityCode(capacity: string | null | undefined) {
  const code = representativeCapacityCode(capacity);
  switch (code) {
    case "representant_qualite_gerant":
      return "personne_morale_gerant";
    case "representant_qualite_president":
      return "personne_morale_president";
    case "representant_qualite_directeur":
      return "personne_morale_directeur_general";
    case "representant_qualite_pdg":
      return "personne_morale_pdg";
    default:
      return null;
  }
}

/**
 * The answers to write on the REPRESENTATION link data record: the
 * representative's capacity (their list code, or « autre » with the Kbis
 * label). Nothing else: the appointment method, the term and the date of the
 * corporate office cannot be read on a Kbis reliably enough.
 * Null when no capacity was read.
 */
export function representationLinkAnswers(capacity: string | null | undefined) {
  const label = (capacity ?? "").trim();
  if (!label) return null;
  const code = representationLinkCapacityCode(label);
  const answers: MynotaryAnswers = code
    ? { personne_morale_qualite_representant: code }
    : {
        personne_morale_qualite_representant: REPRESENTATION_LINK_OTHER_CAPACITY,
        personne_morale_qualite_representant_autre: label,
      };
  return answers;
}

/**
 * « 760,00 Euros » -> 760; « 1.200,00 € » -> 1200; « 3 050 » -> 3050;
 * « 1.200.00 € » (two dots, the way a deed may type it) -> 1200. Unreadable -> null.
 *
 * French notation: the comma separates decimals, the dot and the space group
 * thousands. Without a comma, a dot followed by one or two digits at the end
 * of the number is taken as the decimal separator, otherwise as a thousands
 * separator. Nothing is rounded: the share capital is a whole number of euros
 * in almost every case, and `setAnswerIfPresent` sends the value as is.
 */
export function shareCapitalAmount(capital: string | null | undefined) {
  const t = (capital ?? "").trim();
  if (!t) return null;
  const m = t.match(/\d[\d\s\u00a0.,]*/);
  if (!m) return null;
  const s = m[0].replace(/[\s\u00a0]/g, "");
  let integerPart = s;
  let decimalPart = "";
  const comma = s.lastIndexOf(",");
  if (comma >= 0) {
    integerPart = s.slice(0, comma);
    decimalPart = s.slice(comma + 1);
  } else {
    const lastDot = s.lastIndexOf(".");
    if (lastDot >= 0 && /^\d{1,2}$/.test(s.slice(lastDot + 1))) {
      integerPart = s.slice(0, lastDot);
      decimalPart = s.slice(lastDot + 1);
    }
  }
  integerPart = integerPart.replace(/[.,]/g, "");
  decimalPart = decimalPart.replace(/\D/g, "");
  if (!/^\d+$/.test(integerPart)) return null;
  const n = Number(decimalPart ? `${integerPart}.${decimalPart}` : integerPart);
  return Number.isFinite(n) ? n : null;
}

/** A date in the format MyNotary expects (YYYY-MM-DD), otherwise nothing. */
function isoDate(v: string | null | undefined) {
  const t = (v ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : null;
}

/**
 * THE LEGAL ENTITY RECORD, from what `corporatePrincipalOfDeedHolder` established.
 *
 * Each line is read by its key (`denomination`, `forme`, `immatriculation`,
 * `greffe`, `capital`, `siege`): it is the value RETAINED by the reader (the
 * Kbis describes today's company, the deed completes it), discrepancy
 * included. Nothing is recomputed here.
 *
 * The number: the registration line reads « SIREN 111 222 337 » or
 * « SIRET 111 222 337 00012 »; only the digits are kept. Nine digits = a
 * SIREN; fourteen = a SIRET, whose first nine are the SIREN. The RCS number IS
 * the SIREN: `personne_morale_immatriculation` receives it. The « registered »
 * status and the « FR » country are set ONLY when a number is set: without a
 * number, asserting the registration would be guessing.
 *
 * The representative (`representant_*`) is the manager the Kbis names, with
 * the civil status the caller established (their ID card first). The contact
 * details (`email`, `telephone`) are those of the file.
 */
export function buildLegalEntityRecord(
  company: CorporatePrincipal,
  extras: {
    /** What the articles of association give, when they were read. */
    statuts?: { objet?: string | null; dateStatuts?: string | null } | null;
    /** Contact email and phone of the company (those of the file). */
    contact?: { email?: string | null; telephone?: string | null } | null;
    /** The legal representative, with the civil status established by the caller. */
    representant?: {
      prenoms: string | null;
      nom: string | null;
      sexe: "homme" | "femme" | null;
      email?: string | null;
      telephone?: string | null;
    } | null;
  }
) {
  const r: MynotaryAnswers = {};
  const line = (key: CorporatePrincipal["lignes"][number]["cle"]) => company.lignes.find((l) => l.cle === key)?.valeur ?? null;

  // ---- The company itself.
  setAnswerIfPresent(r, "personne_morale_denomination", company.nom);

  const legalFormRead = line("forme");
  const legalForm = legalFormCode(legalFormRead);
  if (legalForm) {
    setAnswerIfPresent(r, "personne_morale_forme_sociale", legalForm);
  } else if (legalFormRead) {
    // A form that was read but is outside their list: « autre », with the
    // label as is. We do not pick a form in its place.
    setAnswerIfPresent(r, "personne_morale_forme_sociale", "autre");
    setAnswerIfPresent(r, "personne_morale_forme_sociale_autre", legalFormRead);
  }
  // The INSEE legal category is only certain for an SCI (6541): the other
  // codes of their list (SNC, national SARL, national SA) do not cover the
  // common forms, so they are not set.
  if (legalForm === "societe_sci") setAnswerIfPresent(r, "personne_morale_categorie_juridique", "6541");

  // ---- The registration.
  const digits = (line("immatriculation") ?? "").replace(/\D/g, "");
  if (digits.length === 9 || digits.length === 14) {
    const siren = digits.slice(0, 9);
    setAnswerIfPresent(r, "personne_morale_siren_disponible", "oui");
    setAnswerIfPresent(r, "siren", siren);
    if (digits.length === 14) setAnswerIfPresent(r, "siret", digits);
    setAnswerIfPresent(r, "personne_morale_numero_immatriculation_connu", "oui");
    setAnswerIfPresent(r, "personne_morale_immatriculation", siren);
    setAnswerIfPresent(r, "situation_rcs", "immatricule");
    setAnswerIfPresent(r, "personne_morale_pays_immatriculation", "FR");
  }
  setAnswerIfPresent(r, "personne_morale_ville_rcs", line("greffe"));

  // ---- Registered office, share capital, articles of association.
  setAnswerIfPresent(r, "adresse", splitAddressLine(line("siege")));
  setAnswerIfPresent(r, "personne_morale_capital", shareCapitalAmount(line("capital")));
  setAnswerIfPresent(r, "personne_morale_objet_social", extras.statuts?.objet ?? null);
  setAnswerIfPresent(r, "personne_morale_date_statuts", isoDate(extras.statuts?.dateStatuts));

  // ---- The legal representative: the Kbis manager, with the civil status
  // established by the caller (their ID card first, GP1 next, the Kbis as a
  // fallback).
  const representative = extras.representant;
  if (representative) {
    setAnswerIfPresent(r, "representant_civilite", representative.sexe);
    setAnswerIfPresent(r, "representant_prenom", representative.prenoms);
    setAnswerIfPresent(r, "representant_nom", representative.nom);
    setAnswerIfPresent(r, "representant_email", representative.email ?? null);
    setAnswerIfPresent(r, "representant_telephone", internationalPhoneNumber(representative.telephone ?? null));
  }
  const capacityRead = (company.gerant?.qualite ?? "").trim() || null;
  const capacity = representativeCapacityCode(capacityRead);
  if (capacity) {
    setAnswerIfPresent(r, "representant_qualite", capacity);
  } else if (capacityRead) {
    setAnswerIfPresent(r, "representant_qualite", "representant_qualite_autre");
    setAnswerIfPresent(r, "representant_qualite_autre", capacityRead);
  }

  // ---- The company's contact details.
  setAnswerIfPresent(r, "email", extras.contact?.email ?? null);
  setAnswerIfPresent(r, "telephone", internationalPhoneNumber(extras.contact?.telephone ?? null));

  // ---- The other people the Kbis lists (the partners), excluding the
  // manager: « name (capacity) », separated by « · ».
  const manager = company.gerant;
  const partners = company.representants
    .filter((x) => !manager || x.nom !== manager.nom || x.qualite !== manager.qualite)
    .map((x) => `${x.nom} (${x.qualite})`);
  setAnswerIfPresent(r, "associes_liste", partners.join(" · "));

  return r;
}
