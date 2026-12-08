import { Controller, Get } from "@nestjs/common";
import { RentalDomainPocService } from "./rental-domain-poc.service.js";

@Controller("rental-domain")
export class RentalDomainPocController {
  constructor(private readonly rentalDomainPoc: RentalDomainPocService) {}

  @Get()
  async play() {
    return { runtime: "nestjs controller", ...(await this.rentalDomainPoc.play()) };
  }
}
