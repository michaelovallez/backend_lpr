const axios = require('axios');
const crypto = require('crypto');
const { normalizeDahuaEvent } = require('./normalizer');

class DahuaLPRCamera {
  constructor(ip, username, password, onPlateDetected, cameraId = null, cameraName = null) {
    this.ip = ip;
    this.username = username;
    this.password = password;
    this.onPlateDetected = onPlateDetected;
    this.cameraId = cameraId;
    this.cameraName = cameraName || ip;
    this.connected = false;
    this.reconnectInterval = null;
    this.eventStream = null;
    this.sessionId = null;
    this.requestId = 0;
    this.axiosInstance = null;
  }

  async connect() {
    console.log(`[CAMERA] Intentando conectar a cámara Dahua en ${this.ip}...`);
    console.log(`[CAMERA] Usando autenticación RPC Dahua (MD5)...`);

    this.axiosInstance = axios.create({
      baseURL: `http://${this.ip}`,
      timeout: 10000
    });

    try {
      await this.login();
      
      await this.attachEvents();
      
      this.startEventStream();
      
      this.connected = true;
      console.log(`[CAMERA] ✓ Conectado exitosamente a ${this.ip}`);
      
    } catch (error) {
      console.error(`[CAMERA] ✗ Error al conectar: ${error.message}`);
      this.scheduleReconnect();
      throw error;
    }
  }

  async login() {
    console.log('[CAMERA] Iniciando login RPC Dahua...');
    
    try {
      const loginUrl = '/RPC2_Login';
      this.requestId++;
      
      const loginRequest1 = {
        method: 'global.login',
        params: {
          userName: this.username,
          password: '',
          clientType: 'Web3.0'
        },
        id: this.requestId
      };

      const response1 = await this.axiosInstance.post(loginUrl, loginRequest1);
      
      if (!response1.data || !response1.data.session) {
        throw new Error('No se recibió session ID en login fase 1');
      }

      this.sessionId = response1.data.session;
      const realm = response1.data.params.realm;
      const random = response1.data.params.random;

      console.log('[CAMERA] Login fase 1 completado, generando hash MD5...');

      const pwdPhrase = `${this.username}:${realm}:${this.password}`;
      const pwdHash = crypto.createHash('md5').update(pwdPhrase).digest('hex').toUpperCase();
      
      const passPhrase = `${this.username}:${random}:${pwdHash}`;
      const passHash = crypto.createHash('md5').update(passPhrase).digest('hex').toUpperCase();

      this.requestId++;
      const loginRequest2 = {
        method: 'global.login',
        params: {
          userName: this.username,
          password: passHash,
          clientType: 'Web3.0',
          authorityType: 'Default',
          passwordType: 'Default'
        },
        session: this.sessionId,
        id: this.requestId
      };

      const response2 = await this.axiosInstance.post(loginUrl, loginRequest2);

      if (response2.data.result === false) {
        throw new Error('Login fase 2 falló: credenciales incorrectas');
      }

      console.log('[CAMERA] ✓ Login RPC exitoso');
      return true;
      
    } catch (error) {
      if (error.response && error.response.status === 401) {
        console.error('[CAMERA] ✗ Credenciales incorrectas (401)');
      } else {
        console.error(`[CAMERA] ✗ Error en login: ${error.message}`);
      }
      throw error;
    }
  }

  async attachEvents() {
    console.log('[CAMERA] Adjuntando eventos LPR...');
    
    try {
      this.requestId++;
      const attachRequest = {
        method: 'eventManager.attach',
        params: {
          codes: ['TrafficJunction']
        },
        session: this.sessionId,
        id: this.requestId
      };

      const response = await this.axiosInstance.post('/RPC2', attachRequest);

      if (response.data.result === false) {
        throw new Error('No se pudo adjuntar evento TrafficJunction');
      }

      console.log('[CAMERA] ✓ Eventos adjuntados correctamente');
      return true;
      
    } catch (error) {
      console.error(`[CAMERA] ✗ Error al adjuntar eventos: ${error.message}`);
      throw error;
    }
  }

  startEventStream() {
    console.log('[CAMERA] Iniciando stream de eventos usando SubscribeNotify.cgi...');
    
    if (!this.sessionId) {
      console.error('[CAMERA] ✗ No hay sessionId, no se puede iniciar stream');
      return;
    }

    const eventUrl = `/SubscribeNotify.cgi?sessionId=${this.sessionId}`;
    
    console.log(`[CAMERA] URL del stream: http://${this.ip}${eventUrl}`);
    
    this.axiosInstance.get(eventUrl, {
      responseType: 'stream',
      timeout: 0
    })
    .then(response => {
      console.log('[CAMERA] ✓ Stream de eventos iniciado (SubscribeNotify)');
      this.eventStream = response.data;
      
      let buffer = '';
      
      this.eventStream.on('data', (chunk) => {
        buffer += chunk.toString();
        
        if (buffer.endsWith('</script>')) {
          this.processEventData(buffer);
          buffer = '';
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
      this.scheduleReconnect();
    });
  }

  processEventData(data) {
    try {
      if (data.includes('TrafficJunction') || data.includes('PlateNumber')) {
        console.log('[CAMERA] ✓ Evento LPR detectado');
        
        const eventData = this.parseEventData(data);
        
        if (eventData) {
          console.log('[CAMERA] Datos parseados:', JSON.stringify(eventData, null, 2));
          
          if (eventData.PlateNumber || eventData.PlateText || eventData.Text) {
            console.log('[CAMERA] ✓ Lectura de patente detectada');
            console.log('[CAMERA] JSON crudo completo:', JSON.stringify(eventData, null, 2));
            
            const normalized = normalizeDahuaEvent(eventData, this.ip);
            
            // Agregar información de la cámara
            normalized.cameraId = this.cameraId;
            normalized.cameraName = this.cameraName;
            normalized.cameraIp = this.ip;
            
            if (this.onPlateDetected) {
              this.onPlateDetected(normalized);
            }
          } else {
            console.log('[CAMERA] ⚠ Evento sin campo de patente. Campos disponibles:', Object.keys(eventData));
          }
        } else {
          console.log('[CAMERA] ⚠ No se pudo parsear el evento');
        }
      }
    } catch (error) {
      console.error('[CAMERA] Error al procesar evento:', error.message);
    }
  }

  parseEventData(data) {
    try {
      const jsonMatch = data.match(/var json=(\{.*\})/);
      if (jsonMatch && jsonMatch[1]) {
        const eventData = JSON.parse(jsonMatch[1]);
        
        if (eventData.params && eventData.params.eventList) {
          for (const event of eventData.params.eventList) {
            if (event.Code === 'TrafficJunction' && event.Data) {
              const trafficData = event.Data;
              
              if (trafficData.TrafficCar && trafficData.TrafficCar.PlateNumber) {
                // Extraer URLs de imágenes
                const imageUrls = {
                  plateImage: trafficData.TrafficCar?.PlateImagePath || trafficData.TrafficCar?.PicUrl,
                  vehicleImage: trafficData.TrafficCar?.VehicleImagePath || trafficData.TrafficCar?.CarImagePath,
                  sceneImage: trafficData.TrafficCar?.SceneImagePath || trafficData.FileUrl
                };
                
                console.log('[CAMERA] URLs de imágenes encontradas:', JSON.stringify(imageUrls, null, 2));
                console.log('[CAMERA] Campos disponibles en TrafficCar:', Object.keys(trafficData.TrafficCar));
                
                return {
                  PlateNumber: trafficData.TrafficCar.PlateNumber,
                  Country: trafficData.TrafficCar.Country || trafficData.CommInfo?.Country,
                  Confidence: trafficData.Object?.Confidence,
                  UTC: trafficData.UTC,
                  LocaleTime: trafficData.LocaleTime,
                  DeviceName: trafficData.TrafficCar.MachineName,
                  Lane: trafficData.Lane,
                  Speed: trafficData.Speed,
                  VehicleColor: trafficData.TrafficCar.VehicleColor,
                  VehicleSize: trafficData.TrafficCar.VehicleSize,
                  PlateColor: trafficData.TrafficCar.PlateColor,
                  Direction: trafficData.JunctionDirection,
                  ImageUrls: imageUrls,
                  rawEvent: trafficData
                };
              }
            }
          }
        }
      }
      
      return null;
    } catch (error) {
      console.error('[CAMERA] Error al parsear evento:', error.message);
      return null;
    }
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
    
    // Agregar información de la cámara
    normalized.cameraId = this.cameraId;
    normalized.cameraName = this.cameraName;
    normalized.cameraIp = this.ip;
    
    if (this.onPlateDetected) {
      this.onPlateDetected(normalized);
    }
  }
}

module.exports = DahuaLPRCamera;
