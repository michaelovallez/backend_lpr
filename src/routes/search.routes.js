const express = require('express');
const router = express.Router();
const mysql = require('mysql2/promise');
const { Pool } = require('pg');

// Pool PostgreSQL (LPR reads)
let pgPool = null;
function initPgPool() {
  if (pgPool) return pgPool;
  pgPool = new Pool({
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || 5432,
    database: process.env.DB_NAME || 'lpr_test',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
  });
  return pgPool;
}

// Pool MySQL (Pedidos de secuestro)
let mysqlPool = null;
function initMySQLPool() {
  if (mysqlPool) return mysqlPool;
  mysqlPool = mysql.createPool({
    host: process.env.MYSQL_HOST,
    port: parseInt(process.env.MYSQL_PORT) || 3312,
    user: process.env.MYSQL_USER,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE || 'planta_verificadora_db',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
  });
  return mysqlPool;
}

/**
 * GET /api/search/plate/:plate
 * Buscar por patente (pedido de secuestro + detecciones LPR)
 */
router.get('/plate/:plate', async (req, res) => {
  try {
    const { plate } = req.params;
    const plateNorm = plate.toUpperCase().trim();

    // 1. Buscar en pedidos de secuestro (MySQL)
    const mysqlConn = initMySQLPool();
    const [pedidos] = await mysqlConn.query(`
      SELECT 
        id,
        dominio,
        vehiculo,
        marca,
        modelo,
        color,
        motor,
        chasis,
        denuncia,
        delito,
        dependencia,
        fecha_denuncia,
        creacion,
        activo
      FROM pedidos_secuestro
      WHERE dominio = ?
      ORDER BY creacion DESC
      LIMIT 1
    `, [plateNorm]);

    // 2. Buscar detecciones LPR (PostgreSQL)
    const pgConn = initPgPool();
    const deteccionesResult = await pgConn.query(`
      SELECT 
        id,
        plate,
        confidence,
        timestamp,
        camera_id,
        camera_name,
        direction,
        vehicle_color,
        vehicle_type,
        alert_type,
        alert_data,
        plate_image_path,
        vehicle_image_path,
        scene_image_path,
        direccion,
        created_at
      FROM lpr_reads
      WHERE plate = $1
      ORDER BY timestamp DESC
      LIMIT 100
    `, [plateNorm]);

    const detecciones = deteccionesResult.rows;

    // 3. Construir respuesta
    const response = {
      success: true,
      plate: plateNorm,
      pedido_secuestro: pedidos.length > 0 ? {
        ...pedidos[0],
        fecha_denuncia: pedidos[0].fecha_denuncia ? pedidos[0].fecha_denuncia.toISOString().split('T')[0] : null,
        creacion: pedidos[0].creacion ? pedidos[0].creacion.toISOString() : null
      } : null,
      detecciones_lpr: detecciones.map(d => ({
        ...d,
        timestamp: d.timestamp.toISOString(),
        created_at: d.created_at.toISOString(),
        alert_data: d.alert_data || null
      })),
      total_detecciones: detecciones.length,
      primera_deteccion: detecciones.length > 0 ? detecciones[detecciones.length - 1].timestamp.toISOString() : null,
      ultima_deteccion: detecciones.length > 0 ? detecciones[0].timestamp.toISOString() : null
    };

    res.json(response);

  } catch (error) {
    console.error('[API] Error en búsqueda por patente:', error);
    res.status(500).json({
      success: false,
      error: 'Error al buscar patente',
      message: error.message
    });
  }
});

/**
 * GET /api/search/motor/:motor
 * Buscar por motor
 */
router.get('/motor/:motor', async (req, res) => {
  try {
    const { motor } = req.params;
    const motorNorm = motor.toUpperCase().trim();

    const mysqlConn = initMySQLPool();
    const [pedidos] = await mysqlConn.query(`
      SELECT 
        id,
        dominio,
        vehiculo,
        marca,
        modelo,
        color,
        motor,
        chasis,
        denuncia,
        delito,
        dependencia,
        fecha_denuncia,
        creacion,
        activo
      FROM pedidos_secuestro
      WHERE motor = ?
      ORDER BY creacion DESC
    `, [motorNorm]);

    res.json({
      success: true,
      motor: motorNorm,
      resultados: pedidos.map(p => ({
        ...p,
        fecha_denuncia: p.fecha_denuncia ? p.fecha_denuncia.toISOString().split('T')[0] : null,
        creacion: p.creacion ? p.creacion.toISOString() : null
      })),
      total: pedidos.length
    });

  } catch (error) {
    console.error('[API] Error en búsqueda por motor:', error);
    res.status(500).json({
      success: false,
      error: 'Error al buscar por motor',
      message: error.message
    });
  }
});

/**
 * GET /api/search/chasis/:chasis
 * Buscar por chasis
 */
router.get('/chasis/:chasis', async (req, res) => {
  try {
    const { chasis } = req.params;
    const chasisNorm = chasis.toUpperCase().trim();

    const mysqlConn = initMySQLPool();
    const [pedidos] = await mysqlConn.query(`
      SELECT 
        id,
        dominio,
        vehiculo,
        marca,
        modelo,
        color,
        motor,
        chasis,
        denuncia,
        delito,
        dependencia,
        fecha_denuncia,
        creacion,
        activo
      FROM pedidos_secuestro
      WHERE chasis = ?
      ORDER BY creacion DESC
    `, [chasisNorm]);

    res.json({
      success: true,
      chasis: chasisNorm,
      resultados: pedidos.map(p => ({
        ...p,
        fecha_denuncia: p.fecha_denuncia ? p.fecha_denuncia.toISOString().split('T')[0] : null,
        creacion: p.creacion ? p.creacion.toISOString() : null
      })),
      total: pedidos.length
    });

  } catch (error) {
    console.error('[API] Error en búsqueda por chasis:', error);
    res.status(500).json({
      success: false,
      error: 'Error al buscar por chasis',
      message: error.message
    });
  }
});

module.exports = router;
