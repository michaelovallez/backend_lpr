const axios = require('axios');
const { normalizeDahuaEvent } = require('./normalizer');

class DahuaLPRCamera {
  constructor(ip, username, password, onPlateDetected) {
    this.ip = ip;
    this.username = username;
    this.password = password;
    this.onPlateDetected = onPlateDetected;
    this.connected = false;
    this.reconnectInterval = null;
    this.eventStream = null;
    this.axiosInstance = null;
  }

  async connect() {
    console.log(`[CAMERA] Intentando conectar a cámara Dahua en ${this.ip}...`);

    this.axiosInstance = axios.create({
      baseURL: `http://${this.ip}`,
      auth: {
        username: this.username,
        password: this.password
      },
      timeout: 10000
    });

    try {
      await this.testConnection();
      
      this.startEventStream();
      
      this.connected = true;
      console.log(`[CAMERA] ✓ Conectado exitosamente a ${this.ip}`);
      
      this.scheduleReconnect();
      
    } catch (error) {
      console.error(`[CAMERA] ✗ Error al conectar: ${error.message}`);
      this.scheduleReconnect();
      throw error;
    }
  }

  async testConnection() {
    console.log('[CAMERA] Probando conexión con la cámara...');
    
    try {
      const response = await this.axiosInstance.get('/cgi-bin/magicBox.cgi?action=getSystemInfo');
      console.log('[CAMERA] ✓ Cámara respondió correctamente');
      console.log('[CAMERA] Información del sistema:', response.data);
      return true;
    } catch (error) {
      if (error.response) {
        console.error(`[CAMERA] Error HTTP ${error.response.status}: ${error.response.statusText}`);
      } else if (error.code === 'ECONNREFUSED') {
        console.error('[CAMERA] Conexión rechazada. Verificar IP y que la cámara esté encendida.');
      } else if (error.code === 'ETIMEDOUT') {
        console.error('[CAMERA] Timeout. La cámara no responde.');
      } else {
        console.error(`[CAMERA] Error: ${error.message}`);
      }
      throw error;
    }
  }

  startEventStream() {
    console.log('[CAMERA] Iniciando stream de eventos LPR...');
    
    const eventUrl = '/cgi-bin/eventManager.cgi?action=attach&codes=[TrafficJunction]';
    
    console.log(`[CAMERA] URL del stream: http://${this.ip}${eventUrl}`);
    
    this.axiosInstance.get(eventUrl, {
      responseType: 'stream',
      timeout: 0,
      auth: {
        username: this.username,
        password: this.password
      }
    })
    .then(response => {
      console.log('[CAMERA] ✓ Stream de eventos iniciado');
      this.eventStream = response.data;
      
      let buffer = '';
      
      this.eventStream.on('data', (chunk) => {
        buffer += chunk.toString();
        
        const lines = buffer.split('\n');
        buffer = lines.pop();
        
        for (const line of lines) {
          if (line.trim()) {
            this.processEventLine(line.trim());
          }
        }
      });

      this.eventStream.on('end', () => {
        console.log('[CAMERA] Stream finalizado. Reconectando...');
        this.connected = false;
        this.scheduleReconnect();
      });

      this.eventStream.on('error', (error) => {
        console.error('[CAMERA] Error en el stream:', error.message);
        this.connected = false;
        this.scheduleReconnect();
      });
    })
    .catch(error => {
      console.error('[CAMERA] ✗ Error al iniciar stream:', error.message);
      console.log('[CAMERA] Nota: Algunos firmwares de Dahua pueden usar endpoints diferentes.');
      console.log('[CAMERA] Alternativas a probar:');
      console.log('  - /cgi-bin/snapManager.cgi?action=attachFileProc&Flags[0]=Event&Events=[TrafficJunction]');
      console.log('  - /cgi-bin/eventManager.cgi?action=attach&codes=[All]');
      
      this.startPollingMode();
    });
  }

  processEventLine(line) {
    try {
      if (line.startsWith('Code=') || line.includes('TrafficJunction')) {
        console.log('[CAMERA] Evento detectado:', line);
        
        const eventData = this.parseEventLine(line);
        
        if (eventData && eventData.PlateNumber) {
          console.log('[CAMERA] ✓ Lectura de patente detectada');
          console.log('[CAMERA] JSON crudo:', JSON.stringify(eventData, null, 2));
          
          const normalized = normalizeDahuaEvent(eventData, this.ip);
          
          if (this.onPlateDetected) {
            this.onPlateDetected(normalized);
          }
        }
      }
    } catch (error) {
      console.error('[CAMERA] Error al procesar línea de evento:', error.message);
    }
  }

  parseEventLine(line) {
    const event = {};
    
    const pairs = line.split(';');
    for (const pair of pairs) {
      const [key, value] = pair.split('=');
      if (key && value) {
        event[key.trim()] = value.trim();
      }
    }
    
    return event;
  }

  startPollingMode() {
    console.log('[CAMERA] Iniciando modo polling como alternativa...');
    console.log('[CAMERA] NOTA: El modo polling es una simulación para pruebas.');
    console.log('[CAMERA] En producción, deberás ajustar el endpoint según tu firmware.');
    
    setInterval(() => {
      if (this.connected) {
        console.log('[CAMERA] [POLLING] Esperando eventos reales del stream...');
      }
    }, 30000);
  }

  scheduleReconnect() {
    if (this.reconnectInterval) {
      clearTimeout(this.reconnectInterval);
    }

    if (!this.connected) {
      console.log('[CAMERA] Programando reconexión en 10 segundos...');
      this.reconnectInterval = setTimeout(() => {
        this.connect().catch(err => {
          console.error('[CAMERA] Fallo en reconexión:', err.message);
        });
      }, 10000);
    }
  }

  disconnect() {
    console.log('[CAMERA] Desconectando...');
    this.connected = false;
    
    if (this.reconnectInterval) {
      clearTimeout(this.reconnectInterval);
    }
    
    if (this.eventStream) {
      this.eventStream.destroy();
    }
    
    console.log('[CAMERA] Desconectado');
  }

  simulatePlateDetection(plateNumber = 'ABC123') {
    console.log(`[CAMERA] [SIMULACIÓN] Generando evento de prueba para patente: ${plateNumber}`);
    
    const mockEvent = {
      PlateNumber: plateNumber,
      Country: 'ARG',
      Confidence: 95.5,
      UTC: Math.floor(Date.now() / 1000),
      DeviceName: 'Dahua-LPR-Test',
      Direction: 'Entry',
      VehicleColor: 'White',
      VehicleType: 'Car',
      LaneNumber: 1
    };

    console.log('[CAMERA] [SIMULACIÓN] JSON crudo:', JSON.stringify(mockEvent, null, 2));
    
    const normalized = normalizeDahuaEvent(mockEvent, this.ip);
    
    if (this.onPlateDetected) {
      this.onPlateDetected(normalized);
    }
  }
}

module.exports = DahuaLPRCamera;
