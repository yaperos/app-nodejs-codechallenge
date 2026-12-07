import { Injectable } from '@nestjs/common';
import { FraudDecision, type Decision, type FraudReason } from '../../domain/fraud-decision.js';
import type { FraudDecisionRepository } from '../../domain/ports/fraud-decision.repository.js';
import type { AuditRecord } from '../../domain/transaction-to-evaluate.js';
import type { FraudDecision as FraudDecisionRow } from '../../generated/prisma/client.js';
import { PrismaService } from './prisma.service.js';

@Injectable()
export class PrismaFraudDecisionRepository implements FraudDecisionRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findByTransactionId(transactionExternalId: string): Promise<FraudDecision | null> {
    const row = await this.prisma.fraudDecision.findUnique({ where: { transactionExternalId } });
    return row ? toDomain(row) : null;
  }

  async saveIfAbsent(decision: FraudDecision): Promise<FraudDecision> {
    // INSERT ... ON CONFLICT DO NOTHING: the primary key keeps a single decision per transaction.
    await this.prisma.fraudDecision.createMany({
      data: [
        {
          transactionExternalId: decision.transactionExternalId,
          decision: decision.decision,
          reasons: decision.reasons.map((reason) => ({ ...reason })),
          rulesVersion: decision.rulesVersion,
          evaluatedPayload: decision.evaluatedPayload,
          decidedAt: decision.decidedAt,
        },
      ],
      skipDuplicates: true,
    });

    // Re-read: if another instance won the race (e.g. during a rebalance), use its decision.
    const stored = await this.prisma.fraudDecision.findUniqueOrThrow({
      where: { transactionExternalId: decision.transactionExternalId },
    });
    return toDomain(stored);
  }
}

function toDomain(row: FraudDecisionRow): FraudDecision {
  return new FraudDecision({
    transactionExternalId: row.transactionExternalId,
    // Values guaranteed by the CHECK constraint and by this repository being the only writer.
    decision: row.decision as Decision,
    reasons: row.reasons as unknown as FraudReason[],
    rulesVersion: row.rulesVersion,
    evaluatedPayload: row.evaluatedPayload as AuditRecord,
    decidedAt: row.decidedAt,
  });
}
