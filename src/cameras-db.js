const { getPool } = require('./db');

async function initCamerasDatabase() {
  const pool = getPool();
  
  if (!pool) {
    throw new Error('Database pool not initialized');
  }
  
  console.log('[CAMERAS-DB] Verificando tabla de cámaras...');
  
  const createTableQuery = `
    CREATE TABLE IF NOT EXISTS cameras (
      id SERIAL PRIMARY KEY,
      name VARCHAR(100) NOT NULL,
      ip VARCHAR(50) NOT NULL UNIQUE,
      port INTEGER DEFAULT 554,
      username VARCHAR(100),
      password VARCHAR(100),
      channel INTEGER DEFAULT 1,
      portico VARCHAR(50),
      position INTEGER,
      latitude DECIMAL(10, 8),
      longitude DECIMAL(11, 8),
      direccion VARCHAR(200),
      is_active BOOLEAN DEFAULT true,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `;

  try {
    await pool.query(createTableQuery);
    console.log('[CAMERAS-DB] ✓ Tabla cameras lista');
    
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_cameras_portico ON cameras(portico);
    `);
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_cameras_active ON cameras(is_active);
    `);
    console.log('[CAMERAS-DB] ✓ Índices de cámaras creados');
  } catch (error) {
    console.error('[CAMERAS-DB] ✗ Error al crear tabla:', error.message);
    throw error;
  }
}

async function getAllCameras() {
  const pool = getPool();
  const query = `
    SELECT id, name, ip, port, channel, portico, position, latitude, longitude, direccion, is_active
    FROM cameras
    WHERE is_active = true
    ORDER BY portico, position;
  `;

  try {
    const result = await pool.query(query);
    return result.rows;
  } catch (error) {
    console.error('[CAMERAS-DB] ✗ Error al obtener cámaras:', error.message);
    throw error;
  }
}

async function getCameraById(id) {
  const pool = getPool();
  const query = `
    SELECT id, name, ip, port, username, password, channel, portico, position, latitude, longitude, direccion, is_active
    FROM cameras
    WHERE id = $1;
  `;

  try {
    const result = await pool.query(query, [id]);
    return result.rows[0];
  } catch (error) {
    console.error('[CAMERAS-DB] ✗ Error al obtener cámara:', error.message);
    throw error;
  }
}

async function getCamerasByPortico(portico) {
  const pool = getPool();
  const query = `
    SELECT id, name, ip, port, channel, portico, position, latitude, longitude, direccion, is_active
    FROM cameras
    WHERE portico = $1 AND is_active = true
    ORDER BY position;
  `;

  try {
    const result = await pool.query(query, [portico]);
    return result.rows;
  } catch (error) {
    console.error('[CAMERAS-DB] ✗ Error al obtener cámaras por pórtico:', error.message);
    throw error;
  }
}

async function addCamera(cameraData) {
  const pool = getPool();
  const query = `
    INSERT INTO cameras (name, ip, port, username, password, channel, portico, position)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    RETURNING id;
  `;

  const values = [
    cameraData.name,
    cameraData.ip,
    cameraData.port || 554,
    cameraData.username,
    cameraData.password,
    cameraData.channel || 1,
    cameraData.portico,
    cameraData.position
  ];

  try {
    const result = await pool.query(query, values);
    console.log(`[CAMERAS-DB] ✓ Cámara agregada con ID: ${result.rows[0].id}`);
    return result.rows[0].id;
  } catch (error) {
    console.error('[CAMERAS-DB] ✗ Error al agregar cámara:', error.message);
    throw error;
  }
}

async function updateCamera(id, cameraData) {
  const pool = getPool();
  const query = `
    UPDATE cameras
    SET name = $1, ip = $2, port = $3, username = $4, password = $5, 
        channel = $6, portico = $7, position = $8, updated_at = CURRENT_TIMESTAMP
    WHERE id = $9
    RETURNING id;
  `;

  const values = [
    cameraData.name,
    cameraData.ip,
    cameraData.port,
    cameraData.username,
    cameraData.password,
    cameraData.channel,
    cameraData.portico,
    cameraData.position,
    id
  ];

  try {
    const result = await pool.query(query, values);
    if (result.rows.length === 0) {
      throw new Error('Cámara no encontrada');
    }
    console.log(`[CAMERAS-DB] ✓ Cámara ${id} actualizada`);
    return result.rows[0].id;
  } catch (error) {
    console.error('[CAMERAS-DB] ✗ Error al actualizar cámara:', error.message);
    throw error;
  }
}

async function deleteCamera(id) {
  const pool = getPool();
  const query = `
    UPDATE cameras
    SET is_active = false, updated_at = CURRENT_TIMESTAMP
    WHERE id = $1
    RETURNING id;
  `;

  try {
    const result = await pool.query(query, [id]);
    if (result.rows.length === 0) {
      throw new Error('Cámara no encontrada');
    }
    console.log(`[CAMERAS-DB] ✓ Cámara ${id} desactivada`);
    return result.rows[0].id;
  } catch (error) {
    console.error('[CAMERAS-DB] ✗ Error al desactivar cámara:', error.message);
    throw error;
  }
}

module.exports = {
  initCamerasDatabase,
  getAllCameras,
  getCameraById,
  getCamerasByPortico,
  addCamera,
  updateCamera,
  deleteCamera
};
