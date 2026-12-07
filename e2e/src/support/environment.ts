function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing environment variable ${name}`);
  }
  return value;
}

/** Service URLs inside the Docker network (see the e2e-tests service in docker-compose.yml). */
export const TRANSACTION_SERVICE_URL = requiredEnv('TRANSACTION_SERVICE_URL');
export const ANTI_FRAUD_SERVICE_URL = requiredEnv('ANTI_FRAUD_SERVICE_URL');
