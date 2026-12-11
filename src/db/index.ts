import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export const createPool = () => {
  if (!global._postgresPool) {
    const pool = new Pool({
      host: process.env.SQL_HOST,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      max: 6,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 20000,
    });

    pool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });

    const rawQuery = pool.query.bind(pool) as (...args: any[]) => Promise<any>;
    (pool as any).query = async (...args: any[]) => {
      if (typeof args[args.length - 1] === 'function') {
        return rawQuery(...args);
      }
      const maxAttempts = 3;
      let lastErr: any;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          return await rawQuery(...args);
        } catch (err: any) {
          lastErr = err;
          const code = String(err?.code || '');
          const msg = String(err?.message || '');
          const isTransient =
            code === 'EPIPE' ||
            code === 'ECONNRESET' ||
            code === 'ETIMEDOUT' ||
            code === '57P01' ||
            code === '57P03' ||
            code === '08006' ||
            code === '08003' ||
            code === '08001' ||
            /EPIPE|Connection terminated|socket hang up|ECONNRESET/i.test(msg);
          if (!isTransient || attempt === maxAttempts) {
            throw err;
          }
          await new Promise((r) => setTimeout(r, attempt * 350));
        }
      }
      throw lastErr;
    };

    global._postgresPool = pool;
  }
  return global._postgresPool;
};

const pool = createPool();

export const db = drizzle(pool, { schema });
