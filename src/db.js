const { Pool } = require('pg');

let pool = null;

async function initDatabase() {
  console.log('[DB] Inicializando conexión a PostgreSQL...');
  
  pool = new Pool({
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || 5432,
    database: process.env.DB_NAME || 'lpr_test',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
  });

  pool.on('error', (err) => {
    console.error('[DB] Error inesperado en el pool de conexiones:', err);
  });

  try {
    const client = await pool.connect();
    console.log('[DB] ✓ Conexión exitosa a PostgreSQL');
    
    await createTableIfNotExists(client);
    
    client.release();
    return pool;
  } catch (error) {
    console.error('[DB] ✗ Error al conectar con PostgreSQL:', error.message);
    throw error;
  }
}

async function createTableIfNotExists(client) {
  console.log('[DB] Verificando/creando tabla lpr_reads...');
  
  const createTableQuery = `
    CREATE TABLE IF NOT EXISTS lpr_reads (
      id SERIAL PRIMARY KEY,
      plate VARCHAR(20) NOT NULL,
      country VARCHAR(10),
      confidence NUMERIC(5,2),
      timestamp TIMESTAMP NOT NULL,
      camera_ip VARCHAR(50),
      camera_name VARCHAR(100),
      direction VARCHAR(20),
      vehicle_color VARCHAR(50),
      vehicle_type VARCHAR(50),
      raw_event JSONB NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `;

  try {
    await client.query(createTableQuery);
    console.log('[DB] ✓ Tabla lpr_reads lista');
    
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_lpr_reads_timestamp ON lpr_reads(timestamp DESC);
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_lpr_reads_plate ON lpr_reads(plate);
    `);
    console.log('[DB] ✓ Índices creados');
  } catch (error) {
    console.error('[DB] ✗ Error al crear tabla:', error.message);
    throw error;
  }
}

async function saveLprRead(lprData) {
  if (!pool) {
    throw new Error('Base de datos no inicializada');
  }

  const query = `
    INSERT INTO lpr_reads (
      plate, country, confidence, timestamp, camera_ip, 
      camera_name, direction, vehicle_color, vehicle_type, raw_event
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
    RETURNING id;
  `;

  const values = [
    lprData.plate,
    lprData.country,
    lprData.confidence,
    lprData.timestamp,
    lprData.cameraIp,
    lprData.cameraName,
    lprData.direction,
    lprData.vehicleColor,
    lprData.vehicleType,
    JSON.stringify(lprData.rawEvent)
  ];

  try {
    const result = await pool.query(query, values);
    console.log(`[DB] ✓ Lectura guardada con ID: ${result.rows[0].id}`);
    return result.rows[0].id;
  } catch (error) {
    console.error('[DB] ✗ Error al guardar lectura:', error.message);
    throw error;
  }
}

async function getLatestReads(limit = 50) {
  if (!pool) {
    throw new Error('Base de datos no inicializada');
  }

  const query = `
    SELECT 
      id, plate, country, confidence, timestamp, 
      camera_ip, camera_name, direction, vehicle_color, 
      vehicle_type, created_at
    FROM lpr_reads
    ORDER BY timestamp DESC
    LIMIT $1;
  `;

  try {
    const result = await pool.query(query, [limit]);
    return result.rows;
  } catch (error) {
    console.error('[DB] ✗ Error al obtener lecturas:', error.message);
    throw error;
  }
}

async function closeDatabase() {
  if (pool) {
    await pool.end();
    console.log('[DB] Conexión cerrada');
  }
}

module.exports = {
  initDatabase,
  saveLprRead,
  getLatestReads,
  closeDatabase
};
