import { randomUUIDv7 } from 'node:crypto';
import { InvalidStatusTransitionError } from './errors/invalid-status-transition.error';
import { InvalidTransactionError } from './errors/invalid-transaction.error';
import { TransactionStatus, ValidatedTransactionStatus } from './transaction-status';

export interface CreateTransactionProps {
  accountExternalIdDebit: string;
  accountExternalIdCredit: string;
  transactionTypeId: number;
  value: number;
}

export interface TransactionProps extends CreateTransactionProps {
  transactionExternalId: string;
  // only loaded when reading
  transactionTypeName?: string;
  status: TransactionStatus;
  createdAt: Date;
  updatedAt: Date;
}

// max value of numeric(14,2)
export const MAX_TRANSACTION_VALUE = 999_999_999_999.99;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Checked on the string because value * 100 fails with numbers like 1.1
const AT_MOST_TWO_DECIMALS = /^\d+(\.\d{1,2})?$/;

// Starts as pending and changes only once, to approved or rejected.
export class Transaction {
  private constructor(private props: TransactionProps) {}

  // UUID v7 because it is ordered by time, which is better for the index.
  static create(input: CreateTransactionProps): Transaction {
    Transaction.assertValid(input);
    const now = new Date();

    return new Transaction({
      // lowercase, same as Postgres returns it
      accountExternalIdDebit: input.accountExternalIdDebit.toLowerCase(),
      accountExternalIdCredit: input.accountExternalIdCredit.toLowerCase(),
      transactionTypeId: input.transactionTypeId,
      value: input.value,
      transactionExternalId: randomUUIDv7(),
      status: TransactionStatus.PENDING,
      createdAt: now,
      updatedAt: now,
    });
  }

  // For data loaded from the database, no validation.
  static restore(props: TransactionProps): Transaction {
    return new Transaction({ ...props });
  }

  get transactionExternalId(): string {
    return this.props.transactionExternalId;
  }

  get accountExternalIdDebit(): string {
    return this.props.accountExternalIdDebit;
  }

  get accountExternalIdCredit(): string {
    return this.props.accountExternalIdCredit;
  }

  get transactionTypeId(): number {
    return this.props.transactionTypeId;
  }

  get transactionTypeName(): string | undefined {
    return this.props.transactionTypeName;
  }

  get value(): number {
    return this.props.value;
  }

  get status(): TransactionStatus {
    return this.props.status;
  }

  get createdAt(): Date {
    return this.props.createdAt;
  }

  get updatedAt(): Date {
    return this.props.updatedAt;
  }

  approve(): void {
    this.transitionTo(TransactionStatus.APPROVED);
  }

  reject(): void {
    this.transitionTo(TransactionStatus.REJECTED);
  }

  isFinal(): boolean {
    return this.props.status !== TransactionStatus.PENDING;
  }

  private transitionTo(target: ValidatedTransactionStatus): void {
    if (this.isFinal()) {
      throw new InvalidStatusTransitionError(
        this.props.transactionExternalId,
        this.props.status,
        target,
      );
    }
    this.props = { ...this.props, status: target, updatedAt: new Date() };
  }

  private static assertValid(input: CreateTransactionProps): void {
    const { value, accountExternalIdDebit, accountExternalIdCredit, transactionTypeId } = input;

    if (!Number.isFinite(value) || value <= 0) {
      throw new InvalidTransactionError('value must be a number greater than 0');
    }
    if (value > MAX_TRANSACTION_VALUE) {
      throw new InvalidTransactionError(`value must not exceed ${MAX_TRANSACTION_VALUE}`);
    }
    if (!AT_MOST_TWO_DECIMALS.test(String(value))) {
      throw new InvalidTransactionError('value must have at most 2 decimal places');
    }
    if (!UUID_PATTERN.test(accountExternalIdDebit)) {
      throw new InvalidTransactionError('accountExternalIdDebit must be a UUID');
    }
    if (!UUID_PATTERN.test(accountExternalIdCredit)) {
      throw new InvalidTransactionError('accountExternalIdCredit must be a UUID');
    }
    // UUIDs are case-insensitive
    if (accountExternalIdDebit.toLowerCase() === accountExternalIdCredit.toLowerCase()) {
      throw new InvalidTransactionError(
        'accountExternalIdDebit and accountExternalIdCredit must be different',
      );
    }
    if (!Number.isSafeInteger(transactionTypeId) || transactionTypeId <= 0) {
      throw new InvalidTransactionError('transactionTypeId must be a positive integer');
    }
  }
}
