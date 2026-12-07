import { QueryFailedError, type Repository } from 'typeorm';
import { Transaction } from '../../../../../src/transaction/domain/transaction';
import { TransactionStatus } from '../../../../../src/transaction/domain/transaction-status';
import type { TransactionOrmEntity } from '../../../../../src/transaction/infrastructure/persistence/entities';
import { toPersistence } from '../../../../../src/transaction/infrastructure/persistence/transaction.mapper';
import { TransactionStatusId } from '../../../../../src/transaction/infrastructure/persistence/transaction-status-id';
import { TypeOrmTransactionRepository } from '../../../../../src/transaction/infrastructure/persistence/typeorm-transaction.repository';

const EXTERNAL_ID = '01a24879-e9a3-7f3d-a3ea-912ea96973d7';
const EVENT_ID = '0193a5c2-7b1e-7c3d-9f4a-2b6c8d0e1f2a';
const CHANGED_AT = new Date('2026-12-05T15:00:02.000Z');

// fake TypeORM repository
function fakeOrmRepository(): jest.Mocked<
  Pick<Repository<TransactionOrmEntity>, 'insert' | 'findOne' | 'query'>
> {
  return {
    insert: jest.fn().mockResolvedValue(undefined),
    findOne: jest.fn().mockResolvedValue(null),
    query: jest.fn().mockResolvedValue([]),
  };
}

function uniqueViolation(constraint: string): QueryFailedError {
  const driverError = Object.assign(new Error('duplicate key value'), {
    code: '23505',
    constraint,
  });
  return new QueryFailedError('INSERT ...', [], driverError);
}

describe('TypeOrmTransactionRepository', () => {
  let orm: ReturnType<typeof fakeOrmRepository>;
  let repository: TypeOrmTransactionRepository;

  beforeEach(() => {
    orm = fakeOrmRepository();
    repository = new TypeOrmTransactionRepository(
      orm as unknown as Repository<TransactionOrmEntity>,
    );
  });

  describe('save', () => {
    it('writes the transaction with a single insert and returns it unchanged', async () => {
      const tx = Transaction.create({
        accountExternalIdDebit: '3f2b8c1a-6d4e-4f7a-9b0c-1d2e3f4a5b6c',
        accountExternalIdCredit: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
        transactionTypeId: 1,
        value: 120,
      });

      await expect(repository.save(tx)).resolves.toBe(tx);
      expect(orm.insert).toHaveBeenCalledTimes(1);
      expect(orm.insert).toHaveBeenCalledWith(toPersistence(tx));
    });
  });

  describe('findByExternalId', () => {
    it('loads only the type relation and maps the row to the domain', async () => {
      orm.findOne.mockResolvedValue({
        id: '42',
        transactionExternalId: EXTERNAL_ID,
        accountExternalIdDebit: '3f2b8c1a-6d4e-4f7a-9b0c-1d2e3f4a5b6c',
        accountExternalIdCredit: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
        transactionTypeId: 1,
        transactionType: { id: 1, name: 'IMMEDIATE', createdAt: new Date() },
        transactionStatusId: TransactionStatusId.APPROVED,
        value: 120,
        createdAt: new Date('2026-12-05T15:00:00.000Z'),
        updatedAt: CHANGED_AT,
      });

      const tx = await repository.findByExternalId(EXTERNAL_ID);

      expect(orm.findOne).toHaveBeenCalledWith({
        where: { transactionExternalId: EXTERNAL_ID },
        relations: { transactionType: true },
      });
      expect(tx).toMatchObject({
        transactionExternalId: EXTERNAL_ID,
        transactionTypeName: 'IMMEDIATE',
        status: TransactionStatus.APPROVED,
        value: 120,
      });
    });

    it('returns null when no row matches', async () => {
      await expect(repository.findByExternalId(EXTERNAL_ID)).resolves.toBeNull();
    });
  });

  describe('updateStatusIfPending', () => {
    it('sends the status, event and time as parameters, guarded by the pending id', async () => {
      orm.query.mockResolvedValue([{ transaction_id: '42' }]);

      await repository.updateStatusIfPending(EXTERNAL_ID, TransactionStatus.REJECTED, {
        eventId: EVENT_ID,
        reason: 'value exceeds 1000',
        changedAt: CHANGED_AT,
      });

      const [sql, params] = orm.query.mock.calls[0];
      expect(sql).toContain('WHERE transaction_external_id = $1');
      expect(sql).toContain('AND transaction_status_id = $6');
      expect(params).toEqual([
        EXTERNAL_ID,
        TransactionStatusId.REJECTED,
        'value exceeds 1000',
        EVENT_ID,
        CHANGED_AT,
        TransactionStatusId.PENDING,
      ]);
    });

    it('sends a null reason when none is given', async () => {
      await repository.updateStatusIfPending(EXTERNAL_ID, TransactionStatus.APPROVED, {
        eventId: EVENT_ID,
        changedAt: CHANGED_AT,
      });

      expect(orm.query.mock.calls[0][1]).toEqual([
        EXTERNAL_ID,
        TransactionStatusId.APPROVED,
        null,
        EVENT_ID,
        CHANGED_AT,
        TransactionStatusId.PENDING,
      ]);
    });

    it('returns true when the statement wrote a history row', async () => {
      orm.query.mockResolvedValue([{ transaction_id: '42' }]);

      await expect(
        repository.updateStatusIfPending(EXTERNAL_ID, TransactionStatus.APPROVED, {
          eventId: EVENT_ID,
          changedAt: CHANGED_AT,
        }),
      ).resolves.toBe(true);
    });

    it('returns false when the transaction is unknown or no longer pending', async () => {
      orm.query.mockResolvedValue([]);

      await expect(
        repository.updateStatusIfPending(EXTERNAL_ID, TransactionStatus.APPROVED, {
          eventId: EVENT_ID,
          changedAt: CHANGED_AT,
        }),
      ).resolves.toBe(false);
    });

    it('returns false when the event id was already applied', async () => {
      orm.query.mockRejectedValue(uniqueViolation('uq_tsh_source_event'));

      await expect(
        repository.updateStatusIfPending(EXTERNAL_ID, TransactionStatus.APPROVED, {
          eventId: EVENT_ID,
          changedAt: CHANGED_AT,
        }),
      ).resolves.toBe(false);
    });

    it('rethrows a unique violation on any other constraint', async () => {
      const error = uniqueViolation('pk_transaction_status_history');
      orm.query.mockRejectedValue(error);

      await expect(
        repository.updateStatusIfPending(EXTERNAL_ID, TransactionStatus.APPROVED, {
          eventId: EVENT_ID,
          changedAt: CHANGED_AT,
        }),
      ).rejects.toBe(error);
    });

    it('rethrows errors that do not come from the database', async () => {
      const error = new Error('connection terminated');
      orm.query.mockRejectedValue(error);

      await expect(
        repository.updateStatusIfPending(EXTERNAL_ID, TransactionStatus.APPROVED, {
          eventId: EVENT_ID,
          changedAt: CHANGED_AT,
        }),
      ).rejects.toBe(error);
    });
  });
});
