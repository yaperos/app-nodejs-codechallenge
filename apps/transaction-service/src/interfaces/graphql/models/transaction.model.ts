import { Field, Float, GraphQLISODateTime, ID, ObjectType } from '@nestjs/graphql';

@ObjectType('TransactionType')
export class TransactionTypeModel {
  @Field(() => String)
  name!: string;
}

@ObjectType('TransactionStatus')
export class TransactionStatusModel {
  @Field(() => String)
  name!: string;
}

@ObjectType('Transaction')
export class TransactionModel {
  @Field(() => ID)
  transactionExternalId!: string;

  @Field(() => TransactionTypeModel)
  transactionType!: TransactionTypeModel;

  @Field(() => TransactionStatusModel)
  transactionStatus!: TransactionStatusModel;

  @Field(() => Float)
  value!: number;

  @Field(() => GraphQLISODateTime)
  createdAt!: Date;
}
