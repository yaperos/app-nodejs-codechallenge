export interface EvaluateTransactionCommand {
  readonly transactionExternalId: string;
  readonly value: number;
}
