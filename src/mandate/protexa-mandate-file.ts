/**
 * Builds the "dossier" record in the field format of the drafting software (the
 * automated mandate drafting API), see
 * dossiers-apprentissage/schema_protexa_mandat.json.
 *
 * This module prefigures the database row: each validated submission
 * produces this object, which will feed Supabase and then the drafting software's API call.
 * Fields the current flow does not collect stay as empty strings: the
 * manager fills them in (fees, mandate durations) or a later version of the
 * flow will (the owner's personal address).
 */

import type { TitleDeedExtraction, Decisions, TitleHolder } from "../owner-file/owner-file-types";
import type {
  ExtractedIdentityDocument,
  ExtractedKbis,
  ExtractedPnoInsurance,
  ExtractedBankDetails,
} from "../documents/extracted-document-types";
import { nameCompatibleWithReferences } from "../shared/lenient-text-comparison";

export type ProtexaSignatory = {
  role_du_mandant: number;
  type_mandant: "PP" | "PM";
  pp_civilite: string;
  pp_nom: string;
  pp_prenom: string;
  pp_nom_de_jeune_fille: string;
  pp_date_de_naissance: string;
  pp_lieu_de_naissance: string;
  pp_nationalite: string;
  pp_profession: string;
  pp_statut_matrimonial: string;
  pp_adresse: string;
  pp_code_postal: string;
  pp_ville: string;
  pp_pays: string;
  pp_telephone_portable: string;
  pp_email: string;
  pm_siren: string;
  pm_raison_sociale: string;
  pm_rcs: string;
  pm_capital: string;
  pm_adresse: string;
  pm_code_postal: string;
  pm_ville: string;
  pm_pays: string;
  pm_representants_legaux: Array<{ nom: string; qualite: string }>;
};

export type ProtexaMandateFile = {
  NomDoc: string;
  document: Record<string, string>;
  signataires: ProtexaSignatory[];
  bien: {
    type_bien: string;
    type_bien_autre: string;
    descriptif: string;
    adresse: string;
    code_postal: string;
    ville: string;
    pays: string;
  };
  /** Data outside the drafting software's schema but useful to the file (bank details, PNO insurance, tax). */
  annexes: {
    iban: string;
    bic: string;
    banque: string;
    identifiantFiscal: string;
    teomAnnuelle: string;
    pnoAssureur: string;
    pnoNumeroContrat: string;
    pnoValiditeFin: string;
  };
};

const RENT_TYPE_LABELS: Record<string, string> = {
  nu: "Loyer nu",
  meuble: "Loyer meublé",
  etudiant: "Loyer meublé (bail étudiant)",
  mobilite: "Loyer meublé (bail mobilité)",
};

function slug(s: string) {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export function buildProtexaMandateFile(args: {
  extraction: TitleDeedExtraction;
  decisions: Decisions;
  cnis: ExtractedIdentityDocument[];
  rib: ExtractedBankDetails | null;
  kbis: ExtractedKbis | null;
  pno: ExtractedPnoInsurance | null;
  taxe: { identifiantFiscal: string | null; teom: number | null } | null;
}) {
  const { extraction, decisions, cnis: idCards, rib, kbis, pno, taxe: tax } = args;

  // Mandate signatories: under split ownership, only the usufructuaries
  // (letting the property is a management act that belongs to them).
  const signatories =
    extraction.natureDetention === "demembrement"
      ? extraction.detenteurs.filter((d) => d.droit === "usufruit")
      : extraction.detenteurs;

  const idCardFor = (d: TitleHolder) =>
    (idCards.find((c) => {
      const names = [c.nom, c.nomNaissance].flatMap((n) => (n ? [n] : []));
      return d.nom ? names.some((n) => nameCompatibleWithReferences(n, [d.nom!])) : false;
    }) ?? null) satisfies ExtractedIdentityDocument | null;

  const toSignatory = (d: TitleHolder, i: number) => {
    const isLegalEntity = d.type !== "physique";
    const idCard = isLegalEntity ? null : idCardFor(d);
    return {
      role_du_mandant: i + 1,
      type_mandant: isLegalEntity ? "PM" : "PP",
      pp_civilite: "",
      pp_nom: d.nom ?? "",
      pp_prenom: d.prenom ?? "",
      pp_nom_de_jeune_fille: idCard?.nomNaissance ?? "",
      pp_date_de_naissance: idCard?.dateNaissance ?? "",
      pp_lieu_de_naissance: idCard?.lieuNaissance ?? "",
      pp_nationalite: idCard?.nationalite ?? "",
      pp_profession: d.profession ?? "",
      pp_statut_matrimonial: d.statutMatrimonial ?? "",
      // Owner's personal address: not collected by the flow yet, to be
      // completed (by the manager or a later version of the form).
      pp_adresse: "",
      pp_code_postal: "",
      pp_ville: "",
      pp_pays: d.type === "physique" ? "France" : "",
      pp_telephone_portable: "",
      pp_email: "",
      pm_siren: kbis?.siren ?? d.siret ?? "",
      pm_raison_sociale: d.raisonSociale ?? "",
      pm_rcs: "",
      pm_capital: kbis?.capital ?? d.capital ?? "",
      pm_adresse: kbis?.siege ?? d.adresseSiege ?? "",
      pm_code_postal: "",
      pm_ville: "",
      pm_pays: isLegalEntity ? "France" : "",
      pm_representants_legaux: kbis?.representants ?? [],
    } satisfies ProtexaSignatory;
  };

  // A lot's nature can be EMPTY when the deed does not name it (cut-off
  // page). We then read the written description of the same lot, which
  // spells the property out (« logement à gauche…, de type T2 »). Two forms
  // of the same statement, in the same document: this is not a guess.
  const lotStatement = (l: (typeof extraction.lots)[number]) => `${l.nature ?? ""} ${l.description ?? ""}`;
  const mainLot = extraction.lots.find((l) => /appart|maison|studio|logement|duplex/i.test(lotStatement(l)));
  const propertyType = mainLot
    ? /maison/i.test(lotStatement(mainLot))
      ? "maison"
      : "appartement"
    : extraction.copropriete
      ? "appartement"
      : "maison";

  const mainName = signatories[0]?.nom ?? signatories[0]?.raisonSociale ?? "bailleur";

  const tenantNames = decisions.bienActuellementLoue
    ? decisions.locataires
        .map((l) => `${l.prenom} ${l.nom}`.trim())
        .filter(Boolean)
        .join(", ")
    : "";

  return {
    NomDoc: `mandat_gestion_${slug(mainName)}_${new Date().getFullYear()}`,
    document: {
      BienTypeLoyer: decisions.typeBail ? (RENT_TYPE_LABELS[decisions.typeBail] ?? "") : "",
      BienMontantLoyer: decisions.loyerMensuel || "",
      LocLoyer: decisions.loyerMensuel || "",
      LocCharges: decisions.chargesMensuelles || "",
      DepotDeGarantie: decisions.depotGarantie || "",
      BienDureeLocation: decisions.dureeBailMois ? String(decisions.dureeBailMois) : "",
      BienOccupationLocGes: decisions.bienActuellementLoue ? "Oui" : "Non",
      BienNomOccupant: tenantNames,
      LocPeriodicite: "Mensuelle",
      BienNbPieces: extraction.pieces != null ? String(extraction.pieces) : "",
      BienSuperficieCarrez: extraction.surfaceCarrez != null ? String(extraction.surfaceCarrez) : "",
      BienSuperficieBoutin: extraction.surface != null ? String(extraction.surface) : "",
      BienSuperficieTerrain: "",
      BienNbChambres: "",
      // Agency fields (fees, durations, termination...): filled in by the
      // manager when drafting, not by the depositor.
      DureeInitiale: "",
      DureeTotalMandat: "",
      DureeEcheanceMandat: "",
      TypeResiliationMandat: "",
      HonorairesPourcentage: "",
      HonorairesPourcentageReparation: "",
      HonorairesNbMois: "",
      HonorairesDetail: "",
      MontantMaxReparation: "",
      ReparationsMontantMax: "",
      Demarchage: "",
      AgentCommercial: "",
      FaitA: "",
      MandatExclusivite: "",
      ConditionsParticulieres: decisions.notesLibres || "",
      MoyenDiffusion: "",
      BienZone: "",
      LocChoix: "",
      LocMttVisite: "",
      LocMttRedacBail: "",
      LocMttEtatLieux: "",
      LocMttDossier: "",
      BailleurMttVisite: "",
      BailleurMttRedacBail: "",
      BailleurMttEtatLieux: "",
      BailleurMttDossier: "",
      BailleurMttEntremise: "",
    },
    signataires: signatories.map(toSignatory),
    bien: {
      type_bien: propertyType,
      type_bien_autre: "",
      descriptif: mainLot?.description ?? "",
      adresse: extraction.complement ? `${extraction.adresse}\n${extraction.complement}` : extraction.adresse,
      code_postal: extraction.cp,
      ville: extraction.ville,
      pays: "France",
    },
    annexes: {
      iban: rib?.iban ?? "",
      bic: rib?.bic ?? "",
      banque: rib?.banque ?? "",
      identifiantFiscal: tax?.identifiantFiscal ?? "",
      teomAnnuelle: tax?.teom != null ? String(tax.teom) : "",
      pnoAssureur: pno?.assureur ?? "",
      pnoNumeroContrat: pno?.numeroContrat ?? "",
      pnoValiditeFin: pno?.dateFin ?? "",
    },
  } satisfies ProtexaMandateFile;
}
