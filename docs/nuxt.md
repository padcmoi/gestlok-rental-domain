# Nuxt 4 Integration

One instance of the domain for the whole application, built in `shared/utils`, so that Nuxt auto-imports it in the
app (pages, components, composables) and in Nitro (server routes) alike. This is the wiring of
[`poc/nuxt4`](../poc/nuxt4), the one the application uses.

> Rule: the library never reads `process.env`. The agency data are the application's: they live in
> `shared/utils/agencies.ts` and are handed to the factory.

## 1) Install

```bash
npm i @gestionpratique/gestlok-rental-domain
```

Before the package is on the registry, install it from a local checkout of the library, once its `dist` is built:

```bash
npm install --install-links /path/to/gestlok-rental-domain
```

`--install-links` copies the packed library (its `files` only) into `node_modules`, as an install from the registry
does, instead of a symlink to the working tree. Once the version is published, the dependency line becomes
`"@gestionpratique/gestlok-rental-domain": "^1.0.0"`, a range: an install takes the newest published version.

Nothing goes in `nuxt.config.ts`: the library is a plain ESM package with its own types.

## 2) The agencies

`shared/utils/agencies.ts`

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

`shared/utils/agency-terms.ts` holds the agency's terms (its group insurance contracts, fees, mandate defaults and
texts), typed `AgencyTerms`:

```ts
import type { AgencyTerms } from "@gestionpratique/gestlok-rental-domain";

export const AGENCY_TERMS = {
  rentGuaranteeInsurer: "Example Insurer",
  // ... every field of AgencyTerms
} satisfies AgencyTerms;
```

## 3) The single instance

`shared/utils/rental-domain.ts`

```ts
import { createRentalDomain } from "@gestionpratique/gestlok-rental-domain";
import { AGENCIES } from "./agencies";
import { AGENCY_TERMS } from "./agency-terms";

export const rentalDomain = createRentalDomain({ agencies: AGENCIES, agencyTerms: AGENCY_TERMS });
```

Every file of `shared/utils` is auto-imported in the app and in the server: `rentalDomain` and `AGENCIES` are used
without an import line. The module is evaluated once per runtime, so the page and the Nitro route of one server hold
the same object (the POC checks it at run time).

## 4) In a page or a component

`app/components/AgencyFooter.vue`

```vue
<script setup lang="ts">
import type { AgencyInfo } from "@gestionpratique/gestlok-rental-domain";

defineProps<{ agency: AgencyInfo }>();
</script>
```

`app/components/FileSummary.vue`

```vue
<script setup lang="ts">
import type { AgencyKey } from "@gestionpratique/gestlok-rental-domain";

const props = defineProps<{ agencyKey: AgencyKey }>();

const agency = computed(() => rentalDomain.agencies.get(props.agencyKey));
const feeCaps = computed(() => rentalDomain.fees.lettingFeeCapsForZone("tendue"));
</script>
```

Types come from the package root with `import type`; the values come from `rentalDomain`. `get(key)` replaces the
`AGENCIES[key]` lookup of the old package: it answers the `Agency` (its `AgencyInfo` and its `key`), or `null` for an
agency `shared/utils/agencies.ts` does not configure.

## 5) In a Nitro route

`server/api/fee-caps.get.ts`

```ts
export default defineEventHandler((event) => {
  const { city, postalCode } = getQuery(event);
  const category = rentalDomain.geo.tightMarketZoneCategory(String(city ?? ""), String(postalCode ?? ""));
  const { zone } = rentalDomain.fees.feeCapZoneFromTightMarketCategory(category);
  return { zone, caps: rentalDomain.fees.lettingFeeCapsForZone(zone) };
});
```

## 6) Production notes

- Build the domain in `shared/utils/rental-domain.ts` only. A second `createRentalDomain` call in a component or a
  route gives a second instance and a second place where the agencies are passed.
- In the server build, Nitro keeps the library external and traces `dist/index.js` into
  `.output/server/node_modules/@gestionpratique/gestlok-rental-domain`, as for any dependency.
- The agency data and terms ship in the client bundle with `shared/utils/agencies.ts` and
  `shared/utils/agency-terms.ts`. Never put anything private in them.
- The POC mirrors the application's versions: `nuxt` 4.5.0 with `vite` 8.1.5 pinned by an override. Vite 8.4 fails the
  Nuxt 4.5 server build with or without this library.
