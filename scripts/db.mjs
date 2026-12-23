import pg from 'pg';
// Set DATABASE_URL, or the usual PGHOST / PGUSER / PGPASSWORD / PGDATABASE variables.
export const pool = new pg.Pool(process.env.DATABASE_URL ? { connectionString: process.env.DATABASE_URL } : {});
