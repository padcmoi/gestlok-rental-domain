/**
 * WHAT IS MISSING TO DRAFT THE MANDATE, AND WHERE TO LOOK FOR IT.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * THE REVERSAL OF THE "GP OWNER FILE" MODULE (the agency, 2026-08-10)
 *
 * The standalone journey started from the documents: read everything, then see
 * what we had. Here we start from the file NUMBER. GP1 delivers what it holds,
 * and we only go to the DMS for what is MISSING.
 *
 * Hence this table: for each piece of information still absent, it says which
 * document natures carry it, and in which order to open them. Built by
 * matching the fields MyNotary requires against what GP1 carries
 * (docs/TABLE-CHAMPS-MANDAT.md remains the detailed reference).
 *
 * ⚠⚠ THE ORDER IS NOT A PRECEDENCE. It is a READING order: where to start to
 * find quickly. As soon as two documents answer DIFFERENTLY for the same field,
 * the module does not arbitrate - it shows both values, says where each comes
 * from, and has the right one ticked. When they agree, no question is asked.
 *
 * ⚠ THE DMS LABEL DECIDES NOTHING. It only chooses which document to open
 * first; the READING says what the document is. A document that does not match
 * its label is not kept for THIS requirement, but what it really is gets
 * recorded in the registry for the following requirements.
 * See `document-reading-registry.ts`.
 */

import {
  isDocumentAlreadyRead,
  documentReadingOrder,
  readingsOfKind,
  type DocumentKind,
  type DocumentReadingRegistry,
} from "../documents/document-reading-registry";
import { searchAllReadings } from "../documents/search-all-readings";
import { parseShareFractions, generalSharesFromChargeStatement } from "../title-deed/co-ownership-shares-check";
// ⚠ The designation of the entrusted property is COMPOSED from the lots (dwelling
// then attachments): it is written as such in no engine field.
import { entrustedPropertyDesignation } from "../mynotary/mynotary-lot-records";
// ⚠ The matrimonial regime is read by the submission's ONLY reader (decision 16 d).
import {
  regimeWordingFromStatement,
  readMatrimonialRegime,
  mandateMatrimonialRegime,
} from "../mynotary/mynotary-mandate-records";
import type { Decisions, TitleHolder, Lot } from "../owner-file/owner-file-types";

export type MandateRequirement = {
  cle: string;
  /** What the manager reads on screen. */
  libelle: string;
  /** The MyNotary fields this requirement feeds. */
  champsCibles: string[];
  /**
   * The document natures carrying the information, IN THE ORDER TO OPEN THEM.
   * Never an order of precedence.
   */
  natures: DocumentKind[];
  /**
   * True when the mandate cannot be sent without this information.
   * ⚠ "Blocking" does not mean "important": it means a mandate sent without it
   * would be unusable or open to challenge.
   */
  bloquant: boolean;
  /** What to do when no document carries it. Never "make it up". */
  siIntrouvable: string;
  /**
   * Can the reading engine already extract this information?
   * ⚠ When false, the field stays empty however the document is read. Hiding it
   * would send the manager looking for data nothing produces.
   */
  moteurSaitLire: boolean;
  /**
   * WHAT GP1 CARRIES OF IT, and how far it can be trusted.
   *
   * ⚠ A filled column is not established information. GP1 gives a surface
   * without saying which surface, an EPC class declared by the partner and not
   * read on the report, a yes/no for co-ownership that does not say which one.
   * `suffit` decides: when false, the column is shown as a hint, never as an
   * answer.
   */
  gp1?: {
    /** The columns, with their table when it is not the file. */
    colonnes: string[];
    suffit: boolean;
    /** Why it is not enough. Required when `suffit` is false. */
    reserve?: string;
  };
  /**
   * ⚠ BLOCKS ONLY IF THE PRINCIPAL IS A COMPANY (the agency's ruling, 2026-08-15:
   * the Kbis is only required when a company owns the property). A natural
   * person has no Kbis extract: keeping the requirement red for them would send
   * someone looking for a document that does not exist.
   *
   * Known from `acte.natureDetention`, which the deed carries - the deed is
   * enough, since it all has to be read anyway.
   */
  siSociete?: boolean;
  /**
   * ⚠⚠ ONLY ASKED IF THE PROPERTY IS IN CO-OWNERSHIP (the agency, 31/08/2026, file
   * 6312: a detached house, so no co-ownership, no managing agent, no shares,
   * why ask for the managing agent details?).
   *
   * The 6312 deed says "Une maison individuelle à usage d'habitation", a single
   * plot, no mention of co-ownership, and the engine had correctly read
   * `copropriete: false`. The screen still asked for the managing agent, its
   * registration and the shares: documents that do not exist.
   *
   * ⚠ THE EXCEPTION IS READ IN THE DEED, NOT GUESSED. A house can belong to a
   * horizontal co-ownership or an ASL; the deed then says so and `copropriete`
   * becomes true. As with "if company", the requirement STAYS while we do not
   * know: dropping it in doubt would decide there is no co-ownership.
   */
  siCopropriete?: boolean;
  /**
   * ⚠ READING THIS DOCUMENT IS ENOUGH, EVEN IF THE FIELD COMES BACK EMPTY.
   *
   * The agency's ruling: no mention in the deed means no easement. Empty is then an
   * ANSWER, not a gap - without this distinction the module would forever ask
   * for an easement that does not exist.
   */
  combleParLaLectureDe?: DocumentKind;
};

export const MANDATE_REQUIREMENTS: MandateRequirement[] = [
  {
    cle: "adresseBien",
    libelle: "Adresse complète du bien",
    champsCibles: ["bien.adresse", "fiche_copropriete.adresse", "lot_annexe.adresse"],
    natures: ["acte", "pno", "taxe", "ficheBien", "bail"],
    bloquant: true,
    siIntrouvable:
      "Le code postal est bloquant : sans lui, ni la zone tendue ni le plafond " +
      "d’honoraires du locataire ne peuvent être établis. On le demande au " +
      "gestionnaire. On ne le déduit JAMAIS du nom de la commune.",
    gp1: {
      colonnes: ["app_folder.address", "app_folder.zip_code", "app_folder.city"],
      suffit: true,
    },
    moteurSaitLire: true,
  },
  {
    cle: "surfaceHabitable",
    libelle: "Surface habitable, et la preuve que c’en est bien",
    champsCibles: ["bien.surface_habitable", "dpe.dpe_40_m2_statut"],
    // ⚠ THE EPC IS AUTHORITATIVE FOR THE SURFACE (the agency's ruling, 2026-08-15): the
    // measurement shown in the EPC can be used. It therefore comes first, before
    // the lease and the deed.
    //
    // ⚠ BEWARE OF THE DEVELOPER'S PLAN, which looks like a measurement without
    // being one. File 6381 files under "Diagnostic surface" a developer's sales
    // plan: it does show a "Surface habitable" room by room, but the flat was
    // sold off-plan (VEFA) - no measurement was possible at the plan's date, and
    // the plan says so itself ("for information only"). The
    // engine is right not to type it "diagnostic".
    natures: ["diagnostic", "bail", "acte"],
    bloquant: true,
    siIntrouvable:
      "Bloquant : la surface commande les honoraires plafonnés au m². Un écart " +
      "de plus d’un vingtième ouvre au locataire une baisse de loyer. ⚠ On " +
      "n’écrit jamais la surface GP1 au mandat sans qualification, et tout écart " +
      "avec elle est montré, jamais arbitré en silence.",
    gp1: {
      colonnes: ["app_folder.area"],
      suffit: false,
      reserve:
        "GP1 donne un nombre sans dire de quelle surface il s’agit. Habitable ? " +
        "Carrez ? Le mandat plafonne des honoraires au m² : une surface non " +
        "qualifiée est indéfendable.",
    },
    moteurSaitLire: true,
  },
  // ⚠ NO MORE "Carrez law area" REQUIREMENT since the evening of 16/08/2026
  // (the agency's decision: no need for 2 surfaces, the diagnostics one is enough).
  // The Carrez measurement is not required for a letting; the only surface of
  // the mandate is the living area, diagnostics first. The deed may still carry
  // acte.surfaceCarrez: the value goes nowhere, and the /carrez/ exclusion of the
  // search (surfaceHabitable VOCABULARY) stays, so it never poses as a living
  // area.
  {
    cle: "designationLots",
    libelle: "Désignation du logement et des annexes",
    champsCibles: ["bien.designation", "bien.numero_lot", "bien.nombre_piece", "lot_annexe.numero_lot", "lot_annexe.nature_bien"],
    natures: ["acte", "charges", "ficheBien", "bail"],
    bloquant: true,
    siIntrouvable:
      "Bloquant : MyNotary marque la désignation obligatoire. On la demande avec " +
      "l’acte. ⚠ On ne fabrique jamais une désignation à partir de numéros de lot " +
      "sans nature : c’est ainsi qu’une cave se retrouve louée à la place du " +
      "logement.",
    gp1: {
      colonnes: ["app_folder.annexes", "app_folder.location_type"],
      suffit: false,
      reserve:
        "« Cave, Garage » est une phrase libre : ni numéro de lot, ni nature " +
        "rattachée. MyNotary attend une désignation par lot.",
    },
    moteurSaitLire: true,
  },
  {
    cle: "copropriete",
    libelle: "Nom de la copropriété et immatriculation du syndicat",
    champsCibles: ["copropriete.residence_nom", "copropriete.numero_copropriete", "copropriete.residence_statut"],
    natures: ["acte", "charges"],
    bloquant: false,
    siCopropriete: true,
    siIntrouvable:
      "Demander au gestionnaire ou au syndic. Tant qu’aucun nom n’est lu, " +
      "`residence_statut` reste à non : GP1 dit que le bien est en copropriété, " +
      "il ne dit pas laquelle.",
    gp1: {
      colonnes: ["app_foldertypepropriete.copropriete"],
      suffit: false,
      reserve: "Un oui/non : GP1 ne dit pas QUELLE copropriété, ni son immatriculation.",
    },
    moteurSaitLire: true,
  },
  {
    cle: "syndic",
    libelle: "Le syndic : nom, courriel, téléphone",
    champsCibles: ["copropriete.syndic_nom", "copropriete.syndic_contact"],
    // ⚠ THE SERVICE CHARGE STATEMENT CARRIES THE MANAGING AGENT when GP1 lacks
    // it - precisely the example the agency used to set the process: you will not
    // always have the managing agent and the charges, but you will have a charge
    // statement where you can find them.
    natures: ["charges", "acte"],
    bloquant: false,
    siCopropriete: true,
    siIntrouvable:
      "Demander au gestionnaire. ⚠ Ne rien déduire du nom de la copropriété : " + "le syndic change, la copropriété non.",
    gp1: {
      colonnes: ["app_foldersyndic.syndic_name", "app_foldersyndic.syndic_email", "app_foldersyndic.syndic_phone"],
      suffit: true,
      reserve:
        "⚠ La table existe, mais elle est VIDE sur beaucoup de dossiers. La " +
        "couverture se juge dossier par dossier, jamais une fois pour toutes.",
    },
    moteurSaitLire: true,
  },
  {
    cle: "tantiemes",
    libelle: "Tantièmes de parties communes générales",
    champsCibles: ["copropriete.parties_communes_generales"],
    natures: ["acte", "charges"],
    bloquant: false,
    siCopropriete: true,
    siIntrouvable: "Laisser vide et le signaler. ⚠ On ne déduit JAMAIS des tantièmes d’un " + "montant de charges payées.",
    // ⚠ I HAD WRITTEN "the engine cannot read". THAT WAS WRONG, and inferred without
    // looking: the co-ownership shares module extracts the fractions from a text and
    // cross-checks them between the deed and the managing agent's statement.
    // The agency finds them by hand in both - the module must find them too.
    gp1: { colonnes: [], suffit: false, reserve: "GP1 ne porte aucun tantième." },
    moteurSaitLire: true,
  },
  {
    cle: "anneeConstruction",
    libelle: "Année d’achèvement de l’immeuble",
    champsCibles: ["fiche_copropriete.date_achevement"],
    natures: ["acte", "diagnostic", "bail"],
    bloquant: false,
    siIntrouvable:
      "Laisser vide et le dire. La fiche copropriété n’est pas envoyée à ce jour : " + "ce champ ne bloque pas le mandat.",
    gp1: { colonnes: [], suffit: false, reserve: "GP1 ne porte pas l’année d’achèvement." },
    moteurSaitLire: true,
  },
  {
    cle: "dpe",
    libelle: "Le DPE réellement lu : classes, consommation, validité",
    champsCibles: ["dpe.dpe_statut", "dpe.dpe_details_statut", "dpe.dpe_consommation_energetique", "dpe.dpe_emission_gaz"],
    natures: ["diagnostic"],
    bloquant: false,
    siIntrouvable:
      "⚠ Ne PAS poser `dpe_statut` à oui sur la seule classe déclarée par GP1 : " +
      "une déclaration du partenaire n’est pas une lecture. Demander le rapport.",
    gp1: {
      colonnes: ["app_folder.dpe", "app_folder.date_dpe", "app_folder.date_limit_dpe"],
      suffit: false,
      reserve:
        "⚠ Une classe DÉCLARÉE par le partenaire n’est pas une classe LUE. Le " +
        "rapport seul porte la consommation, les émissions et le numéro ADEME.",
    },
    moteurSaitLire: true,
  },
  {
    cle: "identiteMandant",
    libelle: "Identité du mandant : nom, prénoms, naissance, nationalité",
    champsCibles: [
      "bailleur.nom",
      "bailleur.informations_personnelles_date_naissance",
      "bailleur.ville_naissance",
      "bailleur.nationalite",
    ],
    natures: ["cni"],
    bloquant: true,
    siIntrouvable:
      "Bloquant : MyNotary marque ces champs obligatoires et ses contrôles " +
      "d’identité les attendent. Demander la pièce d’identité. ⚠ Ne jamais " +
      "reconstituer une identité depuis l’acte seul.",
    gp1: {
      colonnes: ["authentication_owner.first_name", "authentication_owner.last_name"],
      suffit: false,
      reserve:
        "Nom et prénoms seulement. Ni date, ni ville de naissance, ni " +
        "nationalité, que les contrôles d’identité de MyNotary attendent.",
    },
    moteurSaitLire: true,
  },
  {
    cle: "domicileMandant",
    libelle: "Adresse du DOMICILE du mandant",
    champsCibles: ["bailleur.adresse"],
    // ⚠ THE BANK DETAILS FIRST, ON PURPOSE: it is the most recent document of the
    // file. The deed may be twenty years old.
    natures: ["rib", "acte", "cni", "taxe"],
    bloquant: true,
    siIntrouvable:
      "Bloquant : le mandat désigne le mandant par son domicile. ⚠ Si deux " +
      "pièces donnent deux adresses différentes, on ne tranche pas : on montre " +
      "les deux et on fait cocher.",
    gp1: {
      colonnes: ["authentication_owner.address", "authentication_owner.zip_code", "authentication_owner.city"],
      suffit: true,
    },
    moteurSaitLire: true,
  },
  {
    cle: "professionMandant",
    libelle: "Profession du mandant",
    champsCibles: ["bailleur.informations_personnelles_profession"],
    natures: ["acte"],
    bloquant: false,
    siIntrouvable: "Demander au bailleur. Mieux vaut vide qu’inventé.",
    gp1: { colonnes: [], suffit: false, reserve: "GP1 ne porte pas la profession." },
    moteurSaitLire: true,
  },
  {
    cle: "regimeMatrimonial",
    libelle: "Situation et régime matrimonial du mandant",
    champsCibles: ["mandat.mandat_gestion_regime_matrimonial"],
    natures: ["acte"],
    bloquant: false,
    siIntrouvable:
      "Demander au bailleur. ⚠ Signaler que l’acte peut être ancien : un mariage, " +
      "un divorce ou un changement de régime postérieur ne s’y lit pas.",
    gp1: {
      colonnes: ["authentication_owner.regime_matrimonial", "authentication_owner.situation_familiale"],
      suffit: true,
    },
    moteurSaitLire: true,
  },
  {
    cle: "coMandants",
    libelle: "Autres propriétaires du bien, co-mandants",
    champsCibles: ["bailleur.co_mandants"],
    // ⚠⚠ TWO OWNERS = TWO PRINCIPALS (the agency, 27/08/2026). GP1 stores them in
    // `authentication_otherowner`, linked by `owner_id` and not by `folder_id`. No
    // document lists them reliably: the deed names the holders on the day of the
    // SALE, GP1 is kept up to date.
    natures: [],
    bloquant: false,
    siIntrouvable:
      "Le bien n’a qu’un seul propriétaire dans GP1. Si le mandat doit être " +
      "signé à plusieurs, le second propriétaire est à ajouter dans GP1.",
    gp1: { colonnes: ["authentication_otherowner.first_name", "authentication_otherowner.last_name"], suffit: true },
    moteurSaitLire: false,
  },
  {
    cle: "conjointMandant",
    libelle: "Nom du conjoint du mandant",
    champsCibles: ["bailleur.nom_conjoint"],
    // ⚠ NO DOCUMENT CARRIES IT reliably: the deed names the spouse if they were a
    // party to the sale, not if they married since, and our engine does not pick
    // it up. GP1 is the only source; its silence opens the question to the
    // manager. Declaring a document nature here would create a dead path: the
    // requirement would wait for a reading that never comes.
    natures: [],
    bloquant: false,
    siIntrouvable:
      "Demander au bailleur. MyNotary le réclame dès que la situation est " +
      "« marié » : le mandat imprime alors « marié(e) à ______ ».",
    gp1: { colonnes: ["authentication_owner.nom_conjoint"], suffit: true },
    moteurSaitLire: false,
  },
  {
    cle: "acquisitionEtNotaire",
    libelle: "Date d’acquisition et notaire ayant reçu l’acte",
    champsCibles: ["mandat.mandat_gestion_date_acquisition", "mandat.mandat_gestion_notaire_acquisition_nom"],
    natures: ["acte"],
    bloquant: false,
    siIntrouvable:
      "Demander l’acte, ou à défaut la date et l’office au bailleur. Laisser vide " +
      "plutôt qu’approximer : ces deux champs identifient l’origine de propriété.",
    gp1: {
      colonnes: [],
      suffit: false,
      reserve: "GP1 ne porte ni la date d’acquisition ni l’office notarial.",
    },
    moteurSaitLire: true,
  },
  {
    cle: "teom",
    libelle: "Taxe d’ordures ménagères récupérable, et son montant",
    champsCibles: ["charges.charges_teom", "charges.charges_teom_montant"],
    natures: ["taxe"],
    bloquant: false,
    siIntrouvable:
      "Laisser `charges_teom` à non et le DIRE. ⚠ Jamais 0 € par défaut : un zéro " +
      "muet ferait croire que la taxe n’est pas récupérable.",
    gp1: { colonnes: [], suffit: false, reserve: "GP1 ne porte pas la TEOM récupérable." },
    moteurSaitLire: true,
  },
  {
    cle: "chargesRecuperables",
    libelle: "Postes de charges récupérables et leurs intitulés",
    champsCibles: ["charges.mandat_gestion_partie_commune", "charges.mandat_gestion_partie_commune_liste"],
    natures: ["charges", "bail"],
    bloquant: false,
    /**
     * ⚠ THIS REQUIREMENT STAYS IN SOLE OWNERSHIP, and it is not an oversight.
     *
     * A detached house also has recoverable charges (water, household waste):
     * dropping them would remove a lease clause. A test pins it
     * (`mandate-requirements-detached-house-6312.test.ts`).
     *
     * ⚠ WHAT CHANGES IS THE ANSWER, NOT THE QUESTION. When the property is not in
     * co-ownership, there are NO common-area charges: that is an answer - "none" -
     * not a gap. The screen says so in green instead of leaving an orange "Not
     * provided" that would never be filled (the agency, 01/09/2026: orange suggests an
     * error). See `blocsSynthese` in the file screen.
     */
    siIntrouvable:
      "À défaut de décompte, citer les postes que GP1 porte - en disant que ce " +
      "sont des postes déclarés, pas un décompte lu.",
    gp1: {
      colonnes: ["app_foldercharges.*", "app_folder.rent_charges_options"],
      suffit: false,
      reserve:
        "Des postes DÉCLARÉS avec leurs montants, pas un décompte de syndic " + "lu. À citer comme tels, jamais comme un relevé.",
    },
    moteurSaitLire: true,
  },
  // ⚠ "Current letting: tenant, rent, deposit, term" REMOVED on 17/08/2026:
  // duplicate of "Is the property currently let?" (the agency: these 2 boxes are the
  // same). Both asked the same question in two places and answered "no" one
  // after the other. The current-lease question and its fields (tenant, rent,
  // deposit, term) will come back UNDER the "yes" answer, as in the standalone
  // journey.
  {
    cle: "meubleEtTypeBail",
    libelle: "Location nue ou meublée, et type de bail",
    champsCibles: ["bien.meublee_statut", "mandat.meublee_statut", "mandat.mandat_location_89"],
    natures: ["bail", "edl"],
    bloquant: true,
    siIntrouvable:
      "Bloquant : MyNotary marque `meublee_statut` obligatoire et " + "`mandat_location_89` en dépend. Demander au gestionnaire.",
    gp1: {
      colonnes: ["app_folder.type_of_lease"],
      suffit: false,
      reserve: "Le libellé n’est pas toujours reconnu, et le meublé se prouve par " + "l’inventaire annexé au bail.",
    },
    moteurSaitLire: true,
  },
  /* ══════════════════════════════════════════════════════════════════════
     ADDED ON 2026-08-15, TAKING OVER THE ORIGINAL ENGINE

     ⚠ THIS MODULE DERIVES FROM THE STANDALONE JOURNEY, and must take over ALL
     its rules and ALL its reading analyses (the agency's instruction). The table
     had been written from a summary document and not from the extractors: 89
     fields the engine can read were missing, including the whole Kbis extract -
     while many files are companies.
     ══════════════════════════════════════════════════════════════════════ */
  {
    cle: "societeMandante",
    libelle: "La société mandante : raison sociale, forme, SIREN, siège, gérant",
    champsCibles: [
      "bailleur_morale.denomination",
      "bailleur_morale.forme_juridique",
      "bailleur_morale.siren",
      "bailleur_morale.capital",
      "bailleur_morale.siege",
      "bailleur_morale.representant",
    ],
    natures: ["kbis", "acte"],
    // ⚠ BLOCKING, BUT ONLY IF THE PRINCIPAL IS A COMPANY. The 6158 mandate names
    // "La Société MIRABEL, SCI au capital de 2 000 euros, RCS DIJON 876 543 216,
    // représentée par Monsieur MOKRANI Yann, Gérant": without these details it does
    // not identify its signatory. But a natural person has no Kbis extract, and
    // asking for one would send someone looking for a document that does not exist.
    bloquant: true,
    siSociete: true,
    siIntrouvable:
      "Demander l’extrait Kbis ou les statuts. ⚠ Ne JAMAIS reconstituer une " +
      "société depuis l’acte seul : il nomme le propriétaire du jour de la " +
      "vente, pas le gérant du jour du mandat.",
    gp1: {
      colonnes: ["app_folder.status_societe"],
      suffit: false,
      reserve: "GP1 ne porte que le FICHIER des statuts, pas les mentions elles-mêmes.",
    },
    moteurSaitLire: true,
  },
  {
    cle: "coordonneesBancaires",
    libelle: "Le compte sur lequel reverser les loyers",
    champsCibles: ["mandat.iban", "mandat.bic"],
    natures: ["rib"],
    bloquant: false,
    siIntrouvable:
      "Demander le RIB. ⚠ Le mandat prévoit un reversement PAR VIREMENT : sans " + "IBAN, il est signé mais inapplicable.",
    gp1: { colonnes: [], suffit: false, reserve: "GP1 ne porte pas les coordonnées bancaires." },
    moteurSaitLire: true,
  },
  {
    cle: "numeroFiscal",
    libelle: "Numéro fiscal du local",
    champsCibles: ["bien.numero_fiscal"],
    natures: ["ficheBien", "taxe"],
    bloquant: false,
    siIntrouvable:
      "Laisser vide. ⚠ L’avis de taxe foncière ne le porte PAS : seule la fiche " +
      "« informations sur un bien » de la DGFiP l’a.",
    gp1: {
      colonnes: ["app_folder.identifiant_fiscal"],
      suffit: true,
      reserve: undefined,
    },
    moteurSaitLire: true,
  },
  {
    cle: "referencesCadastrales",
    libelle: "Références cadastrales : section et numéro de parcelle",
    champsCibles: ["bien.references_cadastrales"],
    natures: ["acte", "ficheBien"],
    bloquant: false,
    siIntrouvable: "Demander l’acte. Elles n’existent nulle part ailleurs dans le dossier.",
    gp1: { colonnes: [], suffit: false, reserve: "GP1 ne porte pas le cadastre." },
    moteurSaitLire: true,
  },
  {
    cle: "equipementsLogement",
    /**
     * ⚠⚠ RENAMED ON 09/09/2026, ON THE AGENCY'S ORDER: in block 02 (the property), the
     * box "Équipements du logement et parties communes" becomes ÉQUIPEMENTS
     * PRIVATIFS DU LOGEMENT.
     *
     * ⚠ IT IS NOT JUST A LABEL: the old name mixed two things with neither the
     * same owner nor the same obligations. A PRIVATE gas boiler requires the
     * landlord to provide the indoor installation diagnostic; a SHARED boiler
     * belongs to the building and requires nothing of the kind. Common equipment
     * now has its own box, at co-ownership level (block 03).
     */
    libelle: "Équipements privatifs du logement",
    champsCibles: ["bien.equipements", "mandat.mandat_gestion_partie_commune"],
    natures: ["bail", "diagnostic", "acte"],
    bloquant: false,
    siIntrouvable: "Laisser vide plutôt que d’énumérer au hasard : le mandat engage sur ce " + "qu’il décrit.",
    gp1: { colonnes: [], suffit: false, reserve: "GP1 ne détaille pas les équipements." },
    moteurSaitLire: true,
  },
  /**
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠⚠ SHARED EQUIPMENT, AT CO-OWNERSHIP LEVEL.
   * ═══════════════════════════════════════════════════════════════════════════
   *
   * ⚠⚠ THE AGENCY'S REQUEST, 09/09/2026: a SHARED gas boiler goes into "équipements
   * collectifs", a box created in block 03 of screen 3, at co-ownership level.
   * That block also lists the shared equipment deduced from the charge statement
   * or the EPC: cold water, hot water, gas boiler heating, oil boiler heating,
   * etc.
   *
   * ⚠ WHAT IS AT STAKE: a PRIVATE gas boiler requires the indoor gas
   * installation diagnostic, a SHARED one does not. Mixing them up asks for a
   * document that is not due, or hides one that is.
   *
   * ⚠ The full deduction (charge statement items included) lives in
   * `shared-building-equipment.ts`; the paths below are what the documents
   * THEMSELVES DECLARE as shared.
   */
  {
    cle: "equipementsCollectifs",
    libelle: "Équipements collectifs de l’immeuble",
    champsCibles: ["mandat.mandat_gestion_partie_commune_liste"],
    natures: ["bail", "diagnostic", "charges"],
    bloquant: false,
    /**
     * ⚠⚠ ONLY ASKED IF THE PROPERTY IS IN CO-OWNERSHIP, like the managing agent and
     * the shares next to it. The agency's finding, 11/09/2026, file 6587 (villa in
     * sole ownership): the screen said on one side the property is in SOLE
     * OWNERSHIP, so no managing agent and no charge statement, and on the other
     * asked for the building's shared equipment, "read without result". Incoherent.
     *
     * There is no shared building: the question is moot and is not asked. The box
     * was created on 09/09 without this flag, while its three neighbours in block
     * 03 have carried it since 31/08.
     */
    siCopropriete: true,
    siIntrouvable:
      "Laisser vide plutôt que d’énumérer au hasard : un équipement commun " +
      "annoncé à tort change les charges récupérables du locataire.",
    gp1: {
      colonnes: [],
      suffit: false,
      reserve: "GP1 ne détaille pas les équipements de la copropriété.",
    },
    moteurSaitLire: true,
  },
  {
    cle: "servitudes",
    libelle: "Servitudes et mentions particulières de l’acte",
    champsCibles: ["bien.servitudes"],
    natures: ["acte"],
    bloquant: false,
    // ⚠ NO MENTION IN THE DEED MEANS NO EASEMENT (the agency's ruling, 2026-08-15).
    // Reading the deed is therefore enough, even if it says nothing: empty is an
    // answer here. Without this rule the module would forever ask for an easement
    // that does not exist.
    combleParLaLectureDe: "acte",
    siIntrouvable:
      "Tant que l’acte n’a pas été lu, on ne déclare rien : ce serait affirmer " +
      "à la place du bailleur. Une fois l’acte lu, son silence vaut absence.",
    gp1: { colonnes: [], suffit: false, reserve: "GP1 ne porte pas les servitudes." },
    moteurSaitLire: true,
  },
  {
    cle: "pno",
    libelle: "Assurance propriétaire non occupant en cours",
    champsCibles: ["mandat.mandat_gestion_pno", "mandat.mandat_gestion_pno_approuve"],
    natures: ["pno"],
    bloquant: false,
    siIntrouvable:
      "⚠ Ne rien conclure. Attention au décalage : MyNotary ne demande pas si un " +
      "contrat EXISTE, mais si une PNO a été PROPOSÉE et si le bailleur y a " +
      "adhéré. Une attestation déposée ne répond ni à l’une ni à l’autre.",
    gp1: { colonnes: [], suffit: false, reserve: "GP1 ne porte aucun contrat PNO." },
    moteurSaitLire: true,
  },

  /* ══════════════════════════════════════════════════════════════════════
     THE STANDALONE JOURNEY FIELDS THAT WERE MISSING HERE (the agency, 2026-08-16)

     "Other boxes planned in the standalone version are in GP, such as whether
     the property was let in the last 18 months, or whether it is let. Take over
     everything you had in the standalone version, all fields must be present."

     ⚠ THESE VALUES ARE IN GP1, AND THE COLUMNS BELOW ARE THOSE `gp1-file-import.ts`
     ALREADY READS - not guessed names. The module held them without showing
     them: they reached `reprise.decisions` and stopped there, lacking a
     requirement to bring them to the screen.
     ══════════════════════════════════════════════════════════════════════ */
  {
    cle: "bienActuellementLoue",
    libelle: "Le bien est-il actuellement loué ?",
    champsCibles: ["mandat.bien_loue"],
    natures: [],
    bloquant: false,
    siIntrouvable:
      "À demander au gestionnaire. ⚠ GP1 a trois colonnes qui en parlent et " +
      "elles ne disent pas la même chose : seule `tenant_id` prouve qu’un " +
      "locataire est rattaché, les autres marquent une étape du parcours.",
    gp1: { colonnes: ["app_folder.tenant_id", "app_folder.already_rented"], suffit: true },
    moteurSaitLire: false,
  },
  {
    cle: "loyerMensuel",
    libelle: "Loyer mensuel hors charges",
    champsCibles: ["mandat.loyer_hc"],
    natures: [],
    bloquant: false,
    siIntrouvable: "Le loyer est saisi dans GP1 à l’estimation. À demander si absent.",
    gp1: { colonnes: ["app_folder.rent_price_excluding_charges"], suffit: true },
    moteurSaitLire: false,
  },
  {
    cle: "chargesMensuelles",
    libelle: "Charges mensuelles, et leur mode d’appel",
    champsCibles: ["mandat.charges", "mandat.charges_mode"],
    natures: [],
    bloquant: false,
    siIntrouvable:
      "Provision ou forfait : les deux n’engagent pas pareil (une provision se " +
      "régularise, un forfait non). À demander si GP1 est muet.",
    gp1: {
      colonnes: ["app_folder.rent_charges_price", "app_folder.rent_charges_options"],
      suffit: true,
    },
    moteurSaitLire: false,
  },
  {
    cle: "depotGarantie",
    libelle: "Dépôt de garantie du futur bail (€)",
    champsCibles: ["mandat.depot_garantie"],
    natures: [],
    bloquant: false,
    siIntrouvable:
      "La règle légale calcule (1 mois de loyer hors charges en location " +
      "nue, 2 mois en meublé, aucun dépôt en bail mobilité) et GP1 porte " +
      "parfois la règle du dossier (type_of_lease_choice). La case est " +
      "pré-remplie par ce calcul : corrigez si le dossier en a décidé " +
      "autrement.",
    // ⚠ DELIBERATELY NEVER "covered": the box must stay visible and editable
    // (the agency's request of 25/08/2026, right after the rent and charges amount).
    // The GP1 column is for PRE-FILLING, not for closing the question: the mandate
    // printed a blank deposit while everyone thought it was computed.
    gp1: {
      colonnes: ["app_folder.type_of_lease_choice"],
      suffit: false,
      reserve:
        "La colonne porte la RÈGLE (« 2 mois de loyer hors charges »), pas le " +
        "montant : elle pré-remplit la case, elle ne ferme pas la question.",
    },
    moteurSaitLire: false,
  },
  {
    cle: "permisLouer",
    libelle: "Le bien est-il soumis à permis de louer ?",
    champsCibles: ["bien.permis_de_louer"],
    natures: [],
    bloquant: false,
    siIntrouvable:
      "Déclaration du bailleur : les tables ne connaissent pas les périmètres " +
      "infra-communaux. À confirmer par le gestionnaire.",
    gp1: { colonnes: ["app_folder.permis_louer"], suffit: true },
    moteurSaitLire: false,
  },
  {
    cle: "encadrementLoyer",
    libelle: "Le bien est-il en zone d’encadrement des loyers ?",
    champsCibles: ["bien.encadrement_loyer"],
    natures: [],
    bloquant: false,
    siIntrouvable: "Déclaration du bailleur, à recouper avec la table des communes encadrées.",
    gp1: { colonnes: ["app_folder.encadrement_loyer"], suffit: true },
    moteurSaitLire: false,
  },
  {
    cle: "dispositifFiscal",
    libelle: "Le bien est-il sous dispositif fiscal (Pinel, Duflot…) ?",
    champsCibles: ["mandat.dispositif_fiscal"],
    natures: [],
    bloquant: false,
    siIntrouvable:
      "Un dispositif impose des plafonds de loyer et de ressources : le taire " + "ferait signer un bail irrégulier. À demander.",
    gp1: { colonnes: ["app_folder.pinel"], suffit: true },
    moteurSaitLire: false,
  },
  {
    cle: "proceduresEnCours",
    libelle: "Procédures en cours sur le bien ou le locataire",
    champsCibles: ["mandat.procedures"],
    natures: [],
    bloquant: false,
    siIntrouvable: "Champ libre de GP1. Vide = aucune procédure signalée.",
    gp1: { colonnes: ["app_folder.procedures_en_cours"], suffit: true },
    moteurSaitLire: false,
  },
];

/** A requirement, and its state for this file. */
export type MandateRequirementState = {
  besoin: MandateRequirement;
  /** True when GP1 or a reading already provided the information. */
  couvert: boolean;
  /** Where the coverage comes from, for display. Null when nothing carries it. */
  origine?: "gp1" | "piece" | null;
  // (The "aConfirmer" flag lived from 16/08 to the evening of 16/08: the
  // one-glance confirmation window was useless (the agency) and locked validation.
  // Removed with its lock; the ADEME lesson of 14/08 is still carried by the
  // format checks and the "doubtful" input requests.)
};

/**
 * WHAT GP1 REALLY COVERS, before opening any document.
 *
 * ⚠⚠ THREE REQUIREMENTS OUT OF EIGHTEEN, DELIBERATELY STRICT. GP1 carries many
 * more columns - but a filled column is not established information:
 *
 *  - the SURFACE exists (as on 6381) without saying which surface.
 *    Living area? Carrez? The mandate caps fees per m²: writing an
 *    unqualified surface means billing on a figure that cannot be defended.
 *  - the EPC CLASS is declared by the partner. A declaration is not a
 *    reading; only the report carries the consumption and the validity.
 *  - CO-OWNERSHIP is a yes/no. It does not say which one, nor its
 *    registration.
 *  - the LEASE TYPE and the RENT exist, but GP1 has a single rent column and
 *    does not say whether it is the current lease or the expected one.
 *
 * Marking these requirements "covered" would skip their reading and fill the
 * mandate with unverifiable values. Doubt costs a reading; overconfidence
 * costs a wrong mandate.
 */
export function mandateRequirementStatesFromGp1(
  takeover: {
    bailleur: {
      adresse: string | null;
      codePostal?: string | null;
      regimeMatrimonial: string | null;
      nomConjoint?: string | null;
    };
    /** The other owners: they are principals, not spouses. */
    coBailleurs?: Array<{ prenom?: string | null; nom?: string | null }> | null;
    bien: { codePostal: string | null; adresse: string | null };
  },
  /**
   * The raw rows of the related tables, for the requirements GP1 covers only
   * SOMETIMES.
   *
   * ⚠⚠ COVERAGE IS JUDGED FILE BY FILE. A table can be filled here and empty in
   * the next file: the managing agent is filled in on 6209, it will be missing
   * elsewhere, and the charge statement then carries it. Freezing "GP1 covers
   * the managing agent" would send a mandate without one wherever the box is
   * empty.
   */
  attachments?: {
    syndic?: { nom?: string | null } | null;
    /**
     * ⚠ "In principle it is in GP, but if not, read the DGFiP sheet and fill it
     * in" (the agency). The column is therefore judged on THIS file, like the
     * managing agent.
     */
    identifiantFiscal?: string | null;
    /**
     * The decisions taken over from GP1 (rent, charges, let property, permit...).
     *
     * ⚠ ADDED ON 16/08/2026 (audit): seven requirements declared "GP1 is enough"
     * were NEVER marked covered, and the screen asked again for a rent GP1 had
     * just given in the same pass, then threw the input away. For these notions
     * NO document exists: GP1 is the only source, and only its silence opens the
     * question to the manager.
     */
    decisions?: Partial<Decisions> | null;
  }
) {
  const d = attachments?.decisions;
  const covers: Record<string, boolean> = {
    // ⚠ THE ADDRESS IS ONLY COVERED IF THE POSTCODE IS THERE. Without it, neither
    // the high-demand zone nor the tenant fee cap can be computed - and it is
    // never inferred from the town name.
    adresseBien: Boolean(takeover.bien.adresse?.trim() && takeover.bien.codePostal?.trim()),
    domicileMandant: Boolean(takeover.bailleur.adresse?.trim()),
    regimeMatrimonial: Boolean(takeover.bailleur.regimeMatrimonial?.trim()),
    conjointMandant: Boolean(takeover.bailleur.nomConjoint?.trim()),
    coMandants: Boolean(takeover.coBailleurs?.length),
    syndic: Boolean(attachments?.syndic?.nom?.trim()),
    numeroFiscal: Boolean(attachments?.identifiantFiscal?.trim()),
    // ── The notions only the GP1 record carries: covered as soon as it
    // answers, a question to the manager otherwise. A FALSE boolean is an answer
    // (the property is not let); only undefined is silence.
    bienActuellementLoue: d?.bienActuellementLoue !== undefined,
    loyerMensuel: Boolean(d?.loyerMensuel?.trim()),
    chargesMensuelles: Boolean(d?.chargesMensuelles?.trim()),
    permisLouer: d?.permisLouerDeclare !== undefined,
    encadrementLoyer: d?.encadrementLoyerDeclare !== undefined,
    dispositifFiscal: d?.dispositifFiscal !== undefined && d?.dispositifFiscal !== null,
    // An empty free-text field means "no procedure reported": covered.
    proceduresEnCours: d !== undefined && d !== null,
    // The GP1 lease type only covers if it was RECOGNISED (unfurnished/furnished).
    meubleEtTypeBail: d?.typeBail === "nu" || d?.typeBail === "meuble",
  };

  return MANDATE_REQUIREMENTS.map((requirement) => ({
    besoin: requirement,
    couvert: covers[requirement.cle] === true,
    origine: covers[requirement.cle] === true ? ("gp1" as const) : null,
  }));
}

/**
 * A document to open, and what is expected from it.
 *
 * ⚠ `besoins` carries SEVERAL: a document opened for the address also yields
 * the designation, the notary and the matrimonial regime. That is the whole
 * point of the registry - and why a file is read in a few documents rather
 * than all of them.
 */
export type MandateReadingStep = {
  documentId: string;
  libelleGed: string;
  /** The requirement keys this reading can serve. */
  besoins: string[];
  /**
   * True for the deed, opened first whatever happens.
   *
   * ⚠ IT IS NOT A REQUIREMENT, AND MUST NOT BE DISGUISED AS ONE. A first version
   * put the string "acte" in `besoins`: the screen, finding it in no label,
   * displayed it as is - "Attendu : acte".
   */
  ancrage?: boolean;
};

/**
 * IN WHICH ORDER TO OPEN THE DOCUMENTS, for the uncovered requirements only.
 *
 * Requirements are walked in table order - blocking ones first - and for each
 * its candidate documents are added in ITS order, skipping those already
 * planned. A document serving several requirements therefore appears once, at
 * its earliest position.
 *
 * ⚠ NO DOCUMENT ALREADY READ APPEARS. The registry kept what it carries:
 * reopening it would mean paying to learn it again.
 */
export function mandateReadingPlan(
  states: MandateRequirementState[],
  registry: DocumentReadingRegistry,
  available: Array<{ documentId: string; libelle: string }>,
  /**
   * False (default): only open documents whose LABEL announces an expected
   * nature. True: open the others too.
   *
   * ⚠⚠ THIS SETTING IS THE WHOLE DIFFERENCE BETWEEN THIS MODULE AND "READ
   * EVERYTHING". On file 6381 the first version planned to read every document -
   * the whole file, while the module exists precisely to open only what is missing. The
   * label PROVES nothing, but it GUIDES: start with it, and only widen to the
   * remaining documents if a requirement stays empty.
   */
  widen = false
) {
  const byDocument = new Map<string, MandateReadingStep>();
  const labelOf = new Map(available.map((d) => [d.documentId, d.libelle]));

  /* ══════════════════════════════════════════════════════════════════════
     ⚠⚠ THE DEED FIRST, ALWAYS.

     The agency, 2026-08-15: in the original engine everything started from the
     deed; that still holds, the deed contains very strong elements.

     It is not one source among others, it is the anchor:
      - it says whether the principal is a natural person or a company, hence
        whether the Kbis is required - a question asked BEFORE knowing what to open;
      - it carries the address, the lots, the land register, the holders, the
        acquisition date, the notary, the co-ownership, the easements;
      - and the three cross-check rules of the original engine compare all the
        other documents AGAINST IT.

     Reading it second, when another requirement happened to bring it in, would
     make the reading order depend on the luck of the labels.
     ══════════════════════════════════════════════════════════════════════ */
  // ⚠ BUT ONLY IF THERE IS SOMETHING TO LOOK FOR. The deed is where reading
  // starts, not a ritual: when everything is already covered, opening it would
  // mean paying to learn nothing.
  const stillToFind = states.some((e) => !e.couvert);
  const { prometteurs: deeds } = documentReadingOrder(registry, available, "acte");
  const firstDeed = stillToFind ? deeds[0] : undefined;
  if (firstDeed) {
    byDocument.set(firstDeed, {
      documentId: firstDeed,
      libelleGed: labelOf.get(firstDeed) ?? "",
      besoins: [],
      ancrage: true,
    });
  }

  for (const { besoin: requirement, couvert: covered } of states) {
    if (covered) continue;
    for (const nature of requirement.natures) {
      const { prometteurs: promising, autres: others } = documentReadingOrder(registry, available, nature);
      for (const documentId of widen ? [...promising, ...others] : promising) {
        const existing = byDocument.get(documentId);
        if (existing) {
          if (!existing.besoins.includes(requirement.cle)) existing.besoins.push(requirement.cle);
        } else {
          byDocument.set(documentId, {
            documentId,
            libelleGed: labelOf.get(documentId) ?? "",
            besoins: [requirement.cle],
          });
        }
      }
    }
  }

  return [...byDocument.values()];
}

/* ══════════════════════════════════════════════════════════════════════════
   WHAT THE READINGS ACTUALLY FILLED

   ⚠⚠ OPENING A DOCUMENT IS NOT GETTING THE INFORMATION. A deed read whose
   surface comes back empty does not cover the surface requirement. Counting the
   reading as coverage would make the file look complete and send empty fields
   to the mandate - the "silent 0 €", transposed.

   ⚠ FIELD NAMES ARE TAKEN FROM THE ENGINE, never guessed. That is the MyNotary
   trap: an unknown identifier raises no error, it is ignored, and the gap
   stays invisible.
   ══════════════════════════════════════════════════════════════════════════ */

/** Is a value really there? Neither null, nor empty, nor a silent zero. */
function isFilled(v: unknown) {
  if (v === null || v === undefined) return false;
  if (typeof v === "string") return v.trim().length > 0;
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === "number") return Number.isFinite(v);
  if (typeof v === "object") return Object.values(v).some(isFilled);
  return Boolean(v);
}

/**
 * Follows a path in the extracted fields, GOING THROUGH ARRAYS.
 *
 * ⚠⚠ WITHOUT THIS, THE DIAGNOSTIC SURFACE WAS INVISIBLE. The path
 * `diagnostics.diagnosticsPresents.surfaceMesuree` hits an ARRAY of
 * diagnostics: an object walk returns `undefined` and says nothing. The
 * Boutin surface - the most reliable of all - was therefore never offered,
 * from the day I put it first among the sources. Seen on screen on 6273.
 *
 * Returns a LIST: an array of three diagnostics can carry three values, and
 * keeping only one would choose in place of the manager.
 */
function readAll(fields: object, path: string) {
  let level: unknown[] = [fields];
  for (const key of path.split(".")) {
    const next: unknown[] = [];
    for (const o of level) {
      if (o === null || o === undefined) continue;
      if (Array.isArray(o)) {
        for (const e of o) {
          if (e && typeof e === "object") {
            const v = (e as Record<string, unknown>)[key];
            if (v !== undefined) next.push(v);
          }
        }
        continue;
      }
      if (typeof o !== "object") continue;
      const v = (o as Record<string, unknown>)[key];
      if (v !== undefined) next.push(v);
    }
    level = next;
  }
  // A terminal array is unfolded: three lots make three values, not one.
  return level.flatMap((v) => (Array.isArray(v) ? Array.from<unknown>(v) : [v])).filter((v) => v !== undefined);
}

function read(fields: Record<string, unknown>, path: string) {
  const allValues = readAll(fields, path);
  return allValues.length === 0 ? undefined : allValues.length === 1 ? allValues[0] : allValues;
}

/**
 * For each requirement, the field paths that fill it. One is enough.
 * Taken from the extraction engine schemas.
 */
const PATHS_BY_REQUIREMENT: Record<string, string[]> = {
  // ⚠⚠ A REQUIREMENT IS ONLY COVERED IF ALL ITS FIELDS ARE - see
  // `REQUIRED_FIELD_COUNT` below. These paths say WHERE to look; it is
  // `mandateRequirementCoverageFromRegistry` that checks enough was found.
  //
  // ⚠ THIS TABLE WAS SERIOUSLY INCOMPLETE (found on 2026-08-15 by comparing it
  // with the extractors): 89 fields the engine can read were missing. The
  // principal's identity, for instance, was declared covered on `cni.nom`
  // alone, while MyNotary also requires the date and place of birth and the
  // nationality - the mandate would have left incomplete.
  adresseBien: [
    "acte.adresse",
    "acte.cp",
    "acte.ville",
    "acte.complement",
    "pno.adresseLogement",
    "ficheBien.adresse",
    "ficheBien.ville",
    // ⚠⚠ `.adresse`, NOT `taxe.proprietes` ALONE. A property tax notice lists ONE
    // BLOCK PER PROPERTY: `proprietes` is an ARRAY of objects. Pointing at the
    // array returned nothing displayable; pointing at the address returns AS MANY
    // CANDIDATES AS TAXED PROPERTIES - exactly the right answer to the agency's
    // question (in the property tax notice, are you sure you took the right
    // property?). No: he ticks, and he sees them all.
    "taxe.proprietes.adresse",
  ],
  // ⚠⚠ THE MEASUREMENT COMES BEFORE THE EPC (the agency's ruling, 2026-08-15): there
  // must be a document with the surface measurement, and that document is
  // authoritative in the mandate and the lease. Without a measurement, the EPC
  // is authoritative - as on 6381, sold off-plan, where no measurement existed.
  // In principle both agree, the measured surface being the one reported in the
  // EPC; any gap is shown, not arbitrated.
  surfaceHabitable: [
    "diagnostics.diagnosticsPresents.surfaceMesuree",
    // ⚠ `surfaceCarrezMesuree` IS NOT HERE, AND NEVER WILL BE: Carrez is not used
    // for the lease. The field exists in the schema since 05/09/2026 so the
    // engine has somewhere to store what it reads, without confusing it with the
    // living area.
    // ⚠⚠ THE MEASUREMENT IS ALSO READ IN THE SENTENCE, AND THAT IS ESSENTIAL.
    // `surfaceMesuree` does exist in the schema, but it is OPTIONAL: on 6273 the
    // surface diagnostic came back without it, with the value written in `resume`
    // ("Surface Loi Carrez NN,NN m²"). The most reliable surface of the file was
    // missing from the screen while the document carried it. A declared field is
    // not a filled field: both are read.
    "diagnostics.diagnosticsPresents.resume",
    "diagnostics.diagnosticsPresents.conclusion",
    "diagnostics.dpe.surfaceHabitable",
    "bail.surfaceLogement",
    "ficheBien.surface",
    "acte.surface",
  ],
  // ⚠⚠ THE DIAGNOSTIC PREVAILS OVER THE TITLE, FOR EVERY SURFACE (the agency's ruling,
  // already set in the standalone journey, repeated on 16/08/2026: the only
  // surface kept is the diagnostic's). The deed describes the property on the
  // day of the sale, sometimes twenty years ago; the measurement is made by a
  // professional, dated, and binds the lease. On 6273: the measured surface and
  // the title's differed.
  // (surfaceCarrez: requirement removed on 16/08/2026, see the requirements table.)
  // ⚠⚠ NO MORE `acte.complement` HERE (defect raised by the agency on 17/08/2026).
  // It is the ADDRESS complement ("Bâtiment A - montée B"): it was displayed
  // under the label "Désignation du logement et des annexes", instead of the
  // deed's description of each lot. An address is not a designation, and the
  // mandate would have described a building instead of a flat and its garage.
  // ⚠ `acte.lots.num` AND NOT `acte.lots`: the array of objects returns nothing
  // displayable and so counted for no coverage. The NUMBER is a real field -
  // and it is not shown alone either, the dedicated composition (see
  // `valuesReadForMandateRequirement`) already carries it.
  // ⚠ ABOVE ALL NOT `acte.lots.description`: that path has a refiner keeping
  // only the FRACTIONS (see REFINER_BY_PATH). Under this requirement it
  // would show a shares fraction as the designation.
  designationLots: [
    "acte.lots.num",
    "acte.pieces",
    "ficheBien.numeroLot",
    "ficheBien.natureLocal",
    "ficheBien.pieces",
    "bail.piecesPrincipales",
    "charges.lignes",
  ],
  // ⚠ THE CHARGE STATEMENT FIRST (the agency, 17/08/2026): it carries the
  // co-ownership name as it is TODAY, while the deed gives it as it was on the
  // day of the sale.
  copropriete: ["charges.copropriete", "acte.copropriete", "acte.coproprieteNom", "acte.coproprieteImmatriculation"],
  // ⚠⚠ `charges.syndic.nom` AND NOT `charges.syndic` (defect found on 18/08/2026
  // while looking for why precedence did not apply). The engine stores the
  // statement's managing agent in an OBJECT (name, address, phone, email):
  // pointing at the object returns nothing displayable, so nothing at all. The
  // only value reaching the screen came from the search on
  // `acteComplements.syndic` - that is from the DEED, the very source the
  // business rule rejects (the managing agent may have changed since the
  // purchase). The authoritative source was not just misranked: it was not read.
  syndic: ["charges.syndic.nom", "charges.gestionnaire", "acteComplements.syndic"],
  // ⚠ THE SHARES CAN BE READ, and I had denied it without looking. They appear in
  // the deed's lot designation ("et les NNN/NNNNNèmes des parties communes")
  // and in the managing agent's statement lines. `co-ownership-shares-check.ts` can extract the
  // fractions and cross-check them between the two.
  // ⚠ POINT AT THE TEXT, NOT THE ARRAY. `acte.lots` is a list of objects: showing
  // it as is displayed a JSON blob under the requirement label. The fraction is
  // IN the lot designation, and the refiner below extracts it.
  // `charges.lignes.tantiemes` already carries it ready-made.
  // ⚠ `acte.lots.tantiemes` FIRST (16/08/2026): since the extractor isolates
  // each lot's fraction, it is the structured source; the designation (refined
  // into fractions) and the statement remain as fallback for older readings.
  // ⚠ `charges.lignes.tantiemes` IS REMOVED: it made every fraction of the
  // statement a candidate, including building or lift keys that concern a
  // single lot. The statement's general share is computed separately, in
  // `valuesReadForMandateRequirement` (see `generalSharesFromChargeStatement`).
  tantiemes: ["acte.lots.tantiemes", "acte.lots.description"],
  anneeConstruction: ["diagnostics.dpe.anneeConstruction", "bail.anneeConstruction", "acte.anneeConstruction"],
  dpe: ["diagnostics.dpe.classeEnergie"],
  /**
   * ⚠⚠ `cni.sexe` IS NO LONGER HERE, A DEFECT SEEN ON SCREEN ON 05/09/2026 ON
   * 6312: the "Identité du mandant" box showed "M" and "F" as two candidate
   * values, next to "FAURE JEAN-BAPTISTE", his date and city of birth and
   * "Française". A single letter is not an identity, and the box label says it:
   * name, first names, birth, nationality.
   *
   * ⚠ Sex is still read and still useful: it decides whether to write "épouse"
   * or "époux" (see `conjointSousSesDeuxNoms`). It is read directly on the
   * document; it does not compete as a requirement value.
   */
  identiteMandant: ["cni.nom", "cni.nomNaissance", "cni.prenoms", "cni.dateNaissance", "cni.lieuNaissance", "cni.nationalite"],
  domicileMandant: ["rib.adresse", "cni.adresse", "taxe.adresseRedevable"],
  // ⚠ NOT `acte.detenteurs` AS A WHOLE. The whole array, turned into text, was
  // displayed as if it WERE the matrimonial regime: the manager read
  // "[{"type":"physique","prenom":"Samira"…" instead of "communauté légale".
  // Seen on screen on 6273. Target the field, not its container.
  professionMandant: ["acte.detenteurs.profession"],
  regimeMatrimonial: ["acte.detenteurs.statutMatrimonial"],
  acquisitionEtNotaire: ["acte.dateAcquisition", "acte.notaire", "acte.dateActe", "acte.origineProp"],
  // ⚠ Same trap as the address: `proprietes` is an array of blocks. Target the
  // TEOM amount of each block, not the container.
  teom: ["taxe.proprietes.teom", "taxe.montantTotal"],
  // ⚠⚠ THE TOTAL FIRST, NEVER A LINE (the agency, 17/08/2026: the amount to keep is
  // the total incl. VAT of the tenant's share). `lignes.annuel` unfolds the
  // items array: placed first, it passed the FIRST item's amount (on 6273) off
  // as the total recoverable charges. The printed total is the only
  // value comparable with the provision asked from the tenant.
  chargesRecuperables: ["charges.totalRecuperableAnnuel", "charges.periodeDecompte", "bail.postesCharges"],
  // (locationEnCours: requirement removed on 17/08/2026, duplicate of
  // bienActuellementLoue. Its reading paths will serve the current-lease fields
  // when the "yes" answer shows them.)
  // ⚠ `bail.typeCharges` HAS NO BUSINESS HERE. It is "provision" or "forfait" -
  // how charges are collected, not the kind of letting. The screen therefore
  // showed "provision" under the label "Location nue ou meublée" (found by
  // the agency, 2026-08-16). The expected answer is "nue" or "meublée"; it comes
  // from GP1 (`type_of_lease`) and, failing that, from the lease.
  meubleEtTypeBail: ["bail.meuble", "bail.colocation"],
  // ⚠⚠ THIS REQUIREMENT IS A CLOSED QUESTION: is there a current landlord
  // insurance (PNO), yes or no? The screen showed a fragment of a policy
  // number under the label "Assurance propriétaire non occupant en cours". A
  // number does not answer a yes/no question. Presence is deduced from READING
  // the document (see `combleParLaLectureDe`); the insurer and the dates qualify
  // it, never replace it.
  pno: ["pno.typeContrat", "pno.assureur", "pno.dateFin"],

  /* ── Requirements added on 2026-08-15, taking over the original engine ── */
  societeMandante: [
    "kbis.raisonSociale",
    "kbis.formeJuridique",
    "kbis.siren",
    "kbis.capital",
    "kbis.siege",
    "kbis.representants",
  ],
  coordonneesBancaires: ["rib.iban", "rib.bic", "rib.titulaire", "rib.banque"],
  /**
   * ⚠⚠ THE PREMISES NUMBER, NEVER THE HOLDER'S.
   *
   * Found by the agency on 01/09/2026 on the DGFiP property description: you read
   * the holder's number, not the property's, and the property's is the one to
   * keep.
   *
   * The sheet carries BOTH, one below the other, under almost identical labels:
   *
   *   IDENTITÉ DU TITULAIRE DE DROIT SUR LE BIEN
   *     Numéro fiscal              0012345678     ← the PERSON
   *   DESCRIPTIF DU BIEN
   *     Numéro fiscal du local     123456789012   ← the PROPERTY
   *
   * ⚠ THE READING WAS RIGHT: the engine had extracted both, separately and
   * correctly. This fallback was at fault - it let the PERSON's number go to the
   * mandate as the DWELLING identifier whenever the premises number was missing.
   *
   * ⚠ IT IS NOT AN ACCEPTABLE FALLBACK: the two numbers do not designate the
   * same thing. A wrong identifier is invisible - it has the right shape, fills
   * the box, and designates something else. An empty field, which gets asked
   * for, is better than a misleading number.
   *
   * The holder's number stays read and kept in the document: it is used to check
   * the sheet belongs to the landlord, never to identify the property.
   */
  numeroFiscal: ["ficheBien.numeroFiscalLocal"],
  // ⚠ A LAND REGISTER REFERENCE IS SECTION **AND** NUMBER. Pointing at `cadastre`
  // as a whole returned nothing displayable (it is an object); pointing at the
  // section alone showed "A", which designates no plot. Both are composed - see
  // COMPOSITION.
  referencesCadastrales: [
    "acte.cadastre.section",
    "acte.cadastre.numero",
    "acte.parcelles.section",
    "acte.parcelles.numero",
    "ficheBien.referencesCadastrales",
  ],
  /**
   * ⚠⚠ COMMON EQUIPMENT WAS MOVED OUT OF HERE ON 09/09/2026. This box became
   * "Équipements PRIVATIFS du logement": offering the lease's shared equipment
   * here meant ticking, in the dwelling description, what belongs to the
   * building. It now has its own box at co-ownership level
   * (`equipementsCollectifs`).
   */
  equipementsLogement: ["acte.equipements", "bail.equipementsTic", "diagnostics.dpe.equipements"],
  /**
   * ⚠ WHAT THE DOCUMENTS THEMSELVES DECLARE AS SHARED. The broader deduction,
   * which also reads the charge statement items, lives in
   * `shared-building-equipment.ts`: it serves the screen, not the mandate
   * arbitration.
   */
  equipementsCollectifs: ["bail.equipementsCollectifs", "bail.partiesCommunes", "diagnostics.dpe.equipementsCollectifs"],
  // ⚠ `acteComplements`, NOT `acte`. Easements are not in the opening pages:
  // they come from the SECOND pass, which reads the whole deed and stores its
  // findings separately. Under `acte.`, these two paths found nothing, and the
  // screen concluded "no easement" on a deed that mentions one (6273: a right of
  // way).
  servitudes: ["acteComplements.servitudes", "acteComplements.mentionsParticulieres"],
};

/**
 * HOW MANY FIELDS ARE NEEDED TO HOLD A REQUIREMENT AS COVERED.
 *
 * ⚠⚠ WITHOUT THIS COUNT, A SINGLE FIELD WAS ENOUGH. An identity card returning
 * the name and nothing else marked the principal's identity "covered", and the
 * mandate left without date of birth or nationality - which MyNotary requires
 * and its identity checks expect. The module kept quiet about what was
 * missing, since it believed itself complete.
 *
 * The default is 1: a requirement with a single way to be filled is covered as
 * soon as it is.
 */
const REQUIRED_FIELD_COUNT: Record<string, number> = {
  // The five details MyNotary expects for a natural person.
  identiteMandant: 5,
  // Company name, legal form, SIREN at least: a mandate in the name of an SCI
  // cannot make do with the name.
  societeMandante: 3,
  // A transfer without an IBAN is not a transfer.
  coordonneesBancaires: 2,
  // The rent alone does not describe a current letting.
};

/**
 * ALL THE VALUES READ FOR A REQUIREMENT, with the document each comes from.
 *
 * ⚠ EVEN DIVERGING VALUES ARE GATHERED. The agency's instruction on the landlord's
 * address: when two documents disagree, show both and have one ticked.
 * Returning the first would decide silently.
 *
 * ⚠ TWO DOCUMENTS SAYING THE SAME THING ARE ONE CLUE. Counting them twice would
 * present agreement as disagreement, and ask a question where everything
 * agrees.
 */
/**
 * The fields that, PUT END TO END, make a single readable value.
 *
 * ⚠⚠ WITHOUT THIS COMPOSITION, ONE DOCUMENT RETURNED FOUR TILES. The 6273
 * screen showed "7 B Rue des Lilas", "38000", "GRENOBLE" and
 * "Bâtiment A - escalier 1" as four competing addresses from the
 * SAME deed - impossible to choose anything. An address is ONE value,
 * composed in the order it is written.
 */
const COMPOSITION: Record<string, Record<string, string[]>> = {
  adresseBien: {
    acte: ["acte.adresse", "acte.complement", "acte.cp", "acte.ville"],
    ficheBien: ["ficheBien.adresse", "ficheBien.ville"],
  },
  // ⚠ "A" IS NOT A LAND REGISTER REFERENCE. Without this composition the screen
  // showed the section alone - a letter, which designates no plot. A reference
  // reads "section + number": "A 123".
  referencesCadastrales: {
    acte: ["acte.cadastre.section", "acte.cadastre.numero"],
    ficheBien: ["ficheBien.referencesCadastrales"],
  },
  // ⚠⚠ AN IDENTITY IS NOT JUST A SURNAME. The screen showed "LECLERC" under the
  // label "nom, prénoms, naissance, nationalité": the manager could not see that
  // everything else was missing, nor that this name was not the owner's. The
  // requirement needs five details; it must show five.
  identiteMandant: {
    cni: ["cni.nom", "cni.nomNaissance", "cni.prenoms", "cni.dateNaissance", "cni.lieuNaissance", "cni.nationalite"],
    acte: ["acte.detenteurs.nom", "acte.detenteurs.prenom"],
  },
};

/**
 * The paths a DEDICATED composition already carries in full.
 *
 * ⚠ WITHOUT THIS LIST, THE SAME INFORMATION WOULD SHOW TWICE: the full property
 * designation, then each lot number alone, as if they were three competing
 * answers. These paths stay declared in `PATHS_BY_REQUIREMENT` because they make
 * the requirement's COVERAGE (a deed without lots does not cover it); they
 * are simply not shown alone.
 */
const PATHS_COVERED_BY_COMPOSITION: Record<string, string[]> = {
  designationLots: ["acte.lots.num"],
};

/** The lots this document details, when it details any. */
function lotsOfDocument(fields: Record<string, unknown>) {
  const deed = fields.acte as { lots?: unknown } | undefined;
  return Array.isArray(deed?.lots) ? (deed.lots as Lot[]) : [];
}

/** The lines of a charge statement, with their heading and fraction. */
function chargeLinesOfDocument(fields: Record<string, unknown>) {
  const charges = fields.charges as { lignes?: unknown } | undefined;
  if (!Array.isArray(charges?.lignes)) return [];
  return (charges.lignes as Array<Record<string, unknown>>).map((l) => ({
    label: typeof l?.label === "string" ? l.label : null,
    tantiemes: typeof l?.tantiemes === "string" ? l.tantiemes : null,
    quantite: typeof l?.quantite === "number" ? l.quantite : null,
  }));
}

/**
 * What is accepted to be SHOWN as a field value.
 *
 * ⚠⚠ A MALFORMED VALUE IS NOT SHOWN, NOT EVEN "FOR INFORMATION". On 2026-08-15
 * the whole `acte.detenteurs` array went to the screen as "matrimonial regime",
 * in JSON. The agency: the extract of the matrimonial regime is wrong, you should
 * notice before submitting it. The agency was right: nothing forced me to see it. Now
 * it does - an object or an array is NOT field text, it is silently dropped
 * and the requirement goes back to an input request, which is the truth: the
 * engine could not read.
 */
function presentable(v: unknown) {
  if (v === null || v === undefined) return null;
  if (typeof v !== "string" && typeof v !== "number" && typeof v !== "bigint") return null;
  const text = String(v).trim();
  if (!text) return null;
  // A text starting with a brace or a bracket is a leftover blob.
  if (/^[{[]/.test(text)) return null;
  return text;
}

/**
 * What is kept of a text when the field only wants a piece of it.
 *
 * A lot designation is ten lines long; what the mandate calls "shares" is the
 * fraction inside it. Showing the whole designation under the "shares" label
 * would be accurate and unreadable: the manager would have to reread the deed
 * to tick.
 *
 * ⚠ PER PATH, AND ABOVE ALL NOT PER REQUIREMENT. A refiner set on the
 * requirement would ALSO apply to the paths already carrying the bare value:
 * the surface one, looking for "NN,NN m²" in a text, would have dropped
 * `acte.surface`, which is a bare number.
 */
const REFINER_BY_PATH: Record<string, (text: string) => string[]> = {
  "acte.lots.description": (text) => parseShareFractions(text).map((f) => `${f.numerateur}/${f.denominateur}`),
  // ⚠⚠ THE MEASURED SURFACE IS READ IN A SENTENCE, NOT IN A FIELD.
  // Found on 6273 on 2026-08-16: the surface diagnostic returns
  // "resume: "Surface Loi Carrez NN,NN m²"" and nothing else. I had written a
  // path `diagnosticsPresents.surfaceMesuree` - that field DOES NOT EXIST in the
  // schema, I had assumed it. The most reliable surface of the file was
  // invisible, and the "measurement is authoritative" pre-tick could never
  // apply. It is extracted from the text, where it is actually written.
  "diagnostics.diagnosticsPresents.resume": surfacesInText,
  "diagnostics.diagnosticsPresents.conclusion": surfacesInText,
  /**
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠⚠ "MARIÉE" IS NOT A MATRIMONIAL REGIME.
   * ═══════════════════════════════════════════════════════════════════════════
   *
   * ⚠⚠ THE AGENCY'S FINDING, 11/09/2026, file 6587, on screen. The box "Situation et
   * régime matrimonial" offered "Mariée" (read in the deed) pre-ticked, and
   * "Séparation de biens" (GP1) second: married is not a matrimonial regime,
   * the regime is separation.
   *
   * ⚠ In `maritalStatus` the deed carries sometimes a REGIME ("mariée sous
   * le régime de la séparation de biens pure et simple"), sometimes a mere
   * STATUS ("mariée", "célibataire", "veuf"). The former counts; the latter has
   * no place in a "regime" box. Only what NAMES a regime is kept.
   */
  "acte.detenteurs.statutMatrimonial": (text) => (namesMatrimonialRegime(text) ? [text] : []),
};

/**
 * Does the text name a matrimonial REGIME, not just a marital status?
 *
 * French law regimes: community (legal, limited to acquests, universal, of
 * movables and acquests), separation of property, participation in acquests.
 * "Marié", "pacsé", "célibataire", "veuf", "divorcé" are statuses: they say
 * whether the person is married, not how.
 *
 * ⚠⚠ THROUGH THE SINGLE REGIME READER (`readMatrimonialRegime`, decisions 14
 * and 16 d, rule 13 bis), EXACTLY WHAT THE SUBMISSION KEEPS FOR THE MANDATE
 * (`mandateMatrimonialRegime`: a statement without contradiction, from which
 * the reader reads a French law family or a foreign law, and whose wording can
 * be written). Until 21/09/2026 the screen had its own expression
 * (`/communaute|…|regime/`): on 6094 ("communauté (mariés sans contrat, régime
 * non modifié depuis)") the screen KEPT the value and marked it "placed,
 * carried by the GP1 block" while the submission set nothing, neither on the
 * mandate nor on the record ("communauté" alone is not a stated regime,
 * fifteenth round): the screen claimed a value was sent when it was not, the
 * false statement the agency rejected on 01/09.
 */
export function namesMatrimonialRegime(text: string | null | undefined) {
  return retainedMatrimonialRegimeWording(text) !== null;
}

/**
 * ⚠⚠ WHAT THE SUBMISSION WOULD KEEP FOR THIS VALUE, WITH THE DEED'S SECOND
 * ANGLE (decision 16 d, 21/09/2026): when the value is the status of a holder
 * of this document's deed, the computation is EXACTLY the mandate's
 * (`mandateMatrimonialRegime` on that holder, the deed's appearance clause as
 * second angle). On 6094 the read status ("communauté (mariés sans contrat,
 * régime non modifié depuis)") names a family, but the deed's appearance
 * clause says "sans avoir fait précéder leur union d'un contrat" WITHOUT naming
 * a regime: the word "communauté" in the reading is made up (decision 14), and
 * the submission sets nothing. The screen must not offer it either. A value
 * that is the status of no holder (full search, GP1) is judged on its text
 * alone, by the same reader.
 */
function regimeRetainedBySubmission(value: string, documentId: string, registry: DocumentReadingRegistry) {
  const document = registry[documentId];
  const deed = (document?.champs as { acte?: { detenteurs?: unknown; citationAcquereur?: unknown } } | undefined)?.acte;
  const holders = Array.isArray(deed?.detenteurs) ? (deed.detenteurs as Array<Record<string, unknown> | null>) : [];
  const expected = value.trim();
  const holderEntry = holders.find(
    (d) => !!d && typeof d.statutMatrimonial === "string" && d.statutMatrimonial.trim() === expected
  );
  if (holderEntry) {
    const quote = typeof deed?.citationAcquereur === "string" ? deed.citationAcquereur : null;
    const holder = holderEntry as Pick<TitleHolder, "prenom" | "nom" | "nomUsage" | "statutMatrimonial" | "mariageDate">;
    return mandateMatrimonialRegime({ detenteurs: [holder], citationAcquereur: quote }, null).valeur !== null;
  }
  return namesMatrimonialRegime(value);
}

/**
 * The regime wording the SUBMISSION would keep for the mandate from this
 * statement (same reader, same rule as `mandateMatrimonialRegime`), or null
 * when nothing would be sent: this is what the screen shows and carries.
 */
export function retainedMatrimonialRegimeWording(text: string | null | undefined) {
  const statement = (text ?? "").trim();
  if (!statement) return null;
  const parsed = readMatrimonialRegime(statement);
  if (parsed.contradiction || (!parsed.famille && !parsed.droitEtranger)) return null;
  return regimeWordingFromStatement(parsed.enonce);
}

/**
 * The surfaces in m² written in a sentence.
 *
 * ⚠ ONLY WHAT IS FOLLOWED BY "m²" or "m2" IS ACCEPTED. Without this,
 * "DPE D, consommation NNN kWh/m²/an" would yield the consumption as a surface.
 */
function surfacesInText(text: string) {
  /**
   * ═════════════════════════════════════════════════════════════════════════
   * ⚠⚠ A CARREZ AREA IS NOT A LIVING AREA, AND IS NEVER OFFERED AS ONE.
   * ═════════════════════════════════════════════════════════════════════════
   *
   * Measured for real on 6455 on 05/09/2026, document open: the file carries
   * TWO measurements of the same property. One is a Carrez law private area
   * certificate, whose detail lists rooms outside the dwelling, cellars and
   * lofts. The other is a living area, room by room, which the EPC confirms to
   * the square metre.
   *
   * The Carrez area was displayed as the dwelling's surface. The agency: you got
   * it wrong.
   *
   * ⚠ CARREZ MEASURES WHAT IS SOLD, BOUTIN WHAT IS LET. The former counts any
   * enclosed and covered private area over 1.80 m high - cellars and lofts
   * included; the latter counts only the living area. On this file the gap is
   * large, and the tenant's fees are capped per square metre.
   *
   * ⚠ THE FILTER APPLIES TO THE TEXT, NOT TO THE FIELD NAME. The path
   * (`resume`) says nothing, and the engine had even labelled this summary
   * "Surface Boutin" - copying the example from its instructions instead of
   * reading the document. The prompt is fixed so it names the law it sees;
   * here, whatever declares itself Carrez is refused, no matter what.
   */
  if (/carrez|partie\s+privative|superficie\s+privative/i.test(text)) return [];

  const out: string[] = [];
  const pattern = /(\d{1,4}(?:[.,]\d{1,2})?)\s*m(?:²|2)(?![a-z0-9])/gi;
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(text)) !== null) {
    const raw = m[1];
    if (!raw) continue;
    // ⚠ "NNN kWh/m²": the number before m² may be a consumption.
    // Whatever is immediately preceded by an energy unit is dropped.
    const before = text.slice(Math.max(0, m.index - 12), m.index).toLowerCase();
    if (/kwh|kg|co2|€|eur/.test(before)) continue;
    out.push(raw.replace(",", "."));
  }
  return out;
}

/** Reduces a text to its letters and digits, to compare two spellings. */
function normalize(s: string) {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/**
 * Joins the pieces of a field, NEVER REPEATING WHAT IS ALREADY THERE.
 *
 * ⚠⚠ THE DEED OFTEN WRITES THE WHOLE ADDRESS ON ONE LINE. On 6273:
 * `adresse` = "GRENOBLE (ISERE) (38000), 7 B Rue des Lilas", then
 * `cp` = "38000" and `ville` = "GRENOBLE" separately. Gluing all three gave
 * the postcode twice and the town twice. A piece is therefore only added if it
 * is not already contained in what was assembled.
 */
function compose(fields: object, paths: string[]) {
  const documents: string[] = [];
  for (const path of paths) {
    for (const raw of readAll(fields, path)) {
      const text = presentable(raw);
      if (!text) continue;
      if (normalize(documents.join(" ")).includes(normalize(text))) continue;
      documents.push(text);
    }
  }
  return documents.length ? documents.join(" ") : null;
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ TWO PEOPLE MAKE TWO VALUES, NEVER ONE GLUED SENTENCE.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠ THE AGENCY'S FINDING ON 6312, 05/09/2026: here you have 2 different
 * principals but you glue the 2 surnames and the 2 first names; split them
 * into 2 lines. The screen showed, under "Identité du mandant":
 *
 *     FAURE KEO Jean-Baptiste Sophea
 *
 * ⚠ THE CAUSE: the recipe lists `acte.detenteurs.nom` then
 * `acte.detenteurs.prenom`, and each path GOES THROUGH the array. All surnames
 * were gathered first, then all first names, and the per-person pairing was
 * lost on the way. Two principals went in, a mush came out.
 *
 * ⚠⚠ AND IT IS NOT JUST DISPLAY: this value is the one the manager rereads
 * before sending. "FAURE KEO Jean-Baptiste Sophea" cannot be split back
 * without mistakes, and the day "FAURE KEO" is sent as a surname, the
 * MyNotary record designates someone who does not exist.
 *
 * ⚠ SO WE COMPOSE PER ELEMENT when all the paths of a recipe share a prefix
 * designating an ARRAY. Elsewhere nothing changes: the deed address
 * (`acte.adresse`, `acte.cp`, `acte.ville`) has the common prefix `acte`, which
 * is an object, and stays a single composed value.
 */
function composePerPerson(fields: Record<string, unknown>, paths: string[]) {
  const whole = compose(fields, paths);
  if (paths.length < 2) return whole ? [whole] : [];

  // The longest prefix ALL paths share.
  const parts = paths.map((c) => c.split("."));
  const first = parts[0] ?? [];
  const common: string[] = [];
  for (let i = 0; i < first.length - 1; i++) {
    const seg = first[i];
    if (parts.every((p) => p[i] === seg)) common.push(seg);
    else break;
  }
  if (!common.length) return whole ? [whole] : [];

  // ⚠ Does this prefix really designate several people? A single holder
  // changes nothing, and neither does an object.
  const target = readAll(fields, common.join("."));
  if (target.length < 2) return whole ? [whole] : [];

  const rest = parts.map((p) => p.slice(common.length).join("."));
  const perPerson = target
    .filter((e) => e !== null && typeof e === "object")
    .map((e) => compose(e, rest))
    .flatMap((v) => (v ? [v] : []));

  // ⚠ If the split yields nothing, keep the whole value: a glued sentence is
  // better than an empty box.
  return perPerson.length ? perPerson : whole ? [whole] : [];
}

/**
 * Where a requirement is written in the body sent to MyNotary.
 *
 * ⚠ THE FIRST PATH IS THE DESTINATION, the next ones are places where it can
 * also be READ. A requirement with no path has no box: that is the case of
 * the seven notions without a column, and the assembly must say so instead of
 * placing them at random.
 */
export function mandateRequirementPaths(requirementKey: string) {
  return PATHS_BY_REQUIREMENT[requirementKey] ?? [];
}

/**
 * The whole table, exposed TO BE CHECKED.
 *
 * ⚠ DO NOT USE IT FOR READING: `mandateRequirementPaths` is meant for that. This one
 * only exists for `apps/api/src/moteur/chemins-reels.test.ts`, which checks
 * each path against the engine's real schema and rejects those pointing at
 * nothing.
 */
export const MANDATE_REQUIREMENT_PATHS_FOR_VERIFICATION: Readonly<Record<string, string[]>> = PATHS_BY_REQUIREMENT;

/**
 * The requirements whose value is NOT shortened to 160 characters.
 *
 * ⚠ TRUNCATION WOULD ERASE EXACTLY WHAT WAS JUST FIXED: the dwelling
 * designation alone is over 200 characters long, so cutting at 157 would drop
 * all the attachments - the garage would vanish behind "…" while the
 * requirement is called "Désignation du logement ET DES ANNEXES".
 */
const REQUIREMENTS_WITHOUT_TRUNCATION = new Set(["designationLots"]);

function forDisplay(requirementKey: string, text: string) {
  if (REQUIREMENTS_WITHOUT_TRUNCATION.has(requirementKey)) return text;
  return text.length > 160 ? text.slice(0, 157) + "…" : text;
}

export function valuesReadForMandateRequirement(
  requirementKey: string,
  registry: DocumentReadingRegistry,
  /**
   * The lots the manager UNTICKED (`cleLot` keys). They leave the designation:
   * a garage not entrusted to management has no place in the description of the
   * property the agency commits to manage.
   */
  options?: { lotsExclus?: string[] | null }
) {
  type SeenValue = {
    valeur: string;
    documentId: string;
    nature: DocumentKind;
    origineRapport?: string | null;
    cheminFaitFoi?: boolean;
  };
  const seen = new Map<string, SeenValue>();
  const compositions = COMPOSITION[requirementKey];
  const authoritativePath = AUTHORITATIVE_PATH[requirementKey];

  /**
   * Stores a value with its REAL origin.
   *
   * ⚠⚠ FOR AN IDENTICAL VALUE, THE ORIGIN IS WHAT CHANGES. The 6312 diagnostics
   * bundle is filed whole in two boxes: the same surface appears twice, and
   * since the value is kept once, the first one met kept the origin, by chance
   * of filing. When the same value comes back through the authoritative path,
   * that origin is kept.
   */
  const put = (value: string, documentId: string, nature: DocumentKind, path?: string) => {
    const origin = path ? sourceReportFromDataPath(path) : null;
    const existing = seen.get(value);
    if (existing) {
      // The same value seen a second time: it is not repeated, but if this time it
      // comes from the authoritative path, THIS origin is kept. Otherwise the
      // screen would cite the first file found.
      if (authoritativePath && path && authoritativePath.test(path) && !existing.cheminFaitFoi) {
        seen.set(value, {
          valeur: existing.valeur,
          documentId,
          nature,
          origineRapport: origin,
          cheminFaitFoi: true,
        });
      } else if (!existing.origineRapport && origin) {
        seen.set(value, { ...existing, origineRapport: origin });
      }
      return;
    }
    seen.set(value, {
      valeur: forDisplay(requirementKey, value),
      documentId,
      nature,
      origineRapport: origin,
      cheminFaitFoi: !!(authoritativePath && path && authoritativePath.test(path)),
    });
  };

  for (const document of Object.values(registry)) {
    const retained: Array<{ texte: string; chemin?: string }> = [];

    // ── What gets composed is composed first ────────────────────────────
    const recipe = compositions?.[document.nature];
    if (recipe) {
      // ⚠ ONE VALUE PER PERSON when the recipe targets an array: two principals
      // make two lines, never "FAURE KEO Jean-Baptiste Sophea".
      for (const text of composePerPerson(document.champs, recipe)) {
        retained.push({ texte: text, chemin: recipe[0] });
      }
    }

    // ── THE DESIGNATION: the dwelling, then each attachment, in that order ──
    // ⚠ It is written in NO engine field: the deed gives a list of lots, and the
    // domain turns them into a sentence (see `entrustedPropertyDesignation`). While only
    // paths were used, the requirement showed the ADDRESS complement instead
    // (defect of 17/08/2026).
    if (requirementKey === "designationLots") {
      const composed = entrustedPropertyDesignation(lotsOfDocument(document.champs), options?.lotsExclus);
      if (composed) retained.push({ texte: composed, chemin: "acte.lots" });
    }

    // ── THE STATEMENT'S SHARES: THE GENERAL KEY, AND ONLY IT ──────────────
    // ⚠⚠ The agency's finding of 27/08/2026: the screen offered a fraction as the
    // property's shares. Not a reading error, but a real line of the 6836
    // statement - a building charges key, specific to one lot.
    // Every fraction of the statement became a candidate, and since the
    // statement is authoritative for this requirement, the first one was
    // pre-ticked. The mandate's shares are those of the general common parts, and
    // only those.
    if (requirementKey === "tantiemes" && document.nature === "charges") {
      const lines = chargeLinesOfDocument(document.champs);
      const general = generalSharesFromChargeStatement(lines);
      if (general) retained.push({ texte: general, chemin: "charges.lignes" });
    }

    // ── Then the paths that enter no composition ──────────────────────────
    // ⚠ `readAll` AND NOT `lire`: three diagnostics carry three surfaces, and
    // showing only one would choose in place of the manager.
    const alreadyComposed = new Set([...(recipe ?? []), ...(PATHS_COVERED_BY_COMPOSITION[requirementKey] ?? [])]);
    for (const path of PATHS_BY_REQUIREMENT[requirementKey] ?? []) {
      if (alreadyComposed.has(path)) continue;
      const refine = REFINER_BY_PATH[path];
      for (const v of readAll(document.champs, path)) {
        const text = presentable(v);
        if (!text) continue;
        // ⚠ THE PATH TRAVELS WITH THE VALUE: it says which report the value comes
        // from, not the box the file was dropped in.
        if (refine) retained.push(...refine(text).map((t) => ({ texte: t, chemin: path })));
        else retained.push({ texte: text, chemin: path });
      }
    }

    for (const clean of retained) {
      put(clean.texte, document.documentId, document.nature, clean.chemin);
    }
  }

  // ── Then EVERYTHING ELSE, wherever it is ────────────────────────────────
  // ⚠⚠ THE TABLE FIRST, THEN THE FULL SEARCH (the agency, 2026-08-16: search
  // everything before answering). The table says where the value is SUPPOSED to
  // be, hence which one to offer first; the search catches everything it
  // missed - an optional field left empty, a second pass stored elsewhere, an
  // array of properties. It never overwrites: it adds.
  for (const t of searchAllReadings(requirementKey, registry)) put(t.valeur, t.documentId, t.nature);

  // ── FINALLY: THE AUTHORITATIVE SOURCE GOES FIRST ──────────────────────
  // ⚠⚠ THE AGENCY'S REQUEST OF 17/08/2026, FOUND ON THE MANAGING AGENT.
  // `AUTHORITATIVE_SOURCE` names, requirement by requirement, the deciding
  // document: the measurement for the surface, the charge statement for the
  // managing agent, the co-ownership and the shares (the managing agent may have
  // changed since the purchase). This precedence decided the PRE-TICK, but not
  // the ORDER: the search brought the deed up first, and the screen showed the
  // stale value first. A list whose first line is not the authoritative one
  // teaches people to tick the wrong one.
  const authoritative = AUTHORITATIVE_SOURCE[requirementKey];
  let list = [...seen.values()];

  /**
   * ═════════════════════════════════════════════════════════════════════════
   * ⚠⚠ WHAT TWO DOCUMENTS CONFIRM COMES BEFORE WHAT ONE ALONE ASSERTS.
   * ═════════════════════════════════════════════════════════════════════════
   *
   * Measured on 6455 on 05/09/2026. The file carries TWO measurements of the
   * same building: a Carrez law certificate - counting cellars and lofts - and
   * a much smaller living area. Both are diagnostics: precedence by nature
   * cannot separate them, and the filing order decided. The screen therefore
   * offered the Carrez area first, for a far smaller dwelling.
   *
   * Yet the living area is written TWICE in the file, by two distinct reports:
   * the measurement and the EPC. That is the agency's rule 18 - no figure is kept on a
   * single source - applied here to the ORDER.
   *
   * ⚠⚠ THIS SORT RUNS FIRST, AND THAT IS THE WHOLE POINT. Array sorting is
   * STABLE: the following precedences (the authoritative source, then the path)
   * keep each group's internal order, and override it when they have a say.
   * Placed after them, this sort would have promoted a value the deed and GP1
   * repeat over the measurement that is authoritative on its own: exactly the
   * opposite of the business rule.
   *
   * ⚠ NOTHING IS DROPPED: the isolated value stays offered, below, and the
   * manager can still tick it. We do not arbitrate, we order.
   */
  const confirmations = new Map<string, number>();
  for (const v of list) confirmations.set(v.valeur, (confirmations.get(v.valeur) ?? 0) + 1);
  if ([...confirmations.values()].some((n) => n > 1)) {
    list = [...list].sort((a, b) => (confirmations.get(b.valeur) ?? 0) - (confirmations.get(a.valeur) ?? 0));
  }

  if (authoritative) {
    list = [...list.filter((v) => v.nature === authoritative), ...list.filter((v) => v.nature !== authoritative)];
  }

  // ── AND THE AUTHORITATIVE REPORT GOES FIRST, BY ITS CONTENT ──────────────
  //
  // ⚠⚠ THE AGENCY'S INSTRUCTION OF 31/08/2026, file 6312: the asbestos document
  // contains the EPC, so the heat pump boiler is the same, you extract it from
  // the asbestos report while it comes from the EPC. Look at where you really
  // take your information from, not at the document name.
  //
  // The diagnostics bundle is filed WHOLE in several GP1 boxes: the file stored
  // under "Amiante" also carries the EPC block, surface included. Both documents
  // are of nature "diagnostic", precedence by nature could not separate them,
  // and the filing order decided.
  //
  // ⚠ WE SORT ON THE DATA PATH, NOT ON THE FILE NAME: the content says where the
  // value comes from.
  if (authoritativePath) {
    list = [...list.filter((v) => v.cheminFaitFoi), ...list.filter((v) => !v.cheminFaitFoi)];
  }
  /**
   * ⚠⚠ A MATRIMONIAL REGIME IS A REGIME, WHATEVER WAY THE VALUE ARRIVES. The
   * refiner of the `acte.detenteurs.statutMatrimonial` path drops "Mariée" when
   * the value goes through the table; but the FULL SEARCH, further down, also
   * picks this field up by its vocabulary and put it back in the list. Filtering
   * at the exit is the only way to be sure no route lets it through (the agency,
   * 11/09/2026: married is not a matrimonial regime).
   */
  if (requirementKey === "regimeMatrimonial") {
    list = list.filter((v) => regimeRetainedBySubmission(v.valeur, v.documentId, registry));
  }
  return list.map((v) => ({
    valeur: v.valeur,
    documentId: v.documentId,
    nature: v.nature,
    origineRapport: v.origineRapport ?? null,
  }));
}

/**
 * THE REPORT THE VALUE REALLY COMES FROM, deduced from the data PATH.
 *
 * ⚠⚠ THE AGENCY'S INSTRUCTION OF 31/08/2026, file 6312: you extracted from the
 * asbestos report, but the asbestos document contains the EPC, so the heat
 * pump boiler is the same, you extract it from the asbestos report while it
 * comes from the EPC. Look at where you really take your information from,
 * not at the document name.
 *
 * The diagnostics bundle is filed WHOLE in several GP1 boxes: the file stored
 * under "Amiante" also contains the EPC. Reading
 * `diagnostics.dpe.surfaceHabitable` in that document is reading THE EPC, and
 * the screen must say so. The file name stays displayed to open the document;
 * it does not name the source.
 *
 * ⚠ MY FIRST FIX WAS A PATCH: I promoted the document whose identifier
 * contained "dpe_file". That was still reasoning on the filing box. The data
 * path says the source.
 */
export function sourceReportFromDataPath(path: string) {
  if (/^diagnostics\.dpe\./.test(path)) return "le DPE";
  if (/^diagnostics\.erp\./.test(path)) return "l'état des risques";
  if (/^diagnostics\.diagnosticsPresents\./.test(path)) return "un rapport de diagnostic";
  if (/^acte\./.test(path)) return "l'acte";
  if (/^charges\./.test(path)) return "le décompte de charges";
  if (/^bail\./.test(path)) return "le bail";
  if (/^taxe\./.test(path)) return "l'avis de taxe foncière";
  if (/^ficheBien\./.test(path)) return "la fiche du bien";
  if (/^cni\./.test(path)) return "la pièce d'identité";
  if (/^rib\./.test(path)) return "le RIB";
  return null;
}

/**
 * THE AUTHORITATIVE PATH, when several documents carry the same value.
 * Separates what `AUTHORITATIVE_SOURCE` cannot, on the CONTENT and not on the
 * filing box.
 *
 * ⚠ ONLY USED FOR DISPLAY, to say where the first offered figure comes from.
 * No value is dropped.
 */
const AUTHORITATIVE_PATH: Record<string, RegExp> = {
  // "You can take the measurement shown in the EPC" (15/08), and the EPC block
  // is authoritative, whatever file it is in.
  surfaceHabitable: /^diagnostics\.dpe\.surfaceHabitable$/,
};

/**
 * Takes the states back, marking covered the requirements a reading filled.
 *
 * ⚠ WHAT GP1 ALREADY COVERED STAYS COVERED. Coverage is never erased, only
 * added.
 */
export function mandateRequirementCoverageFromRegistry(states: MandateRequirementState[], registry: DocumentReadingRegistry) {
  const documents = Object.values(registry);
  return states.map((e) => {
    if (e.couvert) return e;
    const paths = PATHS_BY_REQUIREMENT[e.besoin.cle] ?? [];
    // ⚠ FOUND FIELDS ARE COUNTED, THE FIRST ONE IS NOT ENOUGH. A requirement
    // needing five details is not filled by one.
    // ⚠ SOME REQUIREMENTS ARE FILLED BY THE READING, NOT BY THE VALUE. A deed
    // silent on easements SAYS there are none.
    if (e.besoin.combleParLaLectureDe && documents.some((p) => p.nature === e.besoin.combleParLaLectureDe)) {
      return { ...e, couvert: true, origine: "piece" as const };
    }
    // ⚠ FILLED BY WHAT CAN BE SHOWN, NOT BY WHAT WAS FOUND. A requirement declared
    // covered by a value the display rejects (an array, a blob) left the list of
    // gaps WITHOUT ever showing anything: the mandate went out with an empty
    // field and nobody was warned.
    const found = paths.filter((c) => documents.some((p) => readAll(p.champs, c).some((v) => presentable(v) !== null))).length;
    const required = REQUIRED_FIELD_COUNT[e.besoin.cle] ?? 1;
    // ⚠ THE SEARCH FILLS TOO. A requirement needing a single detail is filled as
    // soon as the value exists SOMEWHERE, even outside the expected paths:
    // otherwise the screen asked the manager for an easement the deed mentioned,
    // simply because it was stored elsewhere.
    if (found < required && required === 1 && searchAllReadings(e.besoin.cle, registry).length > 0) {
      return { ...e, couvert: true, origine: "piece" as const };
    }
    return found >= required ? { ...e, couvert: true, origine: "piece" as const } : e;
  });
}

/**
 * WHAT WILL HAVE TO BE WRITTEN BACK TO GP1.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ⚠⚠ WHAT IS EXTRACTED DOES NOT ONLY SERVE THE MANDATE (the agency, 2026-08-15)
 *
 * "What you do not have in the required fields in GP - I am thinking of the
 * managing agent, but it can be much more - will have to be extracted anyway
 * to fill GP, because they are needed. You will push them once you have the
 * permissions."
 *
 * The module reads a document to write a mandate; the same reading fills a
 * GP1 gap. Not keeping what it cost would force redoing it on the next file -
 * and leave GP1 with gaps for every module using it afterwards.
 *
 * ⚠ 🔴 THIS FUNCTION WRITES NOTHING. It builds the LIST of what would have to
 * be written back. The GP1 API is read-only to date, and writing awaits
 * permission; producing the list now avoids paying for the readings again the
 * day it comes.
 */
export type Gp1WriteBackValue = {
  besoin: MandateRequirement;
  /** The empty GP1 columns this value would fill. */
  colonnes: string[];
  /** The value read, and the document it comes from. */
  valeur: string;
  documentId: string;
};

export function valuesToWriteBackToGp1(states: MandateRequirementState[], registry: DocumentReadingRegistry) {
  const list: Gp1WriteBackValue[] = [];
  for (const { besoin: requirement, origine: origin } of states) {
    // ⚠ ONLY WHAT COMES FROM A DOCUMENT IS WRITTEN BACK. A value already coming
    // from GP1 has nothing to rewrite there, and a missing value does not exist.
    if (origin !== "piece") continue;
    const columns = requirement.gp1?.colonnes ?? [];
    if (columns.length === 0) continue;
    const [firstValue] = valuesReadForMandateRequirement(requirement.cle, registry);
    if (!firstValue) continue;
    list.push({
      besoin: requirement,
      colonnes: columns,
      valeur: firstValue.valeur,
      documentId: firstValue.documentId,
    });
  }
  return list;
}

/**
 * WHEN THE DEED CONTRADICTS GP1.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ⚠⚠ GP1 IS NEVER OVERWRITTEN (the agency's ruling, 2026-08-15)
 *
 * "Do not overwrite what is in GP if the deed contradicts it, make a screen and
 * inform the manager. The deed is often old, and some elements may have
 * changed since. But as a rule it carries many strong elements."
 *
 * Each source has its weakness, and they differ in kind: the deed was SEEN and
 * signed, but it is dated; GP1 is up to date, but it is TYPED by hand. Neither
 * wins mechanically. The module shows both, says where each comes from, and
 * lets the manager decide.
 *
 * ⚠ IT IS NOT THE SAME AS A DIVERGENCE BETWEEN TWO DOCUMENTS. There, two
 * readings of the same file contradict each other and one is wrong. Here, both
 * may be right at their date - an owner moves, a co-ownership changes managing
 * agent, a lot is sold.
 */
export type Gp1Divergence = {
  besoin: MandateRequirement;
  valeurGp1: string;
  /** What the documents say, with their provenance. */
  valeursLues: Array<{
    valeur: string;
    nature: DocumentKind;
    documentId: string;
    /** Does this document say the same as GP1? */
    confirmeGp1: boolean;
  }>;
  /**
   * The value pre-ticked when a source is authoritative for this requirement.
   *
   * ⚠ TICKING IS NOT DECIDING: the manager sees everything and can change it.
   * But leaving everything unticked on a surface, while the measurement is
   * authoritative (the agency's ruling), would make them look up on every file an
   * answer already known.
   */
  proposee?: string;
};

/**
 * Which document nature is authoritative, requirement by requirement.
 *
 * ⚠ VERY FEW ENTRIES, ON PURPOSE. A precedence set lightly would choose
 * silently; one is only set where the rule is established.
 */
const AUTHORITATIVE_SOURCE: Record<string, DocumentKind> = {
  // "There must be a document with the surface measurement, and that document is
  // authoritative in the mandate and the lease" (the agency, 2026-08-15).
  surfaceHabitable: "diagnostic",
  // ⚠⚠ THE DEED DESCRIBES THE PROPERTY ON THE DAY OF THE SALE, NOT TODAY (the agency,
  // 17/08/2026): since the purchase the managing agent may have changed and even
  // the shares may have moved. An amendment to the co-ownership rules
  // redistributes the shares, and the managing agent changes at every meeting
  // that decides so. The charge statement is ANNUAL: it is the most recent
  // document about the co-ownership, and it is authoritative. The deed remains
  // the fallback source when no statement was provided.
  syndic: "charges",
  copropriete: "charges",
  tantiemes: "charges",
  /**
   * ⚠⚠ THE MATRIMONIAL REGIME WENT BACK TO GP1 ON 11/09/2026, ON THE AGENCY'S ORDER.
   *
   * The 25/08 audit had made the deed prevail, because its wording is richer
   * ("mariée sous le régime de la séparation de biens pure et simple") than
   * GP1's short form ("Séparation de biens"). But on 6587 the deed only carries
   * "Mariée" - a STATUS, not a regime - and that was pre-ticked, ahead of the
   * real regime GP1 gives.
   *
   * The agency: married is not a matrimonial regime, the regime is separation, and
   * GP1 gives it so it is the default. GP1 therefore follows the general rule
   * again; the deed stays offered alongside, and only when it names a regime
   * (see the refiner).
   */
};

/**
 * The requirements for which GP1 is pre-ticked.
 *
 * ⚠ THE AGENCY'S REQUEST, 2026-08-16: when the property and principal addresses
 * are extracted from GP1, pre-tick that value. The reason is business: both
 * addresses are typed and kept up to date by the agency, while a deed may be
 * twenty years old and an owner moves. The document stays displayed
 * alongside, and the manager can always change - ticking is not deciding.
 */
const GP1_AUTHORITATIVE_EXCEPT = new Set(Object.keys(AUTHORITATIVE_SOURCE));

/**
 * Is GP1 pre-ticked for this requirement?
 *
 * ⚠⚠ IT IS THE GENERAL RULE (the agency, 2026-08-16): as a rule, pre-tick what
 * comes from GP1; sometimes nothing will come from GP1, and that is where the
 * manager must choose. GP1 is typed and kept up to date by the agency; a
 * document may be twenty years old. When GP1 is silent, no box is ticked and
 * the question is really asked.
 *
 * ⚠ A SINGLE FAMILY OF EXCEPTIONS, written elsewhere: the requirements for
 * which a DOCUMENT is authoritative (the measurement for the surface). Listing
 * them here would make them drift from `AUTHORITATIVE_SOURCE` at the first
 * addition.
 */
function gp1IsAuthoritative(requirementKey: string) {
  return !GP1_AUTHORITATIVE_EXCEPT.has(requirementKey);
}

/** Do two spellings of the same value say the same thing? */
function sameValue(a: string, b: string) {
  if (normalize(a) === normalize(b)) return true;
  // ⚠ "12.34" AND "12,34" ARE THE SAME NUMBER, and "12" is not "12.34".
  // Without this comparison, a surface read "12,34" in a sentence passed for a
  // disagreement with GP1's "12.34".
  const toNumber = (s: string) => {
    const n = Number(s.replace(",", ".").trim());
    return Number.isFinite(n) ? n : null;
  };
  const na = toNumber(a);
  const nb = toNumber(b);
  return na !== null && nb !== null && na === nb;
}

export function divergencesWithGp1(
  states: MandateRequirementState[],
  registry: DocumentReadingRegistry,
  /** The value GP1 carries, by requirement key. */
  gp1Values: Record<string, string | null | undefined>
) {
  const divergences: Gp1Divergence[] = [];
  for (const { besoin: requirement } of states) {
    const fromGp1 = gp1Values[requirement.cle]?.trim();
    if (!fromGp1) continue;
    const readValues = valuesReadForMandateRequirement(requirement.cle, registry);
    // ⚠ THE QUESTION IS ONLY ASKED ON DISAGREEMENT. Agreement presented as
    // disagreement would ask a question where everything agrees, and teach the
    // manager to click without reading.
    if (!readValues.some((l) => !sameValue(l.valeur, fromGp1))) continue;
    // ⚠⚠ BUT ALL SOURCES ARE SHOWN, INCLUDING THOSE CONFIRMING GP1. Listing only
    // the contrary values erased the most reliable document as soon as it agreed
    // with GP1: on 6273 the surface diagnostic said the same as GP1, so it was
    // INVISIBLE, and the manager arbitrated between the deed and the tax sheet
    // without knowing the measurement backed GP1. Worse, the "measurement is
    // authoritative" pre-tick could never apply, since it was looked for among the
    // contrary values only.
    const authoritative = AUTHORITATIVE_SOURCE[requirement.cle];
    const authority = authoritative ? readValues.find((l) => l.nature === authoritative) : undefined;
    // ⚠ GP1 FIRST, EXCEPT WHERE A DOCUMENT IS AUTHORITATIVE: the agency keeps GP1
    // up to date, the document may be twenty years old. It stays displayed
    // alongside and stays selectable - ticking is not deciding.
    const proposed = gp1IsAuthoritative(requirement.cle) ? fromGp1 : authority?.valeur;
    divergences.push({
      besoin: requirement,
      valeurGp1: fromGp1,
      valeursLues: readValues.map((l) => ({
        valeur: l.valeur,
        nature: l.nature,
        documentId: l.documentId,
        confirmeGp1: sameValue(l.valeur, fromGp1),
      })),
      proposee: proposed,
    });
  }
  return divergences;
}

/**
 * IS THE PRINCIPAL A COMPANY?
 *
 * ⚠ THE DEED SAYS SO, without being asked: `natureDetention` is "physique" or
 * "morale". The agency, 2026-08-15: once all GP1 fields are taken over and all
 * files read you will know whether it is a company; the deed will be enough,
 * since it all has to be read.
 *
 * ⚠ NULL WHILE NO DEED HAS BEEN READ. Answering "no" by default would drop the
 * Kbis requirement for every SCI whose deed is not yet open - that is, at the
 * very moment we decide what to open.
 */
export function principalIsCompany(registry: DocumentReadingRegistry) {
  const deeds = readingsOfKind(registry, "acte");
  const kbis = readingsOfKind(registry, "kbis");
  // A Kbis extract in the file decides on its own: a company registration is not
  // filed for a property held in one's own name.
  if (kbis.length > 0) return true;
  if (deeds.length === 0) return null;

  for (const a of deeds) {
    const nature = read(a.champs, "acte.natureDetention");
    if (typeof nature === "string" && nature.trim()) {
      return /morale|societe|société|sci\b/i.test(nature);
    }
  }

  // ⚠ AND IF `natureDetention` IS EMPTY, THE HOLDERS' TYPE SAYS IT. That was the
  // 6273 error: the deed carried ""type":"physique","prenom":"Samira"" and the
  // module still asked for a Kbis extract, because it only looked at one field
  // and answered "I do not know". The information was there, one line further.
  for (const a of deeds) {
    const types = readAll(a.champs, "acte.detenteurs.type").flatMap((t) =>
      typeof t === "string" && t.trim().length > 0 ? [t] : []
    );
    if (types.length === 0) continue;
    // A single legal-entity holder is enough to require the Kbis: the mandate must
    // name the company, even if a natural person holds the rest.
    return types.some((t) => /morale|societe|société|sci\b/i.test(t));
  }
  return null;
}

/**
 * IS THE PROPERTY IN CO-OWNERSHIP?
 *
 * ⚠⚠ THE DEED SAYS SO, never an assumption (the agency, 31/08/2026, file 6312: a
 * detached house, so no co-ownership, no managing agent, no shares; we have
 * seen this case before). The 6312 deed describes "une maison individuelle à
 * usage d'habitation", a single plot, and the engine had correctly read
 * `copropriete: false`: the screen still asked for the managing agent, its
 * registration and the shares.
 *
 * ⚠ THE EXCEPTION IS ALSO READ IN THE DEED. A house may fall under a
 * horizontal co-ownership or an ASL; the deed then says so, and the field
 * becomes true. NOTHING is therefore deduced from the property type: the
 * answer is read.
 *
 * ⚠ NULL WHILE NO DEED HAS BEEN READ, and as long as a co-ownership charge
 * statement is in the file the answer is true: nobody files a managing
 * agent's statement for a standalone house.
 */
export function propertyIsInCoOwnership(registry: DocumentReadingRegistry) {
  if (readingsOfKind(registry, "charges").length > 0) return true;
  const deeds = readingsOfKind(registry, "acte");
  if (deeds.length === 0) return null;
  for (const a of deeds) {
    const v = read(a.champs, "acte.copropriete");
    if (typeof v === "boolean") return v;
    if (typeof v === "string" && v.trim()) return /^(oui|true|vrai|1)$/i.test(v.trim());
  }
  return null;
}

/**
 * The requirements to ask for THIS file, once we know who we are dealing with
 * and what is let.
 *
 * ⚠ A CONDITIONAL REQUIREMENT STAYS WHILE WE DO NOT KNOW. Dropping it in doubt
 * would decide that the principal is a natural person, or that the property
 * is not in co-ownership: that is deciding, not observing. Only a `false` READ
 * on a document drops the requirement.
 */
export function mandateRequirementsForPrincipal(
  isCompany: boolean | null,
  /**
   * Is the property in co-ownership? Read on the deed (`acte.copropriete`).
   * ⚠ A detached house has neither managing agent nor shares: asking for them
   * sends people looking for documents that do not exist (the agency, 31/08/2026,
   * file 6312).
   */
  inCoOwnership: boolean | null = null
) {
  return MANDATE_REQUIREMENTS.filter(
    (b) => (!b.siSociete || isCompany !== false) && (!b.siCopropriete || inCoOwnership !== false)
  ).map((b) => {
    /**
     * ═════════════════════════════════════════════════════════════════════════
     * ⚠⚠ NEVER BLOCK ON A CONDITION NOT KNOWN TO BE MET.
     * ═════════════════════════════════════════════════════════════════════════
     *
     * The agency's finding, 04/09/2026: here you kept a piece of the error you made
     * when asking for the selling company's details. The agency's screen showed, in red
     * and with no way out: "Le mandat ne peut pas partir tant qu'il manque : la
     * société mandante, raison sociale, forme, SIREN, siège, gérant", on a file
     * held by two natural persons.
     *
     * ⚠ AND IT IS ALSO THE CAUSE OF THE INERT "VALIDER" BUTTON, unexplained since
     * 03/09: a blocking requirement that cannot be satisfied blocks the whole
     * journey, for good.
     *
     * ⚠ THE MECHANISM. A conditional requirement STAYS while we do not know, and
     * rightly so: dropping it in doubt would decide the principal is a natural
     * person. But "staying" and "blocking the mandate" are two different things,
     * and I had confused them. When the deed was not read, or its reading failed,
     * `isCompany` is `null`: the company question stays open forever, and
     * nothing on screen can close it.
     *
     * ⚠ WHAT WE DO: the requirement STAYS, is visible, is asked, but moves to "to
     * complete, non-blocking". The manager stays in control. The agency's rule 14:
     * flagging without a way to fix only serves me. As soon as the deed or a Kbis
     * decides, the requirement becomes blocking again by itself.
     */
    if (b.siSociete && isCompany === null && b.bloquant) {
      return {
        ...b,
        bloquant: false,
        siIntrouvable:
          "Aucune pièce du dossier ne dit encore si le bailleur est une société : " +
          "l'acte n'a pas été lu, ou sa lecture n'a rien rendu. " +
          b.siIntrouvable,
      };
    }
    if (b.siCopropriete && inCoOwnership === null && b.bloquant) {
      return {
        ...b,
        bloquant: false,
        siIntrouvable: "Aucune pièce du dossier ne dit encore si le bien est en copropriété. " + b.siIntrouvable,
      };
    }
    return b;
  });
}

/**
 * THE FULL PLAN: what the mandate needs, then everything else.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ⚠⚠ TWO GOALS, NOT ONE (the agency's ruling, 2026-08-15)
 *
 * "I want you to read ALL the documents, as you did in the initial engine, to
 * know all the fields - including those not needed for the mandate but which
 * will have to be taken over into GP, and which you will push once connected."
 *
 * The module therefore does not only draft a mandate: it also fills GP1's
 * gaps, which every following module will benefit from. That changes the
 * plan's economy without removing any of its discipline:
 *
 *  1. `forMandate` - the documents carrying information missing for the
 *     mandate, the deed first. Only they BLOCK it.
 *  2. `toCompleteGp1` - the rest of the file. They block nothing: the
 *     mandate can go while they are read.
 *
 * ⚠ THE ORDER MATTERS AND IS DELIBERATE. First read what unblocks the mandate,
 * then what enriches GP1. The reverse would make a complete mandate wait
 * behind reading a document it does not need.
 */
/**
 * THE DOCUMENTS THAT DO NOT EXIST YET WHEN THE MANDATE IS SIGNED.
 *
 * ⚠⚠ A TEST SETTING, NOTHING ELSE (the agency, 2026-08-16): in our tests, and only
 * in our tests, never read what postdates the mandate signature. Barring
 * exceptions, the mandate covers an empty or furnished property to let. So
 * the lease and the check-in report are not read.
 *
 * The reason is substantive: our trial files are extracts taken AFTERWARDS, so
 * they contain documents a real filing would not have. Reading them produces
 * values that will not exist in production - that is how the 6273 build year
 * came from the LEASE instead of the deed.
 *
 * ⚠ IT IS NOT A BUSINESS RULE: a property may arrive ALREADY LET, rarely but it
 * happens, and the lease is then a legitimate document. Hence a setting that
 * can be turned off, never a hard-coded exclusion.
 *
 * ⚠ EXCLUSION IS ON THE LABEL, which contradicts the "the label decides
 * nothing" rule - deliberately: the reading would have to be PAID to find out
 * the document is a lease, and the whole point of the setting is not to pay
 * for it. An excluded document is named on screen, never hidden.
 */
const LABELS_POSTDATING_MANDATE = /\bbail\b|bail_|etat[_\s-]*des[_\s-]*lieux|\bedl\b|quittance|preavis|conge/i;

export function documentPostdatesMandate(label: string) {
  return LABELS_POSTDATING_MANDATE.test(label.normalize("NFD").replace(/[̀-ͯ]/g, ""));
}

export function fullMandateReadingPlan(
  states: MandateRequirementState[],
  registry: DocumentReadingRegistry,
  rawAvailable: Array<{ documentId: string; libelle: string }>,
  options?: {
    /** Excludes lease, check-in report and the like - see the comment above. */
    sansPiecesPosterieuresAuMandat?: boolean;
  }
) {
  const excluded = options?.sansPiecesPosterieuresAuMandat ? rawAvailable.filter((d) => documentPostdatesMandate(d.libelle)) : [];
  const excludedIds = new Set(excluded.map((e) => e.documentId));
  const available = rawAvailable.filter((d) => !excludedIds.has(d.documentId));

  const forMandate = mandateReadingPlan(states, registry, available);
  const alreadyPlanned = new Set(forMandate.map((e) => e.documentId));

  const toCompleteGp1 = available
    .filter((d) => !alreadyPlanned.has(d.documentId) && !isDocumentAlreadyRead(registry, d.documentId))
    .map((d) => ({
      documentId: d.documentId,
      libelleGed: d.libelle,
      // ⚠ NO LINKED REQUIREMENT, AND RIGHTLY SO: they are opened for no gap of the
      // mandate. Inventing one for them would suggest they block it.
      besoins: [],
    }));

  return { pourLeMandat: forMandate, pourCompleterGp1: toCompleteGp1, ecartees: excluded };
}

/**
 * The requirements NO document of the file carries.
 *
 * ⚠⚠ CAN ONLY BE SAID ONCE ALL DOCUMENTS ARE READ, and the function returns
 * an empty list while one is left to open.
 *
 * I had first written the opposite: announce upfront "no lease in this file"
 * to spare the manager a useless reading. That is wrong, and it is even the
 * error the agency has already raised twice. While a document is not opened, we
 * do NOT know what it is: the document filed under "Piece jointe" is precisely
 * the one that contradicts the filing, and file 6381 had a certificate in the
 * "Titre propriete" box. Concluding absence on the strength of labels would be
 * reasoning on file names.
 *
 * So what the function really says: everything was opened, and nothing read
 * carries this information. It is an end-of-reading observation.
 */
export function mandateRequirementsWithoutDocument(
  states: MandateRequirementState[],
  registry: DocumentReadingRegistry,
  available: Array<{ documentId: string; libelle: string }>
) {
  const stillToOpen = available.some((d) => !isDocumentAlreadyRead(registry, d.documentId));
  if (stillToOpen) return [];

  return states
    .filter(({ couvert: covered }) => !covered)
    .filter(({ besoin: requirement }) => requirement.natures.every((nature) => readingsOfKind(registry, nature).length === 0))
    .map(({ besoin: requirement }) => requirement);
}

/**
 * The requirements a reading will not fill, for lack of an extractor.
 *
 * ⚠ DISTINCT FROM "WITHOUT DOCUMENT". Here the document exists and will be
 * read; the engine cannot extract this field from it. Confusing them would
 * ask again for a document already present.
 */
export function unextractableMandateRequirements(states: MandateRequirementState[]) {
  return states
    .filter(({ besoin: requirement, couvert: covered }) => !covered && !requirement.moteurSaitLire)
    .map(({ besoin: requirement }) => requirement);
}

/**
 * What remains to be obtained once all readings are done.
 *
 * Used by the final report: what is missing, why, and what to ask for.
 */
export function uncoveredMandateRequirements(states: MandateRequirementState[]) {
  const remaining = states.filter(({ couvert: covered }) => !covered).map(({ besoin: requirement }) => requirement);
  return {
    bloquants: remaining.filter((b) => b.bloquant),
    autres: remaining.filter((b) => !b.bloquant),
  };
}
