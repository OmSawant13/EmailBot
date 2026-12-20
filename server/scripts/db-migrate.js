// Applies server/db/schema.sql to Neon over the DIRECT connection. Safe to run again.
// Usage: npm run db:migrate
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
const store = require('../services/store');

store.ensureSchema()
    .then(() => { console.log('Schema is up to date.'); return store.close(); })
    .catch((err) => { console.error('Migration failed:', err.message); process.exit(1); });
