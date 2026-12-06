import { Injectable, type OnModuleInit } from '@nestjs/common';
import type { TransactionCatalog } from '../../domain/ports/transaction-catalog.js';
import type { TransactionStatusId } from '../../domain/transaction-status.js';
import { PrismaService } from './prisma.service.js';

/** Loads the catalogs once at startup: they are small and only change through migrations. */
@Injectable()
export class PrismaTransactionCatalog implements TransactionCatalog, OnModuleInit {
  private typeNames = new Map<number, string>();
  private statusNames = new Map<number, string>();

  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit(): Promise<void> {
    const [types, statuses] = await Promise.all([
      this.prisma.transactionType.findMany(),
      this.prisma.transactionStatus.findMany(),
    ]);
    this.typeNames = new Map(types.map((type) => [type.id, type.name]));
    this.statusNames = new Map(statuses.map((status) => [status.id, status.name]));
  }

  findTypeName(transaction_type_id: number): string | undefined {
    return this.typeNames.get(transaction_type_id);
  }

  statusName(transaction_status_id: TransactionStatusId): string {
    const name = this.statusNames.get(transaction_status_id);
    if (name === undefined) {
      throw new Error(`Transaction status ${transaction_status_id} is missing from the catalog`);
    }
    return name;
  }
}
