import { Injectable } from '@nestjs/common';
import { FraudDecision, type Decision, type FraudReason } from '../../domain/fraud-decision.js';
import type { FraudDecisionRepository } from '../../domain/ports/fraud-decision.repository.js';
import type { AuditRecord } from '../../domain/transaction-to-evaluate.js';
import type { FraudDecision as FraudDecisionRow } from '../../generated/prisma/client.js';
import { PrismaService } from './prisma.service.js';

@Injectable()
export class PrismaFraudDecisionRepository implements FraudDecisionRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findByTransactionId(transaction_external_id: string): Promise<FraudDecision | null> {
    const row = await this.prisma.fraudDecision.findUnique({ where: { transaction_external_id } });
    return row ? toDomain(row) : null;
  }

  async saveIfAbsent(decision: FraudDecision): Promise<FraudDecision> {
    // INSERT ... ON CONFLICT DO NOTHING: the primary key keeps a single decision per transaction.
    await this.prisma.fraudDecision.createMany({
      data: [
        {
          transaction_external_id: decision.transaction_external_id,
          decision: decision.decision,
          reasons: decision.reasons.map((reason) => ({ ...reason })),
          rules_version: decision.rules_version,
          evaluated_payload: decision.evaluated_payload,
          decided_at: decision.decided_at,
        },
      ],
      skipDuplicates: true,
    });

    // Re-read: if another instance won the race (e.g. during a rebalance), use its decision.
    const stored = await this.prisma.fraudDecision.findUniqueOrThrow({
      where: { transaction_external_id: decision.transaction_external_id },
    });
    return toDomain(stored);
  }
}

function toDomain(row: FraudDecisionRow): FraudDecision {
  return new FraudDecision({
    transaction_external_id: row.transaction_external_id,
    // Values guaranteed by the CHECK constraint and by this repository being the only writer.
    decision: row.decision as Decision,
    reasons: row.reasons as unknown as FraudReason[],
    rules_version: row.rules_version,
    evaluated_payload: row.evaluated_payload as AuditRecord,
    decided_at: row.decided_at,
  });
}
