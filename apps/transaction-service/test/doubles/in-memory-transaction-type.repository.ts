import { TransactionTypeRepository } from '../../src/transaction/domain/ports/transaction-type.repository';
import { TransactionType } from '../../src/transaction/domain/transaction-type';

// same rows as scripts/database.sql
export const SEEDED_TRANSACTION_TYPES = [
  new TransactionType(1, 'IMMEDIATE'),
  new TransactionType(2, 'DEFERRED'),
];

export class InMemoryTransactionTypeRepository extends TransactionTypeRepository {
  constructor(private readonly types: TransactionType[] = SEEDED_TRANSACTION_TYPES) {
    super();
  }

  findById(id: number): Promise<TransactionType | null> {
    return Promise.resolve(this.types.find((type) => type.id === id) ?? null);
  }
}
