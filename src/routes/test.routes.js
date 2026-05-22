const express = require('express');
const router = express.Router();

/**
 * POST /api/test/simulate-detection
 * Simula una detección LPR para pruebas del sistema
 * 
 * Body:
 * {
 *   plate: "ABC123",
 *   cameraId: 4,
 *   cameraIp: "10.241.0.13",
 *   cameraName: "Pórtico 3 - Cámara 1",
 *   direccion: "Av. Circunvalación Este" (opcional)
 * }
 */
router.post('/simulate-detection', async (req, res) => {
  try {
    const { plate, cameraId, cameraIp, cameraName, direccion } = req.body;

    // Validaciones
    if (!plate || !cameraId || !cameraIp || !cameraName) {
      return res.status(400).json({
        success: false,
        error: 'Faltan campos requeridos: plate, cameraId, cameraIp, cameraName'
      });
    }

    console.log(`[TEST] 🧪 Simulando detección de ${plate} en ${cameraName}`);

    // Crear evento simulado con formato similar a Dahua
    const simulatedEvent = {
      plate: plate.toUpperCase(),
      country: 'ARG',
      confidence: Math.floor(Math.random() * 56) + 200, // 200-255
      timestamp: new Date().toISOString(),
      utc: Math.floor(Date.now() / 1000),
      cameraId: parseInt(cameraId),
      cameraIp: cameraIp,
      cameraName: cameraName,
      direction: 'Obverse',
      vehicleColor: 'Unknown',
      vehicleType: 'Light-duty',
      direccion: direccion || null,
      isTest: true, // ← FLAG DE PRUEBA
      rawEvent: {
        test: true,
        simulatedAt: new Date().toISOString(),
        plate: plate.toUpperCase()
      }
    };

    // Obtener la función handlePlateDetection del index.js
    // La pasaremos como parámetro al inicializar las rutas
    if (req.app.locals.handlePlateDetection) {
      await req.app.locals.handlePlateDetection(simulatedEvent);
      
      res.json({
        success: true,
        message: 'Evento de prueba generado exitosamente',
        event: {
          plate: simulatedEvent.plate,
          camera: simulatedEvent.cameraName,
          timestamp: simulatedEvent.timestamp,
          isTest: true
        }
      });
    } else {
      throw new Error('Handler de detecciones no disponible');
    }

  } catch (error) {
    console.error('[TEST] Error al simular detección:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * GET /api/test/status
 * Verifica que el módulo de pruebas esté funcionando
 */
router.get('/status', (req, res) => {
  res.json({
    success: true,
    message: 'Módulo de pruebas activo',
    timestamp: new Date().toISOString()
  });
});

module.exports = router;
