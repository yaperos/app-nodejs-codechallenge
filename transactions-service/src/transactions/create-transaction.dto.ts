import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNumber, IsUUID, Min } from 'class-validator';

export class CreateTransactionDto {
  @IsUUID()
  accountExternalIdDebit: string;

  @IsUUID()
  accountExternalIdCredit: string;

  // The challenge uses the misspelling "tranferTypeId" in its request example.
  @Type(() => Number)
  @IsInt()
  @IsIn([1, 2, 3, 4])
  tranferTypeId: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  value: number;
}
