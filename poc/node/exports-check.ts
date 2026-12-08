// Typechecked by `npm run typecheck`, never run: the package declares what it exports at run time, the factory and
// types. A domain function is reached through the factory only, so importing one from the package does not compile.
import type {
  AgencyInfo,
  AgencyKey,
  OwnerFileCompleteness,
  RentalDomain,
  RentalDomainConfig,
} from "@gestionpratique/gestlok-rental-domain";
// @ts-expect-error the package exports no domain function, the factory holds them
import { computeOwnerFileCompleteness } from "@gestionpratique/gestlok-rental-domain";

export type ExportedTypes = [AgencyInfo, AgencyKey, OwnerFileCompleteness, RentalDomain, RentalDomainConfig];
export const notExported = typeof computeOwnerFileCompleteness;
