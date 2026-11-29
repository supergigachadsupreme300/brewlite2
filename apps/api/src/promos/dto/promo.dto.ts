import { IsEnum, IsNumber, IsOptional, IsString, Min } from 'class-validator';

export class CreatePromoDto {
  @IsString()
  code!: string;

  @IsEnum(['fixed', 'percent'])
  type!: 'fixed' | 'percent';

  @IsNumber()
  @Min(0)
  value!: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  maxDiscount?: number;

  @IsOptional()
  @IsString()
  expiresAt?: string; // ISO date string
}

export class UpdatePromoDto {
  @IsOptional()
  @IsEnum(['fixed', 'percent'])
  type?: 'fixed' | 'percent';

  @IsOptional()
  @IsNumber()
  @Min(0)
  value?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  maxDiscount?: number;

  @IsOptional()
  @IsString()
  expiresAt?: string;
}