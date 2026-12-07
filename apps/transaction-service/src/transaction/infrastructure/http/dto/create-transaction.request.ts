import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsNumber, IsPositive, IsUUID, Max } from 'class-validator';
import { MAX_TRANSACTION_VALUE } from '../../../domain/transaction';

// Same rules as the domain, so the client gets all the errors at once.
export class CreateTransactionRequest {
  @ApiProperty({ format: 'uuid', example: '3f2b8c1a-6d4e-4f7a-9b0c-1d2e3f4a5b6c' })
  @IsUUID('all')
  accountExternalIdDebit: string;

  @ApiProperty({ format: 'uuid', example: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d' })
  @IsUUID('all')
  accountExternalIdCredit: string;

  // name kept as in the original contract
  @ApiProperty({
    description: 'Transfer type: 1 = IMMEDIATE, 2 = DEFERRED.',
    minimum: 1,
    example: 1,
  })
  @IsInt()
  @IsPositive()
  tranferTypeId: number;

  @ApiProperty({
    description: 'Amount, greater than 0 and with at most 2 decimal places.',
    exclusiveMinimum: true,
    minimum: 0,
    maximum: MAX_TRANSACTION_VALUE,
    example: 120,
  })
  @IsNumber(
    { maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false },
    { message: 'value must be a number with at most 2 decimal places' },
  )
  @IsPositive()
  @Max(MAX_TRANSACTION_VALUE)
  value: number;
}
