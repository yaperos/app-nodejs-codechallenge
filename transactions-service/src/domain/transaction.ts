export enum TransactionStatus {
  PENDING = 'pending',
  APPROVED = 'approved',
  REJECTED = 'rejected',
}

export enum TransferTypeId {
  YAPEO = 1,
  SERVICE_PAYMENT = 2,
  CELLPHONE_RECHARGE = 3,
  METROPOLITAN_RECHARGE = 4,
}

export function getTransactionTypeName(transferTypeId: number): string {
  switch (transferTypeId) {
    case TransferTypeId.YAPEO:
      return 'Yapeo';
    case TransferTypeId.SERVICE_PAYMENT:
      return 'Pago de Servicios';
    case TransferTypeId.CELLPHONE_RECHARGE:
      return 'Recarga de Celular';
    case TransferTypeId.METROPOLITAN_RECHARGE:
      return 'Recarga de Metropolitano';
    default:
      throw new RangeError(`Unsupported transfer type id: ${transferTypeId}`);
  }
}

export interface Transaction {
  transactionExternalId: string;
  accountExternalIdDebit: string;
  accountExternalIdCredit: string;
  transferTypeId: number;
  transactionTypeName: string;
  value: number;
  status: TransactionStatus;
  createdAt: Date;
}
