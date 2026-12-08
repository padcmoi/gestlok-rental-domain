# Express Integration

Build the domain once, at boot, in its own module, and use that instance in the handlers. Nothing to register on the
app: the domain is plain functions, called by the handlers.

> Rule: the library never reads `process.env`. The agency data are the application's: they live in its own module
> and are handed to the factory.

## 1) The single instance

`src/rental-domain.ts`

```ts
import { createRentalDomain } from "@gestionpratique/gestlok-rental-domain";
import type { AgencyInfo, AgencyKey } from "@gestionpratique/gestlok-rental-domain";
import { AGENCY_TERMS } from "./agency-terms";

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

export const rentalDomain = createRentalDomain({ agencies: AGENCIES, agencyTerms: AGENCY_TERMS });
```

A module is evaluated once: every file that imports `rentalDomain` gets the same object.

## 2) Route handlers

```ts
import { Router } from "express";
import { rentalDomain } from "../rental-domain.js";

const { tightMarketZoneCategory } = rentalDomain.geo;
const { feeCapZoneFromTightMarketCategory, lettingFeeCapsForZone } = rentalDomain.fees;

export const feeCapsRouter = Router();

feeCapsRouter.get("/fee-caps", (req, res) => {
  const city = String(req.query.city ?? "");
  const postalCode = String(req.query.postalCode ?? "");
  const { zone } = feeCapZoneFromTightMarketCategory(tightMarketZoneCategory(city, postalCode));
  res.json({ zone, caps: lettingFeeCapsForZone(zone) });
});
```

The functions of a service are plain closures: destructured once at the top of the file, they keep working.

## 3) Error handling

The rules answer with values: a verdict, a list of what is missing, a message for the manager. A business case that
fails is in the answer, not thrown. A thrown error means an input that does not have the expected shape: let it reach
the error middleware.

```ts
import type { NextFunction, Request, Response } from "express";

export function errorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction) {
  res.status(500).json({ message: error instanceof Error ? error.message : "Internal error" });
}
```

Express 5 forwards the rejection of an `async` handler (`titleDeed.isFullDeedFile`, say) to that middleware; with
Express 4, wrap the `await` in `try { ... } catch (error) { next(error); }`.

## 4) Production notes

- One `createRentalDomain` call per process, in `src/rental-domain.ts`. Never one per request.
- The object is frozen: a test that needs other agencies builds its own domain, it never patches the shared one.
- Configuration that depends on the deployment is read by the application (its config module, its environment) and
  passed to `createRentalDomain`, never read by the library.
