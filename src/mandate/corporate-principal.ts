import { significantNameWords } from "../owner-file/owner-identity-cross-check";
import type { ExtractedKbis } from "../documents/extracted-document-types";
import { readingsOfKind, type DocumentReadingRegistry } from "../documents/document-reading-registry";
import { isSirenSiretChecksumValid } from "../shared/identifier-format-checks";

/**
 * WHEN THE OWNER IS A COMPANY: WHAT IS SHOWN IN ITS PLACE.
 *
 * The agency's order, 04/09/2026, on file 6455, whose principal block showed
 * "usual name - first name - birth name - occupation - status" for SCI GAMMA
 * IMMOBILIER: "adapt it here, show the SIRET, the manager, the registry court,
 * the registered office, in short the Kbis details."
 *
 * A company has no first name, birth name or marital regime. What identifies
 * it is its REGISTRATION: name, legal form, capital, registered office,
 * registry court, number, and the legal representative who signs the mandate.
 *
 * ONE SHARED COMPUTATION (rule 13 bis): this module is the ONLY place that
 * establishes a corporate owner's identity. The GP screen, the standalone
 * flow and the MyNotary record call it; none re-implements the rule.
 *
 * TWO SOURCES, CROSS-CHECKED, NEVER ONLY ONE (rule 18):
 *
 *   | Source   | What it carries                   | Authoritative on      |
 *   |----------|-----------------------------------|-----------------------|
 *   | the Kbis | everything, as of the extract date| the COMPANY           |
 *   | the deed | name, SIREN, office, capital      | the PROPERTY          |
 *
 * On 6455 (04/09/2026) the deed and the Kbis carry two different capitals.
 * Neither is wrong: the capital was raised after the sale.
 * The Kbis describes the company TODAY, so it wins, and we SAY what the
 * other one carries.
 */

export type CorporatePrincipalSource = "le Kbis" | "l'acte" | "le Kbis et l'acte";

export type CorporatePrincipalLine = {
  cle: "denomination" | "forme" | "immatriculation" | "greffe" | "capital" | "siege" | "representant";
  libelle: string;
  /** The retained value, or null when no source carries it. */
  valeur: string | null;
  /** Rule 16: every displayed value carries its source. */
  origine: CorporatePrincipalSource | null;
  /** What the other source holds, when it holds something else. */
  ecart: string | null;
  /**
   * TRUE WHEN THE FIELD IS MISSING BECAUSE THE READING DID NOT ASK FOR IT.
   *
   * The registry court and the SIRET were added to the Kbis reader on
   * 04/09/2026: every Kbis read earlier has `undefined` where the document
   * prints the value. Saying "absent" would be wrong; the useful action is
   * "re-read the Kbis".
   */
  aRelire: boolean;
};

export type CorporatePrincipal = {
  /** The retained company name, as written on the mandate. */
  nom: string;
  /** The lines to display, in notarial deed order. */
  lignes: CorporatePrincipalLine[];
  /** Every representative and partner read on the Kbis. */
  representants: Array<{ nom: string; qualite: string }>;
  /**
   * THE ONE WHO SIGNS. A partner does not bind the company; the manager does.
   * On 6455 the Kbis lists several people, only ONE of them a manager.
   */
  gerant: { nom: string; qualite: string } | null;
  /** The file's Kbis, to open it without paying again. */
  kbis: { documentId: string; nomFichier: string } | null;
  /**
   * WHAT IS STILL MISSING, in plain words, NEVER jargon.
   * Empty when everything a notary requires is there.
   */
  reserve: string | null;
};

/** What the deed says about a corporate holder. */
export type CorporateDeedHolder = {
  raisonSociale?: string | null;
  /** The deed calls this field 'siret'; it often holds a 9-digit SIREN. */
  siret?: string | null;
  adresseSiege?: string | null;
  capital?: string | null;
  /**
   * THE DEED SENTENCE THAT DESIGNATES THE BUYER, and it carries the REGISTRY COURT.
   *
   * Measured on 6455 (05/09/2026), in an already PAID reading: "La Société
   * dénommée GAMMA IMMOBILIER, ... immatriculée au Registre du Commerce et des
   * Sociétés de GRENOBLE."
   *
   * The screen said "registry court not read, re-read the Kbis" while the answer
   * was already in the file, paid for. Paying again for information we already
   * hold is the worst outcome.
   */
  citationAcquereur?: string | null;
};

/**
 * THE REGISTRY COURT, READ FROM A DEED'S REGISTRATION SENTENCE.
 *
 * Only what follows "immatriculée au RCS de ..." is taken, never a city found
 * anywhere in the sentence: the registered office, the signing place and the
 * registry court are three different cities. Without this exact wording,
 * nothing is returned.
 */
export function registryCourtFromDeedQuote(quote: string | null | undefined) {
  const t = (quote ?? "").replace(/\s+/g, " ");
  if (!t) return null;
  const pattern =
    /immatricul[ée]e?\s+au\s+(?:registre\s+du\s+commerce\s+et\s+des\s+soci[ée]t[ée]s|R\.?C\.?S\.?)\s+(?:de|d'|du)\s+([A-ZÀ-Ý][A-Za-zÀ-ÿ'\- ]{2,40})/i;
  const found = pattern.exec(t);
  if (!found?.[1]) return null;
  /**
   * THE SENTENCE GOES ON AFTER THE CITY: "au RCS de LYON sous le numéro 123"
   * gave "LYON sous le numéro". We cut at punctuation AND at the first linking
   * word; the test revealed it, not proofreading.
   */
  const raw = found[1].split(/[.,;(]/)[0] ?? "";
  const trimmed = raw.split(/\s+(?:sous|et|au|aux|dont|ainsi|en|le|la|les|du|des|numero|numéro|n°|immatricul)\b/i)[0];
  return (trimmed ?? "").trim() || null;
}

const blankToNull = (s: string | null | undefined) => {
  const v = (s ?? "").trim();
  return v === "" ? null : v;
};

/**
 * Do two spellings designate the same company?
 *
 * Reuses `significantNameWords`, THE SHARED TOKENIZER (rule 13 bis): it already
 * strips accents, punctuation and legal forms ("SCI", "SARL", "SOCIETE" are
 * stop words). A second one here would let two comparison rules drift apart.
 *
 * This is what matches "SCI GAMMA IMMOBILIER" (file name and deed) with
 * "GAMMA IMMOBILIER" (Kbis and GP1).
 */
export function sameCompanyName(a: string | null | undefined, b: string | null | undefined) {
  if (!a || !b) return false;
  const wordsA = significantNameWords(a);
  const wordsB = significantNameWords(b);
  if (!wordsA.length || !wordsB.length) return false;
  return wordsA.every((m) => wordsB.includes(m)) || wordsB.every((m) => wordsA.includes(m));
}

/**
 * A DEED SENTENCE ONLY DESCRIBES THE COMPANY IT NAMES (eleventh round,
 * 16/09/2026). The buyer quote is ONE sentence: with two companies in the
 * deed, it describes the first, and the second used to receive that registry
 * court on its legal entity record while the step said it was unknown for it
 * (measured on the real server: the second company's
 * `personne_morale_ville_rcs` held the first one's registry court). A value
 * lent to the wrong company (rules 5 and 17). So the sentence counts only if
 * ALL significant words of the name appear in it (the same words as
 * `sameCompanyName`, legal forms removed); without a name, nothing.
 */
export function deedQuoteNamesCompany(quote: string | null | undefined, companyName: string | null | undefined) {
  const words = significantNameWords(companyName ?? "");
  if (!words.length) return false;
  const quoteWords = new Set(significantNameWords(quote ?? ""));
  return words.every((m) => quoteWords.has(m));
}

/** Digits only, to compare two numbers written differently. */
const digitsOnly = (s: string | null) => (s ?? "").replace(/\D/g, "");

/**
 * "SIREN 123 456 782" or "SIRET 123 456 782 00036", depending on length.
 *
 * A NINE-DIGIT NUMBER IS NEVER CALLED "SIRET". The 6455 deed stores 123456782
 * in a field named "siret": it is a SIREN, and calling it SIRET would send
 * people looking for five digits that do not exist in the document.
 */
export function companyRegistrationLabel(registrationNumber: string | null) {
  const n = digitsOnly(registrationNumber);
  if (n.length !== 9 && n.length !== 14) return blankToNull(registrationNumber);
  const groups =
    n.length === 9 ? [n.slice(0, 3), n.slice(3, 6), n.slice(6, 9)] : [n.slice(0, 3), n.slice(3, 6), n.slice(6, 9), n.slice(9)];
  return `${n.length === 9 ? "SIREN" : "SIRET"} ${groups.join(" ")}`;
}

/**
 * Fields of a read document are accessed through a TYPE GUARD, never a cast:
 * this codebase forbids `as`. Same reading, same result.
 */
const isReadKbis = (v: unknown) => typeof v === "object" && v !== null;

/** The Kbis read from a document, as the engine returns it. */
const kbisFromFields = (fields: Record<string, unknown>) => {
  const readFields: { kbis?: ExtractedKbis | null } = fields;
  const kbis = readFields.kbis;
  return isReadKbis(kbis) ? kbis : undefined;
};

/**
 * The file's read Kbis that matches this company, if any.
 *
 * THE 'ONLY ONE KBIS IN THE FILE: IT IS HERS' FALLBACK ONLY HOLDS WHEN THE DEED
 * NAMES A SINGLE COMPANY (tenth round, 16/09/2026). With two corporate
 * principals and one read Kbis, both used to receive it: the second went to
 * the notary with the first one's name, SIREN and manager. `companiesInDeed`
 * says how many companies the deed names; above one, only a match by number
 * or name assigns a Kbis, and the company without one goes from the deed
 * alone, with its caveat. Absent (a caller that does not know): one, as before.
 */
function kbisForCompany(
  registry: DocumentReadingRegistry,
  companyName: string | null,
  deedNumber: string | null,
  companiesInDeed: number = 1
) {
  const kbisDocuments = readingsOfKind(registry, "kbis").flatMap((p) => {
    const kbis = kbisFromFields(p.champs);
    return kbis ? [{ kbis, documentId: p.documentId, nomFichier: p.nomFichier }] : [];
  });
  if (!kbisDocuments.length) return { trouve: null, autres: [] };

  /**
   * MATCH BY NUMBER FIRST, BY NAME SECOND. Registration numbers do not look
   * alike from one company to another; names do.
   */
  const byNumber = kbisDocuments.find(
    (p) => digitsOnly(p.kbis.siren) !== "" && digitsOnly(p.kbis.siren) === digitsOnly(deedNumber)
  );
  if (byNumber) return { trouve: byNumber, autres: [] };

  const byName = kbisDocuments.find((p) => sameCompanyName(p.kbis.raisonSociale ?? null, companyName));
  if (byName) return { trouve: byName, autres: [] };

  /**
   * ONE KBIS IN THE FILE AND ONE CORPORATE OWNER: it is hers. Dropping it because
   * the names are spelled differently ("SCI GAMMA IMMOBILIER" vs "GAMMA IMMOBILIER")
   * would lose a paid document. Several companies in the deed: nothing is
   * assigned without a number or a name.
   */
  if (kbisDocuments.length === 1 && companiesInDeed <= 1) return { trouve: kbisDocuments[0] ?? null, autres: [] };
  return {
    trouve: null,
    autres: kbisDocuments.map((p) => blankToNull(p.kbis.raisonSociale) ?? p.nomFichier ?? "(dénomination non lue)"),
  };
}

/**
 * THE ONE WHO SIGNS THE MANDATE, AMONG EVERYONE THE KBIS LISTS.
 *
 * On 6455 the Kbis lists several people: one "Gérant - Associé indéfiniment
 * responsable" and the others "Associé indéfiniment responsable". A partner does
 * not represent the company; taking the first one would send the mandate to
 * someone who cannot bind it.
 */
export function companySigningRepresentative(representatives: Array<{ nom: string; qualite: string }>) {
  const officer = representatives.find((r) =>
    /g[eé]rant|pr[eé]sident|directeur\s+g[eé]n[eé]ral|administrateur/i.test(r.qualite ?? "")
  );
  return officer ?? null;
}

/**
 * IS THIS NAME THAT OF A COMPANY WHOSE KBIS IS IN THE FILE?
 *
 * USED WHEN THE DEED RETURNED NOTHING and GP1 is all we have. A name is NOT
 * deemed a company because it looks like a company name, but because a READ
 * Kbis of the file carries that name. A file can mix an SCI and an
 * individual; without this check, the single-Kbis fallback would stick the
 * first one's extract on the second.
 */
export function corporatePrincipalIfKbisNamesIt(registry: DocumentReadingRegistry, name: string) {
  const namesIt = readingsOfKind(registry, "kbis").some((p) => {
    const k = kbisFromFields(p.champs);
    return Boolean(k) && sameCompanyName(k?.raisonSociale ?? null, name);
  });
  return namesIt ? corporatePrincipalFromKbisAndDeed(registry, { raisonSociale: name }) : null;
}

/**
 * THE CORPORATE OWNER'S IDENTITY, CROSS-CHECKED BETWEEN THE KBIS AND THE DEED.
 *
 * @param registry the file's read documents (the Kbis is looked up there)
 * @param holder   what the deed says about this company, when it returned it
 */
export function corporatePrincipalFromKbisAndDeed(
  registry: DocumentReadingRegistry,
  holder: CorporateDeedHolder,
  /** How many companies the deed names (see `kbisForCompany`): one by default. */
  options?: { societesDansLActe?: number }
) {
  const deedName = blankToNull(holder.raisonSociale);
  const deedNumber = blankToNull(holder.siret);
  const { trouve: found, autres: otherCompaniesKbis } = kbisForCompany(
    registry,
    deedName,
    deedNumber,
    options?.societesDansLActe ?? 1
  );
  const k = found?.kbis ?? null;

  // Without a company name AND without a Kbis there is no company to describe:
  // no empty block that would suggest a failed reading.
  if (!deedName && !k) return null;

  const name = blankToNull(k?.raisonSociale) ?? deedName ?? "";

  /**
   * One line, and where it comes from. The rule never changes: the Kbis
   * describes today's company, the deed completes it, and when they diverge
   * the Kbis wins AND we say so.
   */
  const line = (
    key: CorporatePrincipalLine["cle"],
    label: string,
    fromKbis: string | null,
    fromDeed: string | null,
    options: { aRelire?: boolean; comparaison?: (a: string, b: string) => boolean } = {}
  ) => {
    const sameValue = options.comparaison ?? ((a: string, b: string) => a.trim() === b.trim());
    const value = fromKbis ?? fromDeed;
    const source: CorporatePrincipalSource | null =
      fromKbis && fromDeed && sameValue(fromKbis, fromDeed)
        ? "le Kbis et l'acte"
        : fromKbis
          ? "le Kbis"
          : fromDeed
            ? "l'acte"
            : null;
    const discrepancy =
      fromKbis && fromDeed && !sameValue(fromKbis, fromDeed)
        ? `L'acte porte « ${fromDeed} ». C'est le Kbis qui décrit la société aujourd'hui : ` + `c'est lui qui part au mandat.`
        : null;
    return {
      cle: key,
      libelle: label,
      valeur: value,
      origine: source,
      ecart: discrepancy,
      aRelire: value === null && (options.aRelire ?? false),
    };
  };

  /**
   * THE REGISTRY COURT AND THE SIRET WERE NOT ASKED OF THE READER before
   * 04/09/2026: on a Kbis read earlier the field is ABSENT, not empty. The two
   * are not fixed the same way, and `aRelire` carries the difference: a
   * re-read returns them, asking the landlord does not.
   */
  const kbisPredatesFields = Boolean(k) && k?.greffe === undefined && k?.siret === undefined;

  const retainedNumber = blankToNull(k?.siret) ?? blankToNull(k?.siren) ?? deedNumber;
  const kbisNumber = blankToNull(k?.siret) ?? blankToNull(k?.siren);
  /**
   * THE DEED'S REGISTRATION SENTENCE GIVES ITS REGISTRY COURT ONLY TO THE
   * COMPANY IT NAMES (eleventh round): one company in the deed, it is hers (as
   * before); several, only the one whose name appears in the sentence gets it
   * (`deedQuoteNamesCompany`), never the other.
   */
  const companiesInDeed = options?.societesDansLActe ?? 1;
  const quoteNamesThisCompany =
    companiesInDeed <= 1 ||
    deedQuoteNamesCompany(holder.citationAcquereur, deedName) ||
    deedQuoteNamesCompany(holder.citationAcquereur, k?.raisonSociale);
  const deedRegistryCourt = quoteNamesThisCompany ? registryCourtFromDeedQuote(holder.citationAcquereur) : null;

  const lines: CorporatePrincipalLine[] = [
    line("denomination", "Dénomination", blankToNull(k?.raisonSociale), deedName, {
      comparaison: (a, b) => sameCompanyName(a, b),
    }),
    line("forme", "Forme juridique", blankToNull(k?.formeJuridique), null, { aRelire: !k }),
    {
      ...line("immatriculation", "Immatriculation", companyRegistrationLabel(kbisNumber), companyRegistrationLabel(deedNumber), {
        comparaison: (a, b) => digitsOnly(a).slice(0, 9) === digitsOnly(b).slice(0, 9),
      }),
      /**
       * A NUMBER THAT FAILS ITS CHECKSUM IS A MISREAD, never a dubious company
       * (lesson of the optical bands: the document is fine, the copied character
       * is not). The engine already nulls it at the source; here we refuse to show
       * anything that slipped through, and the suggested action is to RE-READ,
       * not to ask.
       */
      valeur: isSirenSiretChecksumValid(retainedNumber) ? companyRegistrationLabel(retainedNumber) : null,
      aRelire: !isSirenSiretChecksumValid(retainedNumber),
    },
    /**
     * THE REGISTRY COURT CAN ALSO BE READ IN THE DEED, for free. When the Kbis
     * was read before this field was requested, the deed's registration sentence
     * gives it, already paid. "Re-read the Kbis" only makes sense when nothing
     * else carries it.
     */
    line("greffe", "Greffe d'immatriculation", blankToNull(k?.greffe), deedRegistryCourt, {
      aRelire: kbisPredatesFields,
      comparaison: (a, b) => significantNameWords(a).join(" ") === significantNameWords(b).join(" "),
    }),
    line("capital", "Capital social", blankToNull(k?.capital), blankToNull(holder.capital), {
      comparaison: (a, b) => digitsOnly(a) === digitsOnly(b),
    }),
    /**
     * THE REGISTERED OFFICE IS WRITTEN TWO WAYS WITHOUT CHANGING: the 6455 Kbis
     * says "18 Rue des Lilas 38500 Voiron", the deed "VOIRON (38500), 18 rue des
     * Lilas". Comparing strings would flag a false discrepancy, so we compare
     * the WORDS, regardless of order.
     */
    line("siege", "Siège social", blankToNull(k?.siege), blankToNull(holder.adresseSiege), {
      comparaison: (a, b) => significantNameWords(a).sort().join(" ") === significantNameWords(b).sort().join(" "),
    }),
  ];

  const representatives = Array.isArray(k?.representants) ? k.representants : [];
  const manager = companySigningRepresentative(representatives);
  lines.push({
    cle: "representant",
    libelle: "Représentant légal",
    valeur: manager ? `${manager.nom} (${manager.qualite})` : null,
    origine: manager ? "le Kbis" : null,
    ecart:
      !manager && representatives.length
        ? `Le Kbis énumère ${representatives.length} personne${representatives.length > 1 ? "s" : ""}, ` +
          `mais aucune n'y porte la qualité de gérant ou de président : ouvrez-le avant de faire signer.`
        : null,
    aRelire: !k,
  });

  const missing = lines.filter((l) => l.valeur === null).map((l) => l.libelle.toLowerCase());
  const needsReread = lines.some((l) => l.aRelire);

  /**
   * Without a Kbis, what is REALLY missing (eleventh round): a registry court
   * read in the deed sentence, or the capital the deed carries, is not
   * "unknown". The step no longer says it is on a record that carries it.
   */
  const missingWithoutKbis = [
    lines.find((l) => l.cle === "greffe")?.valeur === null ? "le greffe" : null,
    lines.find((l) => l.cle === "capital")?.valeur === null ? "le capital à jour" : null,
    !manager ? "le nom du gérant qui signera" : null,
  ].filter((m) => m !== null);
  const describeMissingWithoutKbis = (suffix: string) =>
    missingWithoutKbis.length > 1
      ? `${missingWithoutKbis.map((m) => `ni ${m}`).join(", ")} ne sont connus${suffix}.`
      : missingWithoutKbis.length === 1
        ? `${missingWithoutKbis[0]} n'est pas connu${suffix}.`
        : "";

  return {
    nom: name,
    lignes: lines,
    representants: representatives,
    gerant: manager,
    kbis: found ? { documentId: found.documentId, nomFichier: found.nomFichier } : null,
    reserve: !k
      ? otherCompaniesKbis.length
        ? `Le Kbis lu du dossier décrit une autre société (${otherCompaniesKbis.join(", ")}) : aucun Kbis n'apparie ` +
          `${name || "cette société"}, ni par son numéro ni par son nom. Sans un Kbis à son nom, ${describeMissingWithoutKbis(" pour elle")}`
        : `L'extrait Kbis n'a pas été lu : sans lui, ${describeMissingWithoutKbis("")}`
      : missing.length
        ? `Le Kbis ne nous a pas rendu : ${missing.join(", ")}. ` +
          (needsReread
            ? "Ces éléments n'étaient pas demandés lors de la lecture : une relecture du Kbis les donnera."
            : "Ouvrez la pièce pour les vérifier.")
        : null,
  };
}

/**
 * THE STABLE KEY OF A COMPANY RECORD AT MYNOTARY (tenth round, 16/09/2026):
 * "siren|name", the SIREN (nine digits, as the Kbis or the deed gives it,
 * without a misread check digit) and the name without accents or legal form
 * (the significant words of `significantNameWords`, which drops "SCI", "SARL"...).
 *
 * NEVER BY RANK AMONG THE COMPANIES. The send memory kept only ONE legal
 * entity record id and one manager id, overwritten for each company of the
 * deed: on resend, the first company was PUT onto the LAST one's record
 * (their PUT merges, the record changed name at the notary), the first one's
 * real record became orphaned, and an extra record was created for the
 * second: one duplicate per send. Same defect as for principals
 * (`principalRecordKey`) and annexes (`lotKeyInDeed`).
 */
export function corporatePrincipalKey(company: Pick<CorporatePrincipal, "nom" | "lignes">) {
  const registration = company.lignes.find((l) => l.cle === "immatriculation")?.valeur ?? null;
  const siren = digitsOnly(registration).slice(0, 9);
  return `${siren.length === 9 ? siren : ""}|${significantNameWords(company.nom ?? "").join(" ")}`;
}

/**
 * Do two keys designate the same company? The SIREN decides when both carry
 * it; otherwise the name (a send without a Kbis lacks the number, the next one
 * has it: the name joins them).
 */
export function sameCorporatePrincipalKey(a: string, b: string) {
  const [sirenA = "", nameA = ""] = a.split("|");
  const [sirenB = "", nameB = ""] = b.split("|");
  if (sirenA && sirenB) return sirenA === sirenB;
  return !!nameA && nameA === nameB;
}

/**
 * A HOLDER'S COMPANY, FROM AN ALREADY READ KBIS (MyNotary send side).
 *
 * The send service has no document registry: it receives the read Kbis MERGED
 * into the send body (`extraction.kbis`). A minimal one-document registry
 * routes it through the ONLY reader, `corporatePrincipalFromKbisAndDeed`
 * (rule 13 bis): the legal entity record and the GP screen describe the same
 * company by the same rule, discrepancies and caveat included. Without a
 * Kbis, the registry is empty and the caveat says so.
 */
export function corporatePrincipalOfDeedHolder(
  readKbis: ExtractedKbis | null,
  holder: CorporateDeedHolder,
  /** How many companies the deed names: the single Kbis is assigned without number or name only to a lone company. */
  options?: { societesDansLActe?: number }
) {
  const registry: DocumentReadingRegistry = readKbis
    ? {
        "kbis-envoi": {
          documentId: "kbis-envoi",
          libelleGed: "Kbis",
          nomFichier: "",
          nature: "kbis",
          champs: { kbis: readKbis },
          luLe: "",
        },
      }
    : {};
  return corporatePrincipalFromKbisAndDeed(registry, holder, options);
}
