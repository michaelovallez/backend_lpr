require('dotenv').config();
const express = require('express');
const { initDatabase, saveLprRead, getLatestReads, closeDatabase } = require('./db');
const DahuaLPRCamera = require('./camera');

const app = express();
const PORT = process.env.PORT || 3000;

let camera = null;

app.use(express.json());

app.get('/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    timestamp: new Date().toISOString(),
    camera: camera ? camera.connected : false
  });
});

app.get('/reads', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 50;
    const reads = await getLatestReads(limit);
    
    res.json({
      success: true,
      count: reads.length,
      data: reads
    });
  } catch (error) {
    console.error('[API] Error al obtener lecturas:', error.message);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

app.post('/simulate', async (req, res) => {
  try {
    const { plate } = req.body;
    
    if (!camera) {
      return res.status(400).json({
        success: false,
        error: 'Cámara no inicializada'
      });
    }

    camera.simulatePlateDetection(plate || 'TEST123');
    
    res.json({
      success: true,
      message: 'Evento de prueba generado'
    });
  } catch (error) {
    console.error('[API] Error en simulación:', error.message);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

async function handlePlateDetection(normalizedEvent) {
  console.log('\n========================================');
  console.log('🚗 NUEVA LECTURA DE PATENTE DETECTADA');
  console.log('========================================');
  console.log(JSON.stringify(normalizedEvent, null, 2));
  console.log('========================================\n');

  try {
    const id = await saveLprRead(normalizedEvent);
    console.log(`[APP] ✓ Lectura guardada exitosamente con ID: ${id}\n`);
  } catch (error) {
    console.error('[APP] ✗ Error al guardar lectura:', error.message);
  }
}

async function startApplication() {
  console.log('\n╔════════════════════════════════════════╗');
  console.log('║   LPR DAHUA INTEGRATION - PRUEBA MVP   ║');
  console.log('╚════════════════════════════════════════╝\n');

  try {
    await initDatabase();
    console.log('');

    const cameraIp = process.env.CAMERA_IP;
    const cameraUser = process.env.CAMERA_USER || 'admin';
    const cameraPassword = process.env.CAMERA_PASSWORD;

    if (!cameraIp || !cameraPassword) {
      console.error('[APP] ✗ CAMERA_IP y CAMERA_PASSWORD son requeridos en variables de entorno');
      console.log('[APP] La aplicación continuará sin conexión a cámara.');
      console.log('[APP] Puedes usar el endpoint POST /simulate para generar eventos de prueba.\n');
    } else {
      camera = new DahuaLPRCamera(
        cameraIp,
        cameraUser,
        cameraPassword,
        handlePlateDetection
      );

      try {
        await camera.connect();
        console.log('');
      } catch (error) {
        console.log('[APP] La aplicación continuará sin conexión a cámara.');
        console.log('[APP] Puedes usar el endpoint POST /simulate para generar eventos de prueba.\n');
      }
    }

    app.listen(PORT, '0.0.0.0', () => {
      console.log('╔════════════════════════════════════════╗');
      console.log(`║  Servidor HTTP escuchando en :${PORT}    ║`);
      console.log('╚════════════════════════════════════════╝\n');
      console.log('Endpoints disponibles:');
      console.log(`  GET  http://localhost:${PORT}/health`);
      console.log(`  GET  http://localhost:${PORT}/reads?limit=50`);
      console.log(`  POST http://localhost:${PORT}/simulate`);
      console.log('');
      console.log('Esperando eventos de la cámara...\n');
    });

  } catch (error) {
    console.error('[APP] ✗ Error fatal al iniciar aplicación:', error.message);
    process.exit(1);
  }
}

process.on('SIGTERM', async () => {
  console.log('\n[APP] Señal SIGTERM recibida. Cerrando aplicación...');
  if (camera) {
    camera.disconnect();
  }
  await closeDatabase();
  process.exit(0);
});

process.on('SIGINT', async () => {
  console.log('\n[APP] Señal SIGINT recibida. Cerrando aplicación...');
  if (camera) {
    camera.disconnect();
  }
  await closeDatabase();
  process.exit(0);
});

startApplication();
