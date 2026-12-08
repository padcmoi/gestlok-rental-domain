import type { DocumentReadingRegistry } from "../documents/document-reading-registry";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * THE SHARED EQUIPMENT OF THE BUILDING.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠⚠ THE AGENCY'S REQUEST, 09/09/2026: « si l'équipement est une chaudière gaz
 * COLLECTIVE, il faudra le rentrer dans "équipements collectifs", qui est une
 * case que tu vas créer dans le bloc 03 de l'écran 3, au niveau de la
 * COPROPRIÉTÉ. De même tu vas lister dans ce bloc les équipements collectifs
 * que tu auras pu déduire de la lecture du DÉCOMPTE DE CHARGES ou du DPE,
 * notamment : eau froide, eau chaude, chauffage chaudière gaz, chauffage
 * chaudière fioul, etc. »
 *
 * ⚠ WHY THIS DISTINCTION MATTERS, AND IT IS NOT COSMETIC. A PRIVATE gas
 * boiler requires the landlord to provide the indoor gas installation
 * diagnosis; a SHARED boiler belongs to the building and requires nothing of
 * the kind. Mixing them up requests a document that is not due, or hides one
 * that is.
 *
 * ⚠⚠ EVERYTHING IS ALREADY READ AND PAID FOR. Three sources, all in the
 * registry: the lines of the SERVICE CHARGE STATEMENT (a co-ownership charge
 * line designates shared equipment by nature), the equipment the DPE declares
 * shared, and the equipment the LEASE lists. No spending.
 *
 * ⚠ WE NAME THE SOURCE (rule 16). "Chauffage collectif" seen in the lease and
 * "chauffage collectif" inferred from a charge line are not equivalent: the
 * manager must know where each line comes from to go and check.
 */

export type SharedBuildingEquipment = {
  /** The label, as written to the manager. */
  libelle: string;
  /** Where it comes from: « le bail », « le décompte de charges · fichier.pdf »… */
  origine: string;
};

/**
 * ⚠⚠ WHAT A CHARGE LINE DESIGNATES AS SHARED EQUIPMENT.
 *
 * ⚠ ONLY ACTUAL EQUIPMENT IS TAKEN. A statement also carries lines that are
 * not equipment (managing agent fees, building insurance, works fund):
 * listing them would pass an accounting line off as an installation, and the
 * manager would look for a boiler that does not exist.
 */
const LINE_NAMES_EQUIPMENT: Array<{ motif: RegExp; libelle: string }> = [
  { motif: /eau\s*chaude|\becs\b/i, libelle: "Eau chaude collective" },
  { motif: /eau\s*froide|compteur.{0,10}eau/i, libelle: "Eau froide collective" },
  { motif: /chauffage.{0,20}(gaz)|gaz.{0,20}chauffage/i, libelle: "Chauffage collectif au gaz" },
  { motif: /chauffage.{0,20}(fioul|fuel|mazout)/i, libelle: "Chauffage collectif au fioul" },
  { motif: /chauffage/i, libelle: "Chauffage collectif" },
  { motif: /ascenseur/i, libelle: "Ascenseur" },
  { motif: /vmc|ventilation/i, libelle: "Ventilation mécanique de l'immeuble" },
  { motif: /interphone|visiophone/i, libelle: "Interphone" },
  { motif: /antenne|television|tv\b/i, libelle: "Antenne collective" },
  { motif: /espaces?\s*verts?/i, libelle: "Espaces verts" },
  { motif: /gardien|concierge/i, libelle: "Gardiennage" },
  { motif: /vide-?ordures/i, libelle: "Vide-ordures" },
];

/** What a free text names as shared equipment. */
function normalizedLabel(text: string) {
  for (const p of LINE_NAMES_EQUIPMENT) {
    if (p.motif.test(text)) return p.libelle;
  }
  return null;
}

/**
 * THE SHARED EQUIPMENT NAMED BY THE FILE, with its origin.
 *
 * @param registry the documents already read, nothing more
 */
export function findSharedBuildingEquipment(registry: DocumentReadingRegistry) {
  const out: SharedBuildingEquipment[] = [];
  const seen = new Set<string>();

  const add = (label: string | null, origin: string) => {
    if (!label) return;
    const fingerprint = `${label}|${origin}`;
    if (seen.has(fingerprint)) return;
    // ⚠ The same equipment seen by TWO sources is kept TWICE: agreement is
    // information, and hiding it would amount to choosing.
    seen.add(fingerprint);
    out.push({ libelle: label, origine: origin });
  };

  for (const reading of Object.values(registry)) {
    const fields = reading.champs;

    /* ── 1. The lines of the service charge statement ────────────────── */
    const charges = fields.charges as { lignes?: Array<{ label?: string }> } | undefined;
    for (const line of charges?.lignes ?? []) {
      const label = String(line?.label ?? "").trim();
      if (!label) continue;
      add(normalizedLabel(label), `le décompte de charges · ${reading.nomFichier}`);
    }

    /* ── 2. What the DPE declares shared ─────────────────────────────── */
    const dpe = (fields.diagnostics as { dpe?: Record<string, unknown> } | undefined)?.dpe;
    const sharedFromDpe = Array.isArray(dpe?.equipementsCollectifs) ? (dpe.equipementsCollectifs as unknown[]) : [];
    for (const raw of sharedFromDpe) {
      const value: unknown = raw ?? "";
      const text = String(value).trim();
      if (!text) continue;
      add(normalizedLabel(text) ?? text, `le DPE · ${reading.nomFichier}`);
    }

    /* ── 3. What the lease lists ─────────────────────────────────────── */
    const lease = fields.bail as { equipementsCollectifs?: unknown } | undefined;
    const sharedFromLease = Array.isArray(lease?.equipementsCollectifs) ? (lease.equipementsCollectifs as unknown[]) : [];
    for (const raw of sharedFromLease) {
      const value: unknown = raw ?? "";
      const text = String(value).trim();
      if (!text) continue;
      add(normalizedLabel(text) ?? text, `le bail · ${reading.nomFichier}`);
    }
  }

  return out;
}

/**
 * THE SUMMARY LIST, one label per equipment, with all its sources.
 *
 * ⚠ This is the shape the screen displays: one line per equipment, with the
 * documents naming it alongside, so one can go and check.
 */
export function summarizeSharedBuildingEquipment(registry: DocumentReadingRegistry) {
  const byLabel = new Map<string, string[]>();
  for (const e of findSharedBuildingEquipment(registry)) {
    const list = byLabel.get(e.libelle) ?? [];
    if (!list.includes(e.origine)) list.push(e.origine);
    byLabel.set(e.libelle, list);
  }
  return [...byLabel.entries()].map(([label, origins]) => ({ libelle: label, origines: origins }));
}
