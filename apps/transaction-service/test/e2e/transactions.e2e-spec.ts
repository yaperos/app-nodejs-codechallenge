import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { App } from 'supertest/types';
import request from 'supertest';
import { configureHttpApp } from '../../src/http-app';
import { CreateTransactionUseCase } from '../../src/transaction/application/create-transaction/create-transaction.use-case';
import { GetTransactionUseCase } from '../../src/transaction/application/get-transaction/get-transaction.use-case';
import { TransactionController } from '../../src/transaction/infrastructure/http/transaction.controller';
import { InMemoryTransactionCache } from '../doubles/in-memory-transaction.cache';
import { InMemoryTransactionTypeRepository } from '../doubles/in-memory-transaction-type.repository';
import { InMemoryTransactionRepository } from '../doubles/in-memory-transaction.repository';
import { RecordingTransactionEventPublisher } from '../doubles/recording-transaction-event.publisher';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const MISSING_ID = 'b2c9e1f0-0d4a-4c8e-8f37-2a6b5c4d3e21';

const validBody = {
  accountExternalIdDebit: '3f2b8c1a-6d4e-4f7a-9b0c-1d2e3f4a5b6c',
  accountExternalIdCredit: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
  tranferTypeId: 1,
  value: 120,
};

// Real HTTP setup and use cases, with in-memory repositories instead of Postgres and Kafka.
describe('Transactions API', () => {
  let app: INestApplication<App>;
  let transactions: InMemoryTransactionRepository;
  let events: RecordingTransactionEventPublisher;

  beforeEach(async () => {
    transactions = new InMemoryTransactionRepository();
    events = new RecordingTransactionEventPublisher();
    const types = new InMemoryTransactionTypeRepository();

    const moduleRef = await Test.createTestingModule({
      controllers: [TransactionController],
      providers: [
        {
          provide: CreateTransactionUseCase,
          useValue: new CreateTransactionUseCase(transactions, types, events),
        },
        {
          provide: GetTransactionUseCase,
          useValue: new GetTransactionUseCase(transactions, new InMemoryTransactionCache()),
        },
      ],
    }).compile();

    app = moduleRef.createNestApplication({ logger: false });
    configureHttpApp(app);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  const post = (body: unknown): request.Test =>
    request(app.getHttpServer())
      .post('/api/v1/transactions')
      .send(body as object);

  describe('POST /api/v1/transactions', () => {
    it('creates a pending transaction, announces it and points to it', async () => {
      const response = await post(validBody).expect(201);

      expect(response.body).toEqual({
        transactionExternalId: expect.stringMatching(UUID),
        transactionType: { name: 'IMMEDIATE' },
        transactionStatus: { name: 'pending' },
        value: 120,
        createdAt: expect.stringMatching(ISO_DATE),
      });
      const { transactionExternalId } = response.body as { transactionExternalId: string };
      expect(response.headers.location).toBe(`/api/v1/transactions/${transactionExternalId}`);
      expect(events.published.map((t) => t.transactionExternalId)).toEqual([transactionExternalId]);
    });

    it('accepts two decimal places', async () => {
      const response = await post({ ...validBody, value: 1500.25, tranferTypeId: 2 }).expect(201);

      expect(response.body).toMatchObject({
        value: 1500.25,
        transactionType: { name: 'DEFERRED' },
      });
    });

    it('lists every validation problem at once, in the common error format', async () => {
      const response = await post({
        accountExternalIdDebit: 'nope',
        tranferTypeId: '1',
        value: -3.123,
        extra: true,
      }).expect(400);

      expect(response.body).toEqual({
        statusCode: 400,
        error: 'Bad Request',
        message: expect.arrayContaining([
          'property extra should not exist',
          'accountExternalIdDebit must be a UUID',
          'accountExternalIdCredit must be a UUID',
          'tranferTypeId must be an integer number',
          'value must be a positive number',
          'value must be a number with at most 2 decimal places',
        ]),
        path: '/api/v1/transactions',
        timestamp: expect.stringMatching(ISO_DATE),
      });
      expect(events.published).toHaveLength(0);
    });

    it.each([
      [
        'an account that is not a UUID',
        { accountExternalIdCredit: 'nope' },
        'accountExternalIdCredit must be a UUID',
      ],
      ['a negative value', { value: -120 }, 'value must be a positive number'],
      ['an extra field', { comment: 'hi' }, 'property comment should not exist'],
    ])('answers 400 for %s', async (_, change, message) => {
      const response = await post({ ...validBody, ...change }).expect(400);

      expect(response.body).toMatchObject({ statusCode: 400, message: [message] });
      expect(events.published).toHaveLength(0);
    });

    it('creates a deferred transaction for transfer type 2', async () => {
      const response = await post({ ...validBody, tranferTypeId: 2 }).expect(201);

      expect(response.body).toMatchObject({ transactionType: { name: 'DEFERRED' } });
    });

    it('does not convert strings to numbers', async () => {
      const response = await post({ ...validBody, value: '120' }).expect(400);

      expect(response.body).toMatchObject({
        message: expect.arrayContaining(['value must be a positive number']),
      });
    });

    it('rejects a value above what the amount column holds', async () => {
      const response = await post({ ...validBody, value: 1e12 }).expect(400);

      expect(response.body).toMatchObject({
        message: ['value must not be greater than 999999999999.99'],
      });
    });

    it('answers 400 for an unknown transfer type', async () => {
      const response = await post({ ...validBody, tranferTypeId: 3 }).expect(400);

      expect(response.body).toMatchObject({ message: ['transfer type 3 does not exist'] });
    });

    it('answers 400 when both accounts are the same, whatever their case', async () => {
      const response = await post({
        ...validBody,
        accountExternalIdCredit: validBody.accountExternalIdDebit.toUpperCase(),
      }).expect(400);

      expect(response.body).toMatchObject({
        message: ['accountExternalIdDebit and accountExternalIdCredit must be different'],
      });
    });

    it('answers 400 for a body that is not valid JSON', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/transactions')
        .set('Content-Type', 'application/json')
        .send('{"value": ')
        .expect(400);

      expect(response.body).toMatchObject({ statusCode: 400, error: 'Bad Request' });
    });

    it('answers 500 without details when something unexpected fails', async () => {
      jest.spyOn(transactions, 'save').mockRejectedValue(new Error('connection terminated'));

      const response = await post(validBody).expect(500);

      expect(response.body).toMatchObject({
        statusCode: 500,
        error: 'Internal Server Error',
        message: ['Internal server error'],
      });
      expect(JSON.stringify(response.body)).not.toContain('connection terminated');
    });
  });

  describe('GET /api/v1/transactions/:transactionExternalId', () => {
    it('returns the transaction in the same shape as the creation', async () => {
      const created = await post(validBody).expect(201);
      const { transactionExternalId } = created.body as { transactionExternalId: string };

      const response = await request(app.getHttpServer())
        .get(`/api/v1/transactions/${transactionExternalId}`)
        .expect(200);

      expect(response.body).toEqual(created.body);
    });

    it('finds the transaction whatever the case of the id', async () => {
      const created = await post(validBody).expect(201);
      const { transactionExternalId } = created.body as { transactionExternalId: string };

      await request(app.getHttpServer())
        .get(`/api/v1/transactions/${transactionExternalId.toUpperCase()}`)
        .expect(200);
    });

    it('answers 404 for an id nobody has', async () => {
      const response = await request(app.getHttpServer())
        .get(`/api/v1/transactions/${MISSING_ID}`)
        .expect(404);

      expect(response.body).toMatchObject({
        statusCode: 404,
        error: 'Not Found',
        message: [`transaction ${MISSING_ID} does not exist`],
        path: `/api/v1/transactions/${MISSING_ID}`,
      });
    });

    it('answers 400 for an id that is not a UUID', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/transactions/not-a-uuid')
        .expect(400);

      expect(response.body).toMatchObject({ message: ['Validation failed (uuid is expected)'] });
    });
  });

  it('answers unknown routes with the common error format and the full path', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/nothing?x=1').expect(404);

    expect(response.body).toMatchObject({ statusCode: 404, path: '/api/v1/nothing' });
  });
});
