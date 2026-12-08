<script setup lang="ts">
import { instanceIdOf, playScenarios, scenarios } from "#shared/scenarios";

const { data: report } = await useAsyncData("rental-domain", async () => ({
  instance: instanceIdOf(rentalDomain),
  ...(await playScenarios(rentalDomain, scenarios)),
}));
</script>

<template>
  <main :data-rental-domain-status="report?.ok ? 'ok' : 'failed'" :data-rental-domain-instance="report?.instance">
    <h1>gestlok-rental-domain in a Nuxt 4 page</h1>
    <ul>
      <li v-for="result in report?.results ?? []" :key="result.name" :data-scenario-status="result.ok ? 'ok' : 'failed'">
        {{ result.ok ? "ok" : "FAILED" }} {{ result.name }}
      </li>
    </ul>
  </main>
</template>
