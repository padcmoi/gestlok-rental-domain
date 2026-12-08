import { authoritativeTitleDeed } from "../title-deed/authoritative-deed-selection";
import {
  isSamePerson,
  isSamePersonWithinOneLetter,
  nameWordsWithinOneLetter,
  significantNameWords,
} from "../owner-file/owner-identity-cross-check";
import {
  nameWords,
  eitherNameContainsOther,
  nameContainsWordForWord,
  usageNameFromNameLabel,
  birthNameFromNameLabel,
} from "../identity/person-name-matching";
import { notMarriedPerDeed } from "../mynotary/mynotary-mandate-records";
import { matchIdentityDocumentToPerson } from "../identity/birth-name-and-date-matching";
import { readingsOfKind, type DocumentReadingRegistry } from "../documents/document-reading-registry";
import {
  corporatePrincipalFromKbisAndDeed,
  corporatePrincipalIfKbisNamesIt,
  type CorporatePrincipal,
} from "./corporate-principal";

/**
 * ⚠ The fields of a read document are read through a TYPE GUARD, never through
 * a cast: this codebase forbids `as`. Same reading, same result.
 */
type IdCardFields = {
  nom?: string | null;
  prenoms?: string | null;
  nomNaissance?: string | null;
  nomUsage?: string | null;
  dateNaissance?: string | null;
  sexe?: string | null;
};

const isIdCardFields = (v: unknown) => typeof v === "object" && v !== null;

const isDeedFields = (v: unknown) => typeof v === "object" && v !== null;

const isHolderList: (v: unknown) => v is DeedHolder[] = (v) => Array.isArray(v);

/** The "cni" fields of a read document, as the engine returns them. */
const idCardFields = (fields: Record<string, unknown>) => {
  const idCard = fields.cni;
  const readCard: IdCardFields | undefined = isIdCardFields(idCard) ? idCard : undefined;
  return readCard;
};

/** The "acte" fields of a read document, as the engine returns them. */
const deedFields = (fields: Record<string, unknown>) => {
  const deed = fields.acte;
  const readDeed: { detenteurs?: unknown } | undefined = isDeedFields(deed) ? deed : undefined;
  return readDeed;
};

/**
 * ⚠⚠ A SPOUSE WHO IS ALREADY A PRINCIPAL IS NOT TWO PEOPLE.
 *
 * ⚠ THE AGENCY'S FINDING ON FILE 6312, 05/09/2026: "here you are wrong, and yet we
 * have seen this case several times; I thought it was handled here too." The
 * screen showed, one under the other:
 *
 *     Other owners of the property, co-principals  →  M Sophea Faure
 *     Name of the principal's spouse               →  Keo Sophea
 *
 * It is the SAME woman: Mrs KEO Sophea, married name FAURE. Her birth name on
 * one side, her usage name on the other, and two fields counting her twice.
 * This is rule 32, "the usage name is not another person", which was only
 * applied at SUBMISSION (`spouseIsAlreadyPrincipal`) and not on screen.
 *
 * ⚠⚠ AND THE GP1 TITLE IS WRONG HERE: the record says "M" for a woman. So the
 * gender is NEVER inferred from that column. "Épouse" or "époux" is read from
 * the ID DOCUMENT, which gives the sex, or not written at all: a neutral
 * mention is better than an invented word based on data known to be wrong.
 *
 * Wording requested by the agency: "Keo Sophea, épouse FAURE".
 */
export function spouseUnderBothNames(
  spouseName: string | null | undefined,
  otherPrincipals: Array<{ prenom?: string | null; nom?: string | null }>,
  registry: DocumentReadingRegistry
) {
  const spouse = (spouseName ?? "").trim();
  if (!spouse) return null;

  /**
   * ⚠⚠ "KEO SOPHEA" AND "SOPHEA FAURE" SHARE ONLY ONE WORD: THE FIRST NAME.
   *
   * No name comparison can join them: two people can have the same first name.
   * The CARD is the bridge: it carries the usage name FAURE, the birth name KEO
   * and the first name SOPHEA, all three. When one ID document covers both
   * spellings, it is the same person, and that is no longer a guess.
   *
   * ⚠ Without a card, we fall back to the strict comparison: it is enough for
   * file 6836 ("CHEN HAO" against "HAO CHEN"), where both words are on both
   * sides. Better to say nothing than to match two strangers on a first name.
   */
  const same = principalDesignatedBySpouse(spouse, otherPrincipals, registry);
  if (!same) return spouse;

  const usageName = (same.nom ?? "").trim();
  if (!usageName) return spouse;

  // ⚠ Already written that way? Do not repeat what is there.
  if (significantNameWords(spouse).includes(significantNameWords(usageName)[0] ?? "")) return spouse;

  /**
   * ⚠ THE GENDER COMES FROM THE CARD, NEVER FROM GP1. The `sexe` field is
   * returned by the ID document reading ("M" or "F"). Without a read card, we
   * write the neutral mention: it says the same thing without assuming
   * anything.
   */
  const sex = sexOnIdDocument(spouse, registry);
  if (sex === "F") return `${spouse}, épouse ${usageName}`;
  if (sex === "M") return `${spouse}, époux ${usageName}`;
  return `${spouse} (c'est la même personne que ${[same.prenom, same.nom].filter(Boolean).join(" ")})`;
}

/**
 * DOES THE SPOUSE DESIGNATE AN ALREADY KNOWN PRINCIPAL, AND WHICH ONE?
 *
 * ⚠ EXPORTED SO THAT THE SCREEN DOES NOT HAVE TO GUESS. The agency's finding of
 * 06/09/2026 on the 6312 summary: "you have principal 1 and principal 2, why do
 * you add the principal?" The common block repeated "Sophea Faure" as
 * co-principal and "Keo Sophea" as spouse, although both people now had their
 * own block.
 *
 * ⚠⚠ AND IT IS NOT INFERRED FROM THE DISPLAYED TEXT. Looking for the word
 * "épouse" in the value to detect a duplicate would be reading our own output:
 * the slightest rewording would break the rule. The computation answers.
 *
 * ⚠ Returns `null` when the spouse is NOT a principal: this is file 6273, where
 * Amar HAMIDI is the spouse without being an owner. His line must then stay on
 * screen, otherwise the mandate would leave without him.
 */
export function principalDesignatedBySpouse<T extends { prenom?: string | null; nom?: string | null }>(
  spouseName: string | null | undefined,
  otherPrincipals: T[],
  registry: DocumentReadingRegistry
) {
  const spouse = (spouseName ?? "").trim();
  if (!spouse) return null;
  return (
    otherPrincipals.find((m) => {
      const name = [m.prenom, m.nom].filter(Boolean).join(" ").trim();
      if (!name) return false;
      return (
        isSamePerson(spouse, name) ||
        oneCardCoversBoth(spouse, name, registry) ||
        missingWordIsAnotherPrincipal(spouse, name, registry)
      );
    }) ?? null
  );
}

/**
 * DOES ONE CARD CARRY BOTH SPELLINGS?
 *
 * ⚠ This is the bridge between the birth name and the usage name. Mrs KEO's
 * card carries FAURE, KEO and SOPHEA: it therefore covers "Keo Sophea" as well
 * as "Sophea Faure". Two GP1 records that look nothing alike then describe the
 * same person, and the document proves it.
 *
 * ⚠ ALL THE WORDS OF BOTH SIDES ARE REQUIRED. A single shared word would be a
 * shared first name, which proves nothing.
 */
function oneCardCoversBoth(a: string, b: string, registry: DocumentReadingRegistry) {
  const wordsA = significantNameWords(a);
  const wordsB = significantNameWords(b);
  if (!wordsA.length || !wordsB.length) return false;
  for (const doc of readingsOfKind(registry, "cni")) {
    const idCard = idCardFields(doc.champs);
    if (!idCard) continue;
    // ⚠⚠ THE USAGE NAME IS PART OF IT, and it was the missing piece. Mrs KEO's
    // card says "NOM D'USAGE : ép. FAURE", the reading stores it in `nomUsage`,
    // and this match did not look at it. Without it, a married woman does not
    // match her own card.
    const onCard = new Set(
      significantNameWords(
        [idCard.nom, idCard.nomNaissance, idCard.nomUsage, idCard.prenoms]
          .filter((v) => typeof v === "string")
          .filter((v) => v.trim().length > 0)
          .join(" ")
      )
    );
    if (!onCard.size) continue;
    if (wordsA.every((m) => onCard.has(m)) && wordsB.every((m) => onCard.has(m))) {
      return true;
    }
  }
  return false;
}

/**
 * ⚠⚠ IS THE MISSING WORD THE NAME OF ANOTHER PRINCIPAL? (RULE 32)
 *
 * "The USAGE NAME is not another person. If the missing word is the name of
 * ANOTHER principal of the file, it is a married couple, not a stranger."
 *
 * ⚠ MEASURED ON FILE 6312 ON 05/09/2026, AND IT WAS WHAT REMAINED TO COVER. GP1
 * has "Sophea FAURE" as co-principal and "Keo Sophea" as spouse. Her CARD only
 * carries KEO and SOPHEA: the usage name FAURE appears nowhere on it, only in
 * the FILE NAME, which is never information. The bridge through the document
 * could not be made.
 *
 * But FAURE is the name of the main principal, read on the deed and on his own
 * card. The only word separating the two spellings is therefore her spouse's
 * surname: it is a usage name, not a second person.
 *
 * ⚠ THE SAFEGUARD: a SHARED word (the first name) is required, and each missing
 * word must be the name of a person actually read in the file. Otherwise two
 * strangers sharing a first name would be merged into one.
 */
function missingWordIsAnotherPrincipal(spouse: string, other: string, registry: DocumentReadingRegistry) {
  const spouseWords = new Set(significantNameWords(spouse));
  const otherWords = significantNameWords(other);
  if (!spouseWords.size || otherWords.length < 2) return false;

  const shared = otherWords.filter((m) => spouseWords.has(m));
  if (!shared.length) return false;
  const missing = otherWords.filter((m) => !spouseWords.has(m));
  if (!missing.length) return false;

  const readNames = namesOfReadPeople(registry);
  return missing.every((m) => readNames.has(m));
}

/**
 * The family NAMES of the people that the file's documents name.
 *
 * ⚠ ONLY SURNAMES, NOT FIRST NAMES: a usage name comes from a surname. Taking
 * first names would match two unrelated "Sophea".
 */
function namesOfReadPeople(registry: DocumentReadingRegistry) {
  const out = new Set<string>();
  const add = (v: unknown) => {
    if (typeof v !== "string") return;
    for (const word of significantNameWords(v)) out.add(word);
  };
  for (const doc of readingsOfKind(registry, "cni")) {
    const idCard = idCardFields(doc.champs);
    add(idCard?.nom);
    add(idCard?.nomNaissance);
    // ⚠ The usage name IS a name of a person of the file: "FAURE" on Madame's card
    // is the surname under which GP1 knows her.
    add(idCard?.nomUsage);
  }
  for (const doc of readingsOfKind(registry, "acte")) {
    const deed = deedFields(doc.champs);
    const list = deed?.detenteurs;
    const holders = isHolderList(list) ? list : [];
    for (const d of holders) add(d?.nom);
  }
  return out;
}

/** The sex carried by this person's ID document, when it has been read. */
function sexOnIdDocument(name: string, registry: DocumentReadingRegistry) {
  for (const doc of readingsOfKind(registry, "cni")) {
    const idCard = idCardFields(doc.champs);
    if (!idCard) continue;
    // ⚠ The usage name counts here too: GP1 often knows the person under that
    // name, so it is the one we try to recognise.
    const written = [idCard.nom, idCard.nomNaissance, idCard.nomUsage, idCard.prenoms]
      .filter((v) => typeof v === "string")
      .filter((v) => v.trim().length > 0)
      .join(" ");
    if (!written) continue;
    // ⚠ Is the sought name covered by the card? All its words must be on it: "Keo
    // Sophea" is covered by an "FAURE / KEO / Sophea" card, while a strict
    // comparison would separate them.
    const onCard = new Set(significantNameWords(written));
    const words = significantNameWords(name);
    const covered = words.length > 0 && words.every((m) => onCard.has(m));
    if (!covered && !isSamePerson(name, written) && !isSamePersonWithinOneLetter(name, written)) {
      continue;
    }
    const sex = typeof idCard.sexe === "string" ? idCard.sexe.trim().toUpperCase() : "";
    if (sex === "M" || sex === "F") return sex;
  }
  return null;
}

/**
 * THE LIST OF PRINCIPALS: WHO SIGNS THE MANDATE, AND HOW WE KNOW.
 *
 * ⚠⚠ THE AGENCY'S RULE, 01/09/2026: "THE DEED ALWAYS PREVAILS."
 *
 * "There is Mr FAURE Jean-Baptiste who owns it with his wife, Mrs SOPHEA KEO.
 * It is written in the deed and the deed always prevails, it is a clear rule.
 * If you have information that contradicts GP1 (here GP1 has Sophea Fauré) you
 * must report it."
 *
 * The title deed says who owns the property. GP1 is human data entry: useful,
 * but it makes mistakes, and it is not authoritative.
 *
 * ⚠ WE NEVER CHOOSE SILENTLY. When both diverge, we keep the deed AND say what
 * GP1 has. A discrepancy kept quiet turns, two screens later, into a mandate in
 * someone else's name.
 *
 * ⚠ A USAGE NAME IS NOT ANOTHER PERSON. On file 6312, GP1 had the SAME woman
 * twice without saying so: "Sophea Faure" as co-owner (married usage name) and
 * "Keo Sophea" as spouse (birth name). The screen therefore showed three lines
 * for two people. Matching on shared words joins them.
 */

export type MandatePrincipalSource = "acte" | "gp1" | "acte-et-gp1";

export type MandatePrincipal = {
  /** The full name kept, for display and matching. */
  nom: string;
  /**
   * ⚠⚠ THREE SEPARATE FIELDS, NEVER A SINGLE STRING.
   *
   * The agency's order, 01/09/2026: "on the ID card you see that KEO's first name
   * is Sophea, and her married name is FAURE. This too causes problems, so in
   * the principal block put a last name field, a first name field and a birth
   * name field, that will avoid problems, especially in what you send to
   * MyNotary."
   *
   * An identity written as one block, "FAURÉ JEAN-BAPTISTE" followed by a date
   * of birth, can no longer be split afterwards without mistakes. And the day
   * "FAURE" is sent as the last name while the birth name is "KEO", the
   * MyNotary record designates someone else.
   *
   * ⚠ THE USAGE NAME IS NOT THE BIRTH NAME, and both are true: Mrs KEO Sophea,
   * married name FAURÉ, is KEO in the civil register and FAURÉ in daily life.
   * GP1 often has one, the ID card the other. We keep both, separately, and the
   * discrepancy stops being one.
   */
  nomUsage: string | null;
  prenom: string | null;
  nomNaissance: string | null;
  /** Where it comes from. The deed always wins. */
  origine: MandatePrincipalSource;
  /** What the deed has, when it has something. */
  nomActe: string | null;
  /** What GP1 has for this same person, when it has something else. */
  nomGp1: string | null;
  /** Their occupation, as given by the deed. */
  profession: string | null;
  /** Their address: the deed first, GP1 as a fallback (see `domicileOrigine`). */
  domicile: string | null;
  /**
   * ⚠ WHERE THE ADDRESS COMES FROM (rule 16): "acte" when the deed gives it,
   * "gp1" when only the GP1 record has it, null when nobody gives it. The agency's
   * finding of 11/09/2026 (6963): "on the ID card you say you do not have the
   * address, but in the field from GP1 you have the address".
   */
  domicileOrigine: "acte" | "gp1" | null;
  /**
   * ⚠⚠ THEIR DATE OF BIRTH, as given by the deed. ISO format, null when the
   * deed does not have it (frequent, measured on 07/09/2026).
   *
   * It is the second half of what identifies a person, with the birth name:
   * "with the same birth name and the same date of birth there are practically
   * only 2 possible twins" (the agency, 07/09/2026).
   */
  dateNaissance: string | null;
  /** The ID document used to establish their civil status, if any. */
  documentIdentite: string | null;
  /**
   * ⚠ WHAT TO TELL THE PROPERTY MANAGER when the deed and GP1 disagree. Empty
   * when everything matches.
   */
  ecart: string | null;
  /**
   * ⚠⚠ WHEN THE PRINCIPAL IS A COMPANY, THE KBIS IDENTIFIES IT.
   *
   * The agency's order, 04/09/2026, on the SCI principal of file 6455: "so here you
   * adapt, you put the siret, the manager, the court, the head office address,
   * etc, in short the K BIS elements", then "of course the ID card must be in
   * the manager's name".
   *
   * Null for a natural person, and that null drives the display: the screen
   * shows the civil status or the registration, never both.
   */
  societe: CorporatePrincipal | null;
  /**
   * ⚠⚠ THE NAME UNDER WHICH THEIR ID DOCUMENT IS LOOKED UP.
   *
   * For a person, it is their name. For a company, it is its MANAGER's: an SCI
   * has no ID card, its legal representative signs the mandate and their
   * document is the one we must hold. On file 6455, the card filed is the
   * manager's, and the table declared it "in another person's name" because it
   * was not looked up under the right name.
   */
  nomPourLaCarte: string;
  /**
   * ⚠⚠ "MADAME" OR "MONSIEUR", AND ONLY WHEN TWO SOURCES SAY SO.
   *
   * The agency's order, 14/09/2026, file 6587: "an ID card is missing and you
   * request it in your email, and you are right, but you must specify that it
   * is Madame's ID card." A missing card cannot give the sex: it must come from
   * elsewhere, and no single source is reliable. GP1 had "M" for Mrs KEO
   * (6312). The deed writes "Marié sous le régime…" for Marie-Claire MOULIN
   * (6029), in the masculine. So: the ID document when it is read (it carries
   * the sex), otherwise the deed AND GP1 when they agree, otherwise nothing: we
   * name the person, which is enough to say whose card it is. Null is never an
   * error, it is an honest silence.
   */
  civilite: "Madame" | "Monsieur" | null;
  /** Where the title comes from (rule 16), null when it is not established. */
  civiliteOrigine: "pièce d'identité" | "acte et GP1" | null;
  /**
   * ⚠⚠ WHAT THE DEED SAYS OF THEIR STATUS ("Mariée", "Veuve de Monsieur Jean
   * MARTIN, non remariée", "Célibataire"), as is, or null (a company, a
   * principal only GP1 names, a silent deed). Eighth round of 15/09/2026:
   * without this field, the screen computed the couple from names alone and
   * married a widow to her son. The deed prevails: `coupleAmongPrincipals`
   * rejects any pair where one of the two is said to be anything other than
   * married.
   */
  statutMatrimonialActe: string | null;
};

/**
 * The gender carried by the agreement of a marital status written by the
 * notary: "Mariée", "divorcée", "veuve", "pacsée", "séparée" denote a woman;
 * their masculine forms denote a man, except that the notary often writes
 * "Marié(s)" for both spouses, hence the need for a second angle. "Célibataire"
 * says nothing.
 */
function genderOfMaritalStatus(status: string | null | undefined) {
  const s = (status ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  if (/\b(mariee|divorcee|veuve|pacsee|separee|remariee)\b/.test(s)) return "F";
  if (/\b(marie|divorce|veuf|pacse|separe|remarie)\b/.test(s)) return "M";
  return null;
}

/** The gender carried by a GP1 title ("M", "M.", "Mr", "Mme", "Mlle"…). */
function genderOfGp1Title(title: string | null | undefined) {
  const c = (title ?? "").trim().replace(/\./g, "").toLowerCase();
  if (["mme", "madame", "mlle", "mademoiselle"].includes(c)) return "F";
  if (["m", "mr", "monsieur"].includes(c)) return "M";
  return null;
}

/**
 * A principal's title, with its source. See `MandatePrincipal.civilite` for the
 * rule: the card first, otherwise the deed and GP1 agreeing, otherwise nothing.
 */
export function principalTitle(
  cardSex: string | null | undefined,
  deedMaritalStatus: string | null | undefined,
  gp1Title: string | null | undefined
) {
  const asWords = (g: "F" | "M") => (g === "F" ? "Madame" : "Monsieur");
  const card = (cardSex ?? "").trim().toUpperCase();
  if (card === "F" || card === "M") {
    return { civilite: asWords(card), civiliteOrigine: "pièce d'identité" } satisfies Pick<
      MandatePrincipal,
      "civilite" | "civiliteOrigine"
    >;
  }
  const deed = genderOfMaritalStatus(deedMaritalStatus);
  const gp1 = genderOfGp1Title(gp1Title);
  if (deed && gp1 && deed === gp1)
    return { civilite: asWords(deed), civiliteOrigine: "acte et GP1" } satisfies Pick<
      MandatePrincipal,
      "civilite" | "civiliteOrigine"
    >;
  return { civilite: null, civiliteOrigine: null } satisfies Pick<MandatePrincipal, "civilite" | "civiliteOrigine">;
}

type DeedHolder = {
  prenom?: string | null;
  nom?: string | null;
  /**
   * ⚠⚠ THE MARRIED NAME, GIVEN BY THE DEED AND CARRIED BY THE CARD.
   *
   * Measured on file 6141 on 03/09/2026, card open: it shows "NOM : HU" and,
   * under its own label, "NOM D'USAGE / Alternate name : ép. GAO". The reading
   * never picked up that line, but the deed had it: "Madame Ying Xi Elise HU
   * [...] nomUsage GAO". This field existed in the deed type and was missing
   * HERE, so the information was dropped in between: the screen showed "usage
   * name HU, birth name HU", and GP1, which knows Madame as "ELISE GAO",
   * produced a THIRD principal.
   */
  nomUsage?: string | null;
  /**
   * ⚠⚠ THE DATE OF BIRTH THE DEED CARRIES, ISO format.
   *
   * ⚠ SAME DEFECT AS THE USAGE NAME JUST ABOVE, TWO WEEKS LATER: the deed
   * reading already returned it (`acte.detenteurs[].dateNaissance`, checked on
   * files 6141, 6312 and 6094 on 07/09/2026), the type did not carry it, and it
   * died in between. A field missing from a type is information paid for and
   * then silently dropped.
   *
   * The agency's order of 07/09/2026: "we will say the name and the date of birth;
   * if both are identical there is a high probability it is the same person."
   * Without this field, that rule could never fire.
   */
  dateNaissance?: string | null;
  raisonSociale?: string | null;
  profession?: string | null;
  domicile?: string | null;
  /**
   * ⚠ THE MARITAL STATUS AS THE DEED WRITES IT ("Mariée", "Marié sous le
   * régime…", "Célibataire"). Always read, never carried here. It serves ONE
   * purpose: its gender agreement is one of the two angles that allow writing
   * "Madame" (see `principalTitle`).
   */
  statutMatrimonial?: string | null;
  /**
   * ⚠ WHAT THE DEED SAYS OF THE COMPANY, which died here: the type only carried
   * the company name, so the registration number, head office and capital, READ
   * AND PAID FOR on the deed of file 6455, never reached the screen. This is
   * the "computed, never stored" defect, the most frequent of all.
   */
  type?: string | null;
  siret?: string | null;
  adresseSiege?: string | null;
  capital?: string | null;
};

function readableName(d: DeedHolder) {
  return (
    d.raisonSociale?.trim() ||
    [d.prenom, d.nom]
      .map((x) => (x ?? "").trim())
      .filter(Boolean)
      .join(" ")
  ).trim();
}

const empty = (s: string | null | undefined) => {
  const v = (s ?? "").trim();
  return v === "" ? null : v;
};

/**
 * THE CIVIL STATUS READ ON THE FILE'S ID DOCUMENTS.
 *
 * ⚠ The card states the civil status better than the deed and better than GP1:
 * it carries the birth name AND the usage name, separately, where the other two
 * give only one without saying which.
 */
type ReadCivilStatus = {
  nom: string | null;
  prenoms: string | null;
  nomNaissance: string | null;
  /**
   * ⚠⚠ THE "NOM D'USAGE" LINE OF THE CARD, AND IT IS THE MOST RELIABLE SOURCE.
   *
   * It was READ by the engine and DROPPED here: the type did not carry it,
   * while the comment above claimed the opposite. Result on screen, on file
   * 6312, on 04/09/2026: "usage name KEO, birth name KEO" for a woman GP1 knows
   * as "Sophea Faure" and whose file is named
   * `piece_identite_SopheaFAURE_<id>.jpg`.
   *
   * The agency: "extract the usage name from the ID card, you always take the birth
   * name". A French card carries TWO distinct lines, "Nom" and "Nom d'usage":
   * mixing them up erases the marriage.
   */
  nomUsage: string | null;
  /**
   * ⚠⚠ THE DATE OF BIRTH AND THE SEX, AND THEY WERE MISSING HERE.
   *
   * Found on 08/09/2026 from the agency's question "why did you not fill in last
   * name and first name?". Matching by birth name and date was live for the
   * table FIELDS, but this type carried neither date nor sex: the displayed
   * blocks could not use it, even by calling it. A field missing from a type is
   * information paid for and then silently dropped, for the third time this
   * week.
   */
  dateNaissance: string | null;
  sexe: string | null;
  documentId: string;
};

function readIdentities(registry: DocumentReadingRegistry) {
  const outputs: ReadCivilStatus[] = [];
  for (const p of readingsOfKind(registry, "cni")) {
    const idCard = idCardFields(p.champs);
    if (!idCard) continue;
    const name = empty(idCard.nom);
    const firstNames = empty(idCard.prenoms);
    if (!name && !firstNames) continue;
    const usedName = empty(idCard.nomUsage);
    outputs.push({
      nom: name,
      prenoms: firstNames,
      nomNaissance: empty(idCard.nomNaissance),
      // ⚠ A usage name identical to the name says nothing: there is no distinct
      // usage name, and copying it would suggest a marriage that does not exist.
      nomUsage: usedName && usedName !== name ? usedName : null,
      dateNaissance: empty(idCard.dateNaissance),
      sexe: empty(idCard.sexe),
      documentId: p.documentId,
    });
  }
  return outputs;
}

/**
 * The ID document that matches this person, if any.
 *
 * ⚠ We match on ALL the names it carries: a married woman appears under her
 * birth name on her card and under her usage name in the deed or in GP1.
 * Searching on only one of them would make her impossible to find.
 */
function identityFor(
  soughtName: string,
  readings: ReadCivilStatus[],
  /**
   * ⚠⚠ WHAT THE DEED KNOWS OF THE PERSON, for the 07/09 matching.
   *
   * ⚠ THE AGENCY'S QUESTION, 08/09/2026, AFTER ITS TEST: "why did you not fill in
   * last name and first name?" Because I had fixed ONLY ONE of the two paths.
   *
   *   the table FIELD     → `casesIdentite`, fixed on 07/09: it attaches Mr
   *                         FERRAGUT's card and shows it in yellow.
   *   the displayed BLOCK → HERE, never touched: it still compared "Xavier
   *                         FERRAGUT-CARBONELL" with "JAVIER PERE FERRAGUT" as
   *                         one bag of words. Wrong, so first name and usage
   *                         name stayed EMPTY on a file whose field was
   *                         attached.
   *
   * This is rule 13 of CLAUDE.md caught out the very day I was writing it
   * elsewhere: a rule applies on ALL paths, not only the one I just read. And
   * rule 13 bis too: a single matching, called everywhere, rather than two that
   * diverge.
   */
  expected?: {
    nomNaissance?: string | null;
    nomUsage?: string | null;
    prenoms?: string | null;
    dateNaissance?: string | null;
  } | null
) {
  /**
   * ⚠⚠ MATCHING BY BIRTH NAME AND DATE COMES FIRST, when the deed gives what it
   * needs. It is the same call as the fields, on the same data: the two can no
   * longer contradict each other.
   */
  if (expected?.nomNaissance) {
    for (const l of readings) {
      const r = matchIdentityDocumentToPerson(expected, {
        nomNaissance: l.nomNaissance ?? l.nom,
        nomUsage: l.nomUsage,
        prenoms: l.prenoms,
        dateNaissance: l.dateNaissance,
        sexe: l.sexe,
      });
      if (r.cest) return l;
    }
  }
  /**
   * ⚠⚠ A FORM IS ONLY VALID IF IT CARRIES THE FIRST NAME **AND** A LAST NAME.
   *
   * Defect found by a test on 05/09/2026, present from the start: when the card
   * had no birth name, the "first name + birth name" form was reduced to the
   * FIRST NAME ALONE, and `isSamePerson` accepts a name entirely contained in
   * the other. "ERIK" therefore matched any card with first name ERIK to any
   * principal, whatever their surname. This is exactly the confusion of people
   * this whole module tries to prevent.
   *
   * ⚠ We keep the four useful spellings (the order changes from one document to
   * another, and a married woman appears under her usage name) but each must
   * have BOTH parts.
   */
  const formsOf = (l: ReadCivilStatus) => {
    const pairs: Array<[string | null, string | null]> = [
      [l.prenoms, l.nom],
      [l.prenoms, l.nomNaissance],
      [l.nom, l.prenoms],
      [l.prenoms, l.nomUsage],
    ];
    return pairs.filter(([a, b]) => (a ?? "").trim() !== "" && (b ?? "").trim() !== "").map(([a, b]) => `${a} ${b}`);
  };

  // ⚠⚠ AND THE NAME MUST MATCH (decision 16 f, 16/09/2026): two shared first
  // names under another surname never attach a card (`idDocumentNameMatches`,
  // the same reader as the submission). The person's known surname is the one
  // the deed gives (`expected`); without it, the document's name must be found
  // whole among the words of the sought name.
  for (const l of readings) {
    if (
      formsOf(l).some((f) => isSamePerson(soughtName, f)) &&
      idDocumentNameMatches(l, soughtName, [expected?.nomNaissance, expected?.nomUsage])
    ) {
      return l;
    }
  }

  /**
   * ⚠⚠ SECOND RESORT: THE SAME PERSON WITHIN ONE LETTER.
   *
   * Measured on file 6455 on 05/09/2026, card open: it prints "NOVAK ERIK", the
   * reading returned "NOVAR ERIK". A K read as an R, and the manager's card was
   * no longer attached to anyone: it fell into "ID document in another person's
   * name", the most serious signal of the table.
   *
   * ⚠ The strict match ALWAYS comes first: we only get here when no card was
   * found, and the discrepancy is stated on screen. The reader
   * (`idCardMatchedWithinOneLetter`) is the same as the submission's (rule 13
   * bis, sixteenth round).
   */
  for (const l of readings) {
    if (idCardMatchedWithinOneLetter(soughtName, l)) return l;
  }
  return null;
}

/** What a read ID document writes of its bearer, to match it against a name. */
export type IdDocumentNameReading = {
  nom?: string | null;
  prenoms?: string | null;
  nomNaissance?: string | null;
  nomUsage?: string | null;
};

/**
 * The spellings under which a document can name someone: first name AND last
 * name, never one without the other (the first name alone matched any card with
 * first name ERIK to any principal, defect of 05/09/2026).
 */
function idDocumentForms(l: IdDocumentNameReading) {
  const pairs: Array<[string | null | undefined, string | null | undefined]> = [
    [l.prenoms, l.nom],
    [l.prenoms, l.nomNaissance],
    [l.nom, l.prenoms],
    [l.prenoms, l.nomUsage],
  ];
  return pairs.filter(([a, b]) => (a ?? "").trim() !== "" && (b ?? "").trim() !== "").map(([a, b]) => `${a} ${b}`);
}

/**
 * ⚠⚠ IS THE CARD THIS PERSON'S WITHIN ONE LETTER? ONE READER FOR THE SCREEN AND
 * THE SUBMISSION (rule 13 bis, sixteenth round of 16/09/2026).
 *
 * The agency's rule of 05/09 (file 6455: "NOVAK ERIK" read "NOVAR ERIK") lived only in
 * the screen: the submission did not attach the card and said NOTHING, the
 * principal's (or manager's) record went to the notary without date or place of
 * birth, nationality or sex from the card, while the screen showed the card
 * attached (replayed by review 16). True only when the STRICT match does not
 * hold (otherwise it is not "within one letter", it is theirs) and one spelling
 * of the document is one letter away from `soughtName`.
 *
 * ⚠⚠ THE STRICT MATCH IS THE ONE OF DECISION 16 f (16/09/2026): the same person
 * (`isSamePerson`) AND a matching surname (`idDocumentNameMatches`). Until
 * 21/09/2026, the strict match here was `isSamePerson` alone: a card "Fabrice,
 * Marc, Gérard ROZF" (three shared first names, the surname one letter off)
 * counted as "the same person" and the second resort refused it outright, while
 * the strict match of 16 f refused it too (the name does not match): the card
 * was attached by nobody, neither on screen nor at submission (measured on the
 * edited 6520, review 17: "the second resort does not kick in"). The "within
 * one letter" test itself (`nameWordsWithinOneLetter`) no longer goes through
 * `isSamePerson`.
 */
export function idCardMatchedWithinOneLetter(soughtName: string, reading: IdDocumentNameReading | null | undefined) {
  if (!reading || !soughtName.trim()) return false;
  const forms = idDocumentForms(reading);
  if (cardIsTheirs(soughtName, reading, forms)) return false;
  return forms.some((f) => nameWordsWithinOneLetter(soughtName, f));
}

/**
 * The STRICT match of a document (decision 16 f): the same person, and a
 * matching surname.
 */
function cardIsTheirs(soughtName: string, reading: IdDocumentNameReading, forms: string[]) {
  return forms.some((f) => isSamePerson(soughtName, f)) && idDocumentNameMatches(reading, soughtName);
}

/**
 * ⚠⚠ DOES THE DOCUMENT'S NAME MATCH THE PERSON'S? ONE READER FOR THE SCREEN AND
 * THE SUBMISSION (decision 16 f, 16/09/2026, rule 13 bis).
 *
 * `isSamePerson` treats two shared words as the same person: a card "Fabrice,
 * Marc, Gérard DUPONT" was attached to "Fabrice Marc Gérard ROZE" by its first
 * names alone, under an ENTIRELY different surname, and its date of birth went
 * onto the principal's record at the notary (measured on the edited 6520,
 * review 17). It is the class of the 05/09 defect ("the first name alone
 * matched any card with first name ERIK") extended to two first names. A
 * document only belongs to a person if one of the SURNAMES it carries (its
 * "nom" line, its birth name, its usage name, each stripped of its "ép." /
 * "née" mention) matches the person's name:
 * - word for word with one of the person's known surnames (the deed's name,
 *   their usage name), in either direction ("FERRAGUT" for FERRAGUT-CARBONELL,
 *   "DE LA FONTAINE" for FONTAINE, "DELA" for DE LA);
 * - or, when no separate surname is known (a single-piece GP1 name "Firstname
 *   LASTNAME"), when the document's name is found whole among the words of the
 *   sought name.
 * Two shared first names are NEVER enough; "within one letter" is another
 * resort (`idCardMatchedWithinOneLetter`), which states its discrepancy.
 */
export function idDocumentNameMatches(
  reading: IdDocumentNameReading | null | undefined,
  soughtName: string,
  surnames?: Array<string | null | undefined>
) {
  if (!reading) return false;
  const families = [reading.nom, reading.nomNaissance, reading.nomUsage]
    .flatMap((f) => [birthNameFromNameLabel(f), usageNameFromNameLabel(f)])
    .filter((f) => typeof f === "string")
    .filter((f) => f.trim() !== "");
  if (!families.length) return false;
  const known = (surnames ?? []).filter((n) => typeof n === "string").filter((n) => n.trim() !== "");
  return families.some((f) => known.some((n) => eitherNameContainsOther(f, n)) || nameContainsWordForWord(soughtName, f));
}

/**
 * ⚠⚠ WHAT TO SAY WHEN THE CARD WAS ONLY FOUND WITHIN ONE LETTER.
 *
 * The match decides nothing: it avoids LOSING the document. The property
 * manager must see both spellings and decide, card open; otherwise we would
 * have replaced an unfair red field with a silent attachment, which is worse.
 * The same text on screen and in the submission step (sixteenth round).
 */
export function idCardReadingDiscrepancy(soughtName: string, reading: IdDocumentNameReading | null | undefined) {
  if (!reading) return null;
  // ⚠ Same forms as the match, and the same requirement: first name AND last
  // name.
  const pairs: Array<[string | null | undefined, string | null | undefined]> = [
    [reading.prenoms, reading.nom],
    [reading.prenoms, reading.nomNaissance],
    [reading.prenoms, reading.nomUsage],
  ];
  const forms = pairs.filter(([a, b]) => (a ?? "").trim() !== "" && (b ?? "").trim() !== "").map(([a, b]) => `${a} ${b}`);
  // The same strict match, then the same second resort, as
  // `idCardMatchedWithinOneLetter` (decision 16 f): the discrepancy is only
  // stated for a card attached within one letter.
  if (cardIsTheirs(soughtName, reading, forms)) return null;
  if (!forms.some((f) => nameWordsWithinOneLetter(soughtName, f))) return null;
  const readOnCard = [reading.prenoms, reading.nom].filter(Boolean).join(" ");
  return (
    `La pièce d'identité a été rattachée À UNE LETTRE PRÈS : elle a été lue ` +
    `« ${readOnCard} » là où le dossier attend « ${soughtName} ». C'est presque ` +
    `toujours la lecture qui a glissé, pas la personne qui change : ouvrez la pièce, ` +
    `puis corrigez la lecture ou validez-la telle quelle.`
  );
}

const readingDiscrepancy = idCardReadingDiscrepancy;

/**
 * The holders the file's deed designates, in its order.
 *
 * ⚠⚠ THE DEED IS THE ONE `authoritative-deed-selection.ts` DESIGNATES, NEVER
 * THE FIRST ONE FOUND. Fixed on 03/09/2026.
 *
 * The previous code took the first document classified "acte" that named
 * someone, i.e. the one the document store listed first. That is a choice by
 * POSITION, which the agency's rule 21 forbids, and the deed selection module says
 * it in black and white: "this module is the ONLY place that decides which deed
 * prevails; any other module must call it, never take piecesDeNature(registre,
 * "acte")[0] on its own."
 *
 * ⚠ WHAT IT DID ON SCREEN, on a file carrying an attestation AND the deed of
 * sale, which is the usual case: the table opened two identity fields in the
 * names of both owners, while the principals block showed only ONE. Two modules
 * of the same screen read two different deeds. The mandate would have left with
 * a single signatory.
 */
export function retainedDeedHolders(registry: DocumentReadingRegistry) {
  const retained = authoritativeTitleDeed(registry);
  const list = retained?.acte?.detenteurs;
  return isHolderList(list) ? list : [];
}

/**
 * ⚠⚠ THE DEED SENTENCE THAT DESIGNATES THE BUYER, and carries the court
 * registry.
 *
 * It is already paid for: passing it on to the company block avoids requesting
 * a new reading of the Kbis for information we hold (measured on file 6455,
 * 05/09/2026).
 */
function deedQuote(registry: DocumentReadingRegistry) {
  const deed = authoritativeTitleDeed(registry)?.acte;
  const c = deed?.citationAcquereur;
  return typeof c === "string" && c.trim() !== "" ? c : null;
}

/** What a holder must carry for a usage name to be inferred for them. */
export type DeedHolderForUsageName = {
  prenom?: string | null;
  nom?: string | null;
  nomUsage?: string | null;
  statutMatrimonial?: string | null;
  raisonSociale?: string | null;
  type?: string | null;
};

/**
 * ⚠⚠ THE USAGE NAME INFERRED FROM ANOTHER HOLDER'S NAME (RULE 32), ONE READER
 * FOR THE SCREEN AND THE SUBMISSION.
 *
 * "The USAGE NAME is not another person. If the missing word is the name of
 * ANOTHER principal of the file, it is a married couple, not a stranger." On
 * file 6587, the deed has "Antoinette Louise LAMBERT" without usage name and
 * GP1 has "Louise BRUNET": BRUNET is the surname of Hugo, the other holder, and
 * Louise is one of Antoinette's first names. It is the same woman.
 *
 * ⚠⚠ UNTIL 15/09/2026, THIS RULE LIVED IN TWO COPIES (the screen in
 * `principalsOfFile`, the submission in `submissionHolders`) that already
 * diverged in detail (names compared with `significantNameWords` on one side,
 * with `toUpperCase` on the other). Two copies of one rule always diverge (rule
 * 13 bis): it lives HERE, and both call it.
 *
 * ⚠⚠ THE DEED PREVAILS ON CIVIL STATUS, AND THAT WAS THE MISSING SAFEGUARD.
 * Replayed on 15/09/2026: a deed listing two holders, both "célibataire", with
 * a GP1 co-owner carrying the first name of one and the surname of the other,
 * made the first holder inherit the second one's surname as usage name, then a
 * COUPLE by names, then a MARRIAGE declared at MyNotary between two people the
 * deed says are single, and the third owner silently disappeared from the
 * mandate. A coincidence of names does not make a marriage: nothing is
 * inferred when the deed says "célibataire" for this holder, nor for the one
 * whose name would be borrowed. The GP1 co-owner then stays a separate person.
 *
 * @param holder        the one whose usage name is sought
 * @param otherHolders  the other holders of the deed (companies included, they
 *                      are excluded here)
 * @param gp1Names      the names GP1 carries (co-owners, spouse)
 * @returns the surname of another holder under which GP1 knows this person, or
 * null if nothing says so
 */
export function usageNameInferredFromGp1(
  holder: DeedHolderForUsageName,
  otherHolders: DeedHolderForUsageName[],
  gp1Names: Array<string | null | undefined>
) {
  if (empty(holder.nomUsage)) return null;
  if (isCorporateDeedHolder(holder)) return null;
  const firstNames = (holder.prenom ?? "").split(/[\s,'-]+/).filter(Boolean);
  if (!firstNames.length) return null;
  // ⚠⚠ The deed says this holder is SOMETHING OTHER THAN MARRIED (single,
  // widowed, divorced, in a civil partnership: `notMarriedPerDeed`, the only
  // safeguard): no usage name to infer, whatever GP1 has. A widow carries her
  // late husband's name, not her son's.
  if (notMarriedPerDeed(holder.statutMatrimonial)) return null;
  const gp1Candidates = gp1Names.map((n) => (n ?? "").trim()).filter((n) => n !== "");
  if (!gp1Candidates.length) return null;
  const holderName = significantNameWords(holder.nom ?? "").join(" ");
  const otherNames = otherHolders
    .filter((other) => other !== holder && !isCorporateDeedHolder(other) && empty(other.nom))
    // ⚠ And not the name of a holder the deed says is other than married: nobody
    // is married on a coincidence of names.
    .filter((other) => !notMarriedPerDeed(other.statutMatrimonial))
    .map((other) => (other.nom ?? "").trim())
    .filter((n) => n && significantNameWords(n).join(" ") !== holderName);
  const inferred =
    otherNames.find((spouseName) => gp1Candidates.some((g) => firstNames.some((p) => isSamePerson(`${p} ${spouseName}`, g)))) ??
    null;
  if (!inferred) return null;
  // ⚠⚠ AND ONLY IF THIS NAME BELONGS TO A SINGLE OTHER HOLDER (eighth round of
  // 15/09/2026): a father and his son in joint ownership carry the same name;
  // "Marie MARTIN" in GP1 does not say which of the two she is married to, and
  // an inferred usage name would then make a couple with "the first one found".
  // Nothing is inferred, the screen and the submission keep the person separate,
  // and the property manager decides with the documents open.
  const bearers = otherNames.filter((n) => significantNameWords(n).join(" ") === significantNameWords(inferred).join(" "));
  return bearers.length === 1 ? inferred : null;
}

/** What matching a GP1 co-owner to a deed holder returns. */
export type Gp1CoOwnerMatch = {
  /** This GP1 co-owner IS this deed holder. */
  apparie: boolean;
  /**
   * By what: the deed's "first name last name" (`nom`), the usage name the deed
   * writes (`nom-usage`), the usage name INFERRED from another holder's name
   * (`deduit`, rule 32), or the ID card both spellings designate (`carte`).
   * Null when nothing matches.
   */
  par: "nom" | "nom-usage" | "deduit" | "carte" | null;
  /**
   * The usage name under which GP1 knows them, when it is what matches (written
   * or inferred).
   */
  nomUsage: string | null;
  /**
   * ⚠⚠ DECISION 15 (16/09/2026): GP1 only shares its FIRST NAMES with this
   * holder, under ANOTHER surname that nothing explains (neither the deed, nor
   * a written or inferred usage name, nor a card): NOT matched, to be stated.
   * It is never silently merged, and its contact details go on no other record.
   */
  prenomsSeulsSousUnAutreNom: boolean;
};

/**
 * ⚠⚠ "IS THIS GP1 CO-OWNER THIS DEED HOLDER?": ONE READER FOR THE SCREEN AND
 * THE SUBMISSION (rule 13 bis, fourteenth round of 16/09/2026).
 *
 * Until then the question lived in TWO readers: the screen (`principalsOfFile`)
 * matched by `isSamePerson`, by "first name + usage name" and by the matched
 * card; the submission (`submissionHolders`) by `isSamePerson`, the deed's name
 * word for word, the written then inferred usage name, without the card. That
 * divergence caused the defect of file 6029 (tenth round) and the one of file
 * 6587 (seventh round): a co-owner recognised on one side, added as a third
 * principal on the other.
 *
 * The four bridges, in this order:
 * 1. "first name last name" (`isSamePerson`, word order does not matter) AND
 *    the deed's surname in what GP1 writes (within one word: "DE LA" / "DELA"):
 *    matched, nothing to infer; a company only has this bridge;
 * 2. "<one of their first names> <usage name>" when the deed WRITES the usage
 *    name;
 * 3. the usage name INFERRED from another holder's name (rule 32,
 *    `usageNameInferredFromGp1`, with its "the deed prevails" safeguard);
 * 4. the CARD: both spellings designate the same ID document ("Sophea KEO" in
 *    the deed, "Sophea Faure" in GP1, the card carries both names); the caller
 *    says so (`memeCarte`), each side having its own document matching.
 *
 * ⚠⚠ AND FIRST NAMES ALONE NO LONGER MATCH (the agency's decision 15). A GP1
 * co-owner "Jean Pierre DUPONT" for a holder "Jean Pierre MARTIN", DUPONT being
 * the name of no other holder: `isSamePerson` treated them as the same person
 * (two shared words, the first names), the submission SILENTLY merged them into
 * the holder, put their email and phone on the other's record (the electronic
 * signature would have gone to them for a record that is not theirs), and they
 * did not sign (replayed on 16/09/2026 by review 14). Now they are NOT matched:
 * they are returned as `prenomsSeulsSousUnAutreNom`, the screen shows them
 * separately with the discrepancy, the submission adds them as a principal only
 * GP1 names and says so, and their contact details go on no other record.
 *
 * @param holder           the deed holder
 * @param deedHolders      all the holders of the deed (including them)
 * @param coOwner          what GP1 writes: "first name last name" as one string
 *                         (the screen), or first name and last name separately
 *                         (the submission)
 * @param options.memeCarte the card matched to this holder is also the one the
 *                          GP1 name designates (bridge no. 4)
 */
export function matchGp1CoOwner(
  holder: DeedHolderForUsageName,
  deedHolders: DeedHolderForUsageName[],
  coOwner: string | { prenom?: string | null; nom?: string | null } | null | undefined,
  options?: { memeCarte?: boolean }
) {
  const nothing: Gp1CoOwnerMatch = { apparie: false, par: null, nomUsage: null, prenomsSeulsSousUnAutreNom: false };
  const gp1Name = typeof coOwner === "string" ? coOwner.trim() : [coOwner?.prenom, coOwner?.nom].filter(Boolean).join(" ").trim();
  if (!gp1Name) return nothing;
  // A company has no first name: its company name is its name, and GP1 must
  // write it in full (word for word), never "the same person" through a single
  // word.
  if (isCorporateDeedHolder(holder)) {
    const reason = (holder.raisonSociale ?? "").trim();
    return reason && eitherNameContainsOther(reason, gp1Name)
      ? ({ apparie: true, par: "nom", nomUsage: null, prenomsSeulsSousUnAutreNom: false } satisfies Gp1CoOwnerMatch)
      : nothing;
  }
  const full = [holder.prenom, holder.nom].filter(Boolean).join(" ").trim();
  const byFirstLastName = !!full && isSamePerson(full, gp1Name);
  // Is the deed's surname in what GP1 writes? Word for word, or the same letters
  // joined ("DE LA" / "DELA").
  const deedNameWords = nameWords(holder.nom);
  const gp1Words = typeof coOwner === "string" || !coOwner?.nom ? nameWords(gp1Name) : nameWords(coOwner.nom);
  const underDeedName =
    deedNameWords.length > 0 &&
    gp1Words.length > 0 &&
    (deedNameWords.every((m) => gp1Words.includes(m)) ||
      gp1Words.join("") === deedNameWords.join("") ||
      gp1Words.includes(deedNameWords.join("")));
  if (byFirstLastName && underDeedName) {
    return { apparie: true, par: "nom", nomUsage: null, prenomsSeulsSousUnAutreNom: false } satisfies Gp1CoOwnerMatch;
  }
  const firstNames = (holder.prenom ?? "").split(/[\s,'-]+/).filter(Boolean);
  const writtenUsage = (holder.nomUsage ?? "").trim();
  if (writtenUsage && firstNames.some((p) => isSamePerson(`${p} ${writtenUsage}`, gp1Name))) {
    return {
      apparie: true,
      par: "nom-usage",
      nomUsage: writtenUsage,
      prenomsSeulsSousUnAutreNom: false,
    } satisfies Gp1CoOwnerMatch;
  }
  const inferred = usageNameInferredFromGp1(holder, deedHolders, [gp1Name]);
  if (inferred)
    return { apparie: true, par: "deduit", nomUsage: inferred, prenomsSeulsSousUnAutreNom: false } satisfies Gp1CoOwnerMatch;
  if (options?.memeCarte)
    return { apparie: true, par: "carte", nomUsage: null, prenomsSeulsSousUnAutreNom: false } satisfies Gp1CoOwnerMatch;
  // First names alone, under a name nothing explains: not matched, and stated.
  if (byFirstLastName) return { ...nothing, prenomsSeulsSousUnAutreNom: true } satisfies Gp1CoOwnerMatch;
  return nothing;
}

/**
 * ⚠⚠ THE USAGE NAME CARRIED BY THE FIELDS OF AN ID DOCUMENT, ONE READER FOR THE
 * SCREEN AND FOR THE SUBMISSION'S COUPLE (tenth round, 16/09/2026).
 *
 * Two ways for a card to write it, in order of reliability:
 * 1. its "NOM D'USAGE" line (the only source that writes it under that label),
 *    when it differs from the name;
 * 2. the main name, when the card also carries a different BIRTH name: old
 *    cards write "X ép. Y" on the name line, so the main one is necessarily the
 *    usage name.
 * The mention ("ép.", "épouse") is not the name: it is removed
 * (`usageNameFromNameLabel`, the shared splitting). Null when nothing writes
 * it, or when it is just the name itself (an unmarried person has no usage name
 * other than their own).
 *
 * ⚠⚠ A BARE FIELD GIVES A CANDIDATE NAME, NEVER THE SOURCE THAT STATES THE
 * MARRIAGE. The engine stores the usage name without its mention ("PELLAN",
 * "FAURE"): the field alone does not tell whether it comes from a marriage,
 * widowhood or divorce. `marriedNameAttestedByIdDocument`
 * (mynotary-record-links.ts), on the "ép." mention, states the marriage; here
 * we only name the name.
 *
 * ⚠ File 6029 (tenth round): Mrs MOULIN's card carries PELLAN in its "nom
 * d'usage" field, its summary writes no "ép.", the deed gives no usage name,
 * and the standalone flow has no GP1. Without this field, the PELLAN / MOULIN
 * couple (both "married under the legal community regime" in the deed) had no
 * candidate NAME, and the submission no longer saw it while the screen before
 * the rework recognised it.
 */
export function usageNameFromIdDocumentFields(
  doc: { nom?: string | null; nomNaissance?: string | null; nomUsage?: string | null } | null | undefined
) {
  if (!doc) return null;
  const sameWords = (a: string | null, b: string | null) => !!a && !!b && nameWords(a).join(" ") === nameWords(b).join(" ");
  const withoutMention = (v: string) => empty(usageNameFromNameLabel(v) ?? v);
  const name = empty(doc.nom);
  const usage = empty(doc.nomUsage);
  if (usage) {
    const net = withoutMention(usage);
    if (net && !sameWords(net, name) && !sameWords(net, empty(doc.nomNaissance))) return net;
  }
  const birth = empty(doc.nomNaissance);
  if (name && birth && !sameWords(name, birth)) {
    const net = withoutMention(name);
    if (net && !sameWords(net, birth)) return net;
  }
  // 3. The mention in the name line itself ("HADDOUCHE ép. HAMIDI", "DUPONT née
  // MARTIN"): it says by itself which one is the usage name.
  return name ? empty(usageNameFromNameLabel(name)) : null;
}

/**
 * ⚠⚠ IS A HOLDER A COMPANY? A SINGLE PREDICATE (rule 13 bis).
 *
 * By its company name, or by its type (`sci`, `societe`). A company is not a
 * natural-person landlord: it has its legal-entity record, its manager has
 * their natural-person record, it never belongs to a couple, and it has neither
 * marital status nor legal capacity to declare.
 *
 * ⚠ Until 15/09/2026, this question lived in FIVE wordings: two said "company
 * name OR type", three only looked at the company name (the couple, the
 * `coupleAmongPrincipals` adapter, the two submission loops). A `{ type: 'sci'
 * }` holder without company name therefore left the list of landlords but
 * entered the couple computation and the singles loop. Exactly the divergence
 * the rule forbids. All call this one.
 */
export function isCorporateDeedHolder(
  d: { raisonSociale?: string | null; type?: string | null; [other: string]: unknown } | null | undefined
) {
  return !!d && (!!empty(d.raisonSociale) || d.type === "sci" || d.type === "societe");
}

/**
 * WHO SIGNS THE MANDATE, crossing the deed and GP1.
 *
 * @param registry  the read documents of the file (the deed is looked up there)
 * @param gp1Names  the names GP1 carries: landlord then co-landlords
 * @param spouse    the spouse's name as GP1 carries it, if any
 *
 * ⚠ ORDER MATTERS: the deed first, GP1 to complete. A principal only GP1 knows
 * is kept anyway (they may be real, and leaving them out would amount to
 * deciding they do not exist) but their source says so.
 */
export function principalsOfFile(
  registry: DocumentReadingRegistry,
  gp1Names: Array<string | null | undefined>,
  spouse?: string | null,
  /**
   * ⚠⚠ THE ADDRESS GP1 CARRIES FOR EACH PRINCIPAL, as a fallback for the deed.
   *
   * The agency's finding, 11/09/2026, file 6963: "on the ID card you say you do not
   * have the address, but in the field from GP1 you have the address." The
   * block said "address not provided" while the GP1 field, ten lines higher,
   * showed it. The deed first (it prevails), GP1 as a fallback: the same rule
   * as for the matrimonial regime. Key: the name as GP1 writes it.
   */
  gp1Addresses: Record<string, string | null | undefined> = {},
  /**
   * ⚠ THE TITLE GP1 CARRIES FOR EACH PRINCIPAL ("M", "Mme"), key: the name as
   * GP1 writes it. It only counts when it agrees with the deed (see
   * `MandatePrincipal.civilite`): it is one of the two angles, never the only
   * one.
   */
  gp1Titles: Record<string, string | null | undefined> = {}
) {
  const gp1 = gp1Names.map((n) => (n ?? "").trim()).filter((n) => n !== "");
  const spouseFullName = empty(spouse ?? null);

  /** A GP1 value of a person, looked up under any of their names. */
  const gp1ValueFor = (table: Record<string, string | null | undefined>, names: Array<string | null | undefined>) => {
    for (const n of names) {
      const name = (n ?? "").trim();
      if (!name) continue;
      const direct = empty(table[name]);
      if (direct) return direct;
      for (const [key, value] of Object.entries(table)) {
        if (empty(value) && isSamePerson(key, name)) return empty(value);
      }
    }
    return null;
  };
  /** The GP1 address of a person, looked up under any of their names. */
  const gp1AddressFor = (names: Array<string | null | undefined>) => gp1ValueFor(gp1Addresses, names);
  const gp1TitleFor = (names: Array<string | null | undefined>) => gp1ValueFor(gp1Titles, names);

  /**
   * ⚠ THE SPOUSE IS ONE MORE NAME TO MATCH, NOT ONE MORE PERSON. On file 6312
   * it designates the same woman as the co-owner, under her birth name. It is
   * added to the GP1 candidates for matching, never as an extra principal on
   * its own.
   */
  const gp1Candidates = spouseFullName ? [...gp1, spouseFullName] : [...gp1];

  const holders = retainedDeedHolders(registry);
  const readings = readIdentities(registry);
  const principals: MandatePrincipal[] = [];
  const usedGp1 = new Set<string>();
  /**
   * The GP1 names that only share their FIRST NAMES with a deed holder, under
   * another surname (decision 15): not merged, a separate field stating the
   * discrepancy. Key: the GP1 name, value: the deed name concerned.
   */
  const gp1UnderAnotherName = new Map<string, string>();

  /**
   * The three civil status fields, filled in order of reliability: the ID
   * document first (it SEPARATES usage name and birth name), then what the deed
   * or GP1 give, for lack of better.
   *
   * ⚠ We never SPLIT a string to guess where the first name ends: "Jean
   * Baptiste Faure" splits three ways, and two are wrong. Without an ID
   * document, the fields are left empty and the property manager fills them in.
   */
  const civilStatus = (
    fullName: string,
    /**
     * ⚠⚠ THE USAGE NAME THE DEED GIVES, when the card does not carry it.
     *
     * Measured on file 6141 on 03/09/2026: Madame's card does carry "NOM
     * D'USAGE : ép. GAO", but the reading had not picked it up. The deed had
     * it: "Madame Ying Xi Elise HU [...] nomUsage GAO". The screen therefore
     * showed "usage name HU, birth name HU", the same name twice, and the agency
     * noticed it: "she has GAO as married name and HU as birth name, we have
     * already seen this and you did not do it."
     */
    deedUsageName?: string | null,
    /**
     * ⚠⚠ THE SURNAME THE DEED CARRIES, AND IT IS ESSENTIAL.
     *
     * ⚠ WITHOUT IT, MATCHING BY BIRTH NAME NEVER STARTS, and it is a vicious
     * circle: the principal's birth name was ONLY filled in by the already
     * matched card, while it is needed precisely to match that card. On file
     * 6094, where the old matching fails because of the gallicised first name,
     * `nomNaissance` would have stayed null and the new rule would have changed
     * nothing.
     *
     * The deed names the person independently of any card:
     * "FERRAGUT-CARBONELL". It is the external anchor, the one that does not
     * depend on the reading we are trying to validate.
     */
    deedFamilyName?: string | null,
    /**
     * ⚠⚠ WHAT THE DEED KNOWS OF THE PERSON, passed down to the matching.
     * Without it, the block falls back on the old bag-of-words comparison and
     * leaves the fields EMPTY on a translated first name (file 6094).
     */
    expected?: {
      nomNaissance?: string | null;
      nomUsage?: string | null;
      prenoms?: string | null;
      dateNaissance?: string | null;
    } | null
  ) => {
    const reading = identityFor(fullName, readings, expected);
    // ⚠ A card attached WITHIN ONE LETTER has a name that slipped ("NOVAR" for NOVAK):
    // that name becomes neither the displayed usage name nor birth name, the
    // deed's name serves as fallback (sixteenth round; the discrepancy itself is
    // stated alongside).
    const slippedName = !!reading && idCardMatchedWithinOneLetter(fullName, reading);
    if (!reading) {
      return {
        // ⚠ Even without a read card, the deed sometimes knows the usage name: leaving
        // it out would throw away information we paid for.
        nomUsage: deedUsageName ?? null,
        prenom: null,
        // ⚠ AND THEIR SURNAME, for lack of a matched card: it is what will allow
        // matching one.
        nomNaissance: deedFamilyName ?? null,
        documentIdentite: null,
      };
    }
    return {
      /**
       * ⚠⚠ THREE SOURCES, IN THIS ORDER, AND THE CARD COMES FIRST.
       *
       * 1. THE CARD'S "NOM D'USAGE" LINE. It is the only source that writes it
       *    in black and white, under that label. It was read and dropped: the
       *    screen showed "usage name KEO, birth name KEO" for Mrs FAURE, née
       *    KEO (the agency, 04/09/2026: "extract the usage name from the ID card,
       *    you always take the birth name").
       * 2. THE MAIN NAME, when the card also carries a DIFFERENT birth name:
       *    the main one is then necessarily the usage name. This is the case of
       *    old cards, which write "X ép. Y".
       * 3. THE DEED, which sometimes says "Monsieur et Madame FAURE mariés à…".
       *
       * ⚠ And failing all that, the name itself: an unmarried person has no
       * usage name other than their own. Leaving it empty would make people
       * look for information that does not exist.
       *
       * ⚠⚠ Sources 1 and 2 are read by `usageNameFromIdDocumentFields`, the
       * SAME reader as the submission's couple (tenth round, rule 13 bis): the
       * screen saw the PELLAN / MOULIN couple through this field, the
       * submission did not.
       */
      nomUsage:
        usageNameFromIdDocumentFields(reading) ?? deedUsageName ?? (slippedName ? (deedFamilyName ?? reading.nom) : reading.nom),
      prenom: reading.prenoms,
      /**
       * ⚠ THE BIRTH NAME IS THE CARD'S "NOM" LINE. A French card carries the
       * birth name under "Nom", and the spouse's name under "Nom d'usage": when
       * that second line exists, the first one IS the birth name, even if the
       * engine did not fill the dedicated field. (A name that slipped by one
       * letter gives way to the deed's, see `slippedName`.)
       */
      nomNaissance: reading.nomNaissance ?? (slippedName ? (deedFamilyName ?? reading.nom) : reading.nom),
      documentIdentite: reading.documentId,
    };
  };

  for (const d of holders) {
    const deedName = readableName(d);
    if (!deedName) continue;
    /**
     * ⚠⚠ A COMPANY IS NOT IDENTIFIED LIKE A PERSON, AND ITS CARD IS ITS
     * MANAGER'S.
     *
     * The agency, 04/09/2026: "of course the ID card must be in the manager's
     * name", "and the manager is named in the Kbis". So the Kbis says under
     * which name to look for the ID document: on file 6455, the manager NOVAK
     * Erik, the only "Gérant" among the several people the extract lists.
     *
     * ⚠ Without this, the screen looked for a card in the name of "GAMMA
     * IMMOBILIER", found none, opened a red field, and filed the manager's card
     * among the "documents in another person's name".
     */
    // ⚠ The file's only Kbis is attributed without number or name only to a SINGLE
    // company (`kbisDeLaSociete`): we say how many the deed names.
    const company = empty(d.raisonSociale)
      ? corporatePrincipalFromKbisAndDeed(
          registry,
          { ...d, citationAcquereur: deedQuote(registry) },
          { societesDansLActe: holders.filter((x) => empty(x.raisonSociale)).length }
        )
      : null;
    const nameForCard = company?.gerant?.nom ?? deedName;
    /**
     * ⚠⚠ THE ID DOCUMENT IS THE BRIDGE BETWEEN THE BIRTH NAME AND THE USAGE
     * NAME, and without it the matching fails.
     *
     * "Sophea KEO" (the deed, birth name) and "Sophea Faure" (GP1, usage name)
     * share only one word: the first name. No name comparison can join them:
     * two people can share a first name.
     *
     * The card carries BOTH: usage name FAURE, birth name KEO, first name
     * SOPHEA. When two spellings designate the same card, it is the same
     * person, and that is no longer a guess.
     *
     * Without a read card, we stick to the name comparison: better to show the
     * same person twice, which is visible and fixable, than to merge two
     * different people into one, which is not visible.
     */
    const holderCard = identityFor(deedName, readings);
    /**
     * ⚠⚠ THE NAME UNDER WHICH GP1 KNOWS THIS PERSON: first name + usage name.
     *
     * Measured on file 6141 on 03/09/2026. The deed has "Ying Xi Elise HU", GP1
     * has "ELISE GAO", and the card did not give the usage name: no matching
     * could join them, and the screen showed "ELISE GAO" as a THIRD principal.
     * The agency: "you see that among Madame's first names you have Elise, and
     * since her married name is GAO, it is her."
     *
     * The deed states both: birth name HU, usage name GAO, first names Ying Xi
     * Elise. "Elise GAO" is therefore rebuilt from what has already been read,
     * without guessing. This is the agency's rule 32: the usage name is not another
     * person.
     */
    const holderFirstNames = (d.prenom ?? "").split(/[\s,'-]+/).filter(Boolean);
    /**
     * ⚠⚠ WHEN THE DEED DOES NOT WRITE THE USAGE NAME, THE SPOUSE'S NAME TELLS
     * IT.
     *
     * ⚠⚠ THE AGENCY'S FINDING, 11/09/2026, file 6587, screen in hand. The deed has
     * "Antoinette Louise LAMBERT, mariée", without usage name. GP1 has "Louise
     * BRUNET". None of the three bridges joined them: the names differ, the
     * deed gives no usage name, and her card is missing. The screen therefore
     * showed TWO fields for the same woman: "Antoinette Louise LAMBERT"
     * (missing) and "Louise BRUNET" (missing). "You fixed it but you left the
     * error here."
     *
     * ⚠ THIS IS RULE 32, WRITTEN SINCE 31/08 AND NEVER CODED HERE: "if the
     * missing word is the name of ANOTHER principal of the file, it is a
     * married couple, not a stranger." BRUNET is the surname of Hugo, the other
     * holder of the deed; Louise is one of Antoinette's first names. Two
     * distinct marks pointing at the same person: we do not guess, we
     * cross-check.
     *
     * ⚠ AND THE FIELD THAT REMAINS IS THE DEED'S ("state in the field that will
     * remain, the one holding the name in the deed"), with the inferred usage
     * name, and "ID document missing".
     *
     * ⚠⚠ ONE READER (rule 13 bis): the inference is
     * `usageNameInferredFromGp1`'s, the same the submission uses, with its
     * safeguard (nothing is inferred when the deed says "célibataire").
     */
    const inferredUsageName = usageNameInferredFromGp1(d, holders, gp1Candidates);
    const retainedUsageName = d.nomUsage ?? inferredUsageName;
    const usageNames = retainedUsageName ? holderFirstNames.map((p) => `${p} ${retainedUsageName}`) : [];
    /**
     * ⚠⚠ ONE MATCHING, THE SAME AS THE SUBMISSION (`matchGp1CoOwner`,
     * fourteenth round, rule 13 bis): the deed's "first name last name", the
     * written or inferred usage name (rule 32), the card both spellings
     * designate. A GP1 name that only shares its FIRST NAMES with this holder
     * under another surname no longer matches (decision 15): it stays a
     * separate field, with the discrepancy stating it.
     */
    const matches = gp1Candidates.map((g) => ({
      g,
      a: matchGp1CoOwner(d, holders, g, {
        memeCarte: holderCard !== null && identityFor(g, readings) === holderCard,
      }),
    }));
    const matching = matches.filter((x) => x.a.apparie).map((x) => x.g);
    matches.filter((x) => x.a.prenomsSeulsSousUnAutreNom).forEach((x) => gp1UnderAnotherName.set(x.g, deedName));
    matching.forEach((g) => usedGp1.add(g));
    const diverges = matching.filter((g) => significantNameWords(g).join(" ") !== significantNameWords(deedName).join(" "));
    principals.push({
      nom: deedName,
      // ⚠ The deed's usage name fills what the card did not return.
      // ⚠ For a company, the civil status sought is the MANAGER's.
      // ⚠⚠ And the deed's surname serves as expected birth name as long as no card
      // is matched: without it, the 07/09 rule could never attach a principal's
      // first card.
      ...civilStatus(
        nameForCard,
        // ⚠ The usage name written by the deed, or inferred from the spouse (rule 32):
        // it is what the field shows, and what the card will have to carry.
        retainedUsageName,
        company ? null : empty(d.nom),
        // ⚠⚠ AND WHAT THE DEED KNOWS: without these four fields, Mr FERRAGUT's block
        // stays empty although his field is attached (08/09/2026). A company has no
        // civil status: its card is the manager's, and the Kbis names them.
        company
          ? null
          : {
              nomNaissance: empty(d.nom),
              nomUsage: empty(retainedUsageName),
              prenoms: empty(d.prenom),
              dateNaissance: empty(d.dateNaissance),
            }
      ),
      societe: company,
      nomPourLaCarte: nameForCard,
      origine: matching.length ? "acte-et-gp1" : "acte",
      nomActe: deedName,
      nomGp1: diverges[0] ?? matching[0] ?? null,
      profession: empty(d.profession),
      // ⚠ The deed first, GP1 as a fallback, and the source is stated (6963,
      // 11/09/2026).
      domicile: empty(d.domicile) ?? (company ? null : gp1AddressFor([...matching, ...diverges, deedName])),
      domicileOrigine: empty(d.domicile)
        ? "acte"
        : !company && gp1AddressFor([...matching, ...diverges, deedName])
          ? "gp1"
          : null,
      /**
       * ⚠⚠ THE DATE OF BIRTH THE DEED CARRIES, and it is worth gold.
       *
       * The agency's order of 07/09/2026: "we will say the name and the date of
       * birth; if both are identical there is a high probability it is the same
       * person." Without this field here, the rule could never fire: the deed,
       * and it alone, gives the expected date.
       *
       * ⚠ Measured on the portfolio on 07/09: only some deeds carry it. When
       * it is there, it attaches the card to the right holder beyond
       * discussion, including the card of file 6141, which nothing else
       * claimed.
       */
      dateNaissance: empty(d.dateNaissance),
      /**
       * ⚠ TWO POSSIBLE DISCREPANCIES, AND BOTH ARE STATED: the one between the
       * deed and GP1, and the one of a card found within one letter.
       */
      ecart:
        [
          diverges.length
            ? `L'acte porte « ${deedName} », GP1 porte « ${diverges.join(" » et « ")} ». ` +
              `C'est l'acte qui fait foi : c'est lui qui part au mandat. ` +
              `Un nom d'usage n'est pas une autre personne, mais ouvrez la pièce d'identité si le doute reste.`
            : null,
          readingDiscrepancy(nameForCard, identityFor(nameForCard, readings)),
        ]
          .filter(Boolean)
          .join(" ") || null,
      // ⚠ "Madame" only when the card carries it, or when the deed and GP1 agree
      // (the agency, 14/09/2026, 6587). A company has no title.
      ...(company
        ? { civilite: null, civiliteOrigine: null }
        : principalTitle(
            identityFor(nameForCard, readings)?.sexe,
            d.statutMatrimonial,
            gp1TitleFor([...matching, ...diverges, ...usageNames, deedName])
          )),
      // What the deed says of their status, so that the couple respects the deed.
      statutMatrimonialActe: company ? null : empty(d.statutMatrimonial),
    });
  }

  /**
   * ⚠ WHAT ONLY GP1 KNOWS STILL EXISTS. As long as the deed has not been read,
   * or returned nothing, GP1 is all we have: discarding it would make a
   * principal who must sign disappear. We keep them, and say where they come
   * from.
   */
  for (const g of gp1) {
    if (usedGp1.has(g)) continue;
    // ⚠ A GP1 name that only shares its first names with a deed holder (decision
    // 15) stays a separate field: "same person" by first names no longer merges
    // it; it is only compared with fields already added from GP1.
    const underAnotherName = gp1UnderAnotherName.get(g) ?? null;
    if (principals.some((m) => (underAnotherName === null || m.origine === "gp1") && isSamePerson(m.nom, g))) continue;
    /**
     * ⚠⚠ THE MANAGER OF THE OWNING COMPANY IS NOT A SECOND PRINCIPAL.
     *
     * The agency's finding, 11/09/2026, file 6963: GP1 has "Delphine DE LA" as
     * owner; the deed says SCI HDV, and the Kbis names her manager. It is a GP1
     * data entry error (shown in red on the GP1 field), not one more person
     * signing next to the company: she signs FOR the company, and the company
     * block already names her as manager, with her card.
     */
    if (principals.some((m) => m.societe?.gerant && isSamePerson(m.societe.gerant.nom, g))) {
      continue;
    }
    /**
     * ⚠ A COMPANY ONLY GP1 NAMES ALSO EXISTS, and the file's Kbis describes it.
     * The reader is only called if a read Kbis carries THAT name: calling it
     * blindly would stick an SCI's extract on a private individual as soon as a
     * file carries both.
     */
    const company = corporatePrincipalIfKbisNamesIt(registry, g);
    const nameForCard = company?.gerant?.nom ?? g;
    principals.push({
      nom: g,
      ...civilStatus(nameForCard),
      societe: company,
      nomPourLaCarte: nameForCard,
      origine: "gp1",
      nomActe: null,
      nomGp1: g,
      profession: null,
      // ⚠ GP1 is the only source here: its address counts, and says so.
      domicile: company ? null : gp1AddressFor([g]),
      domicileOrigine: !company && gp1AddressFor([g]) ? "gp1" : null,
      // ⚠ GP1 has no date of birth for the owner: this principal will be matched by
      // their birth name alone, and that is all we have.
      dateNaissance: null,
      ecart:
        [
          underAnotherName !== null
            ? // ⚠⚠ DECISION 15: GP1 only shares its first names with a deed holder, under
              // another name nothing explains. Never silently merged: the field stays, and
              // says why.
              `GP1 porte « ${g} » comme mandant : il ne partage que ses prénoms avec « ${underAnotherName} » de l'acte, sous un autre nom ` +
              `que ni l'acte, ni un nom d'usage, ni une pièce d'identité n'expliquent. Il n'est pas fondu avec lui, et ses coordonnées ne sont posées sur aucune autre fiche. ` +
              `Ouvrez les pièces et tranchez avant d'envoyer le mandat.`
            : holders.length
              ? (() => {
                  // ⚠ When the deed names a COMPANY, the person GP1 has is most often its
                  // manager entered in its place: we say so, and say where to check (6963,
                  // 11/09/2026).
                  const deedCompany = principals.find((m) => m.societe)?.societe ?? null;
                  return deedCompany
                    ? `GP1 porte « ${g} » comme mandant, mais d'après l'acte le bien appartient à la ` +
                        `société ${deedCompany.nom}. ` +
                        (deedCompany.kbis
                          ? `Le Kbis lu ne nomme pas « ${g} » comme gérant : ouvrez-le et tranchez.`
                          : `Si « ${g} » en est le gérant d'après le Kbis, c'est une erreur de GP1 : la société est propriétaire, et elle signe par son gérant.`)
                    : `GP1 porte « ${g} » comme mandant, mais l'acte ne le désigne pas parmi les propriétaires. ` +
                        `L'acte fait foi : ouvrez-le et tranchez avant d'envoyer le mandat.`;
                })()
              : null,
          readingDiscrepancy(nameForCard, identityFor(nameForCard, readings)),
        ]
          .filter(Boolean)
          .join(" ") || null,
      // ⚠ Without a deed for this principal, GP1 is alone: its title is not enough
      // (it has already been wrong), only a read card can give it.
      ...(company
        ? { civilite: null, civiliteOrigine: null }
        : principalTitle(identityFor(nameForCard, readings)?.sexe, null, gp1TitleFor([g]))),
      // Only GP1 names them: the deed says nothing of their status.
      statutMatrimonialActe: null,
    });
  }

  return principals;
}

/**
 * ⚠⚠ TWO PRINCIPALS MARRIED TO EACH OTHER: THE SPOUSE IS ALREADY IN PLACE.
 *
 * The agency's finding, 11/09/2026, file 6587: "this too is superfluous since the
 * spouse is principal 2". The screen kept a "principal's spouse" field next to
 * the two principal blocks, although Madame, a principal, IS the wife of
 * Monsieur, a principal.
 *
 * ⚠ THE GP1 RECORD DID NOT SAY SO: `nom_conjoint` is empty there, and Hugo's
 * status is "Célibataire" (it is wrong, the deed says "Mariée" for both). The
 * only path that recognised the spouse went through that empty field. Here we
 * look at the principals themselves: one carries as USAGE NAME the SURNAME of
 * the other. It is a couple, and we know it without GP1.
 *
 * ⚠ A company has no spouse; a usage name equal to one's own birth name says
 * nothing.
 *
 * ⚠⚠ ONE READER OF THE COUPLE (rule 13 bis). Since 15/09/2026, the MyNotary API
 * can link two records: the submission declares the marriage between these two
 * principals, and needs to know WHO is married to WHOM, not only that there is
 * a couple. `coupleAmongPrincipals` returns the pair; `principalsAreACouple` is
 * only its yes / no answer, for the screen.
 *
 * The pair is ordered: [the one who CARRIES the usage name, the one whose
 * SURNAME it is]. On file 6587: [Antoinette LAMBERT, Hugo BRUNET].
 *
 * ⚠⚠ THE DEED PREVAILS (eighth round of 15/09/2026): when the principal carries
 * what the deed says of their status (`statutMatrimonialActe`), a pair where
 * one of the two is said to be widowed, divorced, in a civil partnership or
 * single is NOT a couple (`notMarriedPerDeed`). A mother "Veuve de Monsieur
 * Jean MARTIN" carries her late husband's name, which is also that of her son
 * Paul MARTIN, her co-owner: he is not her husband. Without this field (a
 * caller that does not carry it), the safeguard does not apply; the screen
 * carries it.
 *
 * ⚠⚠ AND THE USAGE NAME MUST BELONG TO A SINGLE OTHER PRINCIPAL: a father and
 * his son carry the same surname; the son's wife (usage name MARTIN) was
 * married "to the first one found", that is, to the father. Two bearers of the
 * name: no couple, the property manager decides.
 */
export function coupleAmongPrincipals<
  T extends {
    nom: string;
    nomNaissance: string | null;
    nomUsage: string | null;
    societe: unknown;
    statutMatrimonialActe?: string | null;
  },
>(principals: T[]) {
  const people = principals.filter((m) => !m.societe);
  if (people.length < 2) return null;
  const familyNameOf = (m: T) => significantNameWords(m.nomNaissance ?? m.nom).slice(-1)[0] ?? "";
  for (const a of people) {
    if (!a.nomUsage) continue;
    if (notMarriedPerDeed(a.statutMatrimonialActe)) continue;
    const usage = significantNameWords(a.nomUsage).join(" ");
    const birth = significantNameWords(a.nomNaissance ?? "").join(" ");
    if (!usage || usage === birth) continue;
    const bearers = people.filter((other) => other !== a && usage === familyNameOf(other));
    if (bearers.length !== 1) continue;
    const b = bearers[0];
    if (notMarriedPerDeed(b.statutMatrimonialActe)) continue;
    return [a, b] satisfies [T, T];
  }
  return null;
}

export function principalsAreACouple(principals: MandatePrincipal[]) {
  return coupleAmongPrincipals(principals) !== null;
}
