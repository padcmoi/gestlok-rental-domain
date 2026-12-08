# NestJS Integration

One instance of the domain for the whole API: a `@Global()` module provides it under the token `RENTAL_DOMAIN`, built
by `useFactory`, and every service that needs a rule injects it with `@Inject(RENTAL_DOMAIN)`. This is the wiring of
[`poc/nestjs`](../poc/nestjs), the one the API uses (ESM, `nodenext`, decorator metadata).

> Rule: the library never reads `process.env`. The agency data are the API's: they live next to the module that builds
> the domain, and are handed to the factory.

## 1) Install

```bash
npm i @gestionpratique/gestlok-rental-domain
```

Before the package is on the registry, install it from a local checkout of the library, once its `dist` is built:

```bash
npm install --install-links /path/to/gestlok-rental-domain
```

Once the version is published, the dependency line becomes `"@gestionpratique/gestlok-rental-domain": "^1.0.0"`, a range: an install takes the newest published version.

## 2) The agencies

`src/rental-domain/agencies.ts`

```ts
import type { AgencyInfo, AgencyKey } from "@gestionpratique/gestlok-rental-domain";

export const AGENCIES = {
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
```

`src/rental-domain/agency-terms.ts` holds the agency's terms (group insurance contracts, fees, mandate defaults,
texts) as `export const AGENCY_TERMS = { ... } satisfies AgencyTerms;`.

## 3) Module wiring

`src/rental-domain/rental-domain.module.ts`

```ts
import { createRentalDomain } from "@gestionpratique/gestlok-rental-domain";
import { Global, Module } from "@nestjs/common";
import { AGENCIES } from "./agencies.js";
import { AGENCY_TERMS } from "./agency-terms.js";

export const RENTAL_DOMAIN = Symbol("RENTAL_DOMAIN");

export type RentalDomain = ReturnType<typeof createRentalDomain>;

@Global()
@Module({
  providers: [
    { provide: RENTAL_DOMAIN, useFactory: () => createRentalDomain({ agencies: AGENCIES, agencyTerms: AGENCY_TERMS }) },
  ],
  exports: [RENTAL_DOMAIN],
})
export class RentalDomainModule {}
```

`RentalDomain` is derived from the factory here, as in the POC; the package also exports the same type under that
name.

`src/app.module.ts` imports it once:

```ts
import { Module } from "@nestjs/common";
import { RentalDomainModule } from "./rental-domain/rental-domain.module.js";

@Module({
  imports: [RentalDomainModule /* , the feature modules */],
})
export class AppModule {}
```

The feature modules do not import `RentalDomainModule`: the module is global, so `RENTAL_DOMAIN` resolves everywhere
(the POC's feature module imports nothing, and its injection works).

## 4) Usage in a service

```ts
import { Inject, Injectable } from "@nestjs/common";
import type { RentalDomain } from "../rental-domain/rental-domain.module.js";
import { RENTAL_DOMAIN } from "../rental-domain/rental-domain.module.js";

@Injectable()
export class FeeCapsService {
  constructor(@Inject(RENTAL_DOMAIN) private readonly rentalDomain: RentalDomain) {}

  capsFor(city: string, postalCode: string) {
    const category = this.rentalDomain.geo.tightMarketZoneCategory(city, postalCode);
    const { zone } = this.rentalDomain.fees.feeCapZoneFromTightMarketCategory(category);
    return { zone, caps: this.rentalDomain.fees.lettingFeeCapsForZone(zone) };
  }
}
```

`RentalDomain` is a type, imported with `import type`: TypeScript requires it for a type in a decorated signature
under `isolatedModules` and `emitDecoratorMetadata`. Nest resolves the argument through the `RENTAL_DOMAIN` token.

A controller uses the service as usual:

```ts
import { Controller, Get, Query } from "@nestjs/common";
import { FeeCapsService } from "./fee-caps.service.js";

@Controller("fee-caps")
export class FeeCapsController {
  constructor(private readonly feeCaps: FeeCapsService) {}

  @Get()
  capsFor(@Query("city") city: string, @Query("postalCode") postalCode: string) {
    return this.feeCaps.capsFor(city, postalCode);
  }
}
```

## 5) Production notes

- `RENTAL_DOMAIN` is a singleton provider: the factory runs once, at boot. Never call `createRentalDomain` inside a
  request.
- The object is frozen: a test that needs other agencies builds its own domain with
  `createRentalDomain({ agencies })` and overrides the provider
  (`Test.createTestingModule(...).overrideProvider(RENTAL_DOMAIN).useValue(domain)`), it never patches the shared
  instance.
- If the agencies come from the API's configuration rather than from `agencies.ts`, read that configuration in the
  provider (`useFactory` with `inject`), never in the library.
- The API compiles as ESM with `nodenext`: relative imports end in `.js`, the package resolves through its `exports`
  map (`import` condition, `dist/index.js` and `dist/index.d.ts`).
