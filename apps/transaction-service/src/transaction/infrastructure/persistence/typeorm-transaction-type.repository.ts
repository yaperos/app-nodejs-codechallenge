import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { TransactionTypeRepository } from '../../domain/ports/transaction-type.repository';
import { TransactionType } from '../../domain/transaction-type';
import { TransactionTypeOrmEntity } from './entities';

@Injectable()
export class TypeOrmTransactionTypeRepository implements TransactionTypeRepository {
  constructor(
    @InjectRepository(TransactionTypeOrmEntity)
    private readonly transactionTypes: Repository<TransactionTypeOrmEntity>,
  ) {}

  async findById(id: number): Promise<TransactionType | null> {
    const entity = await this.transactionTypes.findOneBy({ id });
    return entity ? new TransactionType(entity.id, entity.name) : null;
  }
}
