// Must match the topics created by kafka-init in docker-compose.yml.
export const Topics = {
  TRANSACTION_CREATED: 'transaction.created',
  TRANSACTION_VALIDATED: 'transaction.validated',
  TRANSACTION_CREATED_DLT: 'transaction.created.dlt',
  TRANSACTION_VALIDATED_DLT: 'transaction.validated.dlt',
} as const;

export type Topic = (typeof Topics)[keyof typeof Topics];
