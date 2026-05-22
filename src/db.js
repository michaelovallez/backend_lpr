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
  console.log('[DB] Verificando/creando tablas...');
  
  // Tabla lpr_reads
  const createLprReadsQuery = `
    CREATE TABLE IF NOT EXISTS lpr_reads (
      id SERIAL PRIMARY KEY,
      plate VARCHAR(20) NOT NULL,
      country VARCHAR(10),
      confidence NUMERIC(5,2),
      timestamp TIMESTAMP NOT NULL,
      camera_id INTEGER,
      camera_ip VARCHAR(50),
      camera_name VARCHAR(100),
      direction VARCHAR(20),
      vehicle_color VARCHAR(50),
      vehicle_type VARCHAR(50),
      raw_event JSONB NOT NULL,
      alert_type VARCHAR(20),
      alert_data JSONB,
      plate_image_path VARCHAR(500),
      vehicle_image_path VARCHAR(500),
      scene_image_path VARCHAR(500),
      direccion VARCHAR(255),
      is_test BOOLEAN DEFAULT false,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `;

  // Tabla hotlist
  const createHotlistQuery = `
    CREATE TABLE IF NOT EXISTS hotlist (
      id SERIAL PRIMARY KEY,
      dominio VARCHAR(20) NOT NULL UNIQUE,
      motivo TEXT NOT NULL,
      creado_por VARCHAR(100),
      observaciones TEXT,
      prioridad VARCHAR(20) DEFAULT 'ALTA',
      expira_en TIMESTAMP NULL,
      activo BOOLEAN DEFAULT true,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `;

  try {
    await client.query(createLprReadsQuery);
    console.log('[DB] ✓ Tabla lpr_reads lista');
    
    await client.query(createHotlistQuery);
    console.log('[DB] ✓ Tabla hotlist lista');
    
    // Índices para lpr_reads
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_lpr_reads_timestamp ON lpr_reads(timestamp DESC);
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_lpr_reads_plate ON lpr_reads(plate);
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_lpr_reads_camera_id ON lpr_reads(camera_id);
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_lpr_reads_alert_type ON lpr_reads(alert_type) WHERE alert_type IS NOT NULL;
    `);
    
    // Índices para hotlist
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_hotlist_dominio_activo ON hotlist(dominio, activo);
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_hotlist_expira ON hotlist(expira_en) WHERE expira_en IS NOT NULL;
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_hotlist_activo ON hotlist(activo) WHERE activo = true;
    `);
    
    // Trigger para updated_at en hotlist
    await client.query(`
      CREATE OR REPLACE FUNCTION update_updated_at_column()
      RETURNS TRIGGER AS $$
      BEGIN
        NEW.updated_at = CURRENT_TIMESTAMP;
        RETURN NEW;
      END;
      $$ language 'plpgsql';
    `);
    
    await client.query(`
      DROP TRIGGER IF EXISTS update_hotlist_updated_at ON hotlist;
    `);
    
    await client.query(`
      CREATE TRIGGER update_hotlist_updated_at
      BEFORE UPDATE ON hotlist
      FOR EACH ROW
      EXECUTE FUNCTION update_updated_at_column();
    `);
    
    console.log('[DB] ✓ Índices y triggers creados');
  } catch (error) {
    console.error('[DB] ✗ Error al crear tablas:', error.message);
    throw error;
  }
}

async function saveLprRead(lprData) {
  if (!pool) {
    throw new Error('Base de datos no inicializada');
  }

  const query = `
    INSERT INTO lpr_reads (
      plate, country, confidence, timestamp, camera_id, camera_ip, 
      camera_name, direction, vehicle_color, vehicle_type, raw_event,
      alert_type, alert_data, plate_image_path, vehicle_image_path, scene_image_path, direccion, is_test
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
    RETURNING id;
  `;

  const values = [
    lprData.plate,
    lprData.country,
    lprData.confidence,
    lprData.timestamp,
    lprData.cameraId,
    lprData.cameraIp,
    lprData.cameraName,
    lprData.direction,
    lprData.vehicleColor,
    lprData.vehicleType,
    JSON.stringify(lprData.rawEvent),
    lprData.alert?.type || null,
    lprData.alert?.data ? JSON.stringify(lprData.alert.data) : null,
    lprData.plateImagePath || null,
    lprData.vehicleImagePath || null,
    lprData.sceneImagePath || null,
    lprData.direccion || null,
    lprData.isTest || false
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
      camera_id, camera_ip, camera_name, direction, vehicle_color, 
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

function getPool() {
  return pool;
}

module.exports = {
  initDatabase,
  saveLprRead,
  getLatestReads,
  closeDatabase,
  getPool
};
