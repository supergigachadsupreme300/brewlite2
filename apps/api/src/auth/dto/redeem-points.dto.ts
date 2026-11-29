import { IsInt, IsNumber, Min } from 'class-validator';

export class RedeemPointsDto {
  @IsNumber()
  @IsInt()
  @Min(1)
  points!: number;
}