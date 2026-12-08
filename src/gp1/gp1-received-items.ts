/**
 * THE STATE OF ITEMS RECEIVED FROM GP1: WHAT THE RECORD PROVIDES, AND WHAT IT
 * LEAVES OUT.
 *
 * The agency's request, 01/09/2026: "under the block of documents to receive,
 * create a state of the items received from GP".
 *
 * And its correction the same day, which motivated this module: I had written
 * that "only one thing does not come from the deed: is the property let". That
 * was wrong: "there are other things, like buy-to-let investment, the
 * high-demand zone, the rental permit, the rent freeze, etc."
 *
 * TWO SOURCES, TWO ROLES, NOT TO BE CONFUSED:
 *
 *   - The DEED says what the property IS: who holds it, whether it is a
 *     co-ownership, how old it is. It drives the DOCUMENT LIST.
 *   - GP1 says what the agency KNOWS of today's situation: is it let, at what
 *     rent, in a high-demand zone, under a rental permit, under rent control,
 *     bought as a rental investment. No deed says that.
 *
 * AND THESE ITEMS ARE DECLARED, NOT READ. They come from human input in GP1:
 * they guide, they do not prove. The screen must say so, otherwise a box
 * ticked by mistake in GP1 passes for an established fact and goes into the
 * mandate as is.
 */

import { isSamePerson } from "../owner-file/owner-identity-cross-check";
import { tightMarketZoneCategory } from "../geo/rental-regulation-zone-checks";

/**
 * GP1 NAMES A PERSON, THE DEED NAMES A COMPANY: IT IS A GP1 ERROR.
 *
 * The agency's finding, 11/09/2026, file 6963: GP1 named a person as owner while
 * the deed names a company, and the Kbis shows that person manages the owning
 * SCI. In that case, say there is an error in GP, that the owner is an SCI and
 * that the person entered in GP is its manager.
 *
 * THE DEED IS AUTHORITATIVE on who owns; the Kbis says who represents the
 * company. The hand-entered GP1 record put the manager in place of the
 * company: not a second principal but an error to fix in GP1, shown in red
 * under the box, without deciding anything in its place (rule 22).
 */
export type Gp1OwnerCompany = {
  /** The retained company name (Kbis, otherwise deed). */
  nom: string;
  /** Whoever signs for it, according to the Kbis; null until a Kbis is read. */
  gerant: { nom: string; qualite: string } | null;
  /** True when a Kbis was read (so a null `gerant` means 'no manager named'). */
  kbisLu: boolean;
};

export function gp1PrincipalError(gp1Name: string | null | undefined, company: Gp1OwnerCompany | null | undefined) {
  const person = (gp1Name ?? "").trim();
  const name = (company?.nom ?? "").trim();
  if (!person || !name) return null;
  // GP1 already carries the company itself: nothing to report.
  if (isSamePerson(person, name)) return null;

  const manager = company?.gerant ?? null;
  if (manager && isSamePerson(person, manager.nom)) {
    // The Kbis prints "Gérant" for a female manager too: we do not guess the
    // gender, we name the role and the person.
    return (
      `Erreur dans GP1 : d'après l'acte, le bien appartient à la société ${name}. ` +
      `${person} en assure la gérance d'après le Kbis (${manager.qualite}) : ` +
      `c'est la société qui est propriétaire et qui signe le mandat, représentée par ` +
      `cette personne. La fiche GP1 devrait porter la société.`
    );
  }
  if (manager) {
    return (
      `Erreur dans GP1 : d'après l'acte, le bien appartient à la société ${name}, ` +
      `et le Kbis nomme ${manager.nom} (${manager.qualite}) pour la représenter. ` +
      `${person} n'apparaît ni à l'acte ni au Kbis : à vérifier avant le mandat.`
    );
  }
  return (
    `Erreur dans GP1 : d'après l'acte, le bien appartient à la société ${name}, ` +
    `et ${person} n'y figure pas comme propriétaire. ` +
    (company?.kbisLu
      ? `Le Kbis lu ne nomme aucun gérant : ouvrez-le.`
      : `Vérifiez le Kbis : si ${person} en est le gérant, c'est la société qu'il faut porter dans GP1.`)
  );
}

export type Gp1ReceivedItem = {
  cle: string;
  libelle: string;
  /** The value as the manager will read it. Null = GP1 is silent. */
  valeur: string | null;
  /**
   * WHAT IS READ ON ITS OWN LINE, under the value.
   *
   * The agency's request, 05/09/2026: "put the name on one line and the address on
   * another." Both were glued in one string with a dash, so the line wrapped
   * anywhere, in the middle of a postcode or a town name.
   *
   * AND THE SEPARATOR WAS AN EM DASH, forbidden everywhere (rule 27). Removing
   * it and splitting the lines are the SAME fix.
   *
   * A FIELD RATHER THAN A LINE BREAK IN THE STRING: a newline in a value forces
   * every screen to know it must split it, and the first one that ignores it
   * glues everything back. Here the structure itself says there are two lines.
   */
  complement?: string | null;
  /**
   * WHERE THIS VALUE COMES FROM. The agency's rule 16: every displayed value
   * carries its source. An answer inferred from the town does not read like
   * one entered by a human in GP1: the former can be recomputed and proven,
   * the latter may be a box ticked by mistake.
   */
  origine?: "GP1" | "la commune" | null;
  /**
   * WHAT THIS ITEM DRIVES, when it drives something. That is what justifies
   * showing it rather than leaving it in the record.
   */
  consequence: string | null;
  /**
   * WHY IT IS MISSING, when it is. A GP1 silence is not a "no": it is an open
   * question, and the manager must ask it rather than guess.
   */
  siAbsent: string | null;
  /**
   * WHAT IS WRONG IN GP1, shown in red under the box (the agency, 11/09/2026, file
   * 6963: a manager entered in place of her SCI). The value stays as GP1
   * carries it; the alert says what the documents establish instead.
   */
  alerte?: string | null;
};

export type Gp1ReceivedItemsState = {
  elements: Gp1ReceivedItem[];
  /** Those GP1 does not carry: to request or to decide by hand. */
  manquants: Gp1ReceivedItem[];
  renseignes: number;
  total: number;
};

/**
 * A GP1 'NO' IS READ, BUT IT DRIVES NOTHING.
 *
 * The agency's request, 11/09/2026, on the 6587 screen: too much green made the
 * boxes hard to scan. Wherever the answer is no, write it in green to show it
 * was read, but grey the box to show it is not significant.
 *
 * Most boxes answered "no" and all were painted the same green
 * as the principal or the rent. The rule lives here, not in the screen, so the
 * standalone flow shares it the day it shows the same grid.
 */
export function isNegativeGp1Answer(value: string | null | undefined) {
  return (value ?? "").trim().toLowerCase() === "non";
}

/**
 * THE BOX SAYS WHICH OF THE TWO REGIMES APPLIES.
 *
 * The agency's order, 14/09/2026: the rental permit box covers two distinct cases,
 * the rental permit and the rental declaration. "No" is no for both; "yes"
 * must say "yes, rental permit" or "yes, rental declaration".
 *
 * A "no" requires at least one of the two GP1 columns to answer no and none
 * to answer yes; when GP1 is silent on both, the box stays empty (silence is
 * not a no). The "oui : ..." form keeps "oui" first so the screen reads it as
 * a positive answer.
 */
export function rentalAuthorizationRegime(permit: unknown, declaration: unknown) {
  const regimes = [
    permit === true ? "permis de louer" : null,
    declaration === true ? "déclaration de mise en location" : null,
  ].filter((r) => r !== null);
  if (regimes.length) return `oui : ${regimes.join(" et ")}`;
  if (permit === false || declaration === false) return "non";
  return null;
}

/** ' : Céline VERNET' (or ' : A, B'), empty when no name is known. */
function tenantNames(tenants: Array<{ prenom?: string | null; nom?: string | null }> | undefined) {
  const names = (tenants ?? []).map((l) => [l.prenom, l.nom].filter((x) => x && String(x).trim()).join(" ")).filter(Boolean);
  return names.length ? ` : ${names.join(", ")}` : "";
}

/** Returns 'oui'/'non' for a boolean, otherwise the value spelled out. */
function readable(v: unknown) {
  const s = String(v).trim();
  if (v === null || v === undefined) return null;
  if (typeof v === "boolean") return v ? "oui" : "non";
  return s === "" ? null : s;
}

/** An amount as GP1 gave it, followed by the euro sign. */
function inEuros(amount: unknown) {
  return `${String(amount)} €`;
}

/**
 * THE STATE OF WHAT GP1 PROVIDED, shown under the expected documents.
 *
 * @param decisions what the GP1 import set (see `importGp1File`)
 * @param property  the property's situation items, when known
 */
export function gp1ReceivedItems(
  decisions: Record<string, unknown>,
  property: {
    zoneTendue?: boolean | null;
    ville?: string | null;
    codePostal?: string | null;
    /** The let property's address, as the GP1 record carries it. */
    adresse?: string | null;
    /** The main principal's address: it appears on the mandate. */
    bailleurAdresse?: string | null;
    bailleurCodePostal?: string | null;
    bailleurVille?: string | null;
    /**
     * EVERY PRINCIPAL, EACH WITH THEIR ADDRESS. The agency's order, 04/09/2026: one
     * box per principal, each with their address below, then the let property's
     * address. Two owners both sign, and nothing says they live together.
     */
    mandants?: Array<{
      nom?: string | null;
      adresse?: string | null;
      codePostal?: string | null;
      ville?: string | null;
      /**
       * IS THEIR IDENTITY DOCUMENT IN THE FILE? The agency's finding, 11/09/2026, file
       * 6587: the sentence said the ID was expected while it was there. It was
       * STATIC, saying "expected" to everyone. The screen now passes what it
       * knows; `null` when not known yet (nothing read).
       */
      pieceIdentite?: "presente" | "absente" | null;
      /** How many sides are attached, to say 'front and back'. */
      facesLues?: number | null;
    }>;
    /**
     * THE OWNING COMPANY ACCORDING TO THE DEED, when the deed names one: it lets
     * us say that a person carried by GP1 is actually its manager (the agency,
     * 11/09/2026, file 6963). Null until the deed is read, or when the property
     * belongs to individuals.
     */
    societeDeLActe?: Gp1OwnerCompany | null;
    /**
     * WHERE 'LET' COMES FROM, AND WHETHER THE FILE RECORD CONTRADICTS IT (the agency,
     * 14/09/2026, file 6718: "marked not let from GP1, while it is let"). See
     * `Gp1FileImport.location`: GP1's tenant table prevails over the record's box,
     * and the box says so.
     */
    location?: {
      dApres: "table des locataires" | "fiche du dossier" | null;
      ficheContredite: boolean;
      locataires?: Array<{ prenom?: string | null; nom?: string | null }>;
    } | null;
  } = {}
) {
  /**
   * THE HIGH-DEMAND ZONE IS INFERRED FROM THE TOWN, AND WE INFER IT.
   *
   * The agency's question, 04/09/2026, on a screen that said "GP1 does not say,
   * inferred from the town": why not do it, since GP has the town?
   *
   * The agency was right: town AND postcode are present in every production
   * file checked, and the ministry's official list is already embedded (3,689
   * towns, decree 2013-392 as of 30/12/2025). On those files, every town got
   * an answer (high-demand, tourist and high-demand, or neither). NONE left
   * unanswered.
   *
   * WHAT WAS WRONG: this function ALREADY RECEIVED the town and ignored it,
   * while the screen said the computation should be done. Received, never read.
   *
   * GP1 KEEPS PRIORITY when it has answered: human input can carry local
   * knowledge the list lacks. The computation replaces nothing, it fills a
   * silence.
   *
   * AND THE TWO CATEGORIES ARE NOT EQUIVALENT. Category 1 brings the one-month
   * notice and rent increase control; category 2, "tourist and high-demand",
   * only has tax effects. Confusing them would announce a notice period that
   * does not apply.
   */
  const propertyCity = (property.ville ?? "").trim();
  const propertyPostcode = (property.codePostal ?? "").trim();

  /** A readable address line, without stray commas or spaces. */
  const addressLine = (street?: string | null, postcode?: string | null, city?: string | null) => {
    const parts = [(street ?? "").trim(), [(postcode ?? "").trim(), (city ?? "").trim()].filter(Boolean).join(" ")].filter(
      Boolean
    );
    return parts.length ? parts.join(", ") : null;
  };

  const propertyAddress = addressLine(property.adresse, property.codePostal, property.ville);

  /**
   * ONE BOX PER PRINCIPAL, EACH WITH ITS ADDRESS.
   *
   * The agency's order, 04/09/2026. A single box listing "Bastien MARTIN,
   * Odette MARTIN" followed by a "main principal's address" box suggested they
   * necessarily share a home.
   */
  /**
   * THIS ADDRESS IS NOT COMPARED WITH THE IDENTITY CARD'S.
   *
   * The agency stopped me on 04/09/2026: "THE ID CARD IS OFTEN AT THE WRONG
   * ADDRESS." A card is kept ten years and not renewed on each move: flagging
   * the gap would fire on most files, for nothing. GP1 carries the mandate
   * address.
   *
   * Same for matching the property's address: measured in production, it
   * really happens in GP1 (file 6312), and a landlord may well live in a home
   * they later let.
   */
  const principalItems: Gp1ReceivedItem[] = (property.mandants ?? [])
    .map((m, i) => {
      const name = (m?.nom ?? "").trim();
      if (!name) return null;
      const ownAddress = addressLine(m?.adresse, m?.codePostal, m?.ville);
      return {
        cle: `mandantGp1#${i}`,
        libelle: i === 0 ? "Mandant, d'après la fiche GP1" : `Mandant ${i + 1}, d'après la fiche GP1`,
        /**
         * THE NAME ALONE ON ITS LINE, THE ADDRESS ON ITS OWN. The agency's request,
         * 05/09/2026. Both were glued by an em dash (forbidden everywhere, rule 27)
         * in one string, which wrapped anywhere, mid-postcode.
         */
        valeur: name,
        complement: ownAddress,
        origine: "GP1" as const,
        /**
         * THE SENTENCE SAYS WHAT THE FILE CARRIES, NOT A FORMULA. Before 11/09/2026
         * it said "their ID is expected" to every principal, card read or not. On
         * 6587, Hugo BRUNET's card was read front AND back and the sentence still
         * asked for it.
         */
        consequence:
          (m?.pieceIdentite === "presente"
            ? `Il signe le mandat. Sa pièce d'identité est au dossier` + ((m?.facesLues ?? 0) >= 2 ? ", recto et verso." : ".")
            : m?.pieceIdentite === "absente"
              ? "Il signe le mandat, et sa pièce d'identité est attendue."
              : "Il signe le mandat.") + (ownAddress ? "" : " GP1 ne porte pas son adresse : elle figurera au mandat."),
        siAbsent: null,
        // A person carried by GP1 where the deed names a company: a GP1 error,
        // shown in red under the box (6963, 11/09/2026).
        alerte: gp1PrincipalError(name, property.societeDeLActe ?? null),
      } satisfies Gp1ReceivedItem;
    })
    .filter((e) => e !== null);
  const category = propertyCity && propertyPostcode ? tightMarketZoneCategory(propertyCity, propertyPostcode) : null;
  const inferredHighDemandZone =
    category === null
      ? null
      : category === 1
        ? "oui"
        : category === 2
          ? "non (zone touristique et tendue : effets fiscaux seuls)"
          : "non";
  const gp1HighDemandZone = readable(property.zoneTendue);

  const elements: Gp1ReceivedItem[] = [
    /**
     * WHAT GP1 KNOWS FROM THE FIRST SECOND, BEFORE ANY READING.
     *
     * The agency's order, 04/09/2026, on a screen warning that the title deed was not
     * read yet: take the items from GP (principals' names, their address, the
     * property's address) and "add these boxes at the top".
     *
     * THEY COME FIRST because they cost nothing and wait for nothing: the GP1
     * record carries them before any document is opened. That is the flow the agency set
     * on 03/09: start with what is read in GP, then what is read in documents.
     *
     * AND THEY ARE DECLARATIONS, NOT PROOF. The deed is authoritative on the
     * owners' identity; what GP1 carries here guides, it does not replace
     * reading the title.
     */
    /**
     * ONE BOX PER PRINCIPAL, THEN THE PROPERTY'S ADDRESS: the order the agency set on
     * 04/09/2026, which reads the way the mandate is drafted.
     */
    ...principalItems,
    ...(principalItems.length === 0
      ? [
          {
            cle: "mandantsGp1",
            libelle: "Les mandants, d'après la fiche GP1",
            valeur: null,
            consequence: null,
            siAbsent: "La fiche ne nomme aucun propriétaire : le titre devra le dire seul.",
          },
        ]
      : []),
    {
      cle: "adresseBienGp1",
      libelle: "Adresse du bien loué",
      valeur: propertyAddress,
      consequence: propertyAddress
        ? "C'est elle qui commande la zone tendue, l'encadrement des loyers et le permis de louer."
        : null,
      siAbsent: "Sans adresse, ni la zone tendue ni l'encadrement ne peuvent se déduire : " + "à compléter dans GP1.",
    },
    {
      cle: "bienActuellementLoue",
      libelle: "Le bien est-il actuellement loué ?",
      valeur: readable(decisions.bienActuellementLoue),
      // Rule 16: when the tenant table answers, the box names the table and the
      // tenant, not just "oui".
      complement:
        decisions.bienActuellementLoue === true && property.location?.dApres === "table des locataires"
          ? `d'après la table des locataires de GP1${tenantNames(property.location.locataires)}`
          : null,
      consequence:
        decisions.bienActuellementLoue === true
          ? "Le bail, l'état des lieux d'entrée et les pièces du locataire en place deviennent exigibles."
          : null,
      siAbsent:
        "GP1 ne le dit pas : la question doit être posée au bailleur, elle commande " + "toute une partie des pièces à réclamer.",
      // GP1 contradicts itself: its record says "not let", its table has a
      // tenant. The agency, 14/09/2026: an anomaly to report as a problem in GP data
      // so it gets fixed. Hence red, and named for what it is.
      alerte: property.location?.ficheContredite
        ? "Anomalie dans les données GP1 : la fiche du dossier dit « non loué » alors que sa " +
          `table des locataires porte ${tenantNames(property.location.locataires).replace(/^ : /, "") || "un locataire"}. ` +
          "Ce n'est pas normal : faites corriger la fiche du dossier dans GP1."
        : null,
    },
    {
      cle: "dispositifFiscal",
      libelle: "Achat en investissement locatif (dispositif fiscal)",
      valeur: readable(decisions.dispositifFiscal),
      consequence:
        decisions.dispositifFiscal === true
          ? "Un dispositif fiscal impose ses propres plafonds de loyer et de ressources du locataire, et une durée d'engagement : ils priment sur le loyer libre."
          : null,
      siAbsent:
        "Non renseigné dans GP1. À demander : un dispositif ignoré fait perdre " +
        "l'avantage fiscal au bailleur, et le mandat aurait fixé un loyer trop élevé.",
    },
    {
      cle: "zoneTendue",
      libelle: "Bien situé en zone tendue",
      valeur: gp1HighDemandZone ?? inferredHighDemandZone,
      origine: gp1HighDemandZone ? "GP1" : inferredHighDemandZone ? "la commune" : null,
      consequence:
        property.zoneTendue === true || category === 1
          ? `Préavis du locataire réduit à un mois, honoraires plafonnés, et encadrement du loyer de relocation à vérifier.${
              gp1HighDemandZone
                ? ""
                : ` Déduit de la commune de ${propertyCity} (${propertyPostcode}), liste officielle du ministère.`
            }`
          : category === 2
            ? `${propertyCity} est classée « touristique et tendue » : effets fiscaux seuls, PAS de préavis réduit ni d'encadrement de l'évolution des loyers.`
            : category === 0
              ? `${propertyCity} (${propertyPostcode}) ne figure pas dans la liste officielle des communes en zone tendue.`
              : null,
      siAbsent:
        "Ni GP1 ni la commune ne permettent de trancher : le code postal ou la " + "ville manquent dans la fiche du dossier.",
    },
    {
      cle: "permisLouerDeclare",
      libelle: "Permis de louer ou déclaration de mise en location",
      valeur: rentalAuthorizationRegime(decisions.permisLouerDeclare, decisions.declarationMiseEnLocationDeclaree),
      consequence:
        [
          decisions.permisLouerDeclare === true
            ? "Permis de louer : le bien ne peut pas être loué sans l'autorisation préalable de la commune, la pièce est à réclamer avant toute mise en location."
            : null,
          decisions.declarationMiseEnLocationDeclaree === true
            ? "Déclaration de mise en location : elle se dépose en mairie dans les quinze jours qui suivent la signature du bail, et le récépissé se garde au dossier."
            : null,
        ]
          .filter(Boolean)
          .join(" ") || null,
      siAbsent:
        "Non renseigné dans GP1. Les deux dispositifs dépendent de la commune et parfois du " +
        "quartier : à vérifier, une location sans autorisation ni déclaration est sanctionnée.",
    },
    {
      cle: "encadrementLoyerDeclare",
      libelle: "Encadrement du loyer (blocage)",
      valeur: readable(decisions.encadrementLoyerDeclare),
      consequence:
        decisions.encadrementLoyerDeclare === true
          ? "Le loyer ne peut pas dépasser le plafond de référence majoré, et tout complément de loyer doit être justifié."
          : null,
      siAbsent:
        "Non renseigné dans GP1. À trancher : un loyer fixé au-dessus du plafond " +
        "expose le bailleur à une action en réduction.",
    },
    {
      cle: "loyerMensuel",
      libelle: "Loyer hors charges",
      valeur: decisions.loyerMensuel ? inEuros(decisions.loyerMensuel) : null,
      consequence: null,
      siAbsent: "GP1 ne porte pas de loyer : il devra être saisi avant le mandat.",
    },
    {
      cle: "chargesMensuelles",
      libelle: "Provision pour charges",
      valeur: decisions.chargesMensuelles ? inEuros(decisions.chargesMensuelles) : null,
      consequence: null,
      siAbsent: "Non renseignée dans GP1.",
    },
    {
      cle: "typeBail",
      libelle: "Type de bail (nu ou meublé)",
      valeur: readable(decisions.typeBail),
      consequence: String(decisions.typeBail).toLowerCase().includes("meubl")
        ? "Un bail meublé impose les onze éléments de mobilier du décret : sans eux, il se requalifie en bail nu."
        : null,
      siAbsent: "Non renseigné : il commande la durée du bail et le dépôt de garantie.",
    },
    {
      cle: "proceduresEnCours",
      libelle: "Procédures en cours (travaux, contentieux)",
      valeur: readable(decisions.proceduresEnCours),
      consequence: decisions.proceduresEnCours
        ? "Une procédure en cours se reprend au mandat : elle engage l'agence si elle est tue."
        : null,
      siAbsent: null,
    },
  ];

  /**
   * ANYTHING THAT HAS NOT STATED ITS SOURCE COMES FROM GP1. That is every item
   * except the high-demand zone, the only one inferred from an official list.
   * Saying it once here beats repeating it nine times and forgetting one.
   */
  for (const e of elements) {
    if (e.origine === undefined) e.origine = e.valeur === null ? null : "GP1";
  }

  const filledCount = elements.filter((e) => e.valeur !== null).length;
  return {
    elements,
    /**
     * ONLY WHAT HAS A CONSEQUENCE IS FLAGGED AS MISSING. An unfilled pending
     * procedure means "there is none"; an undecided high-demand zone skews fees.
     */
    manquants: elements.filter((e) => e.valeur === null && e.siAbsent !== null),
    renseignes: filledCount,
    total: elements.length,
  };
}
