import { IsDateString, IsOptional, IsString, MaxLength } from 'class-validator';

export class GenerateReleaseOrderDto {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  specialInstructions?: string;
}

export class AcceptReleaseOrderDto {
  @IsString()
  @MaxLength(100)
  confirmationNumber!: string;

  @IsDateString()
  scheduledDate!: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  pageNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  conditions?: string;
}
