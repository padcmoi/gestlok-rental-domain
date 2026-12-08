import type { AgencyInfo, AgencyKey } from "@gestionpratique/gestlok-rental-domain";

// Fake data only: no name, address or document of a real person. The communes are real because the tight market
// zone is a list of real communes; the street, the people and the companies are invented.

export const FAKE_AGENCIES = {
  agencyOne: {
    name: "Fake Lettings One",
    professionalCard: "CPI 0000 0000 000 000 001",
    financialGuarantor: "Fake Guarantee Fund",
    financialGuaranteeAmount: "100 000 EUR",
    liabilityInsurer: "Fake Insurer",
    address: "1 rue de l'Exemple",
    postalCode: "00001",
    city: "Exampleville",
    phone: "00 00 00 00 01",
    website: null,
  },
  bee: {
    name: "Fake Lettings Two",
    professionalCard: null,
    financialGuarantor: null,
    financialGuaranteeAmount: null,
    liabilityInsurer: "Fake Insurer",
    address: "2 rue de l'Exemple",
    postalCode: "00002",
    city: "Exampleville",
    phone: null,
    website: null,
  },
} satisfies Record<AgencyKey, AgencyInfo>;

/** An owner file of one landlord, before any document was read. */
export const FAKE_OWNER_FILE = {
  principals: ["Jeanne Exemple"],
  readings: {},
};

/** The ICAO 9303 specimen passport (TD3): a fictional holder of the fictional state of Utopia. */
export const SPECIMEN_PASSPORT_MRZ = [
  "P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<",
  "L898902C36UTO7408122F1204159ZE184226B<<<<<10",
].join("\n");

/** The let property: a fake street in real communes. */
export const FAKE_PROPERTIES = {
  tightMarket: { postalCode: "69003", city: "Lyon" },
  touristic: { postalCode: "01260", city: "Arvière-en-Valromey" },
  elsewhere: { postalCode: "00001", city: "Exampleville" },
};

/** What a charge statement says about the condominium and its managing agent. */
export const FAKE_CONDOMINIUM = {
  nom: "RESIDENCE DES EXEMPLES",
  immatriculation: "AA0000000",
  adresse: { numero: "1", rue: "rue de l'Exemple", codePostal: "00001", ville: "Exampleville" },
  syndic: { nom: "Fake Property Managers", telephone: "00 00 00 00 01" },
};
