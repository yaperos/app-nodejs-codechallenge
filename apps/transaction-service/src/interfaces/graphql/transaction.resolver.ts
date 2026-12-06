import { ParseUUIDPipe, UseFilters, UsePipes, ValidationPipe } from '@nestjs/common';
import { Args, Context, ID, Mutation, Query, Resolver } from '@nestjs/graphql';
import { CreateTransactionUseCase } from '../../application/create-transaction.use-case.js';
import { GetTransactionUseCase } from '../../application/get-transaction.use-case.js';
import { CreateTransactionInput } from './dto/create-transaction.input.js';
import { GraphqlExceptionFilter } from './graphql-exception.filter.js';
import { readIdempotencyKey, type RequestWithHeaders } from './idempotency-key.js';
import { TransactionModel } from './models/transaction.model.js';
import { toCreateTransactionCommand, toTransactionModel } from './transaction.mapper.js';

@Resolver(() => TransactionModel)
@UsePipes(new ValidationPipe({ transform: true }))
@UseFilters(GraphqlExceptionFilter)
export class TransactionResolver {
  constructor(
    private readonly createTransactionUseCase: CreateTransactionUseCase,
    private readonly getTransactionUseCase: GetTransactionUseCase,
  ) {}

  /**
   * Responds with the transaction in `pending`; the anti-fraud decision arrives later.
   * Clients can send an optional `Idempotency-Key` header to retry safely.
   */
  @Mutation(() => TransactionModel)
  async createTransaction(
    @Args('input', { type: () => CreateTransactionInput }) input: CreateTransactionInput,
    @Context('req') request: RequestWithHeaders,
  ): Promise<TransactionModel> {
    const view = await this.createTransactionUseCase.execute(
      toCreateTransactionCommand(input),
      readIdempotencyKey(request),
    );
    return toTransactionModel(view);
  }

  /** Returns null when the transaction does not exist (GraphQL convention). */
  @Query(() => TransactionModel, { nullable: true })
  async transaction(
    @Args('transactionExternalId', { type: () => ID }, new ParseUUIDPipe({ version: 'all' }))
    transactionExternalId: string,
  ): Promise<TransactionModel | null> {
    const view = await this.getTransactionUseCase.execute(transactionExternalId);
    return view ? toTransactionModel(view) : null;
  }
}
