import { createRentalDomain } from "@gestionpratique/gestlok-rental-domain";
import { AGENCIES } from "./agencies.js";
import { playScenarios, scenarios } from "./scenarios.js";

const rentalDomain = createRentalDomain({ agencies: AGENCIES });
const report = await playScenarios(rentalDomain, scenarios);

for (const result of report.results) {
  console.log(`[node] ${result.ok ? "ok    " : "FAILED"} ${result.name}`);
  if (!result.ok) {
    console.log(`         expected ${JSON.stringify(result.expected)}`);
    console.log(`         actual   ${JSON.stringify(result.actual)}`);
    if (result.error) {
      console.log(`         error    ${result.error}`);
    }
  }
}

console.log(`[node] ${report.ok ? "PASSED" : "FAILED"}, ${report.results.length} scenario(s)`);
if (!report.ok) {
  process.exitCode = 1;
}
