/**
 * Metadata tables shared by the landlord journey components.
 * Kept in one place so they can change without searching 10 files.
 */

import type { DiagKey, EquipmentKey } from "./owner-file-types";

/**
 * Icon name (Lucide catalogue). The domain knows ONLY the name: the UI turns
 * it into a component. That keeps this package usable by the server and the
 * browser alike.
 */
export type LucideIconName = string;

/* ============================================================
   Diagnostics
   ============================================================ */
export const DIAG_META: Record<DiagKey, { label: string; short: string; icon: LucideIconName; extracts: string }> = {
  surface: {
    label: "Surface habitable (loi Boutin)",
    short: "Surface",
    icon: "ClipboardCheck",
    extracts: "surface habitable (jamais la Carrez)",
  },
  dpe: {
    label: "DPE",
    short: "DPE",
    icon: "Thermometer",
    extracts: "classe énergie, GES, validité",
  },
  erp: {
    label: "État des risques (ERP)",
    short: "ERP",
    icon: "AlertTriangle",
    extracts: "risques, date d'établissement",
  },
  amiante: {
    label: "Dossier amiante (DAPP)",
    short: "Amiante",
    icon: "AlertCircle",
    extracts: "résultat, date du repérage",
  },
  plomb: {
    label: "Constat plomb (CREP)",
    short: "Plomb",
    icon: "Droplets",
    extracts: "résultat, date du constat",
  },
  elec: {
    label: "État de l'installation électrique",
    short: "Élec",
    icon: "Zap",
    extracts: "anomalies, date de l'état",
  },
  gaz: {
    label: "État de l'installation gaz",
    short: "Gaz",
    icon: "Flame",
    extracts: "anomalies, date de l'état",
  },
  ensa: {
    label: "Nuisances sonores aériennes (ENSA)",
    short: "ENSA",
    icon: "Wind",
    extracts: "zone de bruit du PEB",
  },
  // Never required for a LETTING (sale only), but if they are provided in
  // the file, they are read and shown like the others.
  termites: {
    label: "État termites",
    short: "Termites",
    icon: "Bug",
    extracts: "résultat, date de l'état",
  },
  merule: {
    label: "Information mérule",
    short: "Mérule",
    icon: "Sprout",
    extracts: "résultat, date",
  },
};

/* ============================================================
   Equipment requiring maintenance
   ============================================================ */
export const EQUIPMENT_META: Record<EquipmentKey, { label: string; icon: LucideIconName; hint: string }> = {
  climatisation: {
    label: "Climatisation",
    icon: "Snowflake",
    hint: "Attestation d'entretien annuel",
  },
  cheminee: {
    label: "Cheminée",
    icon: "Flame",
    hint: "Attestation de ramonage (foyer ouvert, insert, poêle)",
  },
  chaudiereGaz: {
    label: "Chaudière gaz",
    icon: "Flame",
    hint: "Contrat ou attestation d'entretien",
  },
  chaudiereFioul: {
    label: "Chaudière fioul",
    icon: "Flame",
    hint: "Contrat ou attestation d'entretien",
  },
  chaudierePAC: {
    label: "Pompe à chaleur",
    icon: "Wind",
    hint: "Contrat ou attestation d'entretien",
  },
  chaudiereBois: {
    label: "Chaudière bois / granulés",
    icon: "Flame",
    hint: "Attestation d'entretien",
  },
  ballonThermo: {
    label: "Ballon thermodynamique",
    icon: "Droplets",
    hint: "Attestation d'entretien",
  },
  vmc: { label: "VMC", icon: "Wind", hint: "Attestation d'entretien" },
  fosseSeptique: {
    label: "Fosse septique",
    icon: "Droplets",
    hint: "Dernière facture de vidange",
  },
  bacGraisse: {
    label: "Bac à graisse",
    icon: "Droplets",
    hint: "Dernière facture de vidange",
  },
};

/* ============================================================
   Mandatory furniture of a furnished letting (decree 2015-981)
   The landlord ticks what is present; anything missing triggers
   a message asking them to buy it before letting.
   ============================================================ */
export const FURNISHED_LETTING_FURNITURE: Array<{
  key: import("./owner-file-types").MandatoryFurnitureKey;
  label: string;
}> = [
  { key: "literie", label: "Literie avec couette ou couverture" },
  { key: "occultation", label: "Volets ou rideaux dans les chambres" },
  { key: "plaques", label: "Plaques de cuisson" },
  { key: "four", label: "Four ou four à micro-ondes" },
  { key: "refrigerateur", label: "Réfrigérateur avec congélateur (ou compartiment ≤ −6 °C)" },
  { key: "vaisselle", label: "Vaisselle en nombre suffisant pour les repas" },
  { key: "ustensiles", label: "Ustensiles de cuisine" },
  { key: "tableSieges", label: "Table et sièges" },
  { key: "etageres", label: "Étagères de rangement" },
  { key: "luminaires", label: "Luminaires" },
  { key: "entretien", label: "Matériel d'entretien ménager (balai, aspirateur…)" },
];

/* ============================================================
   Universal documents, required whatever the deed contains.
   Offered from the reading screen (animation) to make good use
   of the wait, then attached to their section once the deed is
   read (the agency's decision, 2026-07-11).
   ============================================================ */
export const ALWAYS_REQUIRED_DOCUMENTS = [
  {
    id: "deposant.cni",
    label: "Votre pièce d'identité",
    hint: "CNI, passeport ou titre de séjour - vous êtes signataire dans tous les cas",
    extracts: "nom, date de naissance",
  },
  {
    id: "rib",
    label: "RIB pour le reversement des loyers",
    hint: "Compte du bailleur ou de la société propriétaire",
    extracts: "IBAN, BIC, banque, titulaire",
  },
  {
    id: "bien.taxe",
    label: "Dernière taxe foncière",
    hint: "Le n° fiscal du bien y figure",
    extracts: "n° fiscal, surface",
  },
  {
    id: "bien.pno",
    label: "Attestation Assurance PNO",
    hint: "Police en cours de validité (si vous en avez une)",
    extracts: "compagnie, n° police",
  },
];

/* ============================================================
   Icons of the charge lines (heuristic on the free label)
   ============================================================ */
export function chargeIconFor(label: string) {
  const l = label.toLowerCase();
  if (l.includes("eau")) return "Droplets";
  if (l.includes("chauffage") || l.includes("chaudière")) return "Flame";
  if (l.includes("climat")) return "Snowflake";
  if (l.includes("ascenseur") || l.includes("monte")) return "ArrowUpDown";
  return "Building2";
}

/* ============================================================
   Tooltip texts. The agency's own ones (its insurance partners and
   contracts) come from the application, in `AgencyTerms.infoTexts`.
   ============================================================ */
export const RELET_RENT_18_MONTHS_INFO_TEXT =
  "En zone tendue, la loi encadre le loyer de relocation : si le bien a été loué au cours des 18 derniers mois, le nouveau loyer ne peut en principe pas dépasser celui payé par le précédent locataire. Cette information nous permet de fixer le bon loyer dès le départ.";

/* ============================================================
   Colours used in inline styles (mapped to CSS vars)
   Keeps the mock-up pixel-accurate.
   ============================================================ */
export const INLINE_STYLE_COLORS = {
  cube: "var(--color-cube)",
  cubeBright: "var(--color-cube-bright)",
  cubeLight: "var(--color-cube-light)",
  cubeMid: "var(--color-cube-mid)",
  cubeDark: "var(--color-cube-dark)",
  cubeWash: "var(--color-cube-wash)",
  cubeWashHi: "var(--color-cube-wash-hi)",
  navyAbyss: "var(--color-navy-abyss)",
  navyDeep: "var(--color-navy-deep)",
  navyInk: "var(--color-navy-ink)",
  ink: "var(--color-ink)",
  inkSoft: "var(--color-ink-soft)",
  mute: "var(--color-mute)",
  muteSoft: "var(--color-mute-soft)",
  line: "var(--color-line)",
  lineSoft: "var(--color-line-soft)",
  surface: "var(--color-surface)",
  bg: "var(--color-bg)",
  success: "var(--color-success)",
  successLight: "var(--color-success-light)",
  magicPurple: "var(--color-magic-purple)",
  magicLight: "var(--color-magic-light)",
  warn: "var(--color-warn)",
  warnLight: "var(--color-warn-light)",
} as const;
