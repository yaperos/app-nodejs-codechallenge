import { SERVICE_NAME } from '../../config/service.js';
import { fakeConfig, startPostgres, type PostgresFixture } from '../../test/containers.js';
import { PrismaService } from './prisma.service.js';

interface SessionSettings {
  statementTimeout: string;
  lockTimeout: string;
  idleInTransaction: string;
  applicationName: string;
}

describe('PrismaService (Postgres)', () => {
  let postgres: PostgresFixture;
  let prisma: PrismaService;

  beforeAll(async () => {
    postgres = await startPostgres();
    prisma = new PrismaService(fakeConfig({ DATABASE_URL: postgres.databaseUrl }));
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await postgres.container.stop();
  });

  it('opens every session with the time limits and the service name', async () => {
    const [settings] = await prisma.$queryRaw<SessionSettings[]>`
      SELECT current_setting('statement_timeout') AS "statementTimeout",
             current_setting('lock_timeout') AS "lockTimeout",
             current_setting('idle_in_transaction_session_timeout') AS "idleInTransaction",
             current_setting('application_name') AS "applicationName"`;

    expect(settings).toEqual({
      statementTimeout: '5s',
      lockTimeout: '2s',
      idleInTransaction: '15s',
      applicationName: SERVICE_NAME,
    });
  });
});
