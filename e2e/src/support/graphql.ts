import { TRANSACTION_SERVICE_URL } from './environment.js';

export interface GraphqlError {
  message: string;
  extensions?: { code?: string; details?: unknown };
}

export interface GraphqlResponse<TData> {
  data?: TData | null;
  errors?: GraphqlError[];
}

export async function graphql<TData>(
  query: string,
  variables: Record<string, unknown> = {},
  headers: Record<string, string> = {},
): Promise<GraphqlResponse<TData>> {
  const response = await fetch(`${TRANSACTION_SERVICE_URL}/graphql`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ query, variables }),
  });
  return (await response.json()) as GraphqlResponse<TData>;
}

export interface TransactionResult {
  transactionExternalId: string;
  transactionType: { name: string };
  transactionStatus: { name: string };
  value: number;
  createdAt: string;
}

const TRANSACTION_FIELDS = `
  transactionExternalId
  transactionType { name }
  transactionStatus { name }
  value
  createdAt
`;

export const CREATE_TRANSACTION = `
  mutation CreateTransaction($input: CreateTransactionInput!) {
    createTransaction(input: $input) { ${TRANSACTION_FIELDS} }
  }
`;

export const GET_TRANSACTION = `
  query GetTransaction($id: ID!) {
    transaction(transactionExternalId: $id) { ${TRANSACTION_FIELDS} }
  }
`;

export interface CreateTransactionInput {
  accountExternalIdDebit: string;
  accountExternalIdCredit: string;
  tranferTypeId: number;
  value: number;
}

export function validInput(
  overrides: Partial<CreateTransactionInput> = {},
): CreateTransactionInput {
  return {
    accountExternalIdDebit: crypto.randomUUID(),
    accountExternalIdCredit: crypto.randomUUID(),
    tranferTypeId: 1,
    value: 120,
    ...overrides,
  };
}
