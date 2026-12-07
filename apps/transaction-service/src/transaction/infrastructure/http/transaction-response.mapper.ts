import type { TransactionResult } from '../../application/transaction.result';
import type { TransactionResponse } from './dto/transaction.response';

// The account ids and updatedAt are not returned.
export function toTransactionResponse(result: TransactionResult): TransactionResponse {
  return {
    transactionExternalId: result.transactionExternalId,
    transactionType: { name: result.transactionTypeName },
    transactionStatus: { name: result.status },
    value: result.value,
    createdAt: result.createdAt.toISOString(),
  };
}
