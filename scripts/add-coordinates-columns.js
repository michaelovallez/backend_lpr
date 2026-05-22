const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  host: 'localhost',
  port: process.env.DB_PORT || 5432,
  database: process.env.DB_NAME || 'lpr_test',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
});

async function addCoordinatesColumns() {
  console.log('\n╔════════════════════════════════════════╗');
  console.log('║  AGREGAR COLUMNAS DE COORDENADAS      ║');
  console.log('╚════════════════════════════════════════╝\n');

  try {
    await pool.connect();
    console.log('[DB] ✓ Conectado a PostgreSQL\n');

    // Agregar columna latitude si no existe
    console.log('[MIGRATION] Agregando columna latitude...');
    try {
      await pool.query(`
        ALTER TABLE cameras 
        ADD COLUMN IF NOT EXISTS latitude DECIMAL(10, 8);
      `);
      console.log('[MIGRATION] ✓ Columna latitude agregada\n');
    } catch (error) {
      console.log('[MIGRATION] ⚠ Columna latitude ya existe o error:', error.message);
    }

    // Agregar columna longitude si no existe
    console.log('[MIGRATION] Agregando columna longitude...');
    try {
      await pool.query(`
        ALTER TABLE cameras 
        ADD COLUMN IF NOT EXISTS longitude DECIMAL(11, 8);
      `);
      console.log('[MIGRATION] ✓ Columna longitude agregada\n');
    } catch (error) {
      console.log('[MIGRATION] ⚠ Columna longitude ya existe o error:', error.message);
    }

    // Verificar estructura de la tabla
    console.log('[VERIFY] Verificando estructura de la tabla...\n');
    const verifyQuery = `
      SELECT column_name, data_type 
      FROM information_schema.columns 
      WHERE table_name = 'cameras' 
      ORDER BY ordinal_position;
    `;

    const result = await pool.query(verifyQuery);
    
    console.log('Columnas de la tabla cameras:');
    console.log('─────────────────────────────────────────');
    result.rows.forEach(row => {
      console.log(`${row.column_name.padEnd(20)} ${row.data_type}`);
    });
    console.log('─────────────────────────────────────────\n');

    console.log('[MIGRATION] ✓ Migración completada exitosamente\n');

  } catch (error) {
    console.error('[MIGRATION] ✗ Error:', error.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

addCoordinatesColumns();
