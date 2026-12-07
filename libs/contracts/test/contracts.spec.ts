import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  Topics,
  TransactionCreatedEvent,
  TransactionStatus,
  TransactionValidatedEvent,
} from '@app/contracts';

// Both services depend on these values.
describe('contracts', () => {
  it('keeps the topic names stable', () => {
    expect(Topics).toEqual({
      TRANSACTION_CREATED: 'transaction.created',
      TRANSACTION_VALIDATED: 'transaction.validated',
      TRANSACTION_CREATED_DLT: 'transaction.created.dlt',
      TRANSACTION_VALIDATED_DLT: 'transaction.validated.dlt',
    });
  });

  it('provisions every topic in docker compose (broker auto-creation is off)', () => {
    const compose = readFileSync(resolve(__dirname, '../../../docker-compose.yml'), 'utf8');
    const provisioned = [...compose.matchAll(/^\s*create (\S+) \d+\s*$/gm)].map((m) => m[1]);

    expect(provisioned.sort()).toEqual(Object.values(Topics).sort());
  });

  it('keeps the status values stable', () => {
    expect(Object.values(TransactionStatus)).toEqual(['pending', 'approved', 'rejected']);
  });

  it('round-trips events through JSON without losing fields', () => {
    const created: TransactionCreatedEvent = {
      eventId: '7f1c2a7e-3b0f-4a52-9a1e-6f1d2c3b4a5d',
      occurredAt: '2026-12-05T12:00:00.000Z',
      transactionExternalId: 'b2c9e1f0-0d4a-4c8e-8f37-2a6b5c4d3e21',
      value: 1200,
    };
    const validated: TransactionValidatedEvent = {
      eventId: '0a9b8c7d-6e5f-4a3b-8c1d-2e3f4a5b6c7d',
      occurredAt: '2026-12-05T12:00:01.000Z',
      transactionExternalId: created.transactionExternalId,
      status: TransactionStatus.REJECTED,
      reason: 'value exceeds limit of 1000',
    };

    const parsed = JSON.parse(JSON.stringify(validated)) as TransactionValidatedEvent;

    expect(JSON.parse(JSON.stringify(created))).toEqual(created);
    expect(parsed).toEqual(validated);
    expect(parsed.status).toBe(TransactionStatus.REJECTED);
  });
});
