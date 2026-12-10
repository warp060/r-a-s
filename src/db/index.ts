import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

function buildPoolConfig(): PoolConfig {
  const databaseUrl = process.env['DATABASE_URL']?.trim();
  const explicitSsl = process.env['DB_SSL']?.trim().toLowerCase();

  if (databaseUrl) {
    const isLocalUrl =
      databaseUrl.includes('localhost') ||
      databaseUrl.includes('127.0.0.1') ||
      databaseUrl.includes('sslmode=disable');
    const useSsl = explicitSsl === 'true' || (explicitSsl !== 'false' && !isLocalUrl);

    return {
      connectionString: databaseUrl,
      ssl: useSsl ? { rejectUnauthorized: false } : false,
      max: 10,
      connectionTimeoutMillis: 15000,
    };
  }

  const host = process.env['SQL_HOST']?.trim() || '127.0.0.1';
  const port = Number(process.env['SQL_PORT'] ?? 5432);
  const isLocalHost = host === 'localhost' || host === '127.0.0.1';
  const useSsl = explicitSsl === 'true' || (explicitSsl !== 'false' && !isLocalHost && process.env['NODE_ENV'] === 'production');

  return {
    host,
    port: Number.isFinite(port) ? port : 5432,
    user: process.env['SQL_USER'],
    password: process.env['SQL_PASSWORD'],
    database: process.env['SQL_DB_NAME'],
    ssl: useSsl ? { rejectUnauthorized: false } : false,
    max: 10,
    connectionTimeoutMillis: 15000,
  };
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool(buildPoolConfig());

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

export const pool = createPool();
export const db = drizzle(pool, { schema });
