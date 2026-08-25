const { Pool } = require("pg");

function createPool(config = {}) {
  return new Pool({
    host: config.host || process.env.PGHOST || "localhost",
    port: Number(config.port || process.env.PGPORT || 5432),
    database: config.database || process.env.PGDATABASE || "priority_queue_db",
    user: config.user || process.env.PGUSER || "postgres",
    password: config.password || process.env.PGPASSWORD || "postgres",
    max: config.max || 10
  });
}

module.exports = { createPool };
