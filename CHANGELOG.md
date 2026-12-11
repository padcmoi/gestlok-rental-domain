# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/).

## [1.0.4] - 2026-12-11

A mandate no longer leaves with the marital status of a principal unanswered.

### Fixed

- The « Situation maritale » question of a principal the deed says nothing about is blocking: left « À confirmer », the send stays locked, where the mandate used to leave with the field empty at MyNotary and stop at 99 % (file 4121) _(mandate)_ (11-12-2026)

### Changed

- Built with tsup 9.0.0 and tested with vitest 5.1.2: `npm audit` at zero vulnerabilities; the JavaScript is byte for byte the same, the type declarations name their type exports in `export type { … }` _(build)_ (11-12-2026)

## [1.0.3] - 2026-12-10

The marital status the deed states in its appearance clause reaches the record.

### Added

- `maritalStatusInDeedQuote(citation, holder)`: the status the deed's appearance clause (`citationAcquereur`) states for a holder, as a screen label, the holder's own names taken out first (« Marie », a first name, is not « mariée ») _(mynotary)_ (10-12-2026)

### Fixed

- A holder whose status field the reading left empty takes the status the appearance clause states for them (« Célibataire. » on its own line): the record and the single link no longer go out without a marital status the deed gives _(mynotary)_ (10-12-2026)

## [1.0.2] - 2026-12-10

The PNO goes out « oui » on every mandate.

### Changed

- « Proposition de souscrire une assurance Propriétaire Non Occupant » and « Acceptation par le Mandant de la PNO » always go out « oui », whatever the file holds (Pascal, 10-12-2026) _(mynotary)_ (10-12-2026)

### Removed

- The « PNO » line of the GP screen (`pnoAuDossier`, `PNO_TO_ASK`, `decisions.pnoGestlokAdhesion`): its answer no longer changes what goes out _(mandate)_ (10-12-2026)

## [1.0.1] - 2026-12-09

The answers MyNotary left empty on a sent mandate, read against the description MyNotary publishes today.

### Added

- A « Situation maritale » line on the GP screen for each natural person the deed says nothing about, outside a couple, and the confirmed status carried to the record and to the single link (`situationConfirmee`, `liens.situationMaritale`) while GP1 alone still sends nothing _(mandate, mynotary)_ (09-12-2026)
- A « PNO » line on the GP screen when the file holds no PNO certificate of the landlord, its answer sent as « Acceptation par le Mandant de la PNO » (`decisions.pnoGestlokAdhesion`) _(mandate)_ (09-12-2026)

### Changed

- The 8 MyNotary form schemas refreshed from `GET /records/description` and `GET /operations/description` of 09-12-2026 _(mynotary)_ (09-12-2026)

### Fixed

- « Le Mandat de gestion porte sur » goes out as the list MyNotary now expects (`["habitation"]`), instead of a value it dropped _(mynotary)_ (09-12-2026)
- « Loyer payable mensuellement » (`loyer_paiement_mensuel`) goes out with the monthly rent _(mynotary)_ (09-12-2026)
- `dpe_mandat_mls`, removed from the property record by MyNotary, is no longer sent: the mandate states the DPE through `dpe_statut` _(mynotary)_ (09-12-2026)
- « non », « aucune », « néant » in GP1's outbuildings read as no outbuilding, so « aucun lot annexe » is declared for a one-lot deed _(gp1)_ (09-12-2026)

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

[1.0.3]: https://github.com/padcmoi/gestlok-rental-domain/compare/1.0.2...1.0.3
[1.0.2]: https://github.com/padcmoi/gestlok-rental-domain/compare/1.0.1...1.0.2
[1.0.1]: https://github.com/padcmoi/gestlok-rental-domain/compare/1.0.0...1.0.1
[1.0.0]: https://github.com/padcmoi/gestlok-rental-domain/compare/ff30437...1.0.0
[0.1.0]: https://github.com/padcmoi/gestlok-rental-domain/commit/ff304373fefb38e10a5b270f2b1f2f90694b671e
