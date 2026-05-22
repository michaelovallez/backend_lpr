const express = require('express');
const axios = require('axios');
const path = require('path');
const fs = require('fs').promises;
const { initDatabase, saveLprRead, getLatestReads, closeDatabase, getPool } = require('./db');
const { initCamerasDatabase, getAllCameras, getCameraById, getCamerasByPortico } = require('./cameras-db');
const DahuaLPRCamera = require('./camera');
const CameraManager = require('./camera-manager');
const blacklistManager = require('./blacklist-manager');
const hotlistManager = require('./hotlist-manager');
const hotlistRoutes = require('./routes/hotlist.routes');
const searchRoutes = require('./routes/search.routes');
const blacklistRoutes = require('./routes/blacklist.routes');
const testRoutes = require('./routes/test.routes');
const FTPImageMonitor = require('./ftp-image-monitor');

const app = express();
const PORT = process.env.PORT || 3000;

// Array para almacenar clientes SSE
let sseClients = [];

let camera = null; // Mantener para compatibilidad
let cameraManager = null;
let ftpMonitor = null;

// Middleware CORS
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept');
  
  // Manejar preflight requests
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  
  next();
});

app.use(express.json());

// Registrar rutas
app.use('/api/hotlist', hotlistRoutes);
app.use('/api/search', searchRoutes);
app.use('/api/blacklist', blacklistRoutes);
app.use('/api/test', testRoutes);

// Servir imágenes WebP estáticas
const ftpDataPath = process.env.FTP_DATA_PATH || path.join(__dirname, '..', 'ftp-data');
console.log('[APP] Sirviendo imágenes desde:', ftpDataPath);
app.use('/images', express.static(ftpDataPath));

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

// Endpoint para obtener imagen de evento LPR por timestamp
app.get('/event-image/:utc', async (req, res) => {
  try {
    const utc = parseInt(req.params.utc);
    const cameraIp = process.env.CAMERA_IP;
    const cameraUser = process.env.CAMERA_USER || 'admin';
    const cameraPassword = process.env.CAMERA_PASSWORD;
    const channel = process.env.CAMERA_CHANNEL || 1;
    
    console.log(`[EVENT-IMAGE] Buscando imagen para UTC: ${utc}`);
    
    // Paso 1: Buscar archivo de imagen usando mediaFileFind
    const findUrl = `http://${cameraIp}/cgi-bin/mediaFileFind.cgi?action=factory.create`;
    
    let token;
    try {
      const createResponse = await axios.get(findUrl, {
        auth: { username: cameraUser, password: cameraPassword },
        timeout: 5000
      });
      
      // Extraer token de la respuesta
      const tokenMatch = createResponse.data.match(/result=(\d+)/);
      if (!tokenMatch) {
        throw new Error('No se pudo obtener token de búsqueda');
      }
      token = tokenMatch[1];
      console.log(`[EVENT-IMAGE] Token obtenido: ${token}`);
    } catch (error) {
      console.error('[EVENT-IMAGE] Error al crear búsqueda:', error.message);
      throw error;
    }
    
    // Paso 2: Iniciar búsqueda con parámetros
    const startTime = new Date((utc - 5) * 1000).toISOString().replace(/\.\d{3}Z$/, '');
    const endTime = new Date((utc + 5) * 1000).toISOString().replace(/\.\d{3}Z$/, '');
    
    const findStartUrl = `http://${cameraIp}/cgi-bin/mediaFileFind.cgi?action=findFile&object=${token}&condition.Channel=${channel}&condition.StartTime=${startTime}&condition.EndTime=${endTime}&condition.Type=jpg`;
    
    try {
      await axios.get(findStartUrl, {
        auth: { username: cameraUser, password: cameraPassword },
        timeout: 5000
      });
      console.log(`[EVENT-IMAGE] Búsqueda iniciada`);
    } catch (error) {
      console.error('[EVENT-IMAGE] Error al iniciar búsqueda:', error.message);
    }
    
    // Paso 3: Obtener resultados
    const findNextUrl = `http://${cameraIp}/cgi-bin/mediaFileFind.cgi?action=findNextFile&object=${token}&count=1`;
    
    try {
      const resultsResponse = await axios.get(findNextUrl, {
        auth: { username: cameraUser, password: cameraPassword },
        timeout: 5000
      });
      
      // Parsear resultado para obtener ruta de archivo
      const filePathMatch = resultsResponse.data.match(/FilePath=([^\r\n]+)/);
      if (!filePathMatch) {
        throw new Error('No se encontró imagen para este evento');
      }
      
      const filePath = filePathMatch[1];
      console.log(`[EVENT-IMAGE] Imagen encontrada: ${filePath}`);
      
      // Paso 4: Descargar la imagen
      const downloadUrl = `http://${cameraIp}/cgi-bin/RPC_Loadfile${filePath}`;
      const imageResponse = await axios.get(downloadUrl, {
        auth: { username: cameraUser, password: cameraPassword },
        responseType: 'arraybuffer',
        timeout: 10000
      });
      
      console.log(`[EVENT-IMAGE] ✓ Imagen descargada exitosamente`);
      res.set('Content-Type', 'image/jpeg');
      res.set('Cache-Control', 'no-cache');
      res.send(imageResponse.data);
      
    } catch (error) {
      console.error('[EVENT-IMAGE] Error al obtener resultados:', error.message);
      throw error;
    } finally {
      // Cerrar búsqueda
      try {
        await axios.get(`http://${cameraIp}/cgi-bin/mediaFileFind.cgi?action=close&object=${token}`, {
          auth: { username: cameraUser, password: cameraPassword }
        });
      } catch (e) {
        // Ignorar errores al cerrar
      }
    }
    
  } catch (error) {
    console.error('[EVENT-IMAGE] Error final:', error.message);
    // Fallback a snapshot actual
    return res.redirect(`/snapshot`);
  }
});

// Endpoint para obtener snapshot de la cámara usando FrameSequence
app.get('/snapshot/:frameSequence?', async (req, res) => {
  try {
    const cameraIp = process.env.CAMERA_IP;
    const cameraUser = process.env.CAMERA_USER || 'admin';
    const cameraPassword = process.env.CAMERA_PASSWORD;
    const channel = process.env.CAMERA_CHANNEL || 1;
    
    // Intentar diferentes métodos para obtener la imagen
    const urls = [
      `http://${cameraIp}/cgi-bin/snapshot.cgi?channel=${channel}`,
      `http://${cameraIp}/cgi-bin/snapshot.cgi`,
      `http://${cameraIp}/ISAPI/Streaming/channels/${channel}01/picture`
    ];
    
    for (const url of urls) {
      try {
        console.log(`[SNAPSHOT] Intentando: ${url}`);
        
        const response = await axios.get(url, {
          auth: {
            username: cameraUser,
            password: cameraPassword
          },
          responseType: 'arraybuffer',
          timeout: 3000
        });
        
        console.log(`[SNAPSHOT] ✓ Éxito con: ${url}`);
        res.set('Content-Type', 'image/jpeg');
        res.set('Cache-Control', 'no-cache');
        return res.send(response.data);
      } catch (err) {
        console.log(`[SNAPSHOT] ✗ Falló: ${url} - ${err.message}`);
        continue;
      }
    }
    
    throw new Error('Ningún endpoint de snapshot funcionó');
  } catch (error) {
    console.error('[SNAPSHOT] Error final:', error.message);
    res.status(500).send('Error al obtener snapshot');
  }
});

// Endpoint SSE para streaming de eventos en tiempo real
app.get('/events/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('Access-Control-Allow-Origin', '*');

  const clientId = Date.now();
  const newClient = { id: clientId, res };
  
  sseClients.push(newClient);
  console.log(`[SSE] Cliente conectado. Total: ${sseClients.length}`);

  res.write(`data: ${JSON.stringify({ type: 'connected', clientId })}\n\n`);

  req.on('close', () => {
    sseClients = sseClients.filter(client => client.id !== clientId);
    console.log(`[SSE] Cliente desconectado. Total: ${sseClients.length}`);
  });
});

// ==================== ENDPOINTS DE CÁMARAS ====================

// Obtener todas las cámaras
app.get('/cameras', async (req, res) => {
  try {
    const cameras = await getAllCameras();
    res.json({
      success: true,
      count: cameras.length,
      data: cameras
    });
  } catch (error) {
    console.error('[API] Error al obtener cámaras:', error.message);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// Endpoint temporal para asociar imágenes a lecturas existentes
app.post('/associate-images', async (req, res) => {
  try {
    const pool = getPool();
    const limit = req.query.limit || 100;
    const date = req.query.date; // Formato: YYYY-MM-DD
    
    let query;
    let params;
    
    if (date) {
      // Buscar por fecha específica
      query = `SELECT id, timestamp, plate FROM lpr_reads 
               WHERE plate_image_path IS NULL 
               AND DATE(timestamp) = $1
               ORDER BY timestamp DESC 
               LIMIT $2`;
      params = [date, limit];
    } else {
      // Buscar las últimas N lecturas
      query = `SELECT id, timestamp, plate FROM lpr_reads 
               WHERE plate_image_path IS NULL 
               ORDER BY timestamp DESC 
               LIMIT $1`;
      params = [limit];
    }
    
    const result = await pool.query(query, params);
    
    let processed = 0;
    let associated = 0;
    
    for (const read of result.rows) {
      processed++;
      try {
        await associateImages(read.id, { timestamp: read.timestamp, plate: read.plate });
        
        // Verificar si se asociaron imágenes
        const check = await pool.query(
          'SELECT plate_image_path FROM lpr_reads WHERE id = $1',
          [read.id]
        );
        
        if (check.rows[0].plate_image_path) {
          associated++;
        }
      } catch (err) {
        console.error(`Error procesando ID ${read.id}:`, err.message);
      }
    }
    
    res.json({
      success: true,
      processed,
      associated,
      message: `Procesadas ${processed} lecturas, ${associated} con imágenes asociadas`
    });
  } catch (error) {
    console.error('[ASSOCIATE] Error:', error.message);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// Obtener cámara por ID
app.get('/cameras/:id', async (req, res) => {
  try {
    const camera = await getCameraById(req.params.id);
    if (!camera) {
      return res.status(404).json({
        success: false,
        error: 'Cámara no encontrada'
      });
    }
    res.json({
      success: true,
      data: camera
    });
  } catch (error) {
    console.error('[API] Error al obtener cámara:', error.message);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// Obtener cámaras por pórtico
app.get('/cameras/portico/:portico', async (req, res) => {
  try {
    const cameras = await getCamerasByPortico(req.params.portico);
    res.json({
      success: true,
      count: cameras.length,
      data: cameras
    });
  } catch (error) {
    console.error('[API] Error al obtener cámaras por pórtico:', error.message);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// Obtener URL de streaming de una cámara
app.get('/cameras/:id/stream-url', async (req, res) => {
  try {
    const camera = await getCameraById(req.params.id);
    if (!camera) {
      return res.status(404).json({
        success: false,
        error: 'Cámara no encontrada'
      });
    }
    
    // URL del WebSocket de streaming (asume que hay un servidor de streaming corriendo)
    const streamingPort = process.env.STREAMING_WS_PORT || 9999;
    const wsUrl = `ws://localhost:${streamingPort}`;
    
    res.json({
      success: true,
      data: {
        camera_id: camera.id,
        camera_name: camera.name,
        ws_url: wsUrl,
        rtsp_url: `rtsp://${camera.username}:${camera.password}@${camera.ip}:${camera.port}/cam/realmonitor?channel=${camera.channel}&subtype=0`
      }
    });
  } catch (error) {
    console.error('[API] Error al obtener URL de streaming:', error.message);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

// Obtener estado de conexión de todas las cámaras
app.get('/cameras/status/all', (req, res) => {
  try {
    if (!cameraManager) {
      return res.json({
        success: true,
        data: {},
        message: 'Camera manager no inicializado'
      });
    }

    const status = cameraManager.getConnectionStatus();
    const connected = Object.values(status).filter(c => c.connected).length;
    const total = Object.keys(status).length;

    res.json({
      success: true,
      connected,
      total,
      data: status
    });
  } catch (error) {
    console.error('[API] Error al obtener estado de cámaras:', error.message);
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

  const { plate } = normalizedEvent;
  let alertType = null;
  let alertData = null;
  let eventType = 'detection';

  // 1. VERIFICAR HOTLIST (Prioridad máxima)
  try {
    const hotlistMatch = await hotlistManager.buscarEnHotlist(plate);
    if (hotlistMatch) {
      alertType = 'HOTLIST';
      alertData = hotlistMatch;
      eventType = 'hotlist-alert';
      
      console.log('🚨🚨🚨 ALERTA HOTLIST 🚨🚨🚨');
      console.log(`Patente: ${plate}`);
      console.log(`Prioridad: ${hotlistMatch.prioridad}`);
      console.log(`Motivo: ${hotlistMatch.motivo}`);
      console.log('========================================\n');
    }
  } catch (error) {
    console.error('[APP] Error al verificar hotlist:', error);
  }

  // 2. VERIFICAR BLACKLIST (si no está en hotlist)
  if (!alertType) {
    try {
      const blacklistMatch = await blacklistManager.buscarEnBlacklist(plate);
      if (blacklistMatch) {
        alertType = 'BLACKLIST';
        alertData = blacklistMatch;
        eventType = 'blacklist-alert';
        
        console.log('🚨 ALERTA BLACKLIST 🚨');
        console.log(`Patente: ${plate}`);
        console.log(`Denuncia: ${blacklistMatch.denuncia}`);
        console.log(`Delito: ${blacklistMatch.delito}`);
        console.log('========================================\n');
      }
    } catch (error) {
      console.error('[APP] Error al verificar blacklist:', error);
    }
  }

  // Agregar información de alerta al evento
  if (alertType) {
    normalizedEvent.alert = {
      type: alertType,
      priority: alertType === 'HOTLIST' ? 'CRITICAL' : 'HIGH',
      data: alertData
    };
  }

  // Enviar evento a todos los clientes SSE conectados
  if (sseClients.length > 0) {
    const eventData = {
      type: eventType,
      data: {
        ...normalizedEvent,
        id: Date.now(),
        timestamp: normalizedEvent.timestamp || new Date().toISOString()
      }
    };

    const message = `event: ${eventType}\ndata: ${JSON.stringify(eventData)}\n\n`;
    
    sseClients.forEach(client => {
      try {
        client.res.write(message);
      } catch (error) {
        console.error('[SSE] Error al enviar a cliente:', error.message);
      }
    });
    
    console.log(`[SSE] Evento ${eventType} enviado a ${sseClients.length} cliente(s)\n`);
  }

  // Guardar en base de datos
  try {
    const id = await saveLprRead(normalizedEvent);
    console.log(`[APP] ✓ Lectura guardada exitosamente con ID: ${id}\n`);
    
    // Buscar y asociar imágenes FTP de forma asíncrona
    associateImages(id, normalizedEvent).catch(err => {
      console.error(`[APP] Error al asociar imágenes para ID ${id}:`, err.message);
    });
  } catch (error) {
    console.error('[APP] ✗ Error al guardar lectura:', error.message);
  }
}

async function associateImages(readId, eventData) {
  try {
    const ftpDataPath = process.env.FTP_DATA_PATH || '/app/ftp-data';
    const cisemPath = path.join(ftpDataPath, 'cisem'); // Usuario FTP
    const timestamp = new Date(eventData.timestamp);
    const plate = eventData.plate;
    
    // Formato de carpeta: IP/YYYYMMDD/
    const year = timestamp.getFullYear();
    const month = String(timestamp.getMonth() + 1).padStart(2, '0');
    const day = String(timestamp.getDate()).padStart(2, '0');
    const dateFolder = `${year}${month}${day}`;
    
    console.log(`[IMAGE-ASSOC] Buscando imágenes para ID ${readId}, Patente: ${plate}, Fecha: ${dateFolder}`);
    
    // Buscar en todas las carpetas de IPs
    const ipFolders = await fs.readdir(cisemPath);
    console.log(`[IMAGE-ASSOC] Carpetas IP encontradas: ${ipFolders.join(', ')}`);
    
    let plateImage = null;
    let vehicleImage = null;
    let sceneImage = null;
    
    for (const ipFolder of ipFolders) {
      const ipPath = path.join(cisemPath, ipFolder);
      const stats = await fs.stat(ipPath);
      
      if (!stats.isDirectory()) continue;
      
      // Buscar en la carpeta de fecha
      const datePath = path.join(ipPath, dateFolder);
      
      try {
        const files = await fs.readdir(datePath);
        console.log(`[IMAGE-ASSOC] Archivos en ${ipFolder}/${dateFolder}: ${files.length} archivos`);
        
        // Buscar archivos que contengan la patente
        const matchingFiles = files.filter(file => 
          file.includes(plate) && (file.endsWith('.webp') || file.endsWith('.jpg'))
        );
        
        console.log(`[IMAGE-ASSOC] Archivos que coinciden con ${plate}: ${matchingFiles.length}`);
        if (matchingFiles.length > 0) {
          console.log(`[IMAGE-ASSOC] Archivos encontrados: ${matchingFiles.join(', ')}`);
        }
        
        for (const file of matchingFiles) {
          const relativePath = `/images/cisem/${ipFolder}/${dateFolder}/${file}`;
          
          // Clasificar por tipo de imagen
          // Formato 1: HHMMSS_MS_PATENTE_ID.Plate.webp (patente) o HHMMSS_MS_PATENTE_ID.webp (escena)
          // Formato 2: con índice _0 (escena), _1 (vehículo), _2 (patente)
          
          if (file.includes('.Plate.webp') || file.includes('.Plate.jpg')) {
            plateImage = relativePath;
          } else if (file.includes('.Vehicle.webp') || file.includes('.Vehicle.jpg') || file.includes('_1.')) {
            vehicleImage = relativePath;
          } else if (file.includes('.Scene.webp') || file.includes('.Scene.jpg') || file.includes('_0.')) {
            sceneImage = relativePath;
          } else if (file.endsWith('.webp') || file.endsWith('.jpg')) {
            // Si no tiene sufijo específico pero contiene la patente, es la escena
            sceneImage = relativePath;
          }
        }
        
        // Si encontramos imágenes, salir del loop
        if (plateImage || vehicleImage || sceneImage) {
          break;
        }
      } catch (err) {
        // Carpeta de fecha no existe, continuar con siguiente IP
        continue;
      }
    }
    
    // Actualizar base de datos
    if (plateImage || vehicleImage || sceneImage) {
      const pool = getPool();
      await pool.query(
        `UPDATE lpr_reads 
         SET plate_image_path = COALESCE($1, plate_image_path),
             vehicle_image_path = COALESCE($2, vehicle_image_path),
             scene_image_path = COALESCE($3, scene_image_path)
         WHERE id = $4`,
        [plateImage, vehicleImage, sceneImage, readId]
      );
      
      console.log(`[IMAGE-ASSOC] ✓ Imágenes asociadas a ID ${readId} (${plate}): Plate=${!!plateImage}, Vehicle=${!!vehicleImage}, Scene=${!!sceneImage}`);
    } else {
      console.log(`[IMAGE-ASSOC] No se encontraron imágenes para ID ${readId} (${plate})`);
    }
  } catch (error) {
    console.error(`[IMAGE-ASSOC] Error:`, error.message);
  }
}

async function startApplication() {
  console.log('\n╔════════════════════════════════════════╗');
  console.log('║   LPR DAHUA INTEGRATION - PRUEBA MVP   ║');
  console.log('╚════════════════════════════════════════╝\n');

  try {
    await initDatabase();
    await initCamerasDatabase();
    console.log('');

    // Iniciar sincronización de blacklist y hotlist
    console.log('[APP] Iniciando sincronización de listas...');
    blacklistManager.iniciarSincronizacion();
    hotlistManager.iniciarSincronizacion();
    console.log('');

    // Inicializar monitor de imágenes FTP
    console.log('[APP] Iniciando monitor de imágenes FTP...');
    ftpMonitor = new FTPImageMonitor();
    await ftpMonitor.start();
    console.log('');

    // Hacer handlePlateDetection disponible para las rutas de test
    app.locals.handlePlateDetection = handlePlateDetection;

    // Inicializar gestor de múltiples cámaras
    cameraManager = new CameraManager(handlePlateDetection);
    
    try {
      await cameraManager.loadAndConnectAll();
      console.log('');
    } catch (error) {
      console.error('[APP] ✗ Error al conectar cámaras:', error.message);
      console.log('[APP] La aplicación continuará sin cámaras conectadas.\n');
    }

    app.listen(PORT, '0.0.0.0', () => {
      console.log('╔════════════════════════════════════════╗');
      console.log(`║  Servidor HTTP escuchando en :${PORT}    ║`);
      console.log('╚════════════════════════════════════════╝\n');
      console.log('Endpoints disponibles:');
      console.log(`  GET  http://localhost:${PORT}/health`);
      console.log(`  GET  http://localhost:${PORT}/reads?limit=50`);
      console.log(`  POST http://localhost:${PORT}/simulate`);
      console.log(`  GET  http://localhost:${PORT}/api/hotlist`);
      console.log(`  POST http://localhost:${PORT}/api/hotlist`);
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
  if (ftpMonitor) {
    await ftpMonitor.stop();
  }
  if (cameraManager) {
    await cameraManager.disconnectAll();
  }
  blacklistManager.detenerSincronizacion();
  hotlistManager.detenerSincronizacion();
  await blacklistManager.cerrarConexiones();
  await closeDatabase();
  process.exit(0);
});

process.on('SIGINT', async () => {
  console.log('\n[APP] Señal SIGINT recibida. Cerrando aplicación...');
  if (ftpMonitor) {
    await ftpMonitor.stop();
  }
  if (cameraManager) {
    await cameraManager.disconnectAll();
  }
  blacklistManager.detenerSincronizacion();
  hotlistManager.detenerSincronizacion();
  await blacklistManager.cerrarConexiones();
  await closeDatabase();
  process.exit(0);
});

startApplication();
