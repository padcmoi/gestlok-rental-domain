/**
 * THE MARRIAGE DETAILS, WRITTEN ON THE LINK BETWEEN THE TWO SPOUSES AT MYNOTARY.
 *
 * Since 15/09/2026 the MyNotary API links records: the marriage is declared
 * with `POST /records/{id}/record-associations` and `{ type: 'MARIAGE',
 * recordId: <the spouse's record> }`, and MyNotary returns a `dataRecordId`,
 * the record that holds the link's DATA (type
 * `RECORD__LIEN__SITUATION_MARITALE__MARIAGE`, 23 questions frozen in
 * `schemas-mynotary/lien-mariage.json`). The answers built here are written
 * to that record with `PUT /records/{dataRecordId}`, then read back: their
 * API silently ignores what it does not know.
 *
 * (Until 14/09/2026 this record was created on its own and left unattached:
 * no route could hook it to the spouses. That is no longer the case.)
 *
 * WHY IT IS WORTH IT: measured on 28/08/2026 over a sample of the portfolio's
 * deeds, read from their text layer only, without calling any model: among
 * the readable deeds (the others are pure scans), those that mention a
 * marriage nearly all give its PLACE AND DATE, and most also give the regime.
 *
 * The notary is precise: "Mariés à la mairie de BOURG-ESSAI (01990), le
 * 17 mai 1979", "mariés à ESSAYFORD UPON WYE (ROYAUME-UNI), le 9 juin
 * 2003" (places and dates fictitious here). Exactly the fields the link
 * expects.
 */

import {
  countryIsoAlpha2,
  deedDateToIso,
  readMatrimonialRegime,
  type NamedSpouse,
  type MatrimonialRegimeFamily,
  type MynotaryQuestionFormat,
  type MatrimonialRegimeReading,
} from "./mynotary-mandate-records";

/** The MyNotary record type that holds a marriage. */
export const MYNOTARY_MARRIAGE_LINK_RECORD_TYPE = "RECORD__LIEN__SITUATION_MARITALE__MARIAGE";

/** What the deed says about one of its holders' marriage. */
export type DeedMarriage = {
  /** The municipality where it was celebrated, as the deed writes it. */
  lieu?: string | null;
  /** The country, when the deed names it (it says nothing for France). */
  pays?: string | null;
  /** The date, in ISO format. */
  date?: string | null;
  /** The regime, as stated ("sous le régime de la séparation de biens"). */
  regime?: string | null;
  /**
   * The deed's party appearance clause (`citationAcquereur`): the second view
   * of the regime when `regime` is only its short form (decision 14).
   */
  citation?: string | null;
  /**
   * The spouses (first name, surname, usual name) whose appearance clause
   * carries this marriage: without them the clause is not read (a marriage
   * sentence is only attributed to whom it names, sixth round of 15/09/2026).
   */
  epoux?: Array<NamedSpouse | null | undefined> | null;
};

function stripAccents(t: string) {
  return t.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().trim();
}

/**
 * The country of celebration, as a two-letter ISO code.
 *
 * ⚠⚠ TWO LETTERS AND NOTHING ELSE: the `pays_mariage` field is of type
 * COUNTRY and its description does not say what it expects. Tested on
 * 28/08/2026: "FR" and "GB" are kept, "FRANCE", "FRA", "250" and
 * "ROYAUME-UNI" are SILENTLY DROPPED.
 *
 * ⚠ THE COUNTRY TABLE IS NOT COPIED HERE: the country code lookup already
 * holds one, used for the nationalities of person records. Two country
 * tables in one project means only one gets updated when the day comes.
 *
 * What this function adds is READING THE LABEL: the notary buries the
 * country in the place ("VILA DO ENSAIO, province de Teste, (PORTUGAL)"), whereas the
 * lookup expects a country alone. So we split it and query it piece by
 * piece. An unknown country sets nothing: an empty field is better than an
 * invented country.
 *
 * ⚠⚠ A TWO-LETTER PIECE IS NEVER A CODE (15/09/2026). The lookup takes a
 * two-letter value for a ready-made ISO code ("FR" read on a card); applied
 * to the pieces of a place, it turned a two-letter MUNICIPALITY into a
 * COUNTRY: "US (95450)" (Us, Val-d'Oise) gave `US`, the United States,
 * "EU (76260)" gave `EU`. While the marriage record was left orphaned, their
 * model did not read it; since it became the data record of the MARIAGE
 * link, the wrong value reaches the mandate. Pieces are only looked up by
 * their LABEL (`codeBrut: false`).
 *
 * ⚠⚠ THE AGENCY'S DECISION OF 15/09/2026 (no. 12 of the scope): "Country of
 * marriage = France when the place carries a French postcode". A place with
 * a five-digit postcode, in brackets or at the end ("ANSE-ESSAI (97399)",
 * "VILLE-ESSAI 38990"), and no recognised foreign country, gives `FR`: the notary
 * only writes the country when abroad, and French Guiana is in France. A
 * code no French municipality uses (00..., 99...) does not make France.
 *
 * ⚠⚠ MONACO IS NOT FRANCE (15/09/2026, third round). Its postcodes 98000 to
 * 98099 fell in the range taken as French, and "MONACO (98000)" gave `FR` on
 * the link's data record: a wrong value. The range
 * now excludes 980xx, and "Monaco" is known to the country table (`MC`).
 *
 * ⚠ WHAT THE RULE CANNOT DO, stated openly: a FOREIGN city written without
 * its country but with a five-digit code ("BORGO PROVA (20199)", "VILLA PRUEBA (28099)")
 * also gives `FR`, for lack of a list of French municipalities to decide.
 * The notary writes the country when abroad (measured on the portfolio's deeds), which
 * is the bet of decision 12; the source of the value ("déduit du code
 * postal") is written in the send step (the link notice) so the manager
 * sees it. Open question to the agency, recorded in the report of 15/09/2026.
 */
export function marriageCountryCode(place: string | null | undefined) {
  return marriageCountryCodeWithSource(place)?.code ?? null;
}

type MarriageCountryCode = { code: string; origine: "libelle" | "code-postal" };

/**
 * The country of celebration AND where it comes from (rule 16: every value
 * carries its source): `libelle` when the place names the country
 * ("(PORTUGAL)", "SUISSE"), `code-postal` when France is inferred from the
 * postcode alone (decision 12).
 */
export function marriageCountryCodeWithSource(place: string | null | undefined) {
  if (!place) return null;
  const direct = countryIsoAlpha2(place.trim(), { codeBrut: false });
  if (direct) return { code: direct, origine: "libelle" } satisfies MarriageCountryCode;
  // The pieces: split on brackets, commas, slashes, and on both sides of a
  // dash surrounded by spaces ("PUEBLO ENSAYO (Sierra Prueba - Mexique)": the
  // country is the second piece of the dash).
  const parts = stripAccents(place)
    .split(/[(),;/]|\s-\s|\bPROVINCE\b|\bDE\b/)
    .map((m) => m.trim())
    .filter((m) => m.length >= 2);
  for (const m of parts) {
    const code = countryIsoAlpha2(m, { codeBrut: false });
    if (code) return { code, origine: "libelle" } satisfies MarriageCountryCode;
  }
  if (hasFrenchPostcode(place)) return { code: "FR", origine: "code-postal" } satisfies MarriageCountryCode;
  return null;
}

/**
 * Does the place carry a French postcode, in brackets or at the end of the
 * label? Five digits whose prefix is that of a French municipality: 01 to 95
 * (the departments, Corsica in 20), 971 to 978 (Guadeloupe, Martinique,
 * French Guiana, Réunion, Saint-Pierre-et-Miquelon, Mayotte,
 * Saint-Barthélemy, Saint-Martin), 984 to 989 (French Southern Lands,
 * Wallis-and-Futuna, Polynesia, New Caledonia, Clipperton). ⚠ 980xx is
 * MONACO, a foreign state; 96, 99 and 00 exist for no municipality.
 */
function hasFrenchPostcode(place: string) {
  const m = place.match(/\(\s*(\d{5})\s*\)|(?:^|\s)(\d{5})\s*$/);
  const code = m?.[1] ?? m?.[2];
  return !!code && /^((0[1-9]|[1-8]\d|9[0-5])\d{3}|97[1-8]\d{2}|98[4-9]\d{2})$/.test(code);
}

/**
 * The matrimonial regime, reduced to the three values the link accepts.
 *
 * ⚠ The `regime_matrimonial_libre` field knows only three: communaute,
 * separation, participation. A regime that does not fit (universal
 * community, foreign regime) sets NOTHING rather than an approximation: the
 * regime decides what the mandate can commit.
 *
 * ⚠⚠ A FOREIGN-LAW REGIME NEVER FALLS BACK ON A FRENCH FAMILY (decision 14,
 * 15/09/2026): "régime légal suisse de la participation aux acquêts" (6836)
 * went out as `participation` on the data record the model reads for the
 * mandate. It goes out as text (`regime_matrimonial_etranger`, see the link
 * answers below), and this family stays empty.
 *
 * The reader is the person record's one (a single regime reader, rule 13a):
 * the family is derived from what it returns.
 */
const LINK_REGIME_FAMILY: Partial<Record<MatrimonialRegimeFamily, string>> = {
  "reduite-acquets": "communaute",
  "meubles-acquets": "communaute",
  "communaute-legale": "communaute",
  communaute: "communaute",
  separation: "separation",
  participation: "participation",
  // ⚠ "COMMUNAUTE UNIVERSELLE" is NOT "Communauté de Biens": it takes in all
  // property, including separate property. It is not folded in; nor is the
  // société d'acquêts or the PACS.
};

function linkRegimeFamily(parsed: MatrimonialRegimeReading) {
  if (parsed.droitEtranger || parsed.contradiction || !parsed.famille) return null;
  return LINK_REGIME_FAMILY[parsed.famille] ?? null;
}

export function marriageLinkRegimeCode(
  statement: string | null | undefined,
  quote?: string | null,
  spouses?: Array<NamedSpouse | null | undefined> | null
) {
  if (!statement && !quote) return null;
  return linkRegimeFamily(readMatrimonialRegime(statement, { citation: quote, epoux: spouses }));
}

/** The regime adopted by contract or by a change of regime, in the link's list. */
const ADOPTED_REGIME: Partial<Record<MatrimonialRegimeFamily, string>> = {
  "reduite-acquets": "communaute_reduite_acquets",
  separation: "separation_biens",
  universelle: "communaute_universelle",
  participation: "participation_acquets",
  "meubles-acquets": "autre_regime",
};

/*
 * The marriage date in ISO format has lived in the mandate records module
 * since 15/09/2026: the matrimonial regime needs it too ("communauté légale"
 * is coded with the date), and this module imports it.
 */

/**
 * The answers of the marriage link, or null when the deed says nothing.
 *
 * ⚠⚠ NOTHING IS INVENTED: only the questions the deed fills in are set.
 *
 * ⚠ THE REGIME ALONE IS ENOUGH SINCE 15/09/2026. While the record went out
 * orphaned (before that date), a link without date or place would have been
 * noise in their directory. Since then the link IS declared between the two
 * spouses and MyNotary returns its data record: leaving it empty when the
 * deed gives the regime sends the mandate without a regime although a
 * document states it (measured on 6273, 15/09/2026: the principal's record
 * had `separation_bien`, the link's data record stayed `{}`). So the regime
 * is set even alone; null only when the deed gives nothing at all.
 */
/**
 * ⚠⚠ AND SINCE DECISION 14 (15/09/2026), THE LINK CARRIES WHAT THE DEED SAYS
 * ABOUT THE CONTRACT AND THE CHANGE, ON EXPRESS MENTION ONLY:
 * `contrat_mariage` ("non" on "à défaut de contrat" / "sans avoir fait
 * précéder leur union d'un contrat", "oui" on a named contract, empty
 * otherwise), and when the contract is named "reçu par Maître X, notaire à
 * Y, le D": `contrat_mariage_nom_notaire`, `contrat_mariage_ville_notaire`,
 * `date_contrat_mariage`, `contrat_regime_matrimonial`; `changement_regime`
 * ("non" on "sans modification depuis", "oui" on a named change deed, empty
 * otherwise). A foreign-law regime goes out as text
 * (`regime_matrimonial_etranger`), without a French family. For 6094, the
 * word "communauté" of the summary is not in the document: nothing goes out
 * for the family, and the link says "no contract, not changed", as the deed
 * writes.
 */
export function marriageLinkAnswers(m: DeedMarriage) {
  const date = deedDateToIso(m.date);
  const city = (m.lieu ?? "").trim();
  const parsed = readMatrimonialRegime(m.regime, {
    dateMariageISO: m.date ?? null,
    citation: m.citation ?? null,
    epoux: m.epoux ?? null,
  });
  const regime = linkRegimeFamily(parsed);
  const foreignRegime = parsed.droitEtranger ? parsed.codeAutre : null;
  const contract = parsed.contradiction ? null : parsed.contrat;
  const regimeChange = parsed.contradiction ? null : parsed.changement;
  if (!date && !city && !regime && !foreignRegime && !contract && !regimeChange) return null;

  const r: Record<string, unknown> = {};
  if (date) {
    r.date_mariage = date;
    // "Full marriage date": yes, since it is known to the day.
    r.date_mariage_complet = "oui";
  }
  if (city) r.ville_mariage = city;
  // ⚠ A country STATED by the deed but unknown to the table does not let
  // France be inferred from the place's postcode (fifth round): a value that
  // is present but cannot be translated sets nothing, never something else.
  const statedCountry = (m.pays ?? "").trim();
  const country = statedCountry ? marriageCountryCode(statedCountry) : marriageCountryCode(m.lieu);
  if (country) r.pays_mariage = country;
  if (regime) r.regime_matrimonial_libre = regime;
  if (foreignRegime) r.regime_matrimonial_etranger = foreignRegime;
  if (contract) r.contrat_mariage = contract;
  if (contract === "oui") {
    if (parsed.contratNomme?.date) r.date_contrat_mariage = parsed.contratNomme.date;
    if (parsed.contratNomme?.notaire) r.contrat_mariage_nom_notaire = parsed.contratNomme.notaire;
    if (parsed.contratNomme?.ville) r.contrat_mariage_ville_notaire = parsed.contratNomme.ville;
    const adopted = parsed.famille && !parsed.droitEtranger ? ADOPTED_REGIME[parsed.famille] : undefined;
    if (adopted) {
      r.contrat_regime_matrimonial = adopted;
      if (adopted === "autre_regime") r.contrat_regime_matrimonial_autre = "communauté de meubles et acquêts";
    }
  }
  if (regimeChange) r.changement_regime = regimeChange;
  if (regimeChange === "oui") {
    if (parsed.changementNomme?.date) r.date_changement_regime = parsed.changementNomme.date;
    if (parsed.changementNomme?.notaire) r.changement_regime_nom_notaire = parsed.changementNomme.notaire;
    if (parsed.changementNomme?.ville) r.changement_regime_ville_notaire = parsed.changementNomme.ville;
    const adopted = parsed.famille && !parsed.droitEtranger ? ADOPTED_REGIME[parsed.famille] : undefined;
    if (adopted) {
      r.changement_regime_matrimonial = adopted;
      if (adopted === "autre_regime") r.changement_regime_matrimonial_autre = "communauté de meubles et acquêts";
    }
  }
  return r;
}

/**
 * ⚠⚠ ALL THE QUESTIONS OF THE MARRIAGE DATA RECORD (the 21 questions of
 * `schemas-mynotary/lien-mariage.json` excluding condition blocks), with
 * their FORM and plain label. A single reader (rule 13a) for:
 *
 *   - the send: a lost field is named in plain words, never by its id
 *     ("date_mariage" is not a text for the manager);
 *   - the post-send check: one line per question;
 *   - ⚠⚠ WHAT THE RECORD HOLDS AND THE FILE DOES NOT SET (15/09/2026,
 *     seventh round). Replayed on the real server: marriage details set by
 *     hand or by an earlier send ("VILLE-REVUE (99999)",
 *     `contrat_mariage = oui` when decision 14 says "contract not stated")
 *     stayed INVISIBLE to the check ("67/67 conformes") and to the resend,
 *     and went into the mandate. The send now reads the data record back,
 *     clears what it can and says what it cannot; the check compares every
 *     known question, set or not.
 *
 * The FORM says what their API does when the question is to be CLEARED
 * (measured in preproduction on 15/09/2026, seventh round, three test
 * records created then deleted, three angles): `''` CLEARS a TEXT (city,
 * notary, foreign regime: read back empty); `''` DOES NOT CLEAR a DATE
 * (`date_mariage` read back unchanged, twice), a COUNTRY (`pays_mariage`),
 * or a CHOICE (`regime_matrimonial_libre`, `contrat_mariage`,
 * `date_mariage_complet`); `null` clears nothing. See the clearable-by-API
 * check of the mandate records module.
 */
export const MARRIAGE_LINK_QUESTIONS: ReadonlyArray<{ id: string; forme: MynotaryQuestionFormat; libelle: string }> = [
  { id: "date_mariage", forme: "date", libelle: "Date du mariage" },
  { id: "date_mariage_complet", forme: "choix", libelle: "Date du mariage complète (jour, mois, année)" },
  { id: "date_mariage_mois", forme: "choix", libelle: "Mois du mariage" },
  { id: "date_mariage_annee", forme: "annee", libelle: "Année du mariage" },
  { id: "ville_mariage", forme: "texte", libelle: "Ville du mariage" },
  { id: "pays_mariage", forme: "pays", libelle: "Pays du mariage" },
  { id: "regime_matrimonial_libre", forme: "choix", libelle: "Régime matrimonial du lien" },
  { id: "regime_matrimonial_non_francais", forme: "texte", libelle: "Régime matrimonial non français (texte)" },
  { id: "regime_matrimonial_etranger", forme: "texte", libelle: "Régime matrimonial étranger (texte)" },
  { id: "contrat_mariage", forme: "choix", libelle: "Contrat de mariage" },
  { id: "date_contrat_mariage", forme: "date", libelle: "Date du contrat de mariage" },
  { id: "contrat_mariage_nom_notaire", forme: "texte", libelle: "Notaire du contrat de mariage" },
  { id: "contrat_mariage_ville_notaire", forme: "texte", libelle: "Ville du notaire du contrat de mariage" },
  { id: "contrat_regime_matrimonial", forme: "choix", libelle: "Régime adopté par le contrat" },
  { id: "contrat_regime_matrimonial_autre", forme: "texte", libelle: "Autre régime adopté par le contrat (texte)" },
  { id: "changement_regime", forme: "choix", libelle: "Changement de régime matrimonial" },
  { id: "date_changement_regime", forme: "date", libelle: "Date du changement de régime" },
  { id: "changement_regime_nom_notaire", forme: "texte", libelle: "Notaire du changement de régime" },
  { id: "changement_regime_ville_notaire", forme: "texte", libelle: "Ville du notaire du changement de régime" },
  { id: "changement_regime_matrimonial", forme: "choix", libelle: "Régime adopté par le changement" },
  { id: "changement_regime_matrimonial_autre", forme: "texte", libelle: "Autre régime adopté par le changement (texte)" },
];

/**
 * The plain label of each question of the link's data record, derived from
 * the question list above: one list, two readings.
 */
export const MARRIAGE_LINK_QUESTION_LABELS: Readonly<Record<string, string>> = Object.fromEntries(
  MARRIAGE_LINK_QUESTIONS.map((q) => [q.id, q.libelle])
);

/** The link's regime, in plain words for the manager. */
const REGIME_PLAIN_LABEL: Record<string, string> = {
  communaute: "communauté de biens",
  separation: "séparation de biens",
  participation: "participation aux acquêts",
};

/**
 * ⚠ WHAT THE LINK KNOWS ABOUT THE REGIME, AND NOTHING MORE: its
 * `regime_matrimonial_libre` question has only three values (community,
 * separation, participation), the regime's FAMILY. The precise regime
 * (community of acquests by contract or without, universal...) is the one on
 * the principal's record (`regime_matrimonial`), and it may be missing there
 * when the deed does not say whether there is a contract (decision 13). The
 * notice says so; otherwise the manager read "aucun régime matrimonial n'est
 * posé" on the record then "régime : communauté de biens" on the link, and
 * saw a contradiction (measured on 6141, 15/09/2026).
 */
const REGIME_FAMILY_CAVEAT =
  "(le lien ne connaît que la famille du régime : communauté, séparation ou participation ; le régime précis est celui de la fiche du mandant)";

/**
 * A question's value, as text. The data record is read back as JSON
 * (`Record<string, unknown>`): only a SIMPLE value (text, number) is shown to
 * the manager, and anything else reads as an unset question, where
 * `String()` would have written "[object Object]".
 */
function answerText(value: unknown) {
  if (!value) return "";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") {
    return String(value);
  }
  return "";
}

/**
 * What the manager is told about the marriage details written at MyNotary:
 * "état civil du mariage : MONT-FICTIF (11990), le 2019-03-01", and the regime
 * when it is written ("régime du lien : séparation de biens"). When the deed
 * only gives the regime, the notice says so and names what is missing.
 *
 * Nothing more: the link is declared by the API since 15/09/2026, nothing is
 * left to attach by hand. A leftover reminder would have people re-enter
 * what has already gone out (lesson of 28/08/2026).
 */
export function marriageLinkNotice(questions: Record<string, unknown>) {
  const city = answerText(questions.ville_mariage);
  const date = answerText(questions.date_mariage);
  const code = answerText(questions.regime_matrimonial_libre);
  const regime = code ? (REGIME_PLAIN_LABEL[code] ?? code) : "";
  const country = answerText(questions.pays_mariage);
  // ⚠ THE COUNTRY'S SOURCE IS STATED (rule 16): "FR" inferred from the place's
  // postcode alone (decision 12) is not "FR" read in the label. The manager
  // must see which of the two went onto the link's data record.
  const countrySource = country ? marriageCountryCodeWithSource(city) : null;
  const countryNotice = country
    ? ` ; pays : ${country}${
        countrySource && countrySource.code === country && countrySource.origine === "code-postal"
          ? " (déduit du code postal du lieu)"
          : ""
      }`
    : "";
  // What the link also says since decision 14: the foreign-law regime as
  // text, the contract (and the named contract), the change.
  const foreignRegime = answerText(questions.regime_matrimonial_etranger);
  const foreignRegimeNotice = foreignRegime
    ? ` ; régime de droit étranger écrit en texte sur le lien : « ${foreignRegime} »`
    : "";
  const contract = answerText(questions.contrat_mariage);
  const contractNotary = answerText(questions.contrat_mariage_nom_notaire);
  const contractNotaryCity = answerText(questions.contrat_mariage_ville_notaire);
  const contractDate = answerText(questions.date_contrat_mariage);
  const namedContract = [
    contractNotary ? `reçu par Maître ${contractNotary}` : "",
    contractNotaryCity ? `notaire à ${contractNotaryCity}` : "",
    contractDate ? `le ${contractDate}` : "",
  ]
    .filter(Boolean)
    .join(", ");
  const contractNotice = contract ? ` ; contrat de mariage : ${contract}${namedContract ? ` (${namedContract})` : ""}` : "";
  const regimeChange = answerText(questions.changement_regime);
  const regimeChangeNotice = regimeChange ? ` ; changement de régime : ${regimeChange}` : "";
  const tail = `${countryNotice}${foreignRegimeNotice}${contractNotice}${regimeChangeNotice}`;
  if (!city && !date) {
    return regime
      ? `régime du lien écrit : ${regime} ${REGIME_FAMILY_CAVEAT} ; date et lieu du mariage non donnés par l'acte${tail}`
      : foreignRegime || contract || regimeChange
        ? `état civil du mariage : date et lieu non donnés par l'acte${tail}`
        : `état civil du mariage : rien${tail}`;
  }
  return `état civil du mariage : ${city}${city && date ? ", " : ""}${date ? "le " + date : ""}${
    regime ? ` ; régime du lien : ${regime} ${REGIME_FAMILY_CAVEAT}` : ""
  }${tail}`;
}
