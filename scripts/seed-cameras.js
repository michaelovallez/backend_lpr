const { Pool } = require('pg');

// Configuración de conexión desde variables de entorno
const dbConfig = {
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME || 'lpr_test',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
};

// Debug: Mostrar configuración de conexión
console.log('🔧 Configuración de conexión:');
console.log(`   Host: ${dbConfig.host}`);
console.log(`   Port: ${dbConfig.port}`);
console.log(`   Database: ${dbConfig.database}`);
console.log(`   User: ${dbConfig.user}\n`);

// Crear pool de conexiones
const pool = new Pool(dbConfig);

// Coordenadas y direcciones de pórticos
const porticoData = {
  PORTICO_1: { 
    lat: -31.55504001113506, 
    lng: -68.52000653743745,
    direccion: 'Ruta Nacional 40 - Acceso Norte'
  },
  PORTICO_3: { 
    lat: -31.527169099536057, 
    lng: -68.50341103971004,
    direccion: 'Av. Libertador San Martín - Acceso Este'
  },
  PORTICO_6: { 
    lat: -31.517719938756997, 
    lng: -68.53111758828163,
    direccion: 'Av. Ignacio de la Roza - Circunvalación'
  },
  PORTICO_8: { 
    lat: -31.54982867068391, 
    lng: -68.5500754415989,
    direccion: 'Ruta Provincial 12 - Acceso Sur'
  }
};

const cameras = [
  // PORTICO 1 - https://www.google.com/maps/search/?api=1&query=-31.55504001113506,-68.52000653743745
  { name: 'Pórtico 1 - Cámara 1', ip: '10.241.0.6', portico: 'PORTICO_1', position: 1 },
  { name: 'Pórtico 1 - Cámara 2', ip: '10.241.0.4', portico: 'PORTICO_1', position: 2 },
  { name: 'Pórtico 1 - Cámara 3', ip: '10.241.0.5', portico: 'PORTICO_1', position: 3 },
  
  // PORTICO 3 - https://www.google.com/maps/search/?api=1&query=-31.527169099536057,-68.50341103971004
  { name: 'Pórtico 3 - Cámara 1', ip: '10.241.0.13', portico: 'PORTICO_3', position: 1 },
  { name: 'Pórtico 3 - Cámara 2', ip: '10.241.0.12', portico: 'PORTICO_3', position: 2 },
  { name: 'Pórtico 3 - Cámara 3', ip: '10.241.0.10', portico: 'PORTICO_3', position: 3 },
  { name: 'Pórtico 3 - Cámara 4', ip: '10.241.0.11', portico: 'PORTICO_3', position: 4 },
  
  // PORTICO 6 - https://www.google.com/maps/search/?api=1&query=-31.517719938756997,-68.53111758828163
  { name: 'Pórtico 6 - Cámara 1', ip: '10.241.0.24', portico: 'PORTICO_6', position: 1 },
  { name: 'Pórtico 6 - Cámara 2', ip: '10.241.0.25', portico: 'PORTICO_6', position: 2 },
  { name: 'Pórtico 6 - Cámara 3', ip: '10.241.0.22', portico: 'PORTICO_6', position: 3 },
  { name: 'Pórtico 6 - Cámara 4', ip: '10.241.0.23', portico: 'PORTICO_6', position: 4 },
  
  // PORTICO 8 - https://www.google.com/maps/search/?api=1&query=-31.54982867068391,-68.5500754415989
  { name: 'Pórtico 8 - Cámara 1', ip: '10.241.0.18', portico: 'PORTICO_8', position: 1 },
  { name: 'Pórtico 8 - Cámara 2', ip: '10.241.0.19', portico: 'PORTICO_8', position: 2 },
  { name: 'Pórtico 8 - Cámara 3', ip: '10.241.0.16', portico: 'PORTICO_8', position: 3 },
  { name: 'Pórtico 8 - Cámara 4', ip: '10.241.0.17', portico: 'PORTICO_8', position: 4 },
];

async function seedCameras() {
  console.log('🌱 Iniciando seed de cámaras...\n');

  try {
    // Crear tabla si no existe
    await pool.query(`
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
    `);
    console.log('✓ Tabla cameras verificada\n');
    
    // Agregar columnas si no existen (para bases existentes)
    try {
      await pool.query(`
        ALTER TABLE cameras 
        ADD COLUMN IF NOT EXISTS latitude DECIMAL(10, 8),
        ADD COLUMN IF NOT EXISTS longitude DECIMAL(11, 8),
        ADD COLUMN IF NOT EXISTS direccion VARCHAR(200);
      `);
      console.log('✓ Columnas de georreferencia y dirección verificadas\n');
    } catch (error) {
      // Ignorar si las columnas ya existen
    }

    // Usuario y contraseña por defecto
    const defaultUsername = process.env.CAMERA_USER || 'cisem';
    const defaultPassword = process.env.CAMERA_PASSWORD || 'Cisem911+.';

    // Insertar cámaras
    let inserted = 0;
    let skipped = 0;

    for (const camera of cameras) {
      try {
        const data = porticoData[camera.portico];
        await pool.query(
          `INSERT INTO cameras (name, ip, port, username, password, channel, portico, position, latitude, longitude, direccion)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
           ON CONFLICT (ip) 
           DO UPDATE SET 
             latitude = EXCLUDED.latitude,
             longitude = EXCLUDED.longitude,
             direccion = EXCLUDED.direccion,
             updated_at = CURRENT_TIMESTAMP`,
          [
            camera.name,
            camera.ip,
            554,
            defaultUsername,
            defaultPassword,
            1,
            camera.portico,
            camera.position,
            data?.lat || null,
            data?.lng || null,
            data?.direccion || null
          ]
        );
        console.log(`✓ ${camera.name} (${camera.ip})`);
        console.log(`   Dirección: ${data?.direccion}`);
        inserted++;
      } catch (error) {
        console.log(`⊘ ${camera.name} (${camera.ip}) - Error: ${error.message}`);
        skipped++;
      }
    }

    console.log(`\n📊 Resumen:`);
    console.log(`   Insertadas: ${inserted}`);
    console.log(`   Omitidas: ${skipped}`);
    console.log(`   Total: ${cameras.length}\n`);

    // Mostrar cámaras por pórtico
    const result = await pool.query(`
      SELECT portico, COUNT(*) as total
      FROM cameras
      WHERE is_active = true
      GROUP BY portico
      ORDER BY portico
    `);

    console.log('📹 Cámaras por pórtico:');
    result.rows.forEach(row => {
      console.log(`   ${row.portico}: ${row.total} cámaras`);
    });

    console.log('\n✅ Seed completado exitosamente!');
  } catch (error) {
    console.error('\n❌ Error durante el seed:', error.message);
    throw error;
  } finally {
    await pool.end();
  }
}

seedCameras();
