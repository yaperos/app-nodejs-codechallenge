import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { TransactionStatus } from '../domain/transaction';

@Entity({ name: 'transactions' })
@Index('IDX_transactions_external_id', ['transactionExternalId'], {
  unique: true,
})
export class TransactionEntity {
  @PrimaryGeneratedColumn('increment')
  id: number;

  @Column({ type: 'uuid' })
  transactionExternalId: string;

  @Column({ type: 'uuid' })
  accountExternalIdDebit: string;

  @Column({ type: 'uuid' })
  accountExternalIdCredit: string;

  @Column({ type: 'integer' })
  transferTypeId: number;

  @Column({ type: 'varchar', length: 50, default: 'transfer' })
  transactionTypeName: string;

  @Column({ type: 'numeric', precision: 12, scale: 2 })
  value: string;

  @Column({ type: 'varchar', length: 16, default: TransactionStatus.PENDING })
  status: TransactionStatus;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
