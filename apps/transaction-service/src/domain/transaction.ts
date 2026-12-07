import type { TransactionCreatedEvent } from '@yape-transactions/event-contracts';
import { Decimal } from 'decimal.js';
import { v7 as uuidv7 } from 'uuid';
import { InvalidTransactionValueError } from './transaction.errors.js';
import { TRANSACTION_STATUS_ID, type TransactionStatusId } from './transaction-status.js';

/**
 * Money is stored as NUMERIC(14,2): up to 12 integer digits and 2 decimals. Business rules on
 * the input (e.g. a positive value, different accounts) are the originating system's job; the
 * transaction only checks that the value fits its storage.
 */
export const TRANSACTION_VALUE_DECIMALS = 2;
export const MAX_TRANSACTION_VALUE = new Decimal('999999999999.99');

export interface NewTransaction {
  accountExternalIdDebit: string;
  accountExternalIdCredit: string;
  transactionTypeId: number;
  value: Decimal;
}

interface TransactionProps extends NewTransaction {
  transactionExternalId: string;
  transactionStatusId: TransactionStatusId;
  createdAt: Date;
}

export class Transaction {
  readonly transactionExternalId: string;
  readonly accountExternalIdDebit: string;
  readonly accountExternalIdCredit: string;
  readonly transactionTypeId: number;
  readonly transactionStatusId: TransactionStatusId;
  readonly value: Decimal;
  readonly createdAt: Date;

  private constructor(props: TransactionProps) {
    this.transactionExternalId = props.transactionExternalId;
    this.accountExternalIdDebit = props.accountExternalIdDebit;
    this.accountExternalIdCredit = props.accountExternalIdCredit;
    this.transactionTypeId = props.transactionTypeId;
    this.transactionStatusId = props.transactionStatusId;
    this.value = props.value;
    this.createdAt = props.createdAt;
  }

  /**
   * A new transaction is born `pending`, waiting for the anti-fraud decision.
   * Its id is a UUIDv7 generated here: time-ordered, so inserts append to the index,
   * and known before persisting (the outbox event and the logs use it).
   */
  static create(data: NewTransaction): Transaction {
    assertValueFitsStorage(data.value);

    return new Transaction({
      ...data,
      transactionExternalId: uuidv7(),
      transactionStatusId: TRANSACTION_STATUS_ID.PENDING,
      createdAt: new Date(),
    });
  }

  toCreatedEvent(): TransactionCreatedEvent {
    return {
      transactionExternalId: this.transactionExternalId,
      accountExternalIdDebit: this.accountExternalIdDebit,
      accountExternalIdCredit: this.accountExternalIdCredit,
      transactionTypeId: this.transactionTypeId,
      value: this.value.toFixed(TRANSACTION_VALUE_DECIMALS),
      createdAt: this.createdAt.toISOString(),
    };
  }
}

function assertValueFitsStorage(value: Decimal): void {
  if (!value.isFinite()) {
    throw new InvalidTransactionValueError('Transaction value must be a finite number');
  }
  if (value.decimalPlaces() > TRANSACTION_VALUE_DECIMALS) {
    throw new InvalidTransactionValueError(
      `Transaction value must have at most ${TRANSACTION_VALUE_DECIMALS} decimals`,
    );
  }
  if (value.abs().gt(MAX_TRANSACTION_VALUE)) {
    throw new InvalidTransactionValueError(
      `Transaction value must be within ±${MAX_TRANSACTION_VALUE.toFixed(TRANSACTION_VALUE_DECIMALS)}`,
    );
  }
}
