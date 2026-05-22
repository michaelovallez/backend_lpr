const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  host: 'localhost',
  port: process.env.DB_PORT || 5432,
  database: process.env.DB_NAME || 'lpr_test',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
});

// Coordenadas de los pórticos
const porticoCoordinates = {
  'PORTICO_1': { latitude: -31.55504001113506, longitude: -68.52000653743745 },
  'PORTICO_3': { latitude: -31.527169099536057, longitude: -68.50341103971004 },
  'PORTICO_6': { latitude: -31.517719938756997, longitude: -68.53111758828163 },
  'PORTICO_8': { latitude: -31.54982867068391, longitude: -68.5500754415989 }
};

async function updateCoordinates() {
  console.log('\n╔════════════════════════════════════════╗');
  console.log('║  ACTUALIZAR COORDENADAS DE CÁMARAS    ║');
  console.log('╚════════════════════════════════════════╝\n');

  try {
    await pool.connect();
    console.log('[DB] ✓ Conectado a PostgreSQL\n');

    for (const [portico, coords] of Object.entries(porticoCoordinates)) {
      console.log(`[UPDATE] Actualizando ${portico}...`);
      console.log(`         Lat: ${coords.latitude}, Lng: ${coords.longitude}`);

      const query = `
        UPDATE cameras
        SET latitude = $1, longitude = $2, updated_at = CURRENT_TIMESTAMP
        WHERE portico = $3
        RETURNING id, name;
      `;

      const result = await pool.query(query, [coords.latitude, coords.longitude, portico]);

      if (result.rows.length > 0) {
        console.log(`[UPDATE] ✓ ${result.rows.length} cámara(s) actualizada(s):`);
        result.rows.forEach(row => {
          console.log(`         - ${row.name} (ID: ${row.id})`);
        });
      } else {
        console.log(`[UPDATE] ⚠ No se encontraron cámaras para ${portico}`);
      }
      console.log('');
    }

    // Verificar resultados
    console.log('[VERIFY] Verificando actualización...\n');
    const verifyQuery = `
      SELECT portico, COUNT(*) as count, 
             MIN(latitude) as lat, MIN(longitude) as lng
      FROM cameras
      WHERE latitude IS NOT NULL AND longitude IS NOT NULL
      GROUP BY portico
      ORDER BY portico;
    `;

    const verifyResult = await pool.query(verifyQuery);
    
    console.log('Pórticos con coordenadas:');
    console.log('─────────────────────────────────────────');
    verifyResult.rows.forEach(row => {
      console.log(`${row.portico}: ${row.count} cámara(s) - Lat: ${row.lat}, Lng: ${row.lng}`);
    });
    console.log('─────────────────────────────────────────\n');

    console.log('[UPDATE] ✓ Coordenadas actualizadas exitosamente\n');

  } catch (error) {
    console.error('[UPDATE] ✗ Error:', error.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

updateCoordinates();
