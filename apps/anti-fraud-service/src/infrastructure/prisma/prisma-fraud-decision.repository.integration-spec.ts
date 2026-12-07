import { DECISION, FraudDecision, type Decision } from '../../domain/fraud-decision.js';
import { fakeConfig, startPostgres, type PostgresFixture } from '../../test/containers.js';
import { PrismaFraudDecisionRepository } from './prisma-fraud-decision.repository.js';
import { PrismaService } from './prisma.service.js';

const CONCURRENT_EVALUATIONS = 5;

function decisionFor(transactionExternalId: string, decision: Decision): FraudDecision {
  return new FraudDecision({
    transactionExternalId,
    decision,
    reasons: decision === DECISION.REJECTED ? [{ rule: 'max_amount', message: 'too high' }] : [],
    rulesVersion: '1.0.0',
    evaluatedPayload: { transactionExternalId, value: '1500.00' },
    decidedAt: new Date(),
  });
}

describe('PrismaFraudDecisionRepository (Postgres)', () => {
  let postgres: PostgresFixture;
  let prisma: PrismaService;
  let repository: PrismaFraudDecisionRepository;

  beforeAll(async () => {
    postgres = await startPostgres();
    prisma = new PrismaService(fakeConfig({ DATABASE_URL: postgres.databaseUrl }));
    await prisma.$connect();
    repository = new PrismaFraudDecisionRepository(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await postgres.container.stop();
  });

  it('stores a decision and finds it by transaction id', async () => {
    const transactionExternalId = crypto.randomUUID();
    const decision = decisionFor(transactionExternalId, DECISION.REJECTED);

    await repository.saveIfAbsent(decision);

    const found = await repository.findByTransactionId(transactionExternalId);
    expect(found).toMatchObject({
      transactionExternalId,
      decision: 'rejected',
      reasons: [{ rule: 'max_amount', message: 'too high' }],
      rulesVersion: '1.0.0',
      evaluatedPayload: { transactionExternalId, value: '1500.00' },
    });
  });

  it('returns null for a transaction without a decision', async () => {
    await expect(repository.findByTransactionId(crypto.randomUUID())).resolves.toBeNull();
  });

  it('keeps a single decision when several instances evaluate the same transaction at once', async () => {
    const transactionExternalId = crypto.randomUUID();
    const verdicts: Decision[] = [
      DECISION.APPROVED,
      DECISION.REJECTED,
      DECISION.APPROVED,
      DECISION.REJECTED,
      DECISION.APPROVED,
    ];

    const results = await Promise.all(
      verdicts
        .slice(0, CONCURRENT_EVALUATIONS)
        .map((verdict) => repository.saveIfAbsent(decisionFor(transactionExternalId, verdict))),
    );

    // Exactly one row, and every caller gets that same stored decision.
    await expect(prisma.fraudDecision.count({ where: { transactionExternalId } })).resolves.toBe(1);
    const stored = await repository.findByTransactionId(transactionExternalId);
    for (const result of results) {
      expect(result.decision).toBe(stored?.decision);
      expect(result.decidedAt).toEqual(stored?.decidedAt);
    }
  });

  it('rejects an unknown decision through the CHECK constraint', async () => {
    await expect(
      prisma.$executeRaw`
        INSERT INTO fraud_decisions (transaction_external_id, decision, rules_version,
          evaluated_payload)
        VALUES (${crypto.randomUUID()}::uuid, 'pending', '1.0.0', '{}'::jsonb)`,
    ).rejects.toThrow(/fraud_decisions_decision_check/);
  });
});
