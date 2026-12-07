import {
  InvalidTransactionError,
  TransactionTypeNotFoundError,
} from '../../../../../src/transaction/domain/errors';
import { TransactionStatus } from '../../../../../src/transaction/domain/transaction-status';
import { InMemoryTransactionTypeRepository } from '../../../../doubles/in-memory-transaction-type.repository';
import { InMemoryTransactionRepository } from '../../../../doubles/in-memory-transaction.repository';
import { RecordingTransactionEventPublisher } from '../../../../doubles/recording-transaction-event.publisher';
import { CreateTransactionCommand } from '../../../../../src/transaction/application/create-transaction/create-transaction.command';
import { CreateTransactionUseCase } from '../../../../../src/transaction/application/create-transaction/create-transaction.use-case';

const command = (overrides: Partial<CreateTransactionCommand> = {}): CreateTransactionCommand => ({
  accountExternalIdDebit: '3f2b8c1a-6d4e-4f7a-9b0c-1d2e3f4a5b6c',
  accountExternalIdCredit: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
  transactionTypeId: 1,
  value: 120,
  ...overrides,
});

describe('CreateTransactionUseCase', () => {
  let transactions: InMemoryTransactionRepository;
  let transactionTypes: InMemoryTransactionTypeRepository;
  let events: RecordingTransactionEventPublisher;
  let useCase: CreateTransactionUseCase;

  beforeEach(() => {
    transactions = new InMemoryTransactionRepository();
    transactionTypes = new InMemoryTransactionTypeRepository();
    events = new RecordingTransactionEventPublisher();
    useCase = new CreateTransactionUseCase(transactions, transactionTypes, events);
  });

  it('stores the transaction as pending and returns it with the type name', async () => {
    const result = await useCase.execute(command({ transactionTypeId: 2, value: 1500.25 }));

    expect(result).toMatchObject({
      ...command({ transactionTypeId: 2, value: 1500.25 }),
      transactionTypeName: 'DEFERRED',
      status: TransactionStatus.PENDING,
    });
    const stored = await transactions.findByExternalId(result.transactionExternalId);
    expect(stored?.status).toBe(TransactionStatus.PENDING);
    expect(stored?.value).toBe(1500.25);
    // the creation is not saved in the history
    expect(transactions.history).toHaveLength(0);
  });

  it('publishes the created transaction once, after storing it', async () => {
    const order: string[] = [];
    jest.spyOn(transactions, 'save').mockImplementation((tx) => {
      order.push('save');
      return Promise.resolve(tx);
    });
    jest.spyOn(events, 'publishCreated').mockImplementation(() => {
      order.push('publish');
      return Promise.resolve();
    });

    const result = await useCase.execute(command());

    expect(order).toEqual(['save', 'publish']);
    expect(events.publishCreated).toHaveBeenCalledTimes(1);
    expect(events.publishCreated).toHaveBeenCalledWith(
      expect.objectContaining({ transactionExternalId: result.transactionExternalId }),
    );
  });

  it('fails with TransactionTypeNotFoundError for a type outside the catalog', async () => {
    await expect(useCase.execute(command({ transactionTypeId: 3 }))).rejects.toThrow(
      new TransactionTypeNotFoundError(3),
    );
    expect(transactions.history).toHaveLength(0);
    expect(events.published).toHaveLength(0);
  });

  it('rejects invalid data before touching any port', async () => {
    const findType = jest.spyOn(transactionTypes, 'findById');

    await expect(useCase.execute(command({ value: 0 }))).rejects.toThrow(InvalidTransactionError);
    expect(findType).not.toHaveBeenCalled();
    expect(transactions.history).toHaveLength(0);
    expect(events.published).toHaveLength(0);
  });

  it('does not publish when storing fails', async () => {
    jest.spyOn(transactions, 'save').mockRejectedValue(new Error('connection lost'));

    await expect(useCase.execute(command())).rejects.toThrow('connection lost');
    expect(events.published).toHaveLength(0);
  });
});
