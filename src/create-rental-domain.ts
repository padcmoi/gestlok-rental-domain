import { createAgencyDirectory } from "./agencies/agency-directory";
import type { AgencyInfo, AgencyKey } from "./agencies/agency-directory";
import type { AgencyTerms } from "./agencies/agency-terms";
import * as diagnosticReportCompleteness from "./diagnostics/diagnostic-report-completeness";
import * as diagnosticRequirementsAndValidity from "./diagnostics/diagnostic-requirements-and-validity";
import * as diagnosticsSummary from "./diagnostics/diagnostics-summary";
import * as informationalGeorisquesReport from "./diagnostics/informational-georisques-report";
import * as documentReadingRegistry from "./documents/document-reading-registry";
import * as documentTypeFromContent from "./documents/document-type-from-content";
import * as extractedDocumentTypes from "./documents/extracted-document-types";
import * as mergeReadingsWithoutOverwrite from "./documents/merge-readings-without-overwrite";
import * as printedPageNumbering from "./documents/printed-page-numbering";
import * as rereadFieldLoss from "./documents/reread-field-loss";
import * as searchAllReadings from "./documents/search-all-readings";
import * as equipmentFromDocuments from "./equipment/equipment-from-documents";
import * as equipmentLandlordRequests from "./equipment/equipment-landlord-requests";
import * as sharedBuildingEquipment from "./equipment/shared-building-equipment";
import * as gp1LettingFeeTerms from "./fees/gp1-letting-fee-terms";
import * as lettingFeeLegalCaps from "./fees/letting-fee-legal-caps";
import * as managementFeeSplit from "./fees/management-fee-split";
import * as addressEquivalence from "./geo/address-equivalence";
import * as propertyAddressCrossCheck from "./geo/property-address-cross-check";
import * as rentalRegulationZoneChecks from "./geo/rental-regulation-zone-checks";
import * as tightMarketZoneCommunes from "./geo/tight-market-zone-communes";
import * as gp1CheckboxSimulation from "./gp1/gp1-checkbox-simulation";
import * as gp1FileImport from "./gp1/gp1-file-import";
import * as gp1ReceivedItems from "./gp1/gp1-received-items";
import * as birthNameAndDateMatching from "./identity/birth-name-and-date-matching";
import * as identityDocumentSecondReading from "./identity/identity-document-second-reading";
import * as identityManualCorrections from "./identity/identity-manual-corrections";
import * as identityReadingAnomalies from "./identity/identity-reading-anomalies";
import * as mrzCheckSuspension from "./identity/mrz-check-suspension";
import * as mrzReader from "./identity/mrz-reader";
import * as namesOnIdentityDocument from "./identity/names-on-identity-document";
import * as namesOnNonIdentityDocuments from "./identity/names-on-non-identity-documents";
import * as personNameMatching from "./identity/person-name-matching";
import * as threeAngleIdentityReadings from "./identity/three-angle-identity-readings";
import * as leaseFindings from "./lease/lease-findings";
import * as securityDeposit from "./lease/security-deposit";
import * as sittingTenantDocumentsByEmploymentStatus from "./lease/sitting-tenant-documents-by-employment-status";
import * as sittingTenantRequirements from "./lease/sitting-tenant-requirements";
import * as agencyMandateTerms from "./mandate/agency-mandate-terms";
import * as corporatePrincipal from "./mandate/corporate-principal";
import * as gp1MandateConditions from "./mandate/gp1-mandate-conditions";
import * as managerAnswerParsing from "./mandate/manager-answer-parsing";
import * as managerInputRequests from "./mandate/manager-input-requests";
import * as mandateAssembly from "./mandate/mandate-assembly";
import * as mandateConditions from "./mandate/mandate-conditions";
import * as mandatePrincipals from "./mandate/mandate-principals";
import * as mandateRequirements from "./mandate/mandate-requirements";
import * as mandateSendPolling from "./mandate/mandate-send-polling";
import * as mandateTrackingBoard from "./mandate/mandate-tracking-board";
import * as protexaMandateFile from "./mandate/protexa-mandate-file";
import * as mynotaryDocumentAttachments from "./mynotary/mynotary-document-attachments";
import * as mynotaryLegalEntityRecord from "./mynotary/mynotary-legal-entity-record";
import * as mynotaryLotRecords from "./mynotary/mynotary-lot-records";
import * as mynotaryMandateRecords from "./mynotary/mynotary-mandate-records";
import * as mynotaryMarriageLink from "./mynotary/mynotary-marriage-link";
import * as mynotaryRecordLinks from "./mynotary/mynotary-record-links";
import * as fieldProvenance from "./owner-file/field-provenance";
import * as missingDocumentsRequest from "./owner-file/missing-documents-request";
import * as ownerFileCompleteness from "./owner-file/owner-file-completeness";
import * as ownerFileMetadata from "./owner-file/owner-file-metadata";
import * as ownerFileTypes from "./owner-file/owner-file-types";
import * as ownerIdentityCrossCheck from "./owner-file/owner-identity-cross-check";
import * as propertyKind from "./property/property-kind";
import * as rentalTaxSchemes from "./property/rental-tax-schemes";
import * as rentCapComparison from "./rent/rent-cap-comparison";
import * as serviceChargeProvision from "./rent/service-charge-provision";
import * as identifierFormatChecks from "./shared/identifier-format-checks";
import * as lenientTextComparison from "./shared/lenient-text-comparison";
import * as parisTimeFormatting from "./shared/paris-time-formatting";
import * as authoritativeDeedSelection from "./title-deed/authoritative-deed-selection";
import * as coOwnershipSharesCheck from "./title-deed/co-ownership-shares-check";
import * as deedCompletionFromDocuments from "./title-deed/deed-completion-from-documents";
import * as deedPageMerging from "./title-deed/deed-page-merging";
import * as deedSecondPassSupplements from "./title-deed/deed-second-pass-supplements";
import * as quotedEvidenceCheck from "./title-deed/quoted-evidence-check";
import annexLotRecord from "./mynotary/schemas/annex-lot-record.json";
import condominiumRecord from "./mynotary/schemas/condominium-record.json";
import dwellingRecord from "./mynotary/schemas/dwelling-record.json";
import legalEntityRecord from "./mynotary/schemas/legal-entity-record.json";
import lettingOperation from "./mynotary/schemas/letting-operation.json";
import marriageLinkRecord from "./mynotary/schemas/marriage-link-record.json";
import naturalPersonRecord from "./mynotary/schemas/natural-person-record.json";
import recordLinkTypes from "./mynotary/schemas/record-link-types.json";
import representationLinkRecord from "./mynotary/schemas/representation-link-record.json";

export type RentalDomainConfig = {
  /** The details of the agencies, data of the application: only the configured ones are known to the domain. */
  agencies?: Partial<Record<AgencyKey, AgencyInfo>>;
  /**
   * The agency's own terms (group insurance contracts, fees, mandate defaults, texts), data of the application. The
   * rules that need them throw when they are missing, the texts and lists they feed are then empty.
   */
  agencyTerms?: AgencyTerms;
};

/** A rule of the domain bound to the agency's terms: the application calls it without passing them. */
function withAgencyTerms<Args extends unknown[], Result>(
  rule: (terms: AgencyTerms, ...args: Args) => Result,
  terms: AgencyTerms | undefined
) {
  return (...args: Args) => {
    if (!terms) {
      throw new Error(`${rule.name} needs the agency terms: pass them to createRentalDomain({ agencyTerms }).`);
    }
    return rule(terms, ...args);
  };
}

type DeepReadonly<T> = T extends (infer Item)[]
  ? readonly DeepReadonly<Item>[]
  : T extends object
    ? { readonly [Key in keyof T]: DeepReadonly<T[Key]> }
    : T;

function deepFreeze(value: unknown) {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const nested of Object.values(value)) {
      deepFreeze(nested);
    }
  }
}

// The frozen MyNotary form schemas, read-only: frozen once, shared by every domain.
const SCHEMAS = {
  annexLotRecord,
  condominiumRecord,
  dwellingRecord,
  legalEntityRecord,
  lettingOperation,
  marriageLinkRecord,
  naturalPersonRecord,
  recordLinkTypes,
  representationLinkRecord,
};
deepFreeze(SCHEMAS);
const MYNOTARY_SCHEMAS: DeepReadonly<typeof SCHEMAS> = SCHEMAS;

/**
 * Builds the rental domain: one service per business area, each holding every function, constant and table of the
 * modules of its folder under its exported name, plus the agencies of the application. The rules that use the
 * agency's terms are bound to `config.agencyTerms`: the application calls them without passing them. The services are frozen and
 * their functions are plain functions: destructuring a service keeps them working. Reads no environment variable.
 */
export function createRentalDomain(config: RentalDomainConfig = {}) {
  const terms = config.agencyTerms;
  const diagnostics: Readonly<
    typeof diagnosticReportCompleteness &
      typeof diagnosticRequirementsAndValidity &
      typeof diagnosticsSummary &
      typeof informationalGeorisquesReport
  > = Object.freeze({
    ...diagnosticReportCompleteness,
    ...diagnosticRequirementsAndValidity,
    ...diagnosticsSummary,
    ...informationalGeorisquesReport,
  });
  const documents: Readonly<
    typeof documentReadingRegistry &
      typeof documentTypeFromContent &
      typeof extractedDocumentTypes &
      typeof mergeReadingsWithoutOverwrite &
      typeof printedPageNumbering &
      typeof rereadFieldLoss &
      typeof searchAllReadings
  > = Object.freeze({
    ...documentReadingRegistry,
    ...documentTypeFromContent,
    ...extractedDocumentTypes,
    ...mergeReadingsWithoutOverwrite,
    ...printedPageNumbering,
    ...rereadFieldLoss,
    ...searchAllReadings,
  });
  const equipment: Readonly<typeof equipmentFromDocuments & typeof equipmentLandlordRequests & typeof sharedBuildingEquipment> =
    Object.freeze({ ...equipmentFromDocuments, ...equipmentLandlordRequests, ...sharedBuildingEquipment });
  const fees = Object.freeze({
    ...gp1LettingFeeTerms,
    ...lettingFeeLegalCaps,
    ...managementFeeSplit,
    splitManagementFees: withAgencyTerms(managementFeeSplit.splitManagementFees, terms),
    vacancyCoverSurcharge: withAgencyTerms(managementFeeSplit.vacancyCoverSurcharge, terms),
  });
  const geo: Readonly<
    typeof addressEquivalence &
      typeof propertyAddressCrossCheck &
      typeof rentalRegulationZoneChecks &
      typeof tightMarketZoneCommunes
  > = Object.freeze({
    ...addressEquivalence,
    ...propertyAddressCrossCheck,
    ...rentalRegulationZoneChecks,
    ...tightMarketZoneCommunes,
  });
  const gp1: Readonly<typeof gp1CheckboxSimulation & typeof gp1FileImport & typeof gp1ReceivedItems> = Object.freeze({
    ...gp1CheckboxSimulation,
    ...gp1FileImport,
    ...gp1ReceivedItems,
  });
  const identity: Readonly<
    typeof birthNameAndDateMatching &
      typeof identityDocumentSecondReading &
      typeof identityManualCorrections &
      typeof identityReadingAnomalies &
      typeof mrzCheckSuspension &
      typeof mrzReader &
      typeof namesOnIdentityDocument &
      typeof namesOnNonIdentityDocuments &
      typeof personNameMatching &
      typeof threeAngleIdentityReadings
  > = Object.freeze({
    ...birthNameAndDateMatching,
    ...identityDocumentSecondReading,
    ...identityManualCorrections,
    ...identityReadingAnomalies,
    ...mrzCheckSuspension,
    ...mrzReader,
    ...namesOnIdentityDocument,
    ...namesOnNonIdentityDocuments,
    ...personNameMatching,
    ...threeAngleIdentityReadings,
  });
  const lease: Readonly<
    typeof leaseFindings &
      typeof securityDeposit &
      typeof sittingTenantDocumentsByEmploymentStatus &
      typeof sittingTenantRequirements
  > = Object.freeze({
    ...leaseFindings,
    ...securityDeposit,
    ...sittingTenantDocumentsByEmploymentStatus,
    ...sittingTenantRequirements,
  });
  const mandate = Object.freeze({
    ...agencyMandateTerms,
    ...corporatePrincipal,
    ...gp1MandateConditions,
    ...managerAnswerParsing,
    ...managerInputRequests,
    ...mandateAssembly,
    ...mandateConditions,
    ...mandatePrincipals,
    ...mandateRequirements,
    ...mandateSendPolling,
    ...mandateTrackingBoard,
    ...protexaMandateFile,
    agencyLettingFees: withAgencyTerms(agencyMandateTerms.agencyLettingFees, terms),
    agencyLettingFeesFromGp1: withAgencyTerms(agencyMandateTerms.agencyLettingFeesFromGp1, terms),
    worksSpendingCap: withAgencyTerms(agencyMandateTerms.worksSpendingCap, terms),
    fieldsForManagerValidation: withAgencyTerms(agencyMandateTerms.fieldsForManagerValidation, terms),
    gp1MandateConditions: withAgencyTerms(gp1MandateConditions.gp1MandateConditions, terms),
    gp1MyNotaryOverrides: withAgencyTerms(gp1MandateConditions.gp1MyNotaryOverrides, terms),
    groupInsuranceContractFor: withAgencyTerms(mandateConditions.groupInsuranceContractFor, terms),
    translateMandateConditions: withAgencyTerms(mandateConditions.translateMandateConditions, terms),
    mandateConditionsForFile: withAgencyTerms(mandateConditions.mandateConditionsForFile, terms),
    MANDATE_TEXTS_TO_COPY_MANUALLY: terms?.mandateTextsToCopyManually ?? [],
  });
  const myNotary = Object.freeze({
    ...mynotaryDocumentAttachments,
    ...mynotaryLegalEntityRecord,
    ...mynotaryLotRecords,
    ...mynotaryMandateRecords,
    ...mynotaryMarriageLink,
    ...mynotaryRecordLinks,
    buildMynotaryMandateAnswers: withAgencyTerms(mynotaryMandateRecords.buildMynotaryMandateAnswers, terms),
    submissionMandateAnswers: withAgencyTerms(mynotaryRecordLinks.submissionMandateAnswers, terms),
    schemas: MYNOTARY_SCHEMAS,
  });
  const ownerFile = Object.freeze({
    ...fieldProvenance,
    ...missingDocumentsRequest,
    ...ownerFileCompleteness,
    ...ownerFileMetadata,
    ...ownerFileTypes,
    ...ownerIdentityCrossCheck,
    LOCARECOURS_INFO_TEXT: terms?.infoTexts.locarecours ?? "",
    PNO_INFO_TEXT: terms?.infoTexts.pno ?? "",
    GLI_INFO_TEXT: terms?.infoTexts.gli ?? "",
    RENTAL_VACANCY_INFO_TEXT: terms?.infoTexts.rentalVacancy ?? "",
    SITTING_TENANT_GLI_INFO_TEXT: terms?.infoTexts.sittingTenantGli ?? "",
  });
  const property: Readonly<typeof propertyKind & typeof rentalTaxSchemes> = Object.freeze({
    ...propertyKind,
    ...rentalTaxSchemes,
  });
  const rent: Readonly<typeof rentCapComparison & typeof serviceChargeProvision> = Object.freeze({
    ...rentCapComparison,
    ...serviceChargeProvision,
  });
  const shared: Readonly<typeof identifierFormatChecks & typeof lenientTextComparison & typeof parisTimeFormatting> =
    Object.freeze({ ...identifierFormatChecks, ...lenientTextComparison, ...parisTimeFormatting });
  const titleDeed: Readonly<
    typeof authoritativeDeedSelection &
      typeof coOwnershipSharesCheck &
      typeof deedCompletionFromDocuments &
      typeof deedPageMerging &
      typeof deedSecondPassSupplements &
      typeof quotedEvidenceCheck
  > = Object.freeze({
    ...authoritativeDeedSelection,
    ...coOwnershipSharesCheck,
    ...deedCompletionFromDocuments,
    ...deedPageMerging,
    ...deedSecondPassSupplements,
    ...quotedEvidenceCheck,
  });

  return Object.freeze({
    agencies: createAgencyDirectory(config.agencies),
    diagnostics,
    documents,
    equipment,
    fees,
    geo,
    gp1,
    identity,
    lease,
    mandate,
    myNotary,
    ownerFile,
    property,
    rent,
    shared,
    titleDeed,
  });
}

export type RentalDomain = ReturnType<typeof createRentalDomain>;
