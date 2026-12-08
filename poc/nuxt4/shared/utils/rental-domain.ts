import { createRentalDomain } from "@gestionpratique/gestlok-rental-domain";
import { AGENCIES } from "./agencies";

export const rentalDomain = createRentalDomain({ agencies: AGENCIES });
