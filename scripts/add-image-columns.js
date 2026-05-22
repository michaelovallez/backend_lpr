require('dotenv').config();
const { Pool } = require('pg');

async function addImageColumns() {
  console.log('🔧 Agregando columnas de imágenes a lpr_reads...\n');

  const pool = new Pool({
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || 5432,
    database: process.env.DB_NAME || 'lpr_test',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
  });

  try {
    const client = await pool.connect();
    console.log('✓ Conectado a PostgreSQL\n');

    console.log('Agregando columnas...');
    
    await client.query(`
      ALTER TABLE lpr_reads 
      ADD COLUMN IF NOT EXISTS plate_image_path VARCHAR(500),
      ADD COLUMN IF NOT EXISTS vehicle_image_path VARCHAR(500),
      ADD COLUMN IF NOT EXISTS scene_image_path VARCHAR(500);
    `);

    console.log('✓ Columnas agregadas:\n');
    console.log('  - plate_image_path   (Imagen de la patente)');
    console.log('  - vehicle_image_path (Imagen del vehículo)');
    console.log('  - scene_image_path   (Imagen de la escena)\n');

    console.log('Creando índices...');
    
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_lpr_reads_plate_image 
      ON lpr_reads(plate_image_path) 
      WHERE plate_image_path IS NOT NULL;
    `);

    console.log('✓ Índices creados\n');

    const result = await client.query(`
      SELECT column_name, data_type 
      FROM information_schema.columns 
      WHERE table_name = 'lpr_reads' 
      AND column_name LIKE '%image%'
      ORDER BY ordinal_position;
    `);

    console.log('📊 Columnas de imágenes en lpr_reads:');
    result.rows.forEach(row => {
      console.log(`  - ${row.column_name}: ${row.data_type}`);
    });

    client.release();
    await pool.end();

    console.log('\n✅ Migración completada exitosamente\n');

  } catch (error) {
    console.error('❌ Error en migración:', error.message);
    process.exit(1);
  }
}

addImageColumns();
