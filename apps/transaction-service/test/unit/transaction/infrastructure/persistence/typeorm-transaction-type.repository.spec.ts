import type { Repository } from 'typeorm';
import { TransactionType } from '../../../../../src/transaction/domain/transaction-type';
import type { TransactionTypeOrmEntity } from '../../../../../src/transaction/infrastructure/persistence/entities';
import { TypeOrmTransactionTypeRepository } from '../../../../../src/transaction/infrastructure/persistence/typeorm-transaction-type.repository';

describe('TypeOrmTransactionTypeRepository', () => {
  const findOneBy = jest.fn();
  const repository = new TypeOrmTransactionTypeRepository({
    findOneBy,
  } as unknown as Repository<TransactionTypeOrmEntity>);

  beforeEach(() => findOneBy.mockReset());

  it('maps the catalog row to the domain type', async () => {
    findOneBy.mockResolvedValue({ id: 2, name: 'DEFERRED', createdAt: new Date() });

    await expect(repository.findById(2)).resolves.toEqual(new TransactionType(2, 'DEFERRED'));
    expect(findOneBy).toHaveBeenCalledWith({ id: 2 });
  });

  it('returns null for an id outside the catalog', async () => {
    findOneBy.mockResolvedValue(null);

    await expect(repository.findById(3)).resolves.toBeNull();
  });
});
