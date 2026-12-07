import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCreatedResponse,
  ApiInternalServerErrorResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { API_PREFIX } from '../../../http-app';
import { CreateTransactionUseCase } from '../../application/create-transaction/create-transaction.use-case';
import { GetTransactionUseCase } from '../../application/get-transaction/get-transaction.use-case';
import { CreateTransactionRequest } from './dto/create-transaction.request';
import { ErrorResponse } from './dto/error.response';
import { TransactionResponse } from './dto/transaction.response';
import { toTransactionResponse } from './transaction-response.mapper';

@ApiTags('transactions')
@ApiInternalServerErrorResponse({ description: 'Unexpected error.', type: ErrorResponse })
@Controller('transactions')
export class TransactionController {
  constructor(
    private readonly createTransaction: CreateTransactionUseCase,
    private readonly getTransaction: GetTransactionUseCase,
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create a transaction',
    description:
      'Stores the transaction as pending and sends it to the anti-fraud check; ' +
      'read it again with GET to see the final status.',
  })
  @ApiCreatedResponse({
    type: TransactionResponse,
    headers: {
      Location: { description: 'URL of the new transaction.', schema: { type: 'string' } },
    },
  })
  @ApiBadRequestResponse({
    description: 'Invalid body, same account on both sides, or unknown tranferTypeId.',
    type: ErrorResponse,
  })
  async create(
    @Body() body: CreateTransactionRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<TransactionResponse> {
    const result = await this.createTransaction.execute({
      accountExternalIdDebit: body.accountExternalIdDebit,
      accountExternalIdCredit: body.accountExternalIdCredit,
      transactionTypeId: body.tranferTypeId,
      value: body.value,
    });

    response.location(`/${API_PREFIX}/transactions/${result.transactionExternalId}`);
    return toTransactionResponse(result);
  }

  @Get(':transactionExternalId')
  @ApiOperation({ summary: 'Get a transaction with its current status' })
  @ApiParam({ name: 'transactionExternalId', format: 'uuid' })
  @ApiOkResponse({ type: TransactionResponse })
  @ApiBadRequestResponse({ description: 'The id is not a UUID.', type: ErrorResponse })
  @ApiNotFoundResponse({ description: 'No transaction has that id.', type: ErrorResponse })
  async findOne(
    @Param('transactionExternalId', ParseUUIDPipe) transactionExternalId: string,
  ): Promise<TransactionResponse> {
    // UUIDs are case-insensitive
    const result = await this.getTransaction.execute({
      transactionExternalId: transactionExternalId.toLowerCase(),
    });
    return toTransactionResponse(result);
  }
}
