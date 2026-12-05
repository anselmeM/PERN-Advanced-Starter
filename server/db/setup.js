require('dotenv').config();

let db;

async function setup() {
  db = require('./index');
  const fs = require('fs');
  const path = require('path');
  const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  await db.none(schema);

  const users = await db.users.create();
  console.log(users ? `Inserted ${users.length} demo users.` : 'Users table is ready.');
}

setup()
  .catch(error => {
    console.error('Neon database setup failed:', error.message);
    process.exitCode = 1;
  })
  .finally(() => {
    if (db) {
      return db.$pool.end();
    }
  });
