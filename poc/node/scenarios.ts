import { sharedScenarios } from "../scenarios/index.js";
import type { Scenario } from "../scenarios/index.js";

export { FAKE_AGENCIES, playScenarios } from "../scenarios/index.js";

export const scenarios = [
  ...sharedScenarios,
  {
    name: "package: the factory is the only value the package exports",
    play: async () => Object.keys(await import("@gestionpratique/gestlok-rental-domain")),
    expected: ["createRentalDomain"],
  },
] satisfies Scenario[];
