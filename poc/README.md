# POC

End-to-end proof of `@gestionpratique/gestlok-rental-domain`, consumed the way the two applications consume it: a
Nuxt 4 application (pages and Nitro routes) and a NestJS API, plus a plain Node script. Each of them builds the domain
with `createRentalDomain({ agencies })`, plays the same scenarios against it and says, scenario by scenario, what it
expected and what it got.

```bash
./poc/run.sh
```

It exits `0` with `ALL POCS PASSED`, or `1` on the first expectation that is not met. It needs Node 24 and access to
the npm registry, and publishes nothing: each server listens on `127.0.0.1`, on a free port picked at run time.

## What each POC proves

| POC       | Wiring                                                                                                                                                                                             | What `run.sh` checks                                                                                                                                                                                                                                                                 |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `node/`   | `main.ts`, run with `tsx`, imports the built library and calls the factory                                                                                                                         | `tsc --noEmit` passes (ESM consumer, `NodeNext`), every scenario passes, and `require-check.cjs` reaches `dist/index.cjs` through the `require` condition of the exports map                                                                                                         |
| `nuxt4/`  | `shared/utils/rental-domain.ts`: `export const rentalDomain = createRentalDomain({ agencies: AGENCIES })`, `AGENCIES` in `shared/utils/agencies.ts`, both auto-imported in the app and Nitro       | `nuxt typecheck` passes (app, server and shared contexts), `nuxt build` passes, then the built server (`.output/server/index.mjs`) answers `GET /api/rental-domain` with every scenario passed, renders `GET /` with every scenario passed, and both report the same domain instance |
| `nestjs/` | `RentalDomainModule`, `@Global()`, provides `RENTAL_DOMAIN` with `useFactory: () => createRentalDomain({ agencies: AGENCIES })`; `RentalDomainPocService` injects it with `@Inject(RENTAL_DOMAIN)` | `tsc` builds it (ESM, `nodenext`, decorator metadata, the settings of the real API), then the API answers `GET /rental-domain` with every scenario passed. The POC module does not import `RentalDomainModule`: the injection only resolves because the module is global             |

The library is installed in each POC from `file:../..` with `npm install --install-links`: npm packs the library
(its `files` only, so `dist` must be there) and copies it into `node_modules`, which is what an install from the
registry gives. A symlink to the working tree would hide a missing `files` entry or a runtime dependency only present
in the library's own `node_modules`. `run.sh` removes the installed copy before each install, so the copy is always
the dist it has just built. It also refuses to install a dist that lacks one of its four files: another build of the library
empties `dist` while it runs and leaves it without declarations when it fails, and a POC installed from it would
typecheck against the JavaScript alone.

In the Nuxt build, Nitro keeps the library external and traces `dist/index.js` into
`.output/server/node_modules/@gestionpratique/gestlok-rental-domain`, as in production. The page and the Nitro route
import `rentalDomain` from one chunk, and the `same instance` check proves it at run time.

## Layout

```
poc/
  run.sh                      builds the library, then runs the three POCs, stops at the first failure
  expect.mjs                  waits for a server, checks a JSON report or a server-rendered page
  scenarios/
    index.ts                  the scenarios shared by the three POCs, and playScenarios()
    fixtures.ts               fake data: the agencies, an owner file, a specimen passport, properties, a condominium
  node/
    main.ts  agencies.ts  scenarios.ts  require-check.cjs  exports-check.ts
  nuxt4/
    nuxt.config.ts            compatibilityVersion 4, nothing about the library
    shared/utils/agencies.ts  shared/utils/rental-domain.ts  shared/scenarios.ts
    app/pages/index.vue       server/api/rental-domain.get.ts
  nestjs/
    src/rental-domain/        rental-domain.module.ts  agencies.ts
    src/rental-domain-poc/    controller, service, module
    src/scenarios.ts  src/main.ts  src/app.module.ts
```

## Scenarios

A scenario is `{ name, play(domain), expected }`. `play` calls service functions of the domain (sync or async) and
returns what they gave; `expected` is compared to it as JSON, keys sorted, because the HTTP POCs send their results as
JSON.

- `scenarios/index.ts` holds `sharedScenarios`, played by all three POCs.
- `node/scenarios.ts`, `nuxt4/shared/scenarios.ts` and `nestjs/src/scenarios.ts` build each POC's list from it, and
  are where a scenario that only makes sense in one runtime goes.
- `scenarios/fixtures.ts` holds the fake data. The agencies satisfy the library's own types
  (`Record<AgencyKey, AgencyInfo>`), so a renamed field fails the three typechecks. Fake names and addresses only,
  never data of a real person: the passport is the ICAO 9303 specimen, the communes are real because the tight market
  zone is a list of communes.

The shared scenarios, each through the factory and destructuring the service it uses:

| Scenario    | Service functions                                                                           | Expected                                                                                  |
| ----------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `ownerFile` | `computeOwnerFileCompleteness`                                                              | one landlord, nothing read: incomplete, 0 of 6 required items, the 6 keys to request      |
| `identity`  | `readMrzName`, `mrzConfirmedBirthDate`, `mrzConfirmedExpiryDate`                            | ERIKSSON, ANNA MARIA, TD3; birth date 1974-08-12 out of two candidates; expiry 2012-04-15 |
| `geo`       | `tightMarketZoneCategory`                                                                   | Lyon 1 (tight market), Arvière-en-Valromey 2 (touristic), a fake commune 0                |
| `fees`      | `feeCapZoneFromTightMarketCategory`, `feeCapZoneLabel`, `lettingFeeCapsForZone` (and `geo`) | zone `tendue`, 10.09 and 3.03 EUR per square metre on 2026-03-01                          |
| `myNotary`  | `buildCondominiumRecord`, `MYNOTARY_CONDOMINIUM_RECORD_TYPE`, `schemas.condominiumRecord`   | the record's answers, each one a question of the frozen schema                            |
| `agencies`  | `get`, `all`                                                                                | the configured fake agencies, by key and in display order                                 |

The node POC adds one scenario of its own: the factory is the only value the package exports (an ESM import), and
`require-check.cjs` checks the same through `require`. `exports-check.ts` is only typechecked: importing a domain
function from the package must not compile, because the declarations of the package export the factory and types only.

`AGENCIES` comes from `fixtures.ts` in each POC so that the three play against the same data and the expected results
hold everywhere. The wiring line itself is the one of the applications.

## Versions

| POC       | Mirrors                                                     | Versions                                              |
| --------- | ----------------------------------------------------------- | ----------------------------------------------------- |
| `nuxt4/`  | the Nuxt application, as its lockfile pins it               | `nuxt` 4.5.0, `vite` 8.1.5 (override), TypeScript 5.9 |
| `nestjs/` | the NestJS API: ESM, `nodenext`, `isolatedModules`, Nest 12 | `@nestjs/*` 12, TypeScript 6                          |
| `node/`   | the library's own toolchain                                 | `tsx` 4, TypeScript 5.9                               |

`vite` is pinned because Vite 8.4 fails the Nuxt 4.5 server build (`EXTERNAL_MODULES_CANNOT_BE_TRANSFORMED_TO_MODULES`
on `unctx`), with or without this library. The NestJS POC compiles with `tsc` instead of `nest build`: the Nest CLI
runs the same compiler, and a POC has no assets to copy.

## Limits

- The page is checked as the server renders it: no browser runs the client bundle.
- `require-check.cjs` proves the CommonJS entry at run time, not the types a CommonJS consumer would see.
