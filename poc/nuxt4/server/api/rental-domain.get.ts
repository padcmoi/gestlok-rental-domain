import { instanceIdOf, playScenarios, scenarios } from "#shared/scenarios";

export default defineEventHandler(async () => ({
  runtime: "nuxt4 nitro route",
  instance: instanceIdOf(rentalDomain),
  ...(await playScenarios(rentalDomain, scenarios)),
}));
