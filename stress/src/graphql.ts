import { config } from './config.js';

export interface GraphqlResult<TData> {
  data?: TData | null;
  errors?: { message: string; extensions?: { code?: string } }[];
  /** Round-trip time of the HTTP request. */
  elapsedMs: number;
}

export async function graphql<TData>(
  query: string,
  variables: Record<string, unknown> = {},
  headers: Record<string, string> = {},
): Promise<GraphqlResult<TData>> {
  const startedAt = performance.now();
  try {
    const response = await fetch(`${config.transactionServiceUrl}/graphql`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify({ query, variables }),
    });
    const body = (await response.json()) as Omit<GraphqlResult<TData>, 'elapsedMs'>;
    return { ...body, elapsedMs: performance.now() - startedAt };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { errors: [{ message }], elapsedMs: performance.now() - startedAt };
  }
}

export interface CreateTransactionInput {
  accountExternalIdDebit: string;
  accountExternalIdCredit: string;
  tranferTypeId: number;
  value: number;
}

export const CREATE_TRANSACTION = `
  mutation CreateTransaction($input: CreateTransactionInput!) {
    createTransaction(input: $input) { transactionExternalId transactionStatus { name } }
  }
`;

export interface CreatedTransaction {
  createTransaction: { transactionExternalId: string; transactionStatus: { name: string } };
}

/** One request for many transactions, using GraphQL aliases (t0, t1, …). */
export function batchStatusQuery(ids: readonly string[]): string {
  const fields = ids
    .map(
      (id, index) =>
        `t${index}: transaction(transactionExternalId: "${id}") { transactionExternalId transactionStatus { name } }`,
    )
    .join('\n');
  return `query BatchStatus {\n${fields}\n}`;
}

export type BatchStatusResult = Record<
  string,
  { transactionExternalId: string; transactionStatus: { name: string } } | null
>;
