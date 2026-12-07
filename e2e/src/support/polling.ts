import { GET_TRANSACTION, graphql, type TransactionResult } from './graphql.js';

/** The anti-fraud decision travels through Kafka twice, so final statuses are polled. */
export const E2E_STATUS_TIMEOUT_MS = 15_000;
export const E2E_POLL_INTERVAL_MS = 500;

const PENDING = 'pending';

/** Polls the transaction until it leaves `pending`, and returns it. */
export async function waitForFinalStatus(
  transactionExternalId: string,
): Promise<TransactionResult> {
  const deadline = Date.now() + E2E_STATUS_TIMEOUT_MS;

  while (Date.now() < deadline) {
    const response = await graphql<{ transaction: TransactionResult | null }>(GET_TRANSACTION, {
      id: transactionExternalId,
    });
    const transaction = response.data?.transaction;
    if (transaction && transaction.transactionStatus.name !== PENDING) {
      return transaction;
    }
    await new Promise((resolve) => setTimeout(resolve, E2E_POLL_INTERVAL_MS));
  }

  throw new Error(
    `Transaction ${transactionExternalId} still pending after ${E2E_STATUS_TIMEOUT_MS} ms`,
  );
}
