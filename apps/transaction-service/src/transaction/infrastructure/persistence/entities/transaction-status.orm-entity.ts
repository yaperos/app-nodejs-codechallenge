import { Column, Entity, PrimaryColumn, Unique } from 'typeorm';

@Entity({
  name: 'transaction_statuses',
  comment:
    'Transaction lifecycle: pending until the anti-fraud result arrives, then approved or rejected.',
})
@Unique('uq_transaction_statuses_name', ['name'])
export class TransactionStatusOrmEntity {
  @PrimaryColumn({
    name: 'id',
    type: 'smallint',
    primaryKeyConstraintName: 'pk_transaction_statuses',
  })
  id: number;

  @Column({ name: 'name', type: 'varchar', length: 20 })
  name: string;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt: Date;
}
