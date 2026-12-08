# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/).

## [1.0.0] - 2026-12-09

First release: the domain rules of French residential lettings that Parcours PPT kept in its own `@gestlok/metier`
package, ported to English names and served by a factory.

### Added

- `createRentalDomain(config?)`: a frozen object with one service per business area, and the types at the package root _(core)_ (08-12-2026)
- 15 services: `diagnostics`, `documents`, `equipment`, `fees`, `geo`, `gp1`, `identity`, `lease`, `mandate`, `myNotary`, `ownerFile`, `property`, `rent`, `shared` and `titleDeed`, each holding every exported value of its folder _(core)_ (08-12-2026)
- `rentalDomain.agencies` (`get`, `all`), built from `config.agencies` in their order, `AgencyKey` being a plain `string`: the agency data stay in the applications _(agencies)_ (08-12-2026)
- The agency's own terms (group insurance contracts, letting and drafting fees, works cap, mandate parameters and default conditions, mandate holders, info texts) injected through `createRentalDomain({ agencyTerms })`, the rules that need them bound to the injected terms: the package holds no agency or client data _(core, mandate, fees, mynotary)_ (08-12-2026)
- The 9 MyNotary form schemas, read-only, under `rentalDomain.myNotary.schemas` _(mynotary)_ (08-12-2026)
- The specs of the ported rules, one folder per service, on fictitious data only _(test)_ (08-12-2026)
- End-to-end proof of the factory in a Node script, a built Nuxt 4 server and a NestJS API _(poc)_ (08-12-2026)
- Integration guides for Nuxt 4, NestJS and Express, and an architecture reference generated from the source _(docs)_ (08-12-2026)

### Changed

- ESM and CommonJS builds, each with its own declarations in the `exports` map, and `pdf-lib` as the only runtime dependency _(package)_ (08-12-2026)

## [0.1.0] - 2026-12-08

Template bootstrap.

### Added

- The npm identity of the package, published as 0.1.0, and a publish workflow that takes a prerelease tag [ff30437](https://github.com/padcmoi/gestlok-rental-domain/commit/ff304373fefb38e10a5b270f2b1f2f90694b671e) (08-12-2026)
- Initial commit, from the library template [b9ceee3](https://github.com/padcmoi/gestlok-rental-domain/commit/b9ceee3d94519c69486ff132da14f9a90050906b) (08-12-2026)

## [0.0.0] - 2026-04-23

- First commit

[1.0.0]: https://github.com/padcmoi/gestlok-rental-domain/compare/ff30437...1.0.0
[0.1.0]: https://github.com/padcmoi/gestlok-rental-domain/commit/ff304373fefb38e10a5b270f2b1f2f90694b671e
