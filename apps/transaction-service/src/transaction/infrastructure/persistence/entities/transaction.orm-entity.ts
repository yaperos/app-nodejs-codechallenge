import {
  Check,
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { decimalTransformer } from './decimal.transformer';
import { TransactionStatusOrmEntity } from './transaction-status.orm-entity';
import { TransactionTypeOrmEntity } from './transaction-type.orm-entity';

// The table is created by scripts/database.sql (synchronize is off).
@Entity({
  name: 'transactions',
  comment: 'Financial transactions; one row per POST /transactions.',
})
@Unique('uq_transactions_external_id', ['transactionExternalId'])
@Check('chk_transactions_value_positive', '"value" > 0')
@Check(
  'chk_transactions_accounts_differ',
  '"account_external_id_debit" <> "account_external_id_credit"',
)
export class TransactionOrmEntity {
  // pg returns bigint as a string
  @PrimaryGeneratedColumn('identity', {
    name: 'id',
    type: 'bigint',
    generatedIdentity: 'ALWAYS',
    primaryKeyConstraintName: 'pk_transactions',
    comment: 'Internal key, never exposed by the API.',
  })
  id: string;

  @Column({
    name: 'transaction_external_id',
    type: 'uuid',
    comment: 'Public id (UUID v7) returned by the API and used as the Kafka message key.',
  })
  transactionExternalId: string;

  @Column({ name: 'account_external_id_debit', type: 'uuid' })
  accountExternalIdDebit: string;

  @Column({ name: 'account_external_id_credit', type: 'uuid' })
  accountExternalIdCredit: string;

  @Column({ name: 'transaction_type_id', type: 'smallint' })
  transactionTypeId: number;

  @ManyToOne(() => TransactionTypeOrmEntity, { nullable: false })
  @JoinColumn({ name: 'transaction_type_id', foreignKeyConstraintName: 'fk_transactions_type' })
  transactionType?: TransactionTypeOrmEntity;

  @Column({ name: 'transaction_status_id', type: 'smallint', default: 1 })
  transactionStatusId: number;

  @ManyToOne(() => TransactionStatusOrmEntity, { nullable: false })
  @JoinColumn({
    name: 'transaction_status_id',
    foreignKeyConstraintName: 'fk_transactions_status',
  })
  transactionStatus?: TransactionStatusOrmEntity;

  @Column({
    name: 'value',
    type: 'numeric',
    precision: 14,
    scale: 2,
    transformer: decimalTransformer,
    comment:
      'Exact amount, up to 999999999999.99. Postgres rounds extra decimals silently, so the service rejects them before inserting.',
  })
  value: number;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt: Date;

  @Column({ name: 'updated_at', type: 'timestamptz', default: () => 'now()' })
  updatedAt: Date;
}
