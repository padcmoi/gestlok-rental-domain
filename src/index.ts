export { createRentalDomain } from "./create-rental-domain";
export type { RentalDomain, RentalDomainConfig } from "./create-rental-domain";
export type { Agency, AgencyInfo, AgencyKey } from "./agencies/agency-directory";
export type { AgencyTerms, GroupInsuranceContract } from "./agencies/agency-terms";

// Every type the modules export. Listed by name: tsup bundles `export type *` as value exports in the d.ts.
export type {
  AggregatedReportCompleteness,
  DocumentReportCompleteness,
  DocumentReportSplit,
  NewerUnreadReport,
  ReadingReportIdentity,
  ReportCompleteness,
  ReportCompletenessInput,
  ReportCompletenessManagerInputs,
  ReportCompletenessOrigin,
  ReportCompletenessSeverity,
  ReportCompletenessStatus,
  ReportCompletenessValidation,
  ReportSegmentFacts,
  ReportSegmentForCompleteness,
  ReportSplitReason,
} from "./diagnostics/diagnostic-report-completeness";
export type {
  DiagnosticCode,
  DiagnosticPropertyContext,
  DiagnosticRequirement,
  DiagnosticValidityVerdict,
  PrintedValidityEnd,
  ValidityEndOrigin,
} from "./diagnostics/diagnostic-requirements-and-validity";
export type {
  DiagnosticIssue,
  DiagnosticRow,
  DiagnosticSeverity,
  DiagnosticValidityStatus,
  DiagnosticsSummary,
} from "./diagnostics/diagnostics-summary";
export type { InformationalGeorisquesReport } from "./diagnostics/informational-georisques-report";
export type { DocumentKind, DocumentReadingRegistry, RegisteredDocumentReading } from "./documents/document-reading-registry";
export type { CarriedDocumentType } from "./documents/document-type-from-content";
export type {
  DetectedDiagnostic,
  DocumentReading,
  ExtractedBankDetails,
  ExtractedChargesDocument,
  ExtractedConditionReport,
  ExtractedDiagnostics,
  ExtractedIdentityDocument,
  ExtractedKbis,
  ExtractedLease,
  ExtractedPnoInsurance,
  ExtractedPropertyInfoSheet,
  ExtractedPropertyTaxNotice,
  TaxedProperty,
} from "./documents/extracted-document-types";
export type {
  CreditablePage,
  MissingPageZone,
  OutOfOrderNumbering,
  PageCandidateSource,
  PageNumberCandidate,
  PhysicalPageShortfall,
  PrintedPageSeries,
  ReportPageNumbering,
} from "./documents/printed-page-numbering";
export type { ReadingComparison } from "./documents/reread-field-loss";
export type { DocumentInWrongName, ReadingSearchHit } from "./documents/search-all-readings";
export type { EquipmentEvidence, EquipmentFoundInDocuments } from "./equipment/equipment-from-documents";
export type { EquipmentConfirmationRequest, MaintenanceCertificateRequest } from "./equipment/equipment-landlord-requests";
export type { SharedBuildingEquipment } from "./equipment/shared-building-equipment";
export type { LettingFeeAmount, LettingFeeBasis, LettingFeeInputs } from "./fees/gp1-letting-fee-terms";
export type { FeeCapZone, Gp1LettingFeeCapComparison, LettingFeeCapScale, LettingFeeCaps } from "./fees/letting-fee-legal-caps";
export type { Gp1ManagementRate, ManagementFeeSplit } from "./fees/management-fee-split";
export type { AddressSource, CandidateAddress } from "./geo/address-equivalence";
export type { AddressEvidence, AddressGroup, PropertyAddressVerdict } from "./geo/property-address-cross-check";
export type { SimulatedGp1Checkmark } from "./gp1/gp1-checkbox-simulation";
export type {
  DeedLotToMatch,
  Gp1AgencyStructure,
  Gp1FileImport,
  Gp1InventoryInclusion,
  Gp1LeaseDraftingTerms,
  Gp1Row,
  Gp1Sources,
} from "./gp1/gp1-file-import";
export type { Gp1OwnerCompany, Gp1ReceivedItem, Gp1ReceivedItemsState } from "./gp1/gp1-received-items";
export type { IdentityMatch, KnownIdentity } from "./identity/birth-name-and-date-matching";
export type { ReadingChoice } from "./identity/identity-document-second-reading";
export type { IdentityCorrection } from "./identity/identity-manual-corrections";
export type { IdentityAnomaly } from "./identity/identity-reading-anomalies";
export type { MrzCheck, MrzFormat, MrzVerdict } from "./identity/mrz-reader";
export type { NameOnDocument } from "./identity/names-on-non-identity-documents";
export type { IdentityChoice, IdentityReading } from "./identity/three-angle-identity-readings";
export type { LeaseFinding, LeaseFindingSeverity } from "./lease/lease-findings";
export type { ComputedSecurityDeposit } from "./lease/security-deposit";
export type {
  EmploymentProfileIcon,
  EmploymentSituationKey,
  Slot,
  TenantDocumentBlock,
} from "./lease/sitting-tenant-documents-by-employment-status";
export type { SittingTenantCase } from "./lease/sitting-tenant-requirements";
export type { AgencyLettingFees, AgencyMandateParameter, MandateValidationField } from "./mandate/agency-mandate-terms";
export type {
  CorporateDeedHolder,
  CorporatePrincipal,
  CorporatePrincipalLine,
  CorporatePrincipalSource,
} from "./mandate/corporate-principal";
export type { Gp1ConditionsContext } from "./mandate/gp1-mandate-conditions";
export type { ServiceChargeMode } from "./mandate/manager-answer-parsing";
export type {
  InputRequestHint,
  InputRequestReason,
  ManagerAnswerOption,
  ManagerAnswerShape,
  ManagerAnswerSubfield,
  ManagerInput,
  ManagerInputRequest,
} from "./mandate/manager-input-requests";
export type { MandateAssembly, MandateValueSource, RetainedMandateValue } from "./mandate/mandate-assembly";
export type { MandateCondition, MandateConditionSource, MandateConditionTranslation } from "./mandate/mandate-conditions";
export type {
  DeedHolderForUsageName,
  Gp1CoOwnerMatch,
  IdDocumentNameReading,
  MandatePrincipal,
  MandatePrincipalSource,
} from "./mandate/mandate-principals";
export type {
  Gp1Divergence,
  Gp1WriteBackValue,
  MandateReadingStep,
  MandateRequirement,
  MandateRequirementState,
} from "./mandate/mandate-requirements";
export type { MandatePreSendBaseline, PolledMandateSendStatus } from "./mandate/mandate-send-polling";
export type { MandateCard, MandateStage } from "./mandate/mandate-tracking-board";
export type { ProtexaMandateFile, ProtexaSignatory } from "./mandate/protexa-mandate-file";
export type { MynotaryAttachment, MynotaryAttachmentTarget } from "./mynotary/mynotary-document-attachments";
export type {
  LegalFormCode,
  RepresentationLinkCapacityCode,
  RepresentativeCapacityCode,
} from "./mynotary/mynotary-legal-entity-record";
export type { DwellingAndAnnexLots } from "./mynotary/mynotary-lot-records";
export type {
  AnsweredQuestionsMemory,
  DpeReading,
  KnownQuestion,
  MatrimonialRegimeFamily,
  MatrimonialRegimeReading,
  MynotaryAddress,
  MynotaryAnswers,
  MynotaryQuestionFormat,
  NamedSpouse,
  NotarialAgreement,
  OutOfFileClassification,
  OutOfFileQuestion,
} from "./mynotary/mynotary-mandate-records";
export type { DeedMarriage } from "./mynotary/mynotary-marriage-link";
export type {
  AmbiguousCouple,
  CoupleRejectedByDeed,
  Gp1CoLandlord,
  Gp1MandateData,
  HolderForCouple,
  MynotaryLinkType,
  PrincipalCouple,
  RecordCaveat,
  RejectedCouple,
  RetainedCivilStatus,
  SubmissionCompanyManager,
  SubmissionExtraction,
  SubmissionHolder,
  SubmissionPropertyExtraction,
} from "./mynotary/mynotary-record-links";
export type { FieldOrigin, FieldOrigins, FieldPath, OriginSource } from "./owner-file/field-provenance";
export type {
  MissingDocumentsRequest,
  MissingDocumentsRequestContext,
  RequestedDocumentLine,
} from "./owner-file/missing-documents-request";
export type {
  ChecklistItemAnnotation,
  ChecklistItemStatus,
  DocumentChecklistItem,
  ExpectedPrincipal,
  OwnerFileCompleteness,
  OwnerFileContextFromDeed,
} from "./owner-file/owner-file-completeness";
export type { LucideIconName } from "./owner-file/owner-file-metadata";
export type {
  Decisions,
  DiagKey,
  EquipmentKey,
  EquipmentPresence,
  FilesMap,
  GeoCheck,
  GeoVerifications,
  HeldPropertyRight,
  LeaseType,
  Lot,
  MandatoryFurnitureKey,
  PropertyTaxSummary,
  RecoverableChargeLine,
  RecoverableCharges,
  SittingTenant,
  SittingTenantInsuranceStatus,
  Stage,
  TitleDeedExtraction,
  TitleDocumentType,
  TitleHolder,
  TitleHolderType,
} from "./owner-file/owner-file-types";
export type {
  BankDetailsVerdict,
  FoundBankDetails,
  OwnerCrossCheckVerdict,
  OwnerNameEvidence,
} from "./owner-file/owner-identity-cross-check";
export type { PropertyKind } from "./property/property-kind";
export type { RentalTaxScheme } from "./property/rental-tax-schemes";
export type { RentCapComparison } from "./rent/rent-cap-comparison";
export type { ServiceChargeBreakdown, ServiceChargeItem } from "./rent/service-charge-provision";
export type { TitleDeedCandidate } from "./title-deed/authoritative-deed-selection";
export type { ChargeStatementShareLine, CoOwnershipSharesVerdict, ShareFraction } from "./title-deed/co-ownership-shares-check";
export type { CompletedDeedField, DeedCompletionResult } from "./title-deed/deed-completion-from-documents";
export type { DeedSecondPassSupplements } from "./title-deed/deed-second-pass-supplements";
export type { QuoteVerdict } from "./title-deed/quoted-evidence-check";
