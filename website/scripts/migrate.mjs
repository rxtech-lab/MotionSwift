import {readdir, readFile} from 'node:fs/promises';
import {database, databaseUrl} from '../lib/db.mjs';

const directory = new URL('../migrations/', import.meta.url);

async function migrate() {
  const db = database();
  try {
    await db.execute('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY)');
    for (const file of (await readdir(directory)).filter(name => name.endsWith('.sql')).sort()) {
      const sql = await readFile(new URL(file, directory), 'utf8');
      const tx = await db.transaction('write');
      try {
        const applied = await tx.execute({sql: 'SELECT 1 FROM schema_migrations WHERE name=?', args: [file]});
        if (!applied.rows.length) {
          await tx.executeMultiple(sql);
          await tx.execute({sql: 'INSERT INTO schema_migrations VALUES (?)', args: [file]});
          console.log('Applied', file);
        }
        await tx.commit();
      } finally { tx.close(); }
    }
  } finally { db.close(); }
}

if (process.argv.includes('--allow-unconfigured-preview') && process.env.VERCEL_ENV === 'preview' && !databaseUrl()) {
  console.log('Skipping database migrations for this Vercel preview because no database is configured.');
} else {
  await migrate();
}
