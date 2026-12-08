/**
 * The sitting tenant's documents, by employment status: what the owner of a
 * property already let for less than six months must provide (see
 * `sitting-tenant-requirements.ts`, which derives the list and the text from it).
 */

/** Icon key: the display layer (Vue) maps it to a component. */
export type EmploymentProfileIcon = "briefcase" | "coins" | "graduation" | "shield" | "user";

export type EmploymentSituationKey =
  "salarie" | "fonctionnaire" | "dirigeant" | "independant" | "intermittent" | "demandeur" | "retraite" | "etudiant";

export type Slot = {
  id: string;
  label: string;
  hint?: string;
  extracts?: string;
  multi?: boolean;
  hasParentalCheckbox?: boolean;
};

export type TenantDocumentBlock = {
  id: string;
  title: string;
  subtitle: string;
  icon: EmploymentProfileIcon;
  slots: Slot[];
};

/* ============================================================
   Employment situations (multi-select)
   ============================================================ */
export const EMPLOYMENT_SITUATIONS: Array<{
  v: EmploymentSituationKey;
  l: string;
  icon: EmploymentProfileIcon;
  hint: string;
}> = [
  { v: "salarie", l: "Salarié", icon: "briefcase", hint: "CDI, CDD, intérim" },
  { v: "fonctionnaire", l: "Fonctionnaire", icon: "briefcase", hint: "Titulaire, contractuel" },
  {
    v: "dirigeant",
    l: "Dirigeant / gérant",
    icon: "briefcase",
    hint: "SAS, SARL, président, gérant majoritaire",
  },
  {
    v: "independant",
    l: "Indépendant / libéral",
    icon: "briefcase",
    hint: "Auto-entrepreneur, profession libérale, artisan",
  },
  { v: "intermittent", l: "Intermittent du spectacle", icon: "briefcase", hint: "" },
  { v: "demandeur", l: "Demandeur d'emploi", icon: "briefcase", hint: "" },
  { v: "retraite", l: "Retraité", icon: "briefcase", hint: "" },
  { v: "etudiant", l: "Étudiant / apprenti", icon: "graduation", hint: "Garant ou VISALE requis" },
];

/* ============================================================
   Document blocks for the combined situations
   ============================================================ */
export function tenantDocumentBlocksForSituations(situations: EmploymentSituationKey[], tenantId: number) {
  const prefix = `loc${tenantId}`;
  const blocks: TenantDocumentBlock[] = [];
  // NB: the identity document and the tax notice are in no block: they form the
  // base set (TENANT_BASE_DOCUMENTS, in sitting-tenant-requirements.ts).

  // EMPLOYEE BLOCK
  if (situations.includes("salarie")) {
    blocks.push({
      id: "salarie",
      title: "Justificatifs salarié",
      subtitle: "Contrat et bulletins de salaire",
      icon: "briefcase",
      slots: [
        {
          id: `${prefix}.contratSalarie`,
          label: "Contrat de travail ou attestation employeur",
          hint: "Toutes les pages, type de contrat, date d'embauche",
          extracts: "type contrat, employeur, date début, période d'essai",
        },
        {
          id: `${prefix}.bulletinsSalarie`,
          label: "3 derniers bulletins de salaire",
          hint: "1 PDF avec 3 bulletins, ou 3 fichiers séparés (multi-upload)",
          extracts: "salaires nets, employeur, primes, cumul depuis janvier",
          multi: true,
        },
      ],
    });
  }

  // CIVIL SERVANT BLOCK
  if (situations.includes("fonctionnaire")) {
    blocks.push({
      id: "fonctionnaire",
      title: "Justificatifs fonctionnaire",
      subtitle: "Arrêté de titularisation et bulletins",
      icon: "briefcase",
      slots: [
        {
          id: `${prefix}.arrete`,
          label: "Arrêté de titularisation ou contrat",
          hint: "Pour titulaires ou contractuels de la fonction publique",
          extracts: "corps, grade, employeur public",
        },
        {
          id: `${prefix}.bulletinsFonct`,
          label: "3 derniers bulletins de salaire",
          hint: "1 PDF avec 3 bulletins, ou 3 fichiers séparés",
          extracts: "salaires nets, primes, cumul depuis janvier",
          multi: true,
        },
      ],
    });
  }

  // COMPANY DIRECTOR BLOCK
  if (situations.includes("dirigeant")) {
    blocks.push({
      id: "dirigeant",
      title: "Justificatifs dirigeant",
      subtitle: "Société et rémunération de gérance",
      icon: "briefcase",
      slots: [
        {
          id: `${prefix}.kbisDirigeant`,
          label: "Kbis de la société",
          hint: "Extrait de moins de 3 mois",
          extracts: "raison sociale, SIRET, fonction, capital",
        },
        {
          id: `${prefix}.bilansDirigeant`,
          label: "2 derniers bilans",
          hint: "Pour évaluer la santé de la société",
          extracts: "résultats, chiffre d'affaires",
          multi: true,
        },
        {
          id: `${prefix}.attRemuneration`,
          label: "Attestation de rémunération",
          hint: "Établie par votre comptable",
          extracts: "rémunération de gérance, période",
        },
      ],
    });
  }

  // SELF-EMPLOYED BLOCK
  if (situations.includes("independant")) {
    blocks.push({
      id: "independant",
      title: "Justificatifs indépendant / auto-entreprise",
      subtitle: "Statut et comptabilité",
      icon: "briefcase",
      slots: [
        {
          id: `${prefix}.kbis`,
          label: "Carte professionnelle, RM ou Kbis",
          hint: "Selon votre statut",
          extracts: "raison sociale, SIRET, date d'immatriculation",
        },
        {
          id: `${prefix}.bilans`,
          label: "2 derniers bilans",
          hint: "Ou attestation comptable de ressources pour l'exercice en cours",
          extracts: "résultats, chiffre d'affaires",
          multi: true,
        },
      ],
    });
  }

  // ENTERTAINMENT FREELANCER BLOCK
  if (situations.includes("intermittent")) {
    blocks.push({
      id: "intermittent",
      title: "Justificatifs intermittent",
      subtitle: "URSSAF et contrats récents",
      icon: "briefcase",
      slots: [
        {
          id: `${prefix}.urssaf`,
          label: "2 derniers bilans annuels URSSAF",
          hint: "",
          extracts: "cotisations, statut intermittent",
          multi: true,
        },
        {
          id: `${prefix}.contratsInter`,
          label: "Contrats et bulletins des 3 derniers mois",
          hint: "Multi-upload accepté",
          extracts: "missions, employeurs",
          multi: true,
        },
      ],
    });
  }

  // JOB SEEKER BLOCK
  if (situations.includes("demandeur")) {
    blocks.push({
      id: "demandeur",
      title: "Justificatifs demandeur d'emploi",
      subtitle: "ARE et droits sociaux",
      icon: "briefcase",
      slots: [
        {
          id: `${prefix}.areAtt`,
          label: "Attestation ARE",
          hint: "Justifiant du nombre de jours restants",
          extracts: "montant, durée restante",
        },
        {
          id: `${prefix}.caf`,
          label: "Attestation CAF ou simulation APL",
          hint: "Si applicable",
          extracts: "droits sociaux",
        },
        {
          id: `${prefix}.pension`,
          label: "Ordonnance ou notification de pensions",
          hint: "Si pensions allouées par décision de justice",
          extracts: "montants, durées",
        },
      ],
    });
  }

  // RETIREE BLOCK
  if (situations.includes("retraite")) {
    blocks.push({
      id: "retraite",
      title: "Justificatifs retraité",
      subtitle: "Pensions et caisses de retraite",
      icon: "briefcase",
      slots: [
        {
          id: `${prefix}.bulletinsPension`,
          label: "Derniers bulletins de pension",
          hint: "Multi-upload accepté",
          extracts: "montants pensions",
          multi: true,
        },
        {
          id: `${prefix}.relevesCaisses`,
          label: "Relevés des caisses de retraite",
          hint: "Tous régimes confondus",
          extracts: "caisses, montants",
          multi: true,
        },
      ],
    });
  }

  // STUDENT BLOCK
  if (situations.includes("etudiant")) {
    blocks.push({
      id: "etudiant",
      title: "Justificatifs étudiant / apprenti",
      subtitle: "Scolarité",
      icon: "graduation",
      slots: [
        {
          id: `${prefix}.scolarite`,
          label: "Carte étudiant ou attestation de scolarité",
          hint: "Pour l'année à venir, ou contrat d'apprentissage",
          extracts: "établissement, formation, année",
        },
      ],
    });
  }

  return blocks;
}
