const { redis } = require('./redis-client');
const {
  obtenerHotlistActivas,
  limpiarExpirados
} = require('./hotlist-db');
const { normalizarDominio } = require('./blacklist-manager');

let cleanupInterval = null;
let isInitialized = false;

// Estadísticas
const stats = {
  totalActivas: 0,
  ultimaSync: null,
  ultimaLimpieza: null
};

/**
 * Sincronizar hotlist de PostgreSQL a Redis
 */
async function sincronizarHotlist() {
  try {
    console.log('[HOTLIST] 🔄 Sincronizando con PostgreSQL...');

    // Obtener todas las hotlist activas
    const hotlists = await obtenerHotlistActivas();

    // Limpiar hotlist anterior en Redis
    const existingKeys = await redis.keys('hotlist:*');
    if (existingKeys.length > 0) {
      await redis.del(...existingKeys);
    }

    // Cargar en Redis
    const pipeline = redis.pipeline();
    let cargados = 0;

    for (const item of hotlists) {
      const dominioNorm = normalizarDominio(item.dominio);
      if (!dominioNorm) continue;

      // Agregar a set de patentes
      pipeline.sadd('hotlist:plates', dominioNorm);

      // Guardar datos completos
      pipeline.hset(`hotlist:${dominioNorm}`, {
        id: item.id.toString(),
        dominio: item.dominio,
        dominio_normalizado: dominioNorm,
        motivo: item.motivo || '',
        creado_por: item.creado_por || '',
        observaciones: item.observaciones || '',
        prioridad: item.prioridad || 'ALTA',
        expira_en: item.expira_en ? item.expira_en.toISOString() : '',
        created_at: item.created_at ? item.created_at.toISOString() : ''
      });

      cargados++;
    }

    await pipeline.exec();

    // Actualizar estadísticas
    stats.totalActivas = cargados;
    stats.ultimaSync = new Date();

    console.log(`[HOTLIST] ✅ Sincronización completada: ${cargados} registros`);
    return cargados;

  } catch (error) {
    console.error('[HOTLIST] ❌ Error en sincronización:', error);
    throw error;
  }
}

/**
 * Agregar patente a hotlist en Redis
 */
async function agregarAHotlist(data) {
  try {
    const dominioNorm = normalizarDominio(data.dominio);
    if (!dominioNorm) {
      throw new Error('Dominio inválido');
    }

    // Agregar a set
    await redis.sadd('hotlist:plates', dominioNorm);

    // Guardar datos
    await redis.hset(`hotlist:${dominioNorm}`, {
      id: data.id.toString(),
      dominio: data.dominio,
      dominio_normalizado: dominioNorm,
      motivo: data.motivo || '',
      creado_por: data.creado_por || '',
      observaciones: data.observaciones || '',
      prioridad: data.prioridad || 'ALTA',
      expira_en: data.expira_en ? new Date(data.expira_en).toISOString() : '',
      created_at: data.created_at ? new Date(data.created_at).toISOString() : new Date().toISOString()
    });

    console.log(`[HOTLIST] ✅ Patente agregada a Redis: ${data.dominio}`);
    return true;
  } catch (error) {
    console.error('[HOTLIST] Error al agregar a Redis:', error);
    throw error;
  }
}

/**
 * Quitar patente de hotlist en Redis
 */
async function quitarDeHotlist(dominio) {
  try {
    const dominioNorm = normalizarDominio(dominio);
    if (!dominioNorm) return false;

    await redis.srem('hotlist:plates', dominioNorm);
    await redis.del(`hotlist:${dominioNorm}`);

    console.log(`[HOTLIST] ✅ Patente quitada de Redis: ${dominio}`);
    return true;
  } catch (error) {
    console.error('[HOTLIST] Error al quitar de Redis:', error);
    throw error;
  }
}

/**
 * Buscar patente en hotlist (búsqueda ultra-rápida)
 */
async function buscarEnHotlist(dominio) {
  try {
    const dominioNorm = normalizarDominio(dominio);
    if (!dominioNorm) return null;

    // Verificar si existe en el set (O(1))
    const existe = await redis.sismember('hotlist:plates', dominioNorm);
    if (!existe) return null;

    // Obtener datos completos
    const datos = await redis.hgetall(`hotlist:${dominioNorm}`);
    if (!datos || Object.keys(datos).length === 0) return null;

    // Verificar si expiró
    if (datos.expira_en) {
      const expiraEn = new Date(datos.expira_en);
      if (expiraEn < new Date()) {
        console.log(`[HOTLIST] ⚠️  Patente expirada: ${dominio}`);
        return null;
      }
    }

    return datos;
  } catch (error) {
    console.error('[HOTLIST] Error al buscar patente:', error);
    return null;
  }
}

/**
 * Limpiar registros expirados
 */
async function limpiarRegistrosExpirados() {
  try {
    console.log('[HOTLIST] 🧹 Limpiando registros expirados...');

    // Limpiar en PostgreSQL
    const expirados = await limpiarExpirados();
    
    if (expirados.length > 0) {
      console.log(`[HOTLIST] 🗑️  ${expirados.length} registros expirados en PostgreSQL`);
      
      // Quitar de Redis
      for (const item of expirados) {
        await quitarDeHotlist(item.dominio);
      }
    }

    stats.ultimaLimpieza = new Date();
    console.log('[HOTLIST] ✅ Limpieza completada');
    return expirados.length;

  } catch (error) {
    console.error('[HOTLIST] ❌ Error en limpieza:', error);
    throw error;
  }
}

/**
 * Iniciar sincronización y limpieza automática
 */
function iniciarSincronizacion() {
  if (isInitialized) {
    console.log('[HOTLIST] ⚠️  Sincronización ya está activa');
    return;
  }

  const cleanupIntervalo = parseInt(process.env.HOTLIST_CLEANUP_INTERVAL) || 3600000;

  // Sincronización inicial
  sincronizarHotlist()
    .then(() => {
      console.log('[HOTLIST] ✅ Sincronización inicial completada');

      // Limpieza periódica de expirados
      cleanupInterval = setInterval(async () => {
        try {
          await limpiarRegistrosExpirados();
          await sincronizarHotlist();
        } catch (error) {
          console.error('[HOTLIST] Error en limpieza periódica:', error);
        }
      }, cleanupIntervalo);

      isInitialized = true;
      console.log(`[HOTLIST] ✅ Limpieza automática iniciada (cada ${cleanupIntervalo}ms)`);
    })
    .catch(error => {
      console.error('[HOTLIST] ❌ Error en sincronización inicial:', error);
    });
}

/**
 * Detener sincronización
 */
function detenerSincronizacion() {
  if (cleanupInterval) {
    clearInterval(cleanupInterval);
    cleanupInterval = null;
    isInitialized = false;
    console.log('[HOTLIST] ⏹️  Sincronización detenida');
  }
}

/**
 * Obtener estadísticas
 */
function getEstadisticas() {
  return {
    ...stats,
    isInitialized
  };
}

module.exports = {
  sincronizarHotlist,
  agregarAHotlist,
  quitarDeHotlist,
  buscarEnHotlist,
  limpiarRegistrosExpirados,
  iniciarSincronizacion,
  detenerSincronizacion,
  getEstadisticas
};
