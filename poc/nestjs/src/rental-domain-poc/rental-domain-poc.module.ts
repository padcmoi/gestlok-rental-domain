import { Module } from "@nestjs/common";
import { RentalDomainPocController } from "./rental-domain-poc.controller.js";
import { RentalDomainPocService } from "./rental-domain-poc.service.js";

@Module({
  controllers: [RentalDomainPocController],
  providers: [RentalDomainPocService],
})
export class RentalDomainPocModule {}
