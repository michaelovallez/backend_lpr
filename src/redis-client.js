const Redis = require('ioredis');

// Configuración de Redis
const redisConfig = {
  host: process.env.REDIS_HOST || 'localhost',
  port: parseInt(process.env.REDIS_PORT) || 6379,
  password: process.env.REDIS_PASSWORD || undefined,
  retryStrategy: (times) => {
    const delay = Math.min(times * 50, 2000);
    console.log(`[REDIS] Reintentando conexión en ${delay}ms (intento ${times})`);
    return delay;
  },
  maxRetriesPerRequest: 3,
  enableReadyCheck: true,
  lazyConnect: false,
};

// Crear cliente Redis
const redis = new Redis(redisConfig);

// Event handlers
redis.on('connect', () => {
  console.log('[REDIS] ✅ Conectado exitosamente');
});

redis.on('ready', () => {
  console.log('[REDIS] ✅ Listo para recibir comandos');
});

redis.on('error', (err) => {
  console.error('[REDIS] ❌ Error de conexión:', err.message);
});

redis.on('close', () => {
  console.log('[REDIS] ⚠️  Conexión cerrada');
});

redis.on('reconnecting', () => {
  console.log('[REDIS] 🔄 Reconectando...');
});

// Función para verificar conexión
async function checkConnection() {
  try {
    const pong = await redis.ping();
    return pong === 'PONG';
  } catch (error) {
    console.error('[REDIS] Error al verificar conexión:', error);
    return false;
  }
}

// Función para obtener estadísticas
async function getStats() {
  try {
    const info = await redis.info('memory');
    const dbSize = await redis.dbsize();
    
    // Parsear memoria usada
    const memoryMatch = info.match(/used_memory_human:(.+)/);
    const memoryUsed = memoryMatch ? memoryMatch[1].trim() : 'N/A';
    
    return {
      connected: redis.status === 'ready',
      dbSize,
      memoryUsed,
      status: redis.status
    };
  } catch (error) {
    console.error('[REDIS] Error al obtener estadísticas:', error);
    return {
      connected: false,
      dbSize: 0,
      memoryUsed: 'N/A',
      status: 'error'
    };
  }
}

// Función para limpiar todas las claves (usar con cuidado)
async function flushAll() {
  try {
    await redis.flushall();
    console.log('[REDIS] ✅ Todas las claves eliminadas');
    return true;
  } catch (error) {
    console.error('[REDIS] Error al limpiar:', error);
    return false;
  }
}

// Función para cerrar conexión
async function closeConnection() {
  try {
    await redis.quit();
    console.log('[REDIS] ✅ Conexión cerrada correctamente');
  } catch (error) {
    console.error('[REDIS] Error al cerrar conexión:', error);
    redis.disconnect();
  }
}

module.exports = {
  redis,
  checkConnection,
  getStats,
  flushAll,
  closeConnection
};
