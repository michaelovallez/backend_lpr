const { Pool } = require('pg');

let pool = null;

/**
 * Inicializar pool (usa el mismo pool que db.js)
 */
function initPool() {
  if (pool) return pool;
  
  pool = new Pool({
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || 5432,
    database: process.env.DB_NAME || 'lpr_test',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
  });

  return pool;
}

/**
 * Crear registro en hotlist
 */
async function crearHotlist(data) {
  const p = initPool();
  
  const query = `
    INSERT INTO hotlist (
      dominio, motivo, creado_por, observaciones, prioridad, expira_en, activo
    ) VALUES ($1, $2, $3, $4, $5, $6, $7)
    RETURNING *;
  `;

  const values = [
    data.dominio.toUpperCase().trim(),
    data.motivo,
    data.creado_por || null,
    data.observaciones || null,
    data.prioridad || 'ALTA',
    data.expira_en || null,
    data.activo !== undefined ? data.activo : true
  ];

  try {
    const result = await p.query(query, values);
    return result.rows[0];
  } catch (error) {
    if (error.code === '23505') { // Unique violation
      throw new Error('La patente ya existe en la hotlist');
    }
    throw error;
  }
}

/**
 * Obtener todas las hotlist activas
 */
async function obtenerHotlistActivas() {
  const p = initPool();
  
  const query = `
    SELECT * FROM hotlist
    WHERE activo = true
    ORDER BY created_at DESC;
  `;

  const result = await p.query(query);
  return result.rows;
}

/**
 * Obtener hotlist por dominio
 */
async function obtenerHotlistPorDominio(dominio) {
  const p = initPool();
  
  const query = `
    SELECT * FROM hotlist
    WHERE dominio = $1 AND activo = true
    LIMIT 1;
  `;

  const result = await p.query(query, [dominio.toUpperCase().trim()]);
  return result.rows[0] || null;
}

/**
 * Actualizar hotlist
 */
async function actualizarHotlist(dominio, data) {
  const p = initPool();
  
  const campos = [];
  const valores = [];
  let contador = 1;

  if (data.motivo !== undefined) {
    campos.push(`motivo = $${contador++}`);
    valores.push(data.motivo);
  }
  if (data.observaciones !== undefined) {
    campos.push(`observaciones = $${contador++}`);
    valores.push(data.observaciones);
  }
  if (data.prioridad !== undefined) {
    campos.push(`prioridad = $${contador++}`);
    valores.push(data.prioridad);
  }
  if (data.expira_en !== undefined) {
    campos.push(`expira_en = $${contador++}`);
    valores.push(data.expira_en);
  }
  if (data.activo !== undefined) {
    campos.push(`activo = $${contador++}`);
    valores.push(data.activo);
  }

  if (campos.length === 0) {
    throw new Error('No hay campos para actualizar');
  }

  valores.push(dominio.toUpperCase().trim());

  const query = `
    UPDATE hotlist
    SET ${campos.join(', ')}
    WHERE dominio = $${contador}
    RETURNING *;
  `;

  const result = await p.query(query, valores);
  return result.rows[0] || null;
}

/**
 * Eliminar hotlist (soft delete)
 */
async function eliminarHotlist(dominio) {
  const p = initPool();
  
  const query = `
    UPDATE hotlist
    SET activo = false
    WHERE dominio = $1
    RETURNING *;
  `;

  const result = await p.query(query, [dominio.toUpperCase().trim()]);
  return result.rows[0] || null;
}

/**
 * Eliminar hotlist permanentemente
 */
async function eliminarHotlistPermanente(dominio) {
  const p = initPool();
  
  const query = `
    DELETE FROM hotlist
    WHERE dominio = $1
    RETURNING *;
  `;

  const result = await p.query(query, [dominio.toUpperCase().trim()]);
  return result.rows[0] || null;
}

/**
 * Limpiar registros expirados
 */
async function limpiarExpirados() {
  const p = initPool();
  
  const query = `
    UPDATE hotlist
    SET activo = false
    WHERE expira_en IS NOT NULL
      AND expira_en < NOW()
      AND activo = true
    RETURNING dominio;
  `;

  const result = await p.query(query);
  return result.rows;
}

/**
 * Obtener estadísticas
 */
async function obtenerEstadisticas() {
  const p = initPool();
  
  const query = `
    SELECT 
      COUNT(*) FILTER (WHERE activo = true) as total_activas,
      COUNT(*) FILTER (WHERE activo = false) as total_inactivas,
      COUNT(*) FILTER (WHERE prioridad = 'CRITICA' AND activo = true) as criticas,
      COUNT(*) FILTER (WHERE prioridad = 'ALTA' AND activo = true) as altas,
      COUNT(*) FILTER (WHERE prioridad = 'MEDIA' AND activo = true) as medias,
      MIN(expira_en) FILTER (WHERE expira_en > NOW() AND activo = true) as proxima_expiracion
    FROM hotlist;
  `;

  const result = await p.query(query);
  return result.rows[0];
}

module.exports = {
  crearHotlist,
  obtenerHotlistActivas,
  obtenerHotlistPorDominio,
  actualizarHotlist,
  eliminarHotlist,
  eliminarHotlistPermanente,
  limpiarExpirados,
  obtenerEstadisticas
};
