import { IsDateString, IsUUID } from 'class-validator';

export class RunSettlementDto {
  @IsUUID()
  mediaPartnerId!: string;

  @IsDateString()
  periodStart!: string;

  @IsDateString()
  periodEnd!: string;
}
