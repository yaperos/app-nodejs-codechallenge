import type { TransactionView } from '../../domain/transaction-view.js';
import type { CreateTransactionInput } from './dto/create-transaction.input.js';
import { toCreateTransactionCommand, toTransactionModel } from './transaction.mapper.js';

describe('transaction mapper', () => {
  it('maps the contract input (including the tranferTypeId typo) to the domain command', () => {
    const input: CreateTransactionInput = {
      accountExternalIdDebit: '0b5f4a1e-5d0c-4c7a-9d3e-1f2a3b4c5d6e',
      accountExternalIdCredit: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
      tranferTypeId: 1,
      value: 1000.01,
    };

    const command = toCreateTransactionCommand(input);

    expect(command).toMatchObject({
      account_external_id_debit: input.accountExternalIdDebit,
      account_external_id_credit: input.accountExternalIdCredit,
      transaction_type_id: 1,
    });
    expect(command.value.toFixed(2)).toBe('1000.01');
  });

  it('converts the float value to an exact decimal', () => {
    const command = toCreateTransactionCommand({
      accountExternalIdDebit: '0b5f4a1e-5d0c-4c7a-9d3e-1f2a3b4c5d6e',
      accountExternalIdCredit: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
      tranferTypeId: 1,
      value: 0.3,
    });

    expect(command.value.equals('0.3')).toBe(true);
  });

  it('maps the read model to the contract output', () => {
    const view: TransactionView = {
      transaction_external_id: '01938f7e-8f2a-7c3b-9d4e-5f6a7b8c9d0e',
      transaction_type_name: 'Transferencia',
      transaction_status_name: 'pending',
      value: '120.50',
      created_at: '2026-12-06T12:00:00.000Z',
    };

    expect(toTransactionModel(view)).toEqual({
      transactionExternalId: view.transaction_external_id,
      transactionType: { name: 'Transferencia' },
      transactionStatus: { name: 'pending' },
      value: 120.5,
      createdAt: new Date('2026-12-06T12:00:00.000Z'),
    });
  });
});
