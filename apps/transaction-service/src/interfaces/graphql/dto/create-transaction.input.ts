import { Field, Float, ID, InputType, Int } from '@nestjs/graphql';
import { IsInt, IsNumber, IsPositive, IsUUID, Max } from 'class-validator';
import { MAX_TRANSACTION_VALUE, TRANSACTION_VALUE_DECIMALS } from '../../../domain/transaction.js';

/** Field names follow the challenge contract exactly. */
@InputType()
export class CreateTransactionInput {
  @Field(() => ID)
  @IsUUID('all')
  accountExternalIdDebit!: string;

  @Field(() => ID)
  @IsUUID('all')
  accountExternalIdCredit!: string;

  /** The typo ("tranfer") is part of the contract and is kept on purpose. */
  @Field(() => Int, { description: 'Transaction type id' })
  @IsInt()
  @IsPositive()
  tranferTypeId!: number;

  /**
   * Float because the contract defines it as a number. It is converted to an exact decimal
   * right after validation; the decimal places are checked on its text form, not with
   * floating-point arithmetic.
   */
  @Field(() => Float)
  @IsNumber({ maxDecimalPlaces: TRANSACTION_VALUE_DECIMALS })
  @IsPositive()
  @Max(MAX_TRANSACTION_VALUE.toNumber())
  value!: number;
}
