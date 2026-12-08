/**
 * Fictitious agency terms for the tests: the shape of an agency's terms, with invented names, rates, amounts, days
 * and clauses. The real terms are data of the applications, never of the library.
 */
import type { AgencyTerms } from "../../src/agencies/agency-terms";
import type { AgencyMandateParameter } from "../../src/mandate/agency-mandate-terms";
import type { MandateCondition } from "../../src/mandate/mandate-conditions";

export const GROUP_INSURANCE_CONTRACTS = {
  gli: {
    numero: "GLI-TEST-0001",
    libelle: "ASSUREUR TEST - loyers impayés seuls",
    primeAuMandat: 2.6,
    honorairesContratHt: 0.5,
    honorairesContratTtc: 0.6,
    coutTotalBailleur: 3.2,
  },
  gliVacance: {
    numero: "GLI-TEST-0002",
    libelle: "ASSUREUR TEST - loyers impayés et vacance locative",
    primeAuMandat: 4.6,
    honorairesContratTtc: 0.9,
    coutTotalBailleur: 5.5,
  },
};

export const DEFAULT_MANDATE_CONDITIONS: MandateCondition[] = [
  {
    cle: "dispositifFiscal",
    question: "Le bien relève-t-il d’un dispositif fiscal ?",
    reponse: "Non",
    origine: "bailleur",
    choix: ["Non", "Pinel", "Denormandie", "Loc’Avantages", "Conventionnement Anah", "Autre"],
    precision:
      "GP1 ne connaît que le Pinel : un Denormandie, un Loc’Avantages ou un " +
      "conventionnement Anah ressortirait à « non » sans que rien ne l’annonce.",
    traduction: { canal: "decision", champ: "dispositifFiscal" },
  },
  {
    cle: "gliProposee",
    question: "L’assurance loyers impayés a-t-elle été proposée ?",
    reponse: "Oui",
    origine: "agence",
    choix: ["Oui", "Non"],
    precision:
      "Le mandat garde la trace de la proposition MÊME REFUSÉE : c’est elle qui " +
      "prouve que le devoir de conseil a été rempli.",
    traduction: { canal: "decision", champ: "gli" },
  },
  {
    cle: "gliAcceptee",
    question: "Le bailleur a-t-il accepté l’assurance loyers impayés ?",
    reponse: "Oui",
    origine: "bailleur",
    choix: ["Oui", "Non", "À demander au bailleur"],
    traduction: { canal: "decision", champ: "gli" },
  },

  {
    cle: "dureeMandat",
    question: "Durée du mandat",
    reponse: "24 mois, tacite reconduction par périodes de 24 mois, 96 mois au total, soit 8 ans",
    origine: "agence",
    bloquant: true,
    precision: "Mention obligatoire au titre de la loi Hoguet.",
    traduction: { canal: "parametre", id: "mandat_duree", forme: "nombre" },
  },
  {
    cle: "honorairesLocation",
    question: "Honoraires de location : montants et assiettes",
    reponse: "À établir depuis les mandats signés",
    origine: "agence",
    precision:
      "Les MONTANTS TOTAUX sont repris, et le gestionnaire peut modifier les " +
      "assiettes de calcul comme les montants. ⚠ DEUX CHIFFRES COEXISTENT et " +
      "personne n’a dit lequel fait foi : GP1 porte un global non ventilé, " +
      "pendant que le module recalcule un mois de loyer moins l’état des lieux " +
      "plus 65 € de rédaction. Une règle de base reste à établir en étudiant " +
      "plusieurs mandats signés.",
    traduction: {
      canal: "interne",
      pourquoi: "montants calculés à l’envoi depuis le loyer et la surface",
    },
  },
  {
    cle: "jourReversement",
    question: "Jour de reversement des loyers au bailleur",
    reponse: "8",
    origine: "agence",
    choix: ["8", "5", "12", "18", "28"],
    precision: "Le jour que l’agence écrit dans ses mandats. Modifiable au cas par cas.",
    traduction: { canal: "parametre", id: "mandat_gestion_reversement_jour", forme: "texte" },
  },
  {
    cle: "mandataire",
    question: "Quelle société porte le mandat ?",
    reponse: "AGENCE A",
    origine: "gp1",
    choix: ["AGENCE A", "AGENCE B", "Un partenaire, sur son propre compte"],
    precision:
      "Tout le bloc mandataire en dépend : carte professionnelle, garantie " +
      "financière, RCS, adresse électronique, série de numéros. La réponse " +
      "vient de GP1 et reste à confirmer, notamment pour un mandat rédigé par " +
      "un partenaire sur son propre compte.",
    bloquant: true,
    traduction: {
      canal: "interne",
      pourquoi: "porté par l’organisation MyNotary, pas par une question du mandat",
    },
  },
  {
    cle: "primeGli",
    question: "Prime d’assurance loyers impayés versée à ASSUREUR TEST",
    reponse: "2,6 %",
    origine: "agence",
    precision: "Écrite telle quelle au mandat.",
    traduction: { canal: "parametre", id: "mandat_gestion_assurance_gli_taux", forme: "nombre" },
  },
  {
    cle: "honorairesContratAssurance",
    question: "Honoraires de gestion du contrat d’assurance (marge de l’agence)",
    reponse: "0,60 % TTC",
    origine: "agence",
    precision: "0,50 % HT, en plus de la prime versée à ASSUREUR TEST.",
    traduction: {
      canal: "parametre",
      id: "mandat_gestion_assurance_gli_complementaire_taux",
      forme: "nombre",
    },
  },
  {
    cle: "mediateur",
    question: "Médiateur de la consommation",
    reponse: "MÉDIATEUR TEST",
    origine: "agence",
    precision: "Mention obligatoire.",
    traduction: {
      canal: "interne",
      pourquoi: "aucune question MyNotary relevée pour le médiateur",
    },
  },
  {
    cle: "plafondTravaux",
    question: "Plafond de travaux sans accord préalable",
    reponse: "30 % du loyer mensuel, avec un plancher de 150 € TTC",
    origine: "calcul",
    precision: "Rarement modifié, mais modifiable.",
    traduction: { canal: "parametre", id: "mandat_gestion_travaux_plafond", forme: "nombre" },
  },
  {
    cle: "contratGroupe",
    question: "Quel contrat groupe d’assurance ?",
    reponse: `${GROUP_INSURANCE_CONTRACTS.gli.libelle} - n° ${GROUP_INSURANCE_CONTRACTS.gli.numero}`,
    origine: "agence",
    choix: [
      `${GROUP_INSURANCE_CONTRACTS.gli.libelle} - n° ${GROUP_INSURANCE_CONTRACTS.gli.numero}`,
      `${GROUP_INSURANCE_CONTRACTS.gliVacance.libelle} - n° ${GROUP_INSURANCE_CONTRACTS.gliVacance.numero}`,
    ],
    precision:
      "⚠ DEUX CONTRATS EXISTENT : loyers impayés seuls, ou loyers impayés ET " +
      "vacance locative. Proposer le mauvais numéro rattacherait le bailleur à " +
      "une couverture qui n’est pas celle qu’il a acceptée.",
    traduction: { canal: "decision", champ: "vacance" },
  },
  {
    cle: "usageCopropriete",
    question: "La copropriété est-elle à usage d’habitation ?",
    reponse: "Oui",
    origine: "mynotary",
    choix: ["Oui", "Non, usage commercial", "Mixte"],
    siCopropriete: true,
    precision:
      "Il s’agit de l’affectation prévue par le RÈGLEMENT DE COPROPRIÉTÉ, pas " +
      "de l’usage du lot. Presque toujours « oui ». ⚠ La question ne s’affiche " +
      "pas sur une monopropriété, où elle n’aurait aucun sens.",
    traduction: {
      canal: "interne",
      pourquoi: "aucune question MyNotary relevée pour l’usage du règlement de copropriété",
    },
  },

  {
    cle: "capaciteJuridique",
    question: "Capacité juridique du mandant",
    reponse: "Aucun régime de protection",
    origine: "agence",
    choix: ["Aucun régime de protection", "Sous tutelle", "Sous curatelle", "Sous sauvegarde de justice"],
    precision:
      "Un mandant sous tutelle ou curatelle ne peut pas signer seul : le mandat " +
      "devrait alors désigner son représentant. Tant qu'aucun mandant n'est " +
      "connu du dossier, rien n'est déclaré chez MyNotary : la capacité de " +
      "chaque mandant se déclare par sa propre ligne, dès que l'acte le nomme ; " +
      "une mesure de protection change tout le bloc signataire.",
    traduction: {
      canal: "interne",
      pourquoi:
        "sans mandant connu, rien ne part : la capacité se déclare par une ligne " + "par mandant dès que l'acte le nomme",
    },
  },
  {
    cle: "procurationMandant",
    question: "Le mandant donne-t-il procuration pour signer ce mandat ?",
    reponse: "Non",
    origine: "agence",
    choix: ["Non", "Oui"],
    precision:
      "Le parcours fait signer le mandant lui-même, par voie électronique : la " +
      "procuration est l’exception. Tant qu'aucun mandant n'est connu du " +
      "dossier, rien n'est déclaré chez MyNotary : « aucune procuration » se " +
      "déclare par une ligne PAR mandant, pour le contrat du mandat, dès que " +
      "l'acte le nomme (depuis le 21/09/2026).",
    traduction: {
      canal: "interne",
      pourquoi:
        "sans mandant connu, rien ne part : la procuration se déclare par une " + "ligne par mandant dès que l'acte le nomme",
    },
  },
];
export const AGENCY_MANDATE_PARAMETERS: AgencyMandateParameter[] = [
  {
    id: "mandat_gestion_duree",
    valeur: "mandat_gestion_duree_mois",
    source: "durée exprimée en mois (famille employée par le modèle MyNotary)",
    masque: true,
  },
  {
    id: "mandat_duree",
    valeur: 24,
    source: "« Le mandat est consenti pour une durée initiale de deux (2) ans »",
    libelle: "Durée du mandat",
    groupe: "Durée du mandat",
    unite: "mois",
    type: "nombre",
  },
  {
    id: "mandat_reconduction",
    valeur: "oui",
    source: "« Il est ensuite reconduit tacitement par périodes de deux (2) ans »",
    libelle: "Renouvellement par tacite reconduction",
    groupe: "Durée du mandat",
    type: "choix",
    choix: [
      { valeur: "oui", libelle: "Oui" },
      { valeur: "non", libelle: "Non" },
    ],
  },
  {
    id: "mandat_duree_recondution",
    valeur: 24,
    source: "« par périodes de deux (2) ans »",
    libelle: "Durée de chaque renouvellement",
    groupe: "Durée du mandat",
    unite: "mois",
    type: "nombre",
  },
  {
    id: "mandat_duree_recondution_totale",
    valeur: 96,
    source: "« dans la limite d'une durée totale de huit (8) ans »",
    libelle: "Durée totale maximale",
    groupe: "Durée du mandat",
    unite: "mois",
    type: "nombre",
  },

  {
    id: "mandat_gestion_rapport",
    valeur: "trimestres",
    source: "« Le MANDATAIRE adresse au MANDANT un compte rendu de gestion chaque trimestre »",
    libelle: "Compte rendu de gestion adressé tous les",
    groupe: "Rythme de la gestion",
    type: "texte",
  },
  {
    id: "mandat_gestion_arret_compte",
    valeur: "trimestre",
    source: "« Les comptes sont arrêtés à la fin de chaque trimestre »",
    libelle: "Arrêt des comptes à la fin de chaque",
    groupe: "Rythme de la gestion",
    type: "texte",
  },
  {
    id: "mandat_gestion_reversement_jour",
    valeur: "8",
    source: "« Les sommes revenant au MANDANT lui sont virées à partir du 8 de chaque mois »",
    libelle: "Reversement des loyers au propriétaire, à partir du",
    groupe: "Rythme de la gestion",
    unite: "de chaque mois",
    type: "texte",
  },
  {
    id: "mandat_gestion_depot_conservation",
    valeur: "oui",
    source: "« Le MANDATAIRE détient le dépôt de garantie versé par le locataire »",
    libelle: "Dépôt de garantie conservé par l'agence",
    groupe: "Rythme de la gestion",
    type: "choix",
    choix: [
      { valeur: "oui", libelle: "Oui" },
      { valeur: "non", libelle: "Non, remis au propriétaire" },
    ],
  },

  {
    id: "mandat_gestion_calcul_honoraires",
    valeur: "honoraires_gestion_pourcentage",
    source: "honoraires exprimés en pourcentage",
    masque: true,
  },
  {
    id: "mandat_gestion_honoraires_pourcentage",
    valeur: 6.8,
    source: "« Honoraires de gestion : 6,8 % TTC des loyers et charges encaissés, TVA de 20 % incluse »",
    libelle: "Honoraires de gestion courante",
    groupe: "Honoraires de gestion",
    unite: "% TTC",
    type: "nombre",
  },
  {
    id: "mandat_gestion_honoraires_assiette",
    valeur: "des loyers et charges encaissés, TVA de 20 % incluse",
    source: "même clause",
    libelle: "Assiette des honoraires de gestion",
    groupe: "Honoraires de gestion",
    type: "texte",
  },
  {
    id: "mandat_gestion_honoraires_versement",
    valeur: "honoraires_gestion_versement_prelevement",
    source: "« imputés sur chaque relevé de gestion »",
    libelle: "Versement des honoraires de gestion",
    groupe: "Honoraires de gestion",
    type: "choix",
    choix: [
      { valeur: "honoraires_gestion_versement_prelevement", libelle: "Imputés sur chaque relevé de gestion" },
      { valeur: "honoraires_gestion_versement_mensuel", libelle: "Versés un jour fixe du mois" },
      { valeur: "honoraires_gestion_versement_autre", libelle: "Autres modalités" },
    ],
  },

  {
    id: "mandat_gestion_travaux",
    valeur: "mandat_gestion_travaux_plafonds",
    source: "un plafond est prévu",
    masque: true,
  },

  {
    id: "mandat_registre",
    valeur: "gestion",
    source: "mandat de GESTION, par opposition au registre des transactions",
    masque: true,
  },
  {
    id: "mandat_numero_gestion",
    valeur: "",
    source:
      "n'existe pas encore a ce stade : le mandat se genere, le proprietaire le signe, PUIS il est inscrit au registre et recoit son numero. A renseigner APRES signature (il vient de GP1)",
    libelle: "Numero au registre des mandats (apres signature)",
    groupe: "Duree du mandat",
    type: "texte",
  },
  {
    id: "mandat_date",
    valeur: "",
    source:
      "laisse VIDE a dessein : en signature electronique, la date est celle de l'horodatage. La renseigner ici affirmerait une signature qui n'a pas eu lieu - a ne remplir que pour une signature papier",
    libelle: "Date de signature du mandat (AAAA-MM-JJ)",
    groupe: "Duree du mandat",
    type: "texte",
  },

  {
    id: "mandat_resiliation_gestion_methode",
    valeur: "terme",
    source: "« chaque partie peut y mettre fin au terme d'une periode [...] avec un preavis de deux (2) mois »",
    libelle: "Resiliation du mandat",
    groupe: "Duree du mandat",
    type: "choix",
    choix: [
      { valeur: "terme", libelle: "Au terme de chaque periode" },
      { valeur: "anniversaire", libelle: "A la date anniversaire" },
      { valeur: "autre", libelle: "Autres modalites" },
    ],
  },

  {
    id: "mandat_pouvoir",
    valeur: "oui",
    source: "« etablir et signer les baux au nom du MANDANT »",
    libelle: "Pouvoir de signer le bail au nom du proprietaire",
    groupe: "Duree du mandat",
    type: "choix",
    choix: [
      { valeur: "oui", libelle: "Oui" },
      { valeur: "non", libelle: "Non, le proprietaire signe lui-meme" },
    ],
  },

  {
    id: "mandat_signature_hors_etablissement",
    valeur: "oui",
    source: "parcours entierement en ligne : le mandat est signe hors etablissement",
    masque: true,
  },
  {
    id: "mandat_signature_hors_agence",
    valeur: "oui",
    source: "meme raison, formulation voisine de leur schema",
    masque: true,
  },

  {
    id: "mandat_gestion_location_statut",
    valeur: "oui",
    source: "le mandat détaille les honoraires de location",
    masque: true,
  },
];
export const MANDATE_TEXTS_TO_COPY_MANUALLY: Array<{ cle: string; titre: string }> = [
  { cle: "clausesParticulieres", titre: "Clauses particulières de l’agence" },
  { cle: "cautionnementAlternatif", titre: "Repli en cautionnement quand la GLI refuse (0,8 % TTC, annule la GLI)" },
  { cle: "honorairesGestionContratsAssurance", titre: "Honoraires de gestion des contrats d’assurance (0,50 % HT)" },
  { cle: "informationAssurance", titre: "Information préalable du bailleur sur l’assurance" },
  { cle: "autresPrestations", titre: "Barème des autres prestations et évolution de la TVA" },
  { cle: "substitutionRechercheLocataire", titre: "Substitution pour la recherche d’un locataire" },
  { cle: "pouvoirConcurrent", titre: "Interdiction de pouvoir concurrent" },
];
export const TERMS = {
  rentGuaranteeInsurer: "ASSUREUR TEST",
  groupInsuranceContracts: GROUP_INSURANCE_CONTRACTS,
  leaseDraftingFeeInclTax: 65,
  worksSpendingCap: { rentShare: 0.3, floorInclTax: 150 },
  mandateParameters: AGENCY_MANDATE_PARAMETERS,
  defaultMandateConditions: DEFAULT_MANDATE_CONDITIONS,
  mandateHolders: { GEST: "AGENCE A", BEE: "AGENCE B" },
  mandateTextsToCopyManually: MANDATE_TEXTS_TO_COPY_MANUALLY,
  infoTexts: {
    locarecours: "Texte d'information de test : recours.",
    pno: "Texte d'information de test : PNO.",
    gli: "Texte d'information de test : GLI.",
    rentalVacancy: "Texte d'information de test : vacance locative.",
    sittingTenantGli: "Texte d'information de test : locataire en place.",
  },
} satisfies AgencyTerms;
