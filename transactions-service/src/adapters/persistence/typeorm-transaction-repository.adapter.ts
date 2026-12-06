import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { TransactionStatus } from '../../domain/transaction';
import type { Transaction } from '../../domain/transaction';
import { TRANSACTION_CREATED_TOPIC } from '../../application/events/transaction-events';
import type { TransactionCreatedEvent } from '../../application/events/transaction-events';
import type { TransactionRepositoryPort } from '../../application/ports/transaction-repository.port';
import { OutboxEventEntity } from '../../transactions/outbox-event.entity';
import { TransactionEntity } from '../../transactions/transaction.entity';

@Injectable()
export class TypeOrmTransactionRepositoryAdapter implements TransactionRepositoryPort {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(TransactionEntity)
    private readonly transactionRepository: Repository<TransactionEntity>,
  ) {}

  async createWithOutbox(transaction: Transaction, event: TransactionCreatedEvent): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      await manager.save(
        manager.create(TransactionEntity, {
          transactionExternalId: transaction.transactionExternalId,
          accountExternalIdDebit: transaction.accountExternalIdDebit,
          accountExternalIdCredit: transaction.accountExternalIdCredit,
          transferTypeId: transaction.transferTypeId,
          transactionTypeName: transaction.transactionTypeName,
          value: transaction.value.toFixed(2),
          status: transaction.status,
          createdAt: transaction.createdAt,
        }),
      );
      await manager.save(
        manager.create(OutboxEventEntity, {
          topic: TRANSACTION_CREATED_TOPIC,
          messageKey: transaction.transactionExternalId,
          payload: { ...event },
        }),
      );
    });
  }

  async findByExternalId(transactionExternalId: string): Promise<Transaction | null> {
    const entity = await this.transactionRepository.findOne({ where: { transactionExternalId } });
    if (!entity) return null;

    return {
      transactionExternalId: entity.transactionExternalId,
      accountExternalIdDebit: entity.accountExternalIdDebit,
      accountExternalIdCredit: entity.accountExternalIdCredit,
      transferTypeId: entity.transferTypeId,
      transactionTypeName: entity.transactionTypeName,
      value: Number(entity.value),
      status: entity.status,
      createdAt: entity.createdAt,
    };
  }

  async updateStatusIfPending(
    transactionExternalId: string,
    status: TransactionStatus,
  ): Promise<void> {
    await this.transactionRepository
      .createQueryBuilder()
      .update(TransactionEntity)
      .set({ status })
      .where('transactionExternalId = :id', { id: transactionExternalId })
      .andWhere('status = :pending', { pending: TransactionStatus.PENDING })
      .execute();
  }
}
