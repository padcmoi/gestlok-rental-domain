import { createRentalDomain } from "@gestionpratique/gestlok-rental-domain";
import { Global, Module } from "@nestjs/common";
import { AGENCIES } from "./agencies.js";

export const RENTAL_DOMAIN = Symbol("RENTAL_DOMAIN");

export type RentalDomain = ReturnType<typeof createRentalDomain>;

@Global()
@Module({
  providers: [{ provide: RENTAL_DOMAIN, useFactory: () => createRentalDomain({ agencies: AGENCIES }) }],
  exports: [RENTAL_DOMAIN],
})
export class RentalDomainModule {}
