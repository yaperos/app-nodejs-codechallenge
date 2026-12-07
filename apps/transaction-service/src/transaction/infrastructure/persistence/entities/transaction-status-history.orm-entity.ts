import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { TransactionStatusOrmEntity } from './transaction-status.orm-entity';
import { TransactionOrmEntity } from './transaction.orm-entity';

// source_event_id is unique so the same event can't be applied twice.
@Entity({
  name: 'transaction_status_history',
  comment: 'Audit trail of status transitions, one row per applied anti-fraud result.',
})
@Unique('uq_tsh_source_event', ['sourceEventId'])
@Index('ix_tsh_transaction_id', ['transactionId'])
export class TransactionStatusHistoryOrmEntity {
  @PrimaryGeneratedColumn('identity', {
    name: 'id',
    type: 'bigint',
    generatedIdentity: 'ALWAYS',
    primaryKeyConstraintName: 'pk_transaction_status_history',
  })
  id: string;

  @Column({ name: 'transaction_id', type: 'bigint' })
  transactionId: string;

  @ManyToOne(() => TransactionOrmEntity, { nullable: false })
  @JoinColumn({ name: 'transaction_id', foreignKeyConstraintName: 'fk_tsh_transaction' })
  transaction?: TransactionOrmEntity;

  @Column({ name: 'from_status_id', type: 'smallint' })
  fromStatusId: number;

  @ManyToOne(() => TransactionStatusOrmEntity, { nullable: false })
  @JoinColumn({ name: 'from_status_id', foreignKeyConstraintName: 'fk_tsh_from_status' })
  fromStatus?: TransactionStatusOrmEntity;

  @Column({ name: 'to_status_id', type: 'smallint' })
  toStatusId: number;

  @ManyToOne(() => TransactionStatusOrmEntity, { nullable: false })
  @JoinColumn({ name: 'to_status_id', foreignKeyConstraintName: 'fk_tsh_to_status' })
  toStatus?: TransactionStatusOrmEntity;

  @Column({
    name: 'reason',
    type: 'varchar',
    length: 255,
    nullable: true,
    comment: 'Why the anti-fraud service rejected the transaction; empty for approvals.',
  })
  reason: string | null;

  @Column({
    name: 'source_event_id',
    type: 'uuid',
    comment: 'eventId of the transaction.validated message that caused the change.',
  })
  sourceEventId: string;

  @Column({ name: 'changed_at', type: 'timestamptz', default: () => 'now()' })
  changedAt: Date;
}
