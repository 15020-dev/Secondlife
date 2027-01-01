import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config();

const sqlHost = process.env['SQL_HOST'];
const sqlDbName = process.env['SQL_DB_NAME'];
const user = process.env['SQL_ADMIN_USER'];
const password = process.env['SQL_ADMIN_PASSWORD'];

if (!sqlHost) throw new Error('SQL_HOST must be set in environment variables.');
if (!sqlDbName) throw new Error('SQL_DB_NAME must be set in environment variables.');
if (!user) throw new Error('SQL_ADMIN_USER must be set in environment variables.');
if (!password) throw new Error('SQL_ADMIN_PASSWORD must be set in environment variables.');

const rawSsl = (process.env['SQL_SSL'] || '').trim().toLowerCase();
const sslEnabled = rawSsl === 'true' || rawSsl === '1' || rawSsl === 'require';
const rawRejectUnauthorized = (process.env['SQL_SSL_REJECT_UNAUTHORIZED'] || '').trim().toLowerCase();
const sslConfig = sslEnabled
  ? { rejectUnauthorized: rawRejectUnauthorized !== 'false' && rawRejectUnauthorized !== '0' }
  : false;

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: {
    host: sqlHost,
    user,
    password,
    database: sqlDbName,
    ssl: sslConfig,
  },
  verbose: true,
});
