import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

const TRANSIENT_PG_CODES = new Set([
  '57P01', // admin_shutdown
  '57P02', // crash_shutdown
  '57P03', // cannot_connect_now
  '08000', // connection_exception
  '08003', // connection_does_not_exist
  '08006', // connection_failure
  'ECONNRESET',
  'EPIPE',
  'ETIMEDOUT',
  'ECONNREFUSED',
]);

function isTransientConnectionError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { code?: unknown; message?: unknown };
  if (typeof record.code === 'string' && TRANSIENT_PG_CODES.has(record.code)) {
    return true;
  }
  if (typeof record.message === 'string') {
    return /connection terminated unexpectedly|connection terminated due to connection timeout|server closed the connection unexpectedly|client has encountered a connection error|socket hang up/i.test(
      record.message
    );
  }
  return false;
}

export const createPool = () => {
  if (!global._postgresPool) {
    const newPool = new Pool({
      host: process.env['SQL_HOST'],
      user: process.env['SQL_USER'],
      password: process.env['SQL_PASSWORD'],
      database: process.env['SQL_DB_NAME'],
      max: 10,
      connectionTimeoutMillis: 15000,
      idleTimeoutMillis: 20000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
      maxUses: 500,
      maxLifetimeSeconds: 300,
    });

    // Tangani putus koneksi idle dari Cloud SQL (scale-to-zero / proxy) tanpa error fatal
    newPool.on('error', (err) => {
      if (isTransientConnectionError(err)) {
        console.warn(
          `Koneksi idle SQL terputus sementara (${err.message}); pool akan membuat koneksi baru otomatis.`
        );
        return;
      }
      console.error('Kesalahan tak terduga pada pool koneksi SQL:', err.message);
    });

    // Ulangi sekali untuk query tunggal (non-transaksi) jika socket idle baru saja diputus server
    const rawQuery = newPool.query.bind(newPool) as (...args: unknown[]) => unknown;
    newPool.query = ((...args: unknown[]) => {
      const lastArg = args[args.length - 1];
      if (typeof lastArg === 'function') {
        return rawQuery(...args);
      }

      return Promise.resolve(rawQuery(...args)).catch(async (err: unknown) => {
        if (!isTransientConnectionError(err)) {
          throw err;
        }
        await new Promise((resolve) => setTimeout(resolve, 250));
        return rawQuery(...args);
      });
    }) as typeof newPool.query;

    global._postgresPool = newPool;
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });
