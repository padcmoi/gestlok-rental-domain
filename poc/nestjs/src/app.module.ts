import { Module } from "@nestjs/common";
import { RentalDomainPocModule } from "./rental-domain-poc/rental-domain-poc.module.js";
import { RentalDomainModule } from "./rental-domain/rental-domain.module.js";

@Module({
  imports: [RentalDomainModule, RentalDomainPocModule],
})
export class AppModule {}
