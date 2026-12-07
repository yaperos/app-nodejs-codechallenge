import { TransactionType } from '../transaction-type';

export abstract class TransactionTypeRepository {
  abstract findById(id: number): Promise<TransactionType | null>;
}
