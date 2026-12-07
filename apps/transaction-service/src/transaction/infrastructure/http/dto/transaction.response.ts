import { ApiProperty } from '@nestjs/swagger';
import { TransactionStatus } from '../../../domain/transaction-status';

export class TransactionTypeView {
  @ApiProperty({ example: 'IMMEDIATE' })
  name: string;
}

export class TransactionStatusView {
  @ApiProperty({ enum: TransactionStatus, example: TransactionStatus.PENDING })
  name: TransactionStatus;
}

export class TransactionResponse {
  @ApiProperty({ format: 'uuid', example: '01a2494a-93e9-7837-a0be-977f7a750646' })
  transactionExternalId: string;

  @ApiProperty({ type: TransactionTypeView })
  transactionType: TransactionTypeView;

  @ApiProperty({ type: TransactionStatusView })
  transactionStatus: TransactionStatusView;

  @ApiProperty({ example: 120 })
  value: number;

  @ApiProperty({ format: 'date-time', example: '2026-12-05T15:04:05.123Z' })
  createdAt: string;
}
