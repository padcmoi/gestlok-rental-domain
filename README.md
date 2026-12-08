# @gestionpratique/gestlok-rental-domain

[![npm version](https://img.shields.io/npm/v/%40gestionpratique%2Fgestlok-rental-domain?style=flat-square&color=cb3837&logo=npm&logoColor=white)](https://www.npmjs.com/package/@gestionpratique/gestlok-rental-domain)
[![TypeScript Ready](https://img.shields.io/badge/TypeScript-Ready-3178c6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node >= 18](https://img.shields.io/badge/node-%3E%3D18-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org/)
[![License: MIT](https://img.shields.io/badge/license-MIT-3da639?style=flat-square)](https://opensource.org/licenses/MIT)

## What is this package?

The domain rules of French residential lettings, in one framework-free package: the landlord's owner file and its
completeness, identity documents and title deeds, the lease, the rent and the fees, the mandatory diagnostics, the
import of a file from the GP1 back office and the letting management mandate drafted on MyNotary.

It is used through **one factory**. `createRentalDomain(config?)` returns a frozen object that holds one service per
business area: `rentalDomain.fees`, `rentalDomain.mandate`, `rentalDomain.myNotary`, and so on. The package exports the
factory and types, nothing else. An application builds the domain once, at boot, and every screen, route or service
uses that one instance.

No framework and no I/O: no HTTP call, no database, no file system. The caller hands the data in (an owner file, a
reading, an uploaded file) and gets a value back. The same functions run in a Nuxt page, a Nitro route, a NestJS
service or a plain Node script.

## Install

```bash
npm i @gestionpratique/gestlok-rental-domain
```

Node 18 or later. ESM and CommonJS builds, with their own type declarations. One runtime dependency: `pdf-lib`, which
counts the pages of an uploaded title deed (a full PDF is read at once, a single page joins the pages already read).

## Quick start

```ts
import { createRentalDomain } from "@gestionpratique/gestlok-rental-domain";
import type { AgencyInfo, AgencyKey } from "@gestionpratique/gestlok-rental-domain";

const AGENCIES = {
  agencyOne: {
    name: "Example Lettings",
    professionalCard: null,
    financialGuarantor: null,
    financialGuaranteeAmount: null,
    liabilityInsurer: "Example Insurer",
    address: "1 rue de l'Exemple",
    postalCode: "00001",
    city: "Exampleville",
    phone: null,
    website: null,
  },
} satisfies Partial<Record<AgencyKey, AgencyInfo>>;

export const rentalDomain = createRentalDomain({ agencies: AGENCIES });

// Fee caps: the tight market category of the municipality gives the zone, the zone gives the caps per m².
const category = rentalDomain.geo.tightMarketZoneCategory("Exampleville", "00001");
const { zone } = rentalDomain.fees.feeCapZoneFromTightMarketCategory(category);
const caps = rentalDomain.fees.lettingFeeCapsForZone(zone);

// Identifier checks, without any network call.
rentalDomain.shared.isIbanChecksumValid("FR7630006000011234567890189");

// The agency of a file, for its footer and its mandate.
const agency = rentalDomain.agencies.get("agencyOne");

// Functions are plain closures: a service can be destructured.
const { computeOwnerFileCompleteness, ownerChecklistKeys } = rentalDomain.ownerFile;
```

## API

The package exports `createRentalDomain` and types. Everything else is reached through the object it returns.

```ts
createRentalDomain(config?: { agencies?: Partial<Record<AgencyKey, AgencyInfo>>; agencyTerms?: AgencyTerms })
```

- The returned object is **frozen**, and so are its services.
- It holds **one service per folder** of `src`, named after the folder in camelCase. A service holds every exported
  value of the modules of its folder (functions, constants, tables), under the module's export name.
- Functions are plain closures, never methods that depend on `this`: `const { verifyMrz } = rentalDomain.identity`
  works.
- `rentalDomain.agencies` is built from `config.agencies`, and the rules that apply the agency's terms are bound to
  `config.agencyTerms` (see [Configuration](#configuration)).
- `rentalDomain.myNotary.schemas` holds the 9 MyNotary JSON schemas, deeply frozen and typed read-only.
- The types are exported at the root of the package: `RentalDomain` (what the factory returns), `RentalDomainConfig`,
  `AgencyKey`, `AgencyInfo`, `Agency`, `AgencyTerms`, `GroupInsuranceContract`, and the input and output shapes of every service:
  `import type { OwnerFileCompleteness } from "@gestionpratique/gestlok-rental-domain"`.

### Services

| Service       | Folder            | Purpose                                                                                                                                                                                                                     | Functions |
| ------------- | ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| `diagnostics` | `src/diagnostics` | Mandatory rental diagnostics (DPE, lead, asbestos, electricity, gas, ERP...): which ones a let requires, their validity, report completeness and the diagnostics screen summary                                             | 28        |
| `documents`   | `src/documents`   | Reading the uploaded documents: extracted shapes, read-once registry, content-based type, cross-reading search, merges, reread guards and printed page numbering                                                            | 36        |
| `equipment`   | `src/equipment`   | Private dwelling equipment found in the documents, shared building equipment, and the requests they trigger for the landlord                                                                                                | 6         |
| `fees`        | `src/fees`        | Letting and management fee rules: legal caps per zone, GP1 fee terms, management fee split                                                                                                                                  | 8         |
| `geo`         | `src/geo`         | Location rules: postal address equivalence and property address cross-checks, municipality-based rental regulation (tight market zone, rent control, permit to rent) and the official tight-market zone list                | 8         |
| `gp1`         | `src/gp1`         | GP1 back-office integration: file import, simulated checkbox writes, items received from GP1                                                                                                                                | 12        |
| `identity`    | `src/identity`    | Identity documents of the principals: MRZ reading, name matching, second reading, reading checks, corrections and person matching                                                                                           | 40        |
| `lease`       | `src/lease`       | Lease terms and checks: security deposit, extracted lease findings, the sitting tenant and the documents the tenant must supply                                                                                             | 11        |
| `mandate`     | `src/mandate`     | Management mandate: what drafting it requires, its conditions (agency terms and GP1 terms), its principals, the manager's inputs, its assembly for MyNotary, its export to Protexa, its send polling and its tracking board | 79        |
| `myNotary`    | `src/mynotary`    | Records, links, answers and attachments sent to MyNotary to draft the letting management mandate, and the frozen MyNotary form schemas (schemas/)                                                                           | 89        |
| `ownerFile`   | `src/owner-file`  | The landlord's owner file: its shared types and display metadata, checklist completeness, field provenance, the owner identity cross-check and the request for missing documents                                            | 24        |
| `property`    | `src/property`    | What the let property is and how it was acquired: property kind, rental investment tax schemes                                                                                                                              | 8         |
| `rent`        | `src/rent`        | Rent-level rules: rent control cap comparison and the service charge provision                                                                                                                                              | 6         |
| `shared`      | `src/shared`      | Cross-cutting helpers: lenient text comparison, self-checking identifier formats, Paris time                                                                                                                                | 8         |
| `titleDeed`   | `src/title-deed`  | Title deed: choosing the authoritative deed, page merging, completion from other documents, quoted evidence and co-ownership shares versus the charge statement                                                             | 18        |

Every name of every service, module by module, is listed in [docs/architecture.md](./docs/architecture.md), generated
from the source.

## Configuration

The library holds no agency data: the agencies and their terms are the application's, and it hands them to the
factory. The library holds the rules, never the values they apply to.

```ts
type AgencyKey = string; // the key the application gives each agency

type AgencyInfo = {
  name: string;
  professionalCard: string | null; // estate agent professional card (CPI)
  financialGuarantor: string | null; // body providing the financial guarantee
  financialGuaranteeAmount: string | null; // formatted amount
  liabilityInsurer: string | null; // professional liability insurer
  address: string;
  postalCode: string;
  city: string;
  phone: string | null;
  website: string | null;
};
```

| Option        | Type                                     | Default | What it does                                                         |
| ------------- | ---------------------------------------- | ------- | -------------------------------------------------------------------- |
| `agencies`    | `Partial<Record<AgencyKey, AgencyInfo>>` | none    | The agencies `rentalDomain.agencies` answers for, in display order   |
| `agencyTerms` | `AgencyTerms`                            | none    | The agency's contracts, fees, mandate defaults and texts (see below) |

`config`, `config.agencies` and `config.agencyTerms` are optional: without the agencies `rentalDomain.agencies` knows
no agency; without the terms every rule works except the ones that apply them, which throw and say so.

`AgencyTerms` is the agency's own commercial data: its group rent guarantee contracts (insurer, numbers, premium,
fees, total cost), its lease drafting fee, its works spending cap (share of the rent and floor), the parameters of
its standard management mandate, the default answers of the mandate conditions, the company carrying the mandate per
GP1 structure, the clauses to copy by hand, and the information texts shown to the owner. The rules that use them
(`fees.splitManagementFees`, `mandate.agencyLettingFees`, `mandate.gp1MandateConditions`,
`myNotary.submissionMandateAnswers`, ...) are bound to `config.agencyTerms` by the factory: the application calls them
without passing the terms.

| `rentalDomain.agencies` | Returns                                                                                     |
| ----------------------- | ------------------------------------------------------------------------------------------- |
| `get(key)`              | The `Agency` (its `AgencyInfo` and its `key`, frozen), or `null` when it was not configured |
| `all()`                 | Every configured agency, in the order of `config.agencies`                                  |

`get(key)` replaces the `AGENCIES[key]` lookup of the old package. An agency the application did not configure is
unknown to the domain: `get` answers `null` for it and `all` leaves it out.

Where the data lives in each application: `shared/utils/agencies.ts` and `shared/utils/agency-terms.ts` in a Nuxt
application, next to the NestJS module that builds the domain in an API. The agency of a file is an `AgencyKey` stored with the file.

## Integration guides

- [Nuxt 4](./docs/nuxt.md): one instance in `shared/utils`, auto-imported in pages, components and Nitro routes.
- [NestJS](./docs/nestjs.md): a `@Global()` module provides `RENTAL_DOMAIN`, services inject it.
- [Express](./docs/express.md): built once at boot, used in the handlers.
- [Architecture](./docs/architecture.md): folders, services, how the factory is built, every exported name.

## Development

```bash
npm ci
npm run lint
npm run typecheck
npm test
npm run build
```

`npm run build` writes `dist/index.js` (ESM), `dist/index.cjs` (CommonJS) and their declarations. The end-to-end
proof (`poc/run.sh`) builds the library and plays the same scenarios in a Node script, a built Nuxt 4 server and a
NestJS API: see [poc/README.md](./poc/README.md).

## Notes

- **The library never reads `process.env`.** The application reads its own configuration (the agencies and their terms) and
  hands plain values to `createRentalDomain`.
- **String values stay French.** Labels, messages and the texts sent to MyNotary are read by French users, landlords
  and managers: they are French on purpose. Code names (services, functions, constants, types) are English.
- **Object property keys are the stored data format.** The keys of an owner file, a reading or a mandate are what
  the applications store and exchange: they keep their names, so a stored file reads the same before and after this
  package.
- **MyNotary schemas.** `rentalDomain.myNotary.schemas` holds the 9 MyNotary form schemas as they were surveyed:
  `annexLotRecord`, `condominiumRecord`, `dwellingRecord`, `legalEntityRecord`, `lettingOperation`,
  `marriageLinkRecord`, `naturalPersonRecord`, `recordLinkTypes` and `representationLinkRecord`. They are deeply
  frozen and typed read-only: the reference the MyNotary records and answers are checked against, never something an
  application edits.
- **One instance.** The factory is cheap, but an application builds it once and shares it: in Nuxt the page and the
  Nitro route use the same object, in NestJS it is a global provider.
