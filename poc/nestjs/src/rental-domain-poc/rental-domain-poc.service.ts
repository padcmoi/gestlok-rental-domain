import { Inject, Injectable } from "@nestjs/common";
import type { RentalDomain } from "../rental-domain/rental-domain.module.js";
import { RENTAL_DOMAIN } from "../rental-domain/rental-domain.module.js";
import { playScenarios, scenarios } from "../scenarios.js";

@Injectable()
export class RentalDomainPocService {
  constructor(@Inject(RENTAL_DOMAIN) private readonly rentalDomain: RentalDomain) {}

  play() {
    return playScenarios(this.rentalDomain, scenarios);
  }
}
