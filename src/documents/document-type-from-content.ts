/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ A DOCUMENT THAT CARRIES A FULL IDENTITY IS NOT « AUTRE ».
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠⚠ WHAT TRIGGERED THIS FILE, ON 07/09/2026, AND IT IS THE WORST KIND OF
 * FAILURE: the one that does not report itself.
 *
 * File 6836 holds `piece_identite_HaoCHEN_f0e1d.jpeg`. The reading read it
 * FULLY and CORRECTLY:
 *
 *     typeDocument   passeport            nom            CHEN, HAO
 *     dateNaissance  1984-03-17           lieuNaissance  NANJING
 *     numeroDocument EJ1234567            paysEmetteur   CHN
 *     mrz            POCHNCHEN<<HAO<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<
 *
 * ... and filed it under `typeReel: "autre"`.
 *
 * Consequence: this passport is an identity document for NOBODY. It does not
 * show up as the principal's ID card, it enters no identity check, it counts
 * in no failure statistics. The failure rate of identity documents was
 * measured without it: the card was there, and it was invisible.
 *
 * ⚠⚠ AND THE INSTRUCTION ALREADY EXISTED. Since 31/07/2026 the reading prompt
 * says: « un passeport chinois, arabe, cyrillique ou thaï est une pièce
 * d'identité au même titre qu'un passeport français. Ne le classe JAMAIS en
 * "autre" au motif que tu ne lis pas la langue. » The document was read on
 * 27/08, almost a month AFTER. The instruction was in place, perfectly
 * written, and the model ignored it.
 *
 * This is the rule « AN INSTRUCTION DOES NOT REPLACE A CHECK » taken at its
 * word: reliability does not come from asking better, it comes from checking.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * WHAT THIS FILE DOES, AND WHAT IT REFUSES TO DO
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * IT DOES: when the announced type is « autre » although the reading filled a
 * SUBSTANTIAL group of fields, the type becomes that group's. The document
 * carries the proof of what it is: it is believed.
 *
 * IT DOES NOT: arbitrate between two types that were both announced. If the
 * reading says « pno » and also fills an IBAN, it stays « pno »: the prompt
 * already settles that case at length, and redoing it here would create a
 * second copy of a rule, that is, a future divergence.
 *
 * ⚠ THE THRESHOLD IS WHAT MATTERS. Too low, a deed copying the seller's civil
 * status would become an ID card, and the prompt spends four paragraphs
 * preventing exactly that. So we require marks that ONLY ONE document type
 * carries, never a field that travels from one document to another.
 *
 * ⚠ IT IS COMPUTED AT DISPLAY TIME AS MUCH AS AT READING TIME, so that the
 * readings ALREADY PAID FOR benefit from it without paying again (rule 10 of
 * CLAUDE.md).
 */

import { isValidDpeClass } from "../diagnostics/diagnostic-requirements-and-validity";

/** The types a document can carry, as the reading names them. */
export type CarriedDocumentType =
  | "cni"
  | "rib"
  | "kbis"
  | "statuts"
  | "taxe"
  | "charges"
  | "pno"
  | "bail"
  | "edl"
  | "ficheBien"
  | "diagnostic"
  | "acte"
  | "autre";

function isFilledText(v: unknown) {
  return typeof v === "string" && v.trim().length > 1;
}

function fieldGroup(reading: Record<string, unknown>, key: string) {
  const g = reading[key];
  return g && typeof g === "object" && !Array.isArray(g) ? (g as Record<string, unknown>) : null;
}

/**
 * ⚠⚠ WHAT PROVES THAT A DOCUMENT IS AN IDENTITY DOCUMENT, AND NOTHING ELSE.
 *
 * The three marks below do NOT travel from one document to another:
 *
 *   - the MACHINE-READABLE ZONE (the `<<<` chevrons) is internationally
 *     standardised and only appears on an identity document;
 *   - a DOCUMENT NUMBER together with an issuing country or an expiry date is
 *     not copied into a deed: a deed names the parties, it does not reproduce
 *     their ID;
 *   - the document type explicitly read (« passeport », « carte », « titre de
 *     séjour ») states the nature of the document, not of a field it carries.
 *
 * ⚠ A CIVIL STATUS ALONE IS NOT ENOUGH, and that is deliberate: the appearance
 * clause of a deed, the parties of a lease and a Kbis extract all carry one.
 * Requiring more is what keeps this safeguard from creating the opposite error.
 */
export function carriesIdentityDocument(reading: Record<string, unknown>) {
  const cni = fieldGroup(reading, "cni");
  if (!cni) return false;

  const mrz = typeof cni.mrz === "string" ? cni.mrz : "";
  if (mrz.includes("<<")) return true;

  const documentType = typeof cni.typeDocument === "string" ? cni.typeDocument.toLowerCase() : "";
  const named = /passeport|passport|carte|identit|s[ée]jour|titre/.test(documentType);

  const hasNumber = isFilledText(cni.numeroDocument);
  const hasIssuer = isFilledText(cni.paysEmetteur) || isFilledText(cni.autoriteDelivrance);
  const hasExpiry = isFilledText(cni.dateExpiration) || isFilledText(cni.dateDelivrance);

  if (hasNumber && (hasIssuer || hasExpiry)) return true;
  return named && hasNumber;
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ ONLY IDENTITY GETS CORRECTED, AND IT IS A LESSON PAID FOR.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠ MY FIRST VERSION ALSO CORRECTED RIBS AND KBIS. Replayed on the
 * readings of the portfolio on 07/09/2026 (before going live), it produced
 * ONE right correction and ONE WRONG one:
 *
 *   6836  passport of Mr CHEN               « autre » -> « cni »    ✓ right
 *   6312  INFORMATIONS_PRECONTRACTUELLES    « autre » -> « kbis »   ✗ WRONG
 *
 * The second is the pre-contractual document the AGENCY hands to the
 * principal. It carries a nine-digit SIREN and a company name: those of the agency,
 * with « Didier FONTANIER, Président ». Filing it as a Kbis would not just
 * have misfiled a document: that Kbis would have entered the name check, and
 * the agency's name and « Didier FONTANIER » would have become expected OWNER names. A
 * safeguard that poisons the check it serves is worth less than no safeguard.
 *
 * ⚠ THE CAUSE, AND THE PROMPT ALREADY SAID IT: « la raison sociale, le capital
 * et le numéro d'immatriculation rappelés dans un acte au nom d'une SCI n'en
 * font pas un kbis ». A SIREN and an IBAN TRAVEL: legal notices of an agency
 * document, invoice header, direct debit account of an insurance premium.
 * They therefore prove nothing about the nature of the document.
 *
 * ⚠ WHAT REMAINS DOES NOT TRAVEL. A chevron machine-readable zone only
 * appears on an identity document; a document number with its issuing
 * country and expiry date is not copied elsewhere. It is the only mark hard
 * enough to correct without risking the opposite error.
 *
 * ⚠ AND IT IS THE DOCUMENT WHERE THE STAKES ARE HIGHEST: an ID card lost in
 * « autre » escapes ALL identity checks.
 */
/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ A PROPERTY TAX IDENTIFIER DOES NOT TRAVEL: IT PROVES THE TAX RECORD.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠⚠ THE AGENCY'S FINDING, 11/09/2026, file 6587, in front of the checkbox « Numéro
 * fiscal du logement : ABSENT, aucune pièce du dossier ne porte ce document »:
 * « ici tu dis pas de pièce, mais oui il y a la pièce ».
 *
 * The agency was right, and it is the silent failure a second time. The document
 * `e7d41_Identifiantfiscal.pdf` was read FULLY and CORRECTLY:
 *
 *     numeroFiscalLocal      990123456789
 *     numeroFiscalTitulaire  1234567890123
 *     titulaire              HUGO GILBERT FERNAND BRUNET
 *     adresse                4 chemin des Prés, Saint-Exemple
 *     surface                41          natureLocal   Maison
 *
 * ... and filed under `typeReel: "autre"`, described as « déclaration
 * d'occupation et de loyer auprès des finances publiques ». The occupancy
 * declaration form CARRIES the property tax identifier: it is indeed the
 * record the checkbox expects, under another title than the one it knows.
 *
 * ⚠ WHY THIS MARK DOES NOT RISK THE OPPOSITE ERROR OF THE KBIS. The SIREN
 * travels (legal notices, agency header). The tax identifier of the UNIT,
 * twelve digits assigned by the DGFiP to a specific property, only appears on
 * tax documents about that property: the « informations sur un bien »
 * record, the occupancy declaration, the property tax notice since 2023. No
 * deed, no lease, no Kbis reproduces it. And if the reading puts it in
 * `ficheBien.numeroFiscalLocal`, it recognised it as such: TWELVE digits are
 * required, never fewer.
 */
export function carriesPropertyTaxIdentifier(reading: Record<string, unknown>) {
  const record = fieldGroup(reading, "ficheBien");
  if (!record) return false;
  const taxNumber = typeof record.numeroFiscalLocal === "string" ? record.numeroFiscalLocal.trim() : "";
  return /^\d{12}$/.test(taxNumber.replace(/\s/g, ""));
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ ALL TYPES AT ONCE, AND NEVER AGAIN ONE BY ONE.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠⚠ THE AGENCY'S REPROACH, 11/09/2026, after I extended this file to the tax
 * record two days after writing it for ID cards: « pour la 100ème fois arrête
 * de lire les titres, lis les pièces !!!! »
 *
 * The agency was right: I was fixing TITLE BY TITLE, each time it hit a case. Mr
 * CHEN's passport on 07/09, Hugo BRUNET's tax record on 11/09, and the next
 * type the following week. The « autre » label is a TITLE; what the reading
 * filled is THE DOCUMENT. The content says what it is, for every type,
 * without waiting for the next finding.
 *
 * ⚠⚠ EACH PROOF IS A MARK THAT DOES NOT TRAVEL, and that is what sets it apart
 * from an isolated field (rule learnt on the phantom Kbis of 6312):
 *
 *   taxe        a NOTICE YEAR and a CONTRIBUTION or a TEOM: a deed never
 *               puts a figure on a local tax
 *   pno         a CONTRACT NUMBER and an INSURER, with a period
 *   rib         IBAN, BIC, HOLDER and BANK, all four: the IBAN alone travels
 *               (premium direct debit), the bank name does not
 *   charges     named charge LINES AND the name of the managing agent or the
 *               co-ownership, on a statement (not a call for funds)
 *   bail        TENANTS and a RENT, with a date or a deposit
 *   diagnostic  at least one report with its COMPLETION DATE, or a DPE with
 *               its class
 *   acte        HOLDERS and a notarial mark: notary, deed date, land
 *               registry references or lots
 *   kbis        a nine-digit SIREN AND the registry or the extract date: the
 *               agency's pre-contractual document carries a SIREN and
 *               representatives, never a registry
 *
 * ⚠ « statuts » has no mark hard enough (a name, a share capital and a
 * registered office are copied into a deed in the name of an SCI): it is not
 * corrected.
 * ⚠ Neither is « edl »: measured on the portfolio, an INVOICE for a condition
 * report carries the same fields as a condition report (see
 * `carriesConditionReport`).
 *
 * ⚠⚠ TWO PROOFS TOGETHER, NO CORRECTION. A document carrying both a full IBAN
 * and a policy number is not settled here: it is left in « autre » and the
 * screen shows it. Correcting at random would be deciding.
 */
function isFilledArray(v: unknown) {
  return Array.isArray(v) && v.length > 0;
}
function isFiniteNumber(v: unknown) {
  return typeof v === "number" && Number.isFinite(v);
}

export function carriesPropertyTaxNotice(reading: Record<string, unknown>) {
  const t = fieldGroup(reading, "taxe");
  if (!t) return false;
  const hasYear = isFiniteNumber(t.anneeAvis) && (t.anneeAvis as number) > 1990;
  const properties = Array.isArray(t.proprietes) ? (t.proprietes as Array<Record<string, unknown>>) : [];
  const hasAmount =
    isFiniteNumber(t.montantTotal) || properties.some((p) => isFiniteNumber(p.cotisation) || isFiniteNumber(p.teom));
  return hasYear && hasAmount;
}

export function carriesPnoInsurance(reading: Record<string, unknown>) {
  const p = fieldGroup(reading, "pno");
  if (!p) return false;
  return isFilledText(p.numeroContrat) && isFilledText(p.assureur) && (isFilledText(p.dateDebut) || isFilledText(p.dateFin));
}

export function carriesBankDetails(reading: Record<string, unknown>) {
  const r = fieldGroup(reading, "rib");
  if (!r) return false;
  const iban = typeof r.iban === "string" ? r.iban.replace(/\s/g, "") : "";
  return (
    /^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/i.test(iban) && isFilledText(r.bic) && isFilledText(r.titulaire) && isFilledText(r.banque)
  );
}

export function carriesChargesStatement(reading: Record<string, unknown>) {
  const c = fieldGroup(reading, "charges");
  if (!c) return false;
  if (c.typeDocument !== "decompte_charges") return false;
  const managingAgent = fieldGroup(c, "syndic");
  const named = isFilledText(managingAgent?.nom) || isFilledText(c.copropriete);
  return isFilledArray(c.lignes) && named;
}

export function carriesLease(reading: Record<string, unknown>) {
  const b = fieldGroup(reading, "bail");
  if (!b) return false;
  return (
    isFilledArray(b.locataires) &&
    isFiniteNumber(b.loyerMensuel) &&
    (isFilledText(b.dateEffet) || isFilledText(b.dateSignature) || isFiniteNumber(b.depotGarantie))
  );
}

/**
 * ⚠⚠ REMOVED FROM THE PROOFS AFTER MEASURING THE PORTFOLIO, ON 11/09/2026.
 *
 * Replayed on the server's « autre » readings before any deployment, this
 * proof corrected 6141: `EDL_COMPANY_INVOICES.pdf`, an INVOICE for a
 * condition report service, read with `edl: { date, sens: "sortie",
 * locataires: ["VERSTRAETE Manon"] }`. An invoice about a condition report
 * carries exactly the same fields as the condition report itself: the
 * reading schema records neither rooms, nor meters, nor keys, nothing that
 * does not travel.
 *
 * ⚠ The function stays, for the day the schema carries a hard mark; it is NOT
 * in `PROOFS`. A proof that produces a false positive on the portfolio does
 * not ship, whatever its logic.
 */
export function carriesConditionReport(reading: Record<string, unknown>) {
  const e = fieldGroup(reading, "edl");
  if (!e) return false;
  return (e.sens === "entree" || e.sens === "sortie") && isFilledText(e.date);
}

export function carriesDiagnostic(reading: Record<string, unknown>) {
  const d = fieldGroup(reading, "diagnostics");
  if (!d) return false;
  const reports = Array.isArray(d.diagnosticsPresents) ? (d.diagnosticsPresents as Array<Record<string, unknown>>) : [];
  const hasDatedReport = reports.some((r) => isFilledText(r.dateRealisation) && isFilledText(r.type));
  const dpe = fieldGroup(d, "dpe");
  // ⚠ An energy class is ONE letter, from A to G: `isFilledText`, which
  // requires two characters, would reject it. Caught by the test suite before
  // the portfolio. The rule « a class is a letter from A to G » lives in
  // `isValidDpeClass`, only once (rule 13 bis).
  const hasDpe = isValidDpeClass(dpe?.classeEnergie);
  return hasDatedReport || hasDpe;
}

export function carriesTitleDeed(reading: Record<string, unknown>) {
  const a = fieldGroup(reading, "acte");
  if (!a) return false;
  const hasHolders = isFilledArray(a.detenteurs);
  const hasNotarialMark =
    isFilledText(a.notaire) ||
    isFilledText(a.dateActe) ||
    isFilledText(a.dateAcquisition) ||
    isFilledText(a.referencesCadastrales) ||
    isFilledArray(a.lots);
  return hasHolders && hasNotarialMark;
}

export function carriesKbis(reading: Record<string, unknown>) {
  const k = fieldGroup(reading, "kbis");
  if (!k) return false;
  const siren = typeof k.siren === "string" ? k.siren.replace(/\s/g, "") : "";
  if (!/^\d{9}$/.test(siren)) return false;
  // ⚠ The registry or the extract date: what only a Kbis extract carries.
  return isFilledText(k.greffe) || isFilledText(k.dateExtrait) || isFilledText(k.numeroGestion);
}

const PROOFS: Array<{ type: CarriedDocumentType; porte: (l: Record<string, unknown>) => boolean }> = [
  { type: "cni", porte: carriesIdentityDocument },
  { type: "ficheBien", porte: carriesPropertyTaxIdentifier },
  { type: "taxe", porte: carriesPropertyTaxNotice },
  { type: "pno", porte: carriesPnoInsurance },
  { type: "rib", porte: carriesBankDetails },
  { type: "charges", porte: carriesChargesStatement },
  { type: "bail", porte: carriesLease },
  // ⚠ « edl » deliberately missing: see `carriesConditionReport` (false
  // positive measured on 6141, an invoice taken for a condition report).
  { type: "diagnostic", porte: carriesDiagnostic },
  { type: "acte", porte: carriesTitleDeed },
  { type: "kbis", porte: carriesKbis },
];

/**
 * THE TYPE THE DOCUMENT REALLY CARRIES, from what the reading returned.
 *
 * Returns `null` when there is nothing to correct: the announced type is not
 * « autre », or no proof is met. NEVER returns « autre ».
 *
 * @param reading the whole reading result, groups included
 * @param announcedType what the reading answered in `typeReel`
 */
export function documentTypeCorrectedByContent(reading: Record<string, unknown>, announcedType: string | null | undefined) {
  // ⚠ ONLY « AUTRE » IS CORRECTED. An announced type is a call the prompt has
  // equipped at length; contradicting it here would keep two rules alive.
  if (announcedType && announcedType !== "autre") return null;
  // ⚠⚠ TWO PROOFS TOGETHER, NO CORRECTION: we do not decide at random.
  const matched = PROOFS.filter((p) => p.porte(reading)).map((p) => p.type);
  return matched.length === 1 ? matched[0] : null;
}

/**
 * ⚠ WHAT THE DOCUMENT CARRIES WHEN IT CARRIES SEVERAL THINGS. Used by the
 * screen to SAY why a document stays « autre » although its reading is rich:
 * « elle porte à la fois un RIB et une attestation d'assurance ».
 */
export function documentTypesCarriedByContent(reading: Record<string, unknown>) {
  return PROOFS.filter((p) => p.porte(reading)).map((p) => p.type);
}

/**
 * WHAT IS WRITTEN IN THE LOG AND ON SCREEN when a type is corrected.
 *
 * ⚠ A CORRECTION IS NEVER SILENT: the property manager must be able to see
 * that the document changed box, and why. A silent correction is a decision
 * taken in her place (rule 22: observe, never decide).
 */
export function typeCorrectionNotice(type: CarriedDocumentType) {
  const WHAT_PROVES_IT: Record<string, string> = {
    cni: "elle porte un numéro de document, un pays émetteur et une bande optique",
    ficheBien: "elle porte l'identifiant fiscal du local, à douze chiffres, que seul le fisc attribue",
    taxe: "elle porte une année d'avis et une cotisation chiffrée",
    pno: "elle porte un numéro de contrat, un assureur et une période de garantie",
    rib: "elle porte un IBAN, un BIC, un titulaire et le nom de la banque",
    charges: "elle porte des lignes de charges et le nom du syndic ou de la copropriété",
    bail: "elle porte des locataires, un loyer et une date",
    edl: "elle porte le sens de l'état des lieux et sa date",
    diagnostic: "elle porte au moins un rapport daté ou un DPE classé",
    acte: "elle porte des détenteurs et une marque notariale",
    kbis: "elle porte un SIREN et le greffe ou la date de l'extrait",
  };
  const WHAT: Record<string, string> = {
    cni: "une pièce d'identité",
    ficheBien: "la fiche fiscale du bien",
    taxe: "un avis de taxe foncière",
    pno: "une attestation d'assurance",
    rib: "un relevé d'identité bancaire",
    charges: "un décompte de charges de copropriété",
    bail: "un bail",
    edl: "un état des lieux",
    diagnostic: "un dossier de diagnostics",
    acte: "un titre de propriété",
    kbis: "un extrait Kbis",
  };
  return (
    `Cette pièce était classée « autre » alors que sa lecture en fait ${WHAT[type]} : ` +
    `${WHAT_PROVES_IT[type]}. Elle a été remise dans sa case.`
  );
}
