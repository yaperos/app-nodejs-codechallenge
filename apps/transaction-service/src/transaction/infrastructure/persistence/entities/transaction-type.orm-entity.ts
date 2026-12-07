import { Column, Entity, PrimaryColumn, Unique } from 'typeorm';

@Entity({
  name: 'transaction_types',
  comment: 'Transfer types accepted by POST /transactions (tranferTypeId).',
})
@Unique('uq_transaction_types_name', ['name'])
export class TransactionTypeOrmEntity {
  @PrimaryColumn({ name: 'id', type: 'smallint', primaryKeyConstraintName: 'pk_transaction_types' })
  id: number;

  @Column({ name: 'name', type: 'varchar', length: 50 })
  name: string;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt: Date;
}
