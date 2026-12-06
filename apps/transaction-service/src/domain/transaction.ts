import type { TransactionCreatedEvent } from '@yape-transactions/event-contracts';
import { Decimal } from 'decimal.js';
import { v7 as uuidv7 } from 'uuid';
import { InvalidTransactionValueError } from './transaction.errors.js';
import { TRANSACTION_STATUS_ID, type TransactionStatusId } from './transaction-status.js';

/** Money is stored as NUMERIC(14,2): up to 12 integer digits and 2 decimals. */
export const TRANSACTION_VALUE_DECIMALS = 2;
export const MAX_TRANSACTION_VALUE = new Decimal('999999999999.99');

export interface NewTransaction {
  account_external_id_debit: string;
  account_external_id_credit: string;
  transaction_type_id: number;
  value: Decimal;
}

interface TransactionProps extends NewTransaction {
  transaction_external_id: string;
  transaction_status_id: TransactionStatusId;
  created_at: Date;
}

export class Transaction {
  readonly transaction_external_id: string;
  readonly account_external_id_debit: string;
  readonly account_external_id_credit: string;
  readonly transaction_type_id: number;
  readonly transaction_status_id: TransactionStatusId;
  readonly value: Decimal;
  readonly created_at: Date;

  private constructor(props: TransactionProps) {
    this.transaction_external_id = props.transaction_external_id;
    this.account_external_id_debit = props.account_external_id_debit;
    this.account_external_id_credit = props.account_external_id_credit;
    this.transaction_type_id = props.transaction_type_id;
    this.transaction_status_id = props.transaction_status_id;
    this.value = props.value;
    this.created_at = props.created_at;
  }

  /**
   * A new transaction is born `pending`, waiting for the anti-fraud decision.
   * Its id is a UUIDv7 generated here: time-ordered, so inserts append to the index,
   * and known before persisting (the outbox event and the logs use it).
   */
  static create(data: NewTransaction): Transaction {
    assertValidValue(data.value);

    return new Transaction({
      ...data,
      transaction_external_id: uuidv7(),
      transaction_status_id: TRANSACTION_STATUS_ID.PENDING,
      created_at: new Date(),
    });
  }

  toCreatedEvent(): TransactionCreatedEvent {
    return {
      transaction_external_id: this.transaction_external_id,
      account_external_id_debit: this.account_external_id_debit,
      account_external_id_credit: this.account_external_id_credit,
      transaction_type_id: this.transaction_type_id,
      value: this.value.toFixed(TRANSACTION_VALUE_DECIMALS),
      created_at: this.created_at.toISOString(),
    };
  }
}

function assertValidValue(value: Decimal): void {
  if (!value.isFinite() || value.lte(0)) {
    throw new InvalidTransactionValueError('Transaction value must be greater than 0');
  }
  if (value.decimalPlaces() > TRANSACTION_VALUE_DECIMALS) {
    throw new InvalidTransactionValueError(
      `Transaction value must have at most ${TRANSACTION_VALUE_DECIMALS} decimals`,
    );
  }
  if (value.gt(MAX_TRANSACTION_VALUE)) {
    throw new InvalidTransactionValueError(
      `Transaction value must not exceed ${MAX_TRANSACTION_VALUE.toFixed(TRANSACTION_VALUE_DECIMALS)}`,
    );
  }
}
