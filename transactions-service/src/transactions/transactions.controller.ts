import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CreateTransactionDto } from './create-transaction.dto';
import { CreateTransactionUseCase } from '../application/use-cases/create-transaction.use-case';
import { GetTransactionUseCase } from '../application/use-cases/get-transaction.use-case';
import type { Transaction } from '../domain/transaction';

@ApiTags('transactions')
@Controller('transactions')
export class TransactionsController {
  constructor(
    private readonly createTransaction: CreateTransactionUseCase,
    private readonly getTransaction: GetTransactionUseCase,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Create a transaction and start antifraud validation' })
  @ApiCreatedResponse({ description: 'Transaction created with pending status' })
  async create(@Body() dto: CreateTransactionDto) {
    return this.toResponse(await this.createTransaction.execute(dto));
  }

  @Get(':transactionExternalId')
  @ApiOperation({ summary: 'Get a transaction by its external id' })
  @ApiOkResponse({ description: 'Transaction details' })
  async findOne(@Param('transactionExternalId', new ParseUUIDPipe()) id: string) {
    return this.toResponse(await this.getTransaction.execute(id));
  }

  private toResponse(transaction: Transaction) {
    return {
      transactionExternalId: transaction.transactionExternalId,
      transactionType: { name: transaction.transactionTypeName },
      transactionStatus: { name: transaction.status },
      value: transaction.value,
      createdAt: transaction.createdAt,
    };
  }
}
