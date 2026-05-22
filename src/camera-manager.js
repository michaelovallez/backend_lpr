const DahuaLPRCamera = require('./camera');
const { getAllCameras } = require('./cameras-db');

class CameraManager {
  constructor(onPlateDetected) {
    this.cameras = new Map(); // Map<cameraId, DahuaLPRCamera>
    this.onPlateDetected = onPlateDetected;
    this.username = process.env.CAMERA_USER || 'cisem';
    this.password = process.env.CAMERA_PASSWORD || 'Cisem911+.';
  }

  async loadAndConnectAll() {
    console.log('\n[CAMERA-MGR] Cargando cámaras desde la base de datos...');
    
    try {
      const camerasData = await getAllCameras();
      console.log(`[CAMERA-MGR] ${camerasData.length} cámaras encontradas`);

      if (camerasData.length === 0) {
        console.log('[CAMERA-MGR] ⚠ No hay cámaras en la base de datos');
        console.log('[CAMERA-MGR] Ejecuta: npm run seed:cameras');
        return;
      }

      // Conectar a todas las cámaras en paralelo
      const connectionPromises = camerasData.map(cameraData => 
        this.connectCamera(cameraData)
      );

      const results = await Promise.allSettled(connectionPromises);

      // Contar éxitos y fallos
      const successful = results.filter(r => r.status === 'fulfilled').length;
      const failed = results.filter(r => r.status === 'rejected').length;

      console.log(`\n[CAMERA-MGR] ✓ Conectadas: ${successful}/${camerasData.length}`);
      if (failed > 0) {
        console.log(`[CAMERA-MGR] ✗ Fallidas: ${failed}/${camerasData.length}`);
      }

    } catch (error) {
      console.error('[CAMERA-MGR] ✗ Error al cargar cámaras:', error.message);
      throw error;
    }
  }

  async connectCamera(cameraData) {
    const { id, name, ip, port, username, password, channel } = cameraData;
    
    try {
      console.log(`[CAMERA-MGR] Conectando a ${name} (${ip})...`);

      const camera = new DahuaLPRCamera(
        ip,
        username || this.username,
        password || this.password,
        (event) => this.handlePlateDetection(id, event),
        id,
        name
      );

      await camera.connect();
      this.cameras.set(id, camera);

      console.log(`[CAMERA-MGR] ✓ ${name} conectada`);
      return camera;

    } catch (error) {
      console.error(`[CAMERA-MGR] ✗ Error al conectar ${name}: ${error.message}`);
      // No lanzar error, permitir que otras cámaras se conecten
      return null;
    }
  }

  async handlePlateDetection(cameraId, event) {
    // El evento ya viene con cameraId, cameraName y cameraIp del objeto DahuaLPRCamera
    console.log(`\n[CAMERA-MGR] 🚗 Detección de ${event.cameraName}: ${event.plate}`);
    
    // Obtener la dirección de la cámara desde la base de datos
    try {
      const { getCameraById } = require('./cameras-db');
      const camera = await getCameraById(cameraId);
      if (camera && camera.direccion) {
        event.direccion = camera.direccion;
      }
    } catch (error) {
      console.error(`[CAMERA-MGR] Error al obtener dirección de cámara ${cameraId}:`, error.message);
    }
    
    if (this.onPlateDetected) {
      this.onPlateDetected(event);
    }
  }

  getConnectedCameras() {
    return Array.from(this.cameras.values()).filter(cam => cam.connected);
  }

  getConnectionStatus() {
    const status = {};
    this.cameras.forEach((camera, id) => {
      status[id] = {
        id,
        name: camera.cameraName,
        ip: camera.ip,
        connected: camera.connected
      };
    });
    return status;
  }

  async disconnectAll() {
    console.log('\n[CAMERA-MGR] Desconectando todas las cámaras...');
    
    for (const [id, camera] of this.cameras) {
      try {
        camera.disconnect();
        console.log(`[CAMERA-MGR] ✓ ${camera.cameraName} desconectada`);
      } catch (error) {
        console.error(`[CAMERA-MGR] ✗ Error al desconectar ${camera.cameraName}:`, error.message);
      }
    }
    
    this.cameras.clear();
  }

  async reconnectCamera(cameraId) {
    const camera = this.cameras.get(cameraId);
    if (!camera) {
      throw new Error(`Cámara ${cameraId} no encontrada`);
    }

    try {
      await camera.connect();
      console.log(`[CAMERA-MGR] ✓ ${camera.cameraName} reconectada`);
    } catch (error) {
      console.error(`[CAMERA-MGR] ✗ Error al reconectar ${camera.cameraName}:`, error.message);
      throw error;
    }
  }
}

module.exports = CameraManager;
