/**
 * THE DWELLING'S EQUIPMENT, SEARCHED FOR IN EVERY DOCUMENT READ.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * THE FIRST DEFECT (the agency, 18/08/2026, on file 6273)
 *
 * The screen pre-ticked no equipment, for a reason that had nothing to do
 * with pre-ticking: THE DATA WAS NOT THERE. In the kept readings of 6273,
 * `diagnostics.dpe.equipements` is `[]` and `acteComplements.equipements` is
 * `[]`. So we search EVERYWHERE: the dedicated fields (the deed, its second
 * pass, the DPE), then the TEXT of the documents.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ⚠⚠ THE SECOND DEFECT, AND THE RULE IT LED TO (the agency, 17/08/2026)
 *
 * Searching everywhere had ticked the VMC of 6273 on the strength of a line
 * "PARTS EGALES VMC" in the service charge statement. That is the OPPOSITE
 * of proof: "in that case it is SHARED equipment, not private, so take it
 * out of the equipment". A co-ownership charge item by nature designates
 * COLLECTIVE equipment of the building, maintained by the managing agent and
 * paid by all co-owners. The mandate commits the agency on the dwelling's
 * PRIVATE equipment.
 *
 * The engine already knew it for the deed, whose reading instruction says
 * "equipment OF THE DWELLING whose presence the deed asserts (never the
 * building's collective equipment)". It now applies it everywhere.
 *
 * THESE NO LONGER TICK ANYTHING, because they describe the building and its
 * charges:
 *   - `charges.lignes[].label`, the items of the co-ownership statement;
 *   - `bail.equipementsCollectifs`, which the lease itself calls "collectifs";
 *   - `bail.postesCharges`, of the same nature as the statement (what the
 *     provision covers: water, heating, lift, upkeep of common areas).
 *
 * ⚠ THEY ARE NOT SILENCED EITHER. What they name comes out in `communs`,
 * under the UNticked box: the manager reads "nommé au décompte de charges
 * comme équipement commun de l'immeuble" and decides knowingly. A module
 * silent about what it saw would be worth less than a module that is wrong:
 * nobody would know there is something to check.
 *
 * THESE STILL TICK, because they describe THE DWELLING: the dedicated fields
 * of the deed and of its second pass, the DPE's dedicated field, the text of
 * the diagnostics (summaries, conclusions, alerts), the description of the
 * deed's lots, and two lease fields about the let dwelling rather than the
 * building (`equipementsTic`, `partiesCommunes`: see the dwelling texts
 * below).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * ⚠⚠ THE AGENCY'S RULE: WE TICK WHAT A DOCUMENT ASSERTS.
 *
 * "Only tick what the documents assert." A gas installation report proves a
 * gas installation EXISTS; it does not prove a gas BOILER, which may be a
 * cooker or a water heater. Ticking it anyway would have a mandate signed
 * that commits the agency to maintain a device that does not exist. What is
 * only likely is FLAGGED, without being ticked.
 *
 * ⚠ EVERY BOX SAYS WHICH DOCUMENT IT COMES FROM ("I want you to show under
 * each pre-tick which document names it", 18/08/2026). A ticked box without
 * its source cannot be checked: it is the "nothing comes from nowhere" rule,
 * applied to equipment.
 */

import type { EquipmentKey } from "../owner-file/owner-file-types";
import type { DocumentKind, RegisteredDocumentReading, DocumentReadingRegistry } from "../documents/document-reading-registry";

/** A piece of equipment named by a document, and the document that names it. */
export type EquipmentEvidence = {
  cle: EquipmentKey;
  /** The document, named the way the manager will recognise it: kind + file. */
  origine: string;
  /** What prevents a conclusion. Set for LEADS only. */
  reserve?: string;
  /**
   * ⚠ THE DOCUMENT ITSELF, to OPEN it where it names the equipment (the agency,
   * 12/09/2026: "a link to the place in the document where the equipment is
   * stated"). `origine` is a sentence; this is the address.
   */
  documentId?: string;
  /** True when the DPE says so: the DPE's landmark page then opens. */
  duDpe?: boolean;
};

export type EquipmentFoundInDocuments = {
  /** What a document ASSERTS about the DWELLING: only these come pre-ticked. */
  affirmes: EquipmentEvidence[];
  /** What is likely without being proven: flagged, never ticked. */
  pistes: EquipmentEvidence[];
  /**
   * What a document names as SHARED equipment of the building.
   *
   * ⚠ NEVER TICKED, BUT NEVER SILENCED. The 6273 service charge statement
   * names a VMC: it is the building's, maintained by the managing agent, not
   * the dwelling's. The `reserve` says exactly that, under a box left empty.
   * Equipment already ASSERTED elsewhere does not appear here: the box is
   * ticked, the notice would no longer make sense.
   */
  communs: EquipmentEvidence[];
  /** What the documents say without naming any of the ten pieces of equipment. */
  notes: string[];
  /** The documents actually examined, by name. Used by the nothing-found message. */
  piecesRegardees: string[];
};

/**
 * A document's name in the manager's words.
 *
 * ⚠ THE KIND ALONE DESIGNATES NO DOCUMENT: "diagnostic" does not say which of
 * the file's five reports holds the value. The file name goes with it.
 */
const DOCUMENT_KIND_LABEL: Record<DocumentKind, string> = {
  acte: "titre de propriété",
  cni: "pièce d’identité",
  rib: "relevé d’identité bancaire",
  kbis: "extrait Kbis",
  statuts: "statuts de la société",
  taxe: "avis de taxe foncière",
  charges: "décompte de charges",
  pno: "attestation d’assurance PNO",
  bail: "bail d’habitation",
  edl: "état des lieux",
  ficheBien: "fiche « informations sur un bien »",
  diagnostic: "diagnostic",
  autre: "document non typé",
};

function documentName(p: RegisteredDocumentReading) {
  return `${DOCUMENT_KIND_LABEL[p.nature]} · ${p.nomFichier}`;
}

/** The ten keys of the closed list, to validate what the engine returns. */
const VALID_KEYS: EquipmentKey[] = [
  "climatisation",
  "cheminee",
  "chaudiereGaz",
  "chaudiereFioul",
  "chaudierePAC",
  "chaudiereBois",
  "ballonThermo",
  "vmc",
  "fosseSeptique",
  "bacGraisse",
];

function stripAccents(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/**
 * WHAT NAMES A PIECE OF EQUIPMENT, WORD FOR WORD.
 *
 * ⚠ EACH EXPRESSION NAMES THE DEVICE ITSELF, never its fuel nor its
 * diagnostic. "Gaz" alone is not a gas boiler; "chauffage collectif" is not
 * a device of the dwelling. That is what separates a ticked box from a
 * flagged lead.
 */
const EQUIPMENT_NAME_PATTERNS: Array<{ cle: EquipmentKey; motif: RegExp }> = [
  { cle: "climatisation", motif: /\bclimatisation\b|\bclimatiseur\b|\bclimatise/ },
  // ⚠ "insert" and "poêle" do mean a flue to sweep; "chemin" alone does not
  // (a "chemin d'accès" is not a chimney).
  { cle: "cheminee", motif: /\bcheminee\b|\binsert\b|\bpoele a (bois|granules?|pellets?)\b/ },
  { cle: "chaudiereGaz", motif: /\bchaudiere[^.;,]{0,25}\bgaz\b|\bgaz\b[^.;,]{0,15}\bchaudiere\b/ },
  {
    cle: "chaudiereFioul",
    motif: /\bchaudiere[^.;,]{0,25}\b(fioul|fuel|mazout)\b|\b(fioul|fuel|mazout)\b[^.;,]{0,15}\bchaudiere\b/,
  },
  { cle: "chaudierePAC", motif: /\bpompe a chaleur\b|\bpac\b/ },
  { cle: "chaudiereBois", motif: /\bchaudiere[^.;,]{0,25}\b(bois|granules?|pellets?)\b/ },
  { cle: "ballonThermo", motif: /\bballon thermodynamique\b|\bchauffe-?eau thermodynamique\b/ },
  // ⚠ The rest of the table follows; the RECOMMENDATIONS table is further down.
  // ⚠ "VMC" and "ventilation mécanique" only: a "ventilation naturelle" is not
  // equipment to maintain.
  { cle: "vmc", motif: /\bvmc\b|\bventilation mecanique\b/ },
  { cle: "fosseSeptique", motif: /\bfosse septique\b|\bfosse toutes eaux\b/ },
  { cle: "bacGraisse", motif: /\bbac a graisses?\b/ },
];

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ RECOGNISING EQUIPMENT IN A RECOMMENDATION SENTENCE.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠ WHY A SECOND, BROADER TABLE. The table above is used to TICK: it must be
 * strict, otherwise we assert equipment that does not exist. Here we do the
 * opposite: we try NOT to tick, so the doubt must work the other way.
 *
 * ⚠⚠ MEASURED FOR REAL ON 09/09/2026, ON THE REREAD DPE OF 6718. The report
 * proposes "Remplacement de l'ECS existant par un ECS thermodynamique" - not
 * a word of "ballon", not a word of "chauffe-eau". The strict pattern
 * recognised nothing, the safeguard did not trigger, and the heat pump water
 * heater stayed ticked on a dwelling whose same DPE says hot water comes
 * from a "Chauffe-eau électrique (système individuel)".
 *
 * ⚠ AND IT IS THE RIGHT ASYMMETRY: announcing absent equipment in the
 * mandate is far worse than missing one, which is fixed with a box ticked by
 * hand. A broad pattern that sometimes wrongly discards beats a narrow one
 * that lets an invention through.
 */

const RECOMMENDATION_PATTERNS: Partial<Record<EquipmentKey, RegExp>> = {
  ballonThermo: /thermodynamique/,
  chaudierePAC: /pompe a chaleur|\bpac\b/,
  vmc: /\bvmc\b|ventilation mecanique|ventilation hygroreglable/,
  chaudiereGaz: /chaudiere[^.;,]{0,25}gaz|gaz[^.;,]{0,15}chaudiere/,
  chaudiereBois: /granules?|pellets?|chaudiere[^.;,]{0,25}bois/,
  chaudiereFioul: /fioul|fuel|mazout/,
  climatisation: /climatis/,
  cheminee: /cheminee|insert|poele/,
};

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ ONE SINGLE FILTER, CALLED BY EVERY SCREEN THAT SHOWS EQUIPMENT.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠⚠ THE AGENCY'S FINDING, 11/09/2026, on screen: "there is still the heat pump
 * water heater, which is a replacement suggestion. How can you keep making
 * these mistakes when we fixed everything?"
 *
 * ⚠ THE FILTER EXISTED, AND ONLY ONE SCREEN USED IT. The property boxes went
 * through here and discarded the water heater; the diagnostics screen showed
 * the RAW `dpe.equipements` through a second computation, in the diagnostics
 * summary. Two paths for the same data, only one fixed: rule 13 ("a rule
 * holds on ALL paths") broken in front of me, the day after I wrote it.
 *
 * This function is now THE filter. Anyone showing equipment read in a DPE
 * calls it; writing a second one is a fault.
 */
export function isEquipmentOnlyRecommended(key: EquipmentKey, recommendedEquipment: unknown) {
  const recommended = (Array.isArray(recommendedEquipment) ? recommendedEquipment : [])
    .filter((x) => typeof x === "string")
    .map((x) => stripAccents(x));
  if (recommended.length === 0) return false;
  const broad = RECOMMENDATION_PATTERNS[key];
  const strict = EQUIPMENT_NAME_PATTERNS.find((n) => n.cle === key)?.motif;
  for (const p of recommended) {
    if (broad && broad.test(p)) return true;
    if (strict && strict.test(p)) return true;
  }
  return false;
}

/**
 * The texts of a document that describe THE DWELLING, where PRIVATE
 * equipment can therefore be named. Only these tick a box.
 *
 * ⚠ WE DO NOT SEARCH THE WHOLE DOCUMENT BLINDLY. Scanning every field would
 * pick up a notary's name or an address ("rue de la Fosse") and tick a
 * septic tank. Each entry below is a place where dwelling equipment is
 * actually described, found in the kept readings.
 *
 * ⚠ WHAT DESCRIBES THE BUILDING IS NO LONGER HERE: the statement items and
 * the lease's collective equipment moved to the common area texts, which
 * tick nothing (rule of 17/08/2026).
 */
function dwellingTexts(fields: Record<string, unknown>) {
  const out: string[] = [];
  const add = (v: unknown) => {
    if (typeof v === "string" && v.trim()) out.push(v);
  };

  const deed = fields.acte as Record<string, unknown> | undefined;
  // The description of the lots: "... comprenant un hall d'entrée, une cuisine...".
  if (Array.isArray(deed?.lots)) {
    for (const l of deed.lots as Array<Record<string, unknown>>) {
      add(l?.description);
      add(l?.nature);
    }
  }
  const deedComplements = fields.acteComplements as Record<string, unknown> | undefined;
  add(deedComplements?.mentionsParticulieres);

  const diagnostics = fields.diagnostics as Record<string, unknown> | undefined;
  if (Array.isArray(diagnostics?.diagnosticsPresents)) {
    for (const d of diagnostics.diagnosticsPresents as Array<Record<string, unknown>>) {
      add(d?.resume);
      add(d?.conclusion);
    }
  }
  if (Array.isArray(diagnostics?.alertes)) {
    for (const a of diagnostics.alertes as unknown[]) add(a);
  }

  const lease = fields.bail as Record<string, unknown> | undefined;
  // ⚠ THESE TWO FIELDS STAY, BECAUSE THEY ARE ABOUT THE LET DWELLING.
  // `equipementsTic` copies the lease section on access to information
  // technology, which describes the dwelling. `partiesCommunes` copies, in a
  // HOUSE SHARE, the rooms shared between tenants ("salle de bain, WC, séjour,
  // cuisine"): they are inside the dwelling, not the building's common areas
  // despite their name.
  add(lease?.equipementsTic);
  add(lease?.partiesCommunes);

  return out;
}

/**
 * THE TEXTS THAT DESCRIBE THE BUILDING AND ITS CHARGES. THEY TICK NOTHING.
 *
 * ⚠⚠ A CHARGE ITEM IS THE OPPOSITE OF PROOF (the agency's rule of 17/08/2026). If
 * the VMC is billed in co-ownership charges, it is precisely because it
 * belongs to the building and the managing agent maintains it: ticking it
 * would have a mandate signed where the agency commits to maintain equipment
 * that is not the dwelling's.
 *
 * Each text travels with the SENTENCE that will tell the manager where it
 * comes from.
 */
function commonAreaTexts(fields: Record<string, unknown>) {
  const out: Array<{ texte: string; ou: string }> = [];
  const add = (v: unknown, where: string) => {
    if (typeof v === "string" && v.trim()) out.push({ texte: v, ou: where });
  };

  // The items of the co-ownership statement: that is where the 6273 VMC was.
  const serviceCharges = fields.charges as Record<string, unknown> | undefined;
  if (Array.isArray(serviceCharges?.lignes)) {
    for (const l of serviceCharges.lignes as Array<Record<string, unknown>>) {
      add(l?.label, "au décompte de charges");
    }
  }

  const lease = fields.bail as Record<string, unknown> | undefined;
  // The lease itself calls them "collectifs" ("chauffage collectif").
  if (Array.isArray(lease?.equipementsCollectifs)) {
    for (const e of lease.equipementsCollectifs as unknown[]) {
      add(e, "parmi les équipements collectifs du bail");
    }
  }
  // Same nature as the statement: what the service charge provision covers.
  if (Array.isArray(lease?.postesCharges)) {
    for (const e of lease.postesCharges as unknown[]) {
      add(e, "parmi les postes de charges du bail");
    }
  }

  return out;
}

/** The valid keys of a dedicated engine field (the deed, the DPE). */
function keysOfField(v: unknown) {
  if (!Array.isArray(v)) return [];
  // Each value yields the key of the closed list it equals, typed as such, or nothing.
  return v.flatMap((c) => VALID_KEYS.filter((k) => k === c));
}

/**
 * THE EQUIPMENT THE FILE NAMES, AND WHAT IT SAYS ABOUT IT.
 *
 * Returns the DWELLING assertions (to tick), the leads (to flag without
 * ticking), the building's SHARED equipment (also flagged without ticking),
 * the notes, and the list of documents examined, so the nothing-found
 * message can NAME them instead of saying "nothing found" into the void.
 */
export function findEquipmentInDocuments(registry: DocumentReadingRegistry) {
  const asserted: EquipmentEvidence[] = [];
  const leads: EquipmentEvidence[] = [];
  const shared: EquipmentEvidence[] = [];
  const notes: string[] = [];
  const documentsExamined: string[] = [];
  const seenAsserted = new Set<string>();
  const seenLeads = new Set<string>();
  const seenShared = new Set<string>();
  /** The heating descriptions read in the DPEs: they say whether the heat pump is air-to-air. */
  const heatingDescriptions: string[] = [];

  const addAsserted = (key: EquipmentKey, source: string, where: { documentId: string; duDpe?: boolean } | null = null) => {
    const fingerprint = `${key}|${source}`;
    if (seenAsserted.has(fingerprint)) return;
    seenAsserted.add(fingerprint);
    asserted.push({
      cle: key,
      origine: source,
      ...(where ? { documentId: where.documentId, duDpe: where.duDpe === true } : {}),
    });
  };

  const addShared = (key: EquipmentKey, source: string, where: string) => {
    const fingerprint = `${key}|${source}|${where}`;
    if (seenShared.has(fingerprint)) return;
    seenShared.add(fingerprint);
    shared.push({
      cle: key,
      origine: source,
      reserve: `nommé ${where} comme équipement commun de l’immeuble, entretenu par le syndic : ce n’est pas un équipement du logement`,
    });
  };

  for (const doc of Object.values(registry)) {
    const name = documentName(doc);
    documentsExamined.push(name);
    const fields = doc.champs;
    // ⚠ The document's address, to open it where it names the equipment.
    const here = { documentId: doc.documentId };
    const fromDpe = { documentId: doc.documentId, duDpe: true };

    // ── 1. The DEDICATED fields, when the engine managed to fill them ─────
    const deed = fields.acte as Record<string, unknown> | undefined;
    for (const key of keysOfField(deed?.equipementsDetectes)) addAsserted(key, name, here);
    // ⚠ The deed's SECOND PASS has its own field, and it was read nowhere:
    // `acteComplements.equipements` exists since the deed is read in two
    // steps.
    const deedComplements = fields.acteComplements as Record<string, unknown> | undefined;
    for (const key of keysOfField(deedComplements?.equipements)) addAsserted(key, name, here);
    const diagnostics = fields.diagnostics as Record<string, unknown> | undefined;
    const dpe = diagnostics?.dpe as Record<string, unknown> | undefined;
    // ⚠⚠ THE SOURCE IS THE DPE, NOT THE BOX THE FILE IS FILED UNDER.
    //
    // The agency's instruction of 31/08/2026, file 6312: "the asbestos document
    // contains the DPE, so the heat pump boiler is the same, you extract it
    // from the asbestos one while it comes from the DPE. Look at where you
    // really get your information, not at the document's name."
    //
    // The diagnostics bundle is uploaded WHOLE into several boxes: the file
    // filed under "Amiante" also carries the DPE block, equipment included.
    // The heat pump, the heat pump water heater and the VMC of 6312 were thus
    // shown as coming from the asbestos report. The file name stays written
    // to open the document; it does not name the source.
    /**
     * ═══════════════════════════════════════════════════════════════════════
     * ⚠⚠ WHAT THE DPE PROPOSES TO INSTALL IS NOT WHAT IT OBSERVES.
     * ═══════════════════════════════════════════════════════════════════════
     *
     * ⚠⚠ THE AGENCY'S FINDING, 09/09/2026, file 6718: "in the equipment found in
     * the DPE there is a big mistake. You pick up the heat pump water heater
     * because it is written, but it is written as a REPLACEMENT PROPOSAL for
     * the existing one to improve the dwelling's performance. You absolutely
     * must distinguish what is there from what is proposed as a change."
     *
     * ⚠ THE ROOT FIX IS IN THE READING INSTRUCTION, which now files the
     * recommendations under `equipementsProposes`. This filter is the SECOND
     * lock, and it covers readings ALREADY PAID FOR: if a reading names
     * equipment both as present and as proposed, it could not decide, and we
     * do not tick.
     *
     * ⚠ NOT TICKING BEATS TICKING WRONGLY: announcing equipment the dwelling
     * does not have in the mandate is far worse than missing one, which is
     * fixed with a box ticked by hand.
     */
    const onlyRecommended = (key: EquipmentKey) => isEquipmentOnlyRecommended(key, dpe?.equipementsProposes);

    /**
     * ═══════════════════════════════════════════════════════════════════════
     * ⚠⚠ THE DESCRIPTION OF THE INSTALLED SYSTEM DECIDES, WHEN THE DPE ALSO PROPOSES.
     * ═══════════════════════════════════════════════════════════════════════
     *
     * Measured on 6520, 12/09/2026, rereading in view: the DPE names an
     * air-to-air heat pump "avec en appoint un poêle à granulés" in its
     * overview, AND proposes "pompe à chaleur air/air non réversible pour le
     * chauffage" in its recommendations. The "named both as present and as
     * proposed = do not tick" safeguard unticked the heat pump of a dwelling
     * that has one.
     *
     * ⚠ `chauffageDescription` and `eauChaudeDescription` are COPIED from the
     * equipment overview: they describe what is INSTALLED, never what is
     * proposed. Read and paid for since 09/09, they were looked at nowhere
     * here: "computed, never stored". Equipment they name is ticked,
     * recommendation or not, and they are the ones who say so.
     *
     * ⚠ UNLESS THEY SAY IT IS COLLECTIVE: "chaudière collective gaz" belongs
     * to the building and is flagged, not ticked.
     */
    const descriptions = [dpe?.chauffageDescription, dpe?.eauChaudeDescription]
      .filter((d) => typeof d === "string")
      .filter((d) => d.trim() !== "");
    if (typeof dpe?.chauffageDescription === "string" && dpe.chauffageDescription.trim()) {
      heatingDescriptions.push(dpe.chauffageDescription);
    }
    const namedInDescription = (key: EquipmentKey) =>
      descriptions.some((d) => {
        const normalized = stripAccents(d);
        if (/\bcollecti(f|ve)s?\b/.test(normalized)) return false;
        return EQUIPMENT_NAME_PATTERNS.some((x) => x.cle === key && x.motif.test(normalized));
      });
    const DESCRIPTION_SOURCE = `la description des équipements du DPE · ${doc.nomFichier}`;

    for (const key of keysOfField(dpe?.equipements)) {
      if (onlyRecommended(key) && !namedInDescription(key)) {
        notes.push(
          `Le DPE (${doc.nomFichier}) nomme « ${key} » parmi les travaux PROPOSÉS : ` +
            `l'équipement n'est pas coché, car le rapport le préconise au lieu de le constater.`
        );
        continue;
      }
      addAsserted(key, namedInDescription(key) ? DESCRIPTION_SOURCE : `le DPE · ${doc.nomFichier}`, fromDpe);
    }
    // ⚠ And what the descriptions name without the list carrying it: they are
    // the report's own text, not an inference.
    for (const d of descriptions) {
      const normalized = stripAccents(d);
      const collective = /\bcollecti(f|ve)s?\b/.test(normalized);
      for (const { cle: key, motif: pattern } of EQUIPMENT_NAME_PATTERNS) {
        if (!pattern.test(normalized)) continue;
        if (collective) addShared(key, name, "dans la description des équipements du DPE");
        else addAsserted(key, DESCRIPTION_SOURCE, fromDpe);
      }
    }

    // ── 2. The TEXT of the documents, where the word is actually written ──
    for (const text of dwellingTexts(fields)) {
      const normalized = stripAccents(text);
      for (const { cle: key, motif: pattern } of EQUIPMENT_NAME_PATTERNS) {
        if (pattern.test(normalized)) addAsserted(key, name, here);
      }
    }

    // ── 2a. What the BUILDING carries: flagged, never ticked ──────────────
    for (const { texte: text, ou: where } of commonAreaTexts(fields)) {
      const normalized = stripAccents(text);
      for (const { cle: key, motif: pattern } of EQUIPMENT_NAME_PATTERNS) {
        if (pattern.test(normalized)) addShared(key, name, where);
      }
    }

    // ── 3. What a diagnostic makes LIKELY without proving it ─────────────
    const presentDiagnostics = Array.isArray(diagnostics?.diagnosticsPresents)
      ? (diagnostics.diagnosticsPresents as Array<{ type?: string }>)
      : [];
    if (presentDiagnostics.some((d) => d?.type === "gaz") && !seenLeads.has("chaudiereGaz")) {
      seenLeads.add("chaudiereGaz");
      leads.push({
        cle: "chaudiereGaz",
        origine: `état de l’installation gaz · ${doc.nomFichier}`,
        reserve:
          "une installation gaz est prouvée par cette pièce, mais aucune chaudière gaz n’y est nommée (ce peut être une cuisinière ou un chauffe-eau)",
      });
    }

    // ── 4. What a document proves without the list being able to hold it ──
    // ⚠ THE ELECTRICAL INSTALLATION REPORT PROVES AN ELECTRICAL INSTALLATION,
    // and nothing more: electric heating is not in the list of ten, and a
    // heat pump water heater is a heat pump, not a plain water tank. Staying
    // silent would suggest the document said nothing.
    if (presentDiagnostics.some((d) => d?.type === "elec")) {
      const sentence = `Un état de l’installation électrique est au dossier (${doc.nomFichier}) : il prouve une installation électrique, mais aucun des dix équipements ci-dessus n’en découle.`;
      if (!notes.includes(sentence)) notes.push(sentence);
    }
  }

  // ── 4a. AN AIR-TO-AIR HEAT PUMP IS THE AIR CONDITIONING: ONE BOX ONLY ──
  /**
   * ⚠⚠ The agency, 12/09/2026, with the 6963 grid in view (Air conditioning AND
   * Heat pump ticked): "are the air conditioning and the heat pump the same
   * thing? if so, keep only air conditioning".
   *
   * Yes when the heat pump is AIR-TO-AIR: it is a reversible split, the same
   * device heats in winter and cools in summer, and the DPE describes it
   * twice (heating section, cooling section). An air-to-WATER or geothermal
   * heat pump heats a water circuit: it is not air conditioning, and if the
   * dwelling also has an air conditioner, they are two devices.
   *
   * ⚠ We only decide on what the DPE WRITES: "air/air" (or "réversible") in
   * the heating description. Without that, both boxes stay, and the manager
   * unticks.
   */
  const airToAirHeatPump = heatingDescriptions.some((d) => /\bair\s*[/-]\s*air\b|\breversible\b/.test(stripAccents(d)));
  if (airToAirHeatPump && asserted.some((s) => s.cle === "climatisation")) {
    const removed = asserted.some((s) => s.cle === "chaudierePAC");
    if (removed) {
      for (let i = asserted.length - 1; i >= 0; i--) {
        if (asserted[i].cle === "chaudierePAC") asserted.splice(i, 1);
      }
      notes.push(
        "La pompe à chaleur air/air du DPE EST la climatisation (un split réversible chauffe et refroidit) : " +
          "une seule case, « Climatisation ». Une PAC air/eau serait un autre appareil."
      );
    }
  }

  // ── 5. NOTHING FOUND IS SAID, NAMING WHERE WE LOOKED ─────────────────
  // ⚠ "No equipment detected" alone cannot be checked: the manager does not
  // know whether the module looked at the right document. The list of
  // documents opened tells them - the same quality as the electrical report
  // note, which already named its file.
  if (!asserted.length) {
    notes.push(
      documentsExamined.length
        ? `Aucune pièce du dossier ne nomme d’équipement du logement. Pièces regardées : ${documentsExamined.join(", ")}.`
        : "Aucune pièce n’a encore été lue : rien n’a pu être cherché."
    );
  }

  // ── 6. SHARED EQUIPMENT ALREADY TICKED ELSEWHERE IS NO LONGER FLAGGED ──
  // ⚠ When the DPE asserts the dwelling's VMC AND the statement bills the
  // building's one, the box is rightly ticked: attaching "ce n'est pas un
  // équipement du logement" to it would cast doubt on a correct pre-tick. The
  // notice only makes sense under a box left empty.
  const assertedKeys = new Set<string>(asserted.map((s) => s.cle));

  return {
    affirmes: asserted,
    pistes: leads,
    communs: shared.filter((s) => !assertedKeys.has(s.cle)),
    notes,
    piecesRegardees: documentsExamined,
  };
}
