// The "require" condition of the exports map: a CommonJS consumer reaches dist/index.cjs, not the ESM build, and
// finds the factory as the only value of the package.
const library = require("@gestionpratique/gestlok-rental-domain");

const entry = require.resolve("@gestionpratique/gestlok-rental-domain");
const values = Object.keys(library);
if (typeof library.createRentalDomain !== "function" || !entry.endsWith(".cjs") || values.join() !== "createRentalDomain") {
  console.log(
    `[node require] FAILED exports [${values.join(", ")}], createRentalDomain is ${typeof library.createRentalDomain}, resolved to ${entry}`
  );
  process.exit(1);
}
console.log(
  `[node require] PASSED createRentalDomain is the only value, resolved to ${entry.slice(entry.indexOf("node_modules"))}`
);
