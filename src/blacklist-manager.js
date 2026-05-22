const mysql = require('mysql2/promise');
const { redis } = require('./redis-client');

// Pool de conexiones a MySQL remoto
let mysqlPool = null;

// Estado de sincronización
let lastSyncTimestamp = null;
let lastFullSync = null;
let syncInterval = null;
let isInitialized = false;

// Estadísticas
const stats = {
  totalRegistros: 0,
  ultimaSync: null,
  erroresConsecutivos: 0,
  ultimoError: null
};

/**
 * Inicializar pool de conexiones MySQL
 */
function initMySQLPool() {
  if (mysqlPool) return mysqlPool;

  mysqlPool = mysql.createPool({
    host: process.env.MYSQL_HOST,
    port: parseInt(process.env.MYSQL_PORT) || 3312,
    user: process.env.MYSQL_USER,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE || 'planta_verificadora_db',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 0,
    timezone: '+00:00'
  });

  console.log('[BLACKLIST] ✅ Pool MySQL inicializado');
  return mysqlPool;
}

/**
 * Normalizar dominio (patente)
 * Quita espacios, guiones, puntos y convierte a mayúsculas
 */
function normalizarDominio(dominio) {
  if (!dominio) return '';
  return dominio
    .toString()
    .toUpperCase()
    .replace(/\s/g, '')
    .replace(/-/g, '')
    .replace(/\./g, '')
    .replace(/,/g, '');
}

/**
 * Cargar blacklist completa en Redis
 */
async function cargarBlacklistCompleta() {
  const pool = initMySQLPool();
  
  try {
    console.log('[BLACKLIST] 🔄 Iniciando carga completa...');
    
    const [rows] = await pool.query(`
      SELECT 
        id,
        dominio,
        vehiculo,
        marca,
        modelo,
        color,
        motor,
        chasis,
        denuncia,
        delito,
        dependencia,
        fecha_denuncia,
        creacion
      FROM pedidos_secuestro
      WHERE activo = 1
      ORDER BY creacion DESC
    `);

    console.log(`[BLACKLIST] 📦 Obtenidos ${rows.length} registros de MySQL`);

    // Limpiar blacklist anterior en Redis
    const existingKeys = await redis.keys('blacklist:*');
    if (existingKeys.length > 0) {
      await redis.del(...existingKeys);
      console.log(`[BLACKLIST] 🗑️  Eliminadas ${existingKeys.length} claves antiguas`);
    }

    // Cargar en Redis
    const pipeline = redis.pipeline();
    let cargados = 0;

    for (const row of rows) {
      const dominioNorm = normalizarDominio(row.dominio);
      if (!dominioNorm) continue;

      // Agregar a set de patentes
      pipeline.sadd('blacklist:plates', dominioNorm);

      // Guardar datos completos
      pipeline.hset(`blacklist:${dominioNorm}`, {
        id: row.id.toString(),
        dominio: row.dominio,
        dominio_normalizado: dominioNorm,
        vehiculo: row.vehiculo || '',
        marca: row.marca || '',
        modelo: row.modelo || '',
        color: row.color || '',
        motor: row.motor || '',
        chasis: row.chasis || '',
        denuncia: row.denuncia || '',
        delito: row.delito || '',
        dependencia: row.dependencia || '',
        fecha_denuncia: row.fecha_denuncia ? row.fecha_denuncia.toISOString().split('T')[0] : '',
        creacion: row.creacion ? row.creacion.toISOString() : ''
      });

      cargados++;
    }

    await pipeline.exec();

    // Actualizar estadísticas
    stats.totalRegistros = cargados;
    stats.ultimaSync = new Date();
    stats.erroresConsecutivos = 0;
    stats.ultimoError = null;
    lastFullSync = new Date();
    lastSyncTimestamp = new Date();

    console.log(`[BLACKLIST] ✅ Carga completa finalizada: ${cargados} registros`);
    return cargados;

  } catch (error) {
    stats.erroresConsecutivos++;
    stats.ultimoError = error.message;
    console.error('[BLACKLIST] ❌ Error en carga completa:', error);
    throw error;
  }
}

/**
 * Sincronización incremental (solo cambios recientes)
 */
async function sincronizarBlacklist() {
  const pool = initMySQLPool();
  
  try {
    if (!lastSyncTimestamp) {
      // Si no hay timestamp, hacer carga completa
      return await cargarBlacklistCompleta();
    }

    const fechaSync = lastSyncTimestamp.toISOString().replace('T', ' ').substring(0, 19);
    
    // Obtener registros nuevos o modificados
    const [rows] = await pool.query(`
      SELECT 
        id,
        dominio,
        vehiculo,
        marca,
        modelo,
        color,
        motor,
        chasis,
        denuncia,
        delito,
        dependencia,
        fecha_denuncia,
        creacion,
        activo
      FROM pedidos_secuestro
      WHERE (creacion > ? OR updated_at > ?)
      ORDER BY creacion DESC
    `, [fechaSync, fechaSync]);

    if (rows.length === 0) {
      console.log('[BLACKLIST] ℹ️  Sin cambios desde última sincronización');
      return 0;
    }

    console.log(`[BLACKLIST] 🔄 Sincronizando ${rows.length} cambios...`);

    const pipeline = redis.pipeline();
    let actualizados = 0;
    let eliminados = 0;

    for (const row of rows) {
      const dominioNorm = normalizarDominio(row.dominio);
      if (!dominioNorm) continue;

      if (row.activo === 1) {
        // Agregar o actualizar
        pipeline.sadd('blacklist:plates', dominioNorm);
        pipeline.hset(`blacklist:${dominioNorm}`, {
          id: row.id.toString(),
          dominio: row.dominio,
          dominio_normalizado: dominioNorm,
          vehiculo: row.vehiculo || '',
          marca: row.marca || '',
          modelo: row.modelo || '',
          color: row.color || '',
          motor: row.motor || '',
          chasis: row.chasis || '',
          denuncia: row.denuncia || '',
          delito: row.delito || '',
          dependencia: row.dependencia || '',
          fecha_denuncia: row.fecha_denuncia ? row.fecha_denuncia.toISOString().split('T')[0] : '',
          creacion: row.creacion ? row.creacion.toISOString() : ''
        });
        actualizados++;
      } else {
        // Eliminar (activo = 0)
        pipeline.srem('blacklist:plates', dominioNorm);
        pipeline.del(`blacklist:${dominioNorm}`);
        eliminados++;
      }
    }

    await pipeline.exec();

    // Actualizar estadísticas
    const totalPlates = await redis.scard('blacklist:plates');
    stats.totalRegistros = totalPlates;
    stats.ultimaSync = new Date();
    stats.erroresConsecutivos = 0;
    stats.ultimoError = null;
    lastSyncTimestamp = new Date();

    console.log(`[BLACKLIST] ✅ Sincronización completada: ${actualizados} actualizados, ${eliminados} eliminados. Total: ${totalPlates}`);
    return actualizados + eliminados;

  } catch (error) {
    stats.erroresConsecutivos++;
    stats.ultimoError = error.message;
    console.error('[BLACKLIST] ❌ Error en sincronización:', error);
    
    // Si hay muchos errores consecutivos, intentar carga completa
    if (stats.erroresConsecutivos >= 3) {
      console.log('[BLACKLIST] ⚠️  Demasiados errores, intentando carga completa...');
      return await cargarBlacklistCompleta();
    }
    
    throw error;
  }
}

/**
 * Buscar patente en blacklist (búsqueda ultra-rápida)
 */
async function buscarEnBlacklist(dominio) {
  try {
    const dominioNorm = normalizarDominio(dominio);
    if (!dominioNorm) return null;

    // Verificar si existe en el set (O(1))
    const existe = await redis.sismember('blacklist:plates', dominioNorm);
    if (!existe) return null;

    // Obtener datos completos
    const datos = await redis.hgetall(`blacklist:${dominioNorm}`);
    if (!datos || Object.keys(datos).length === 0) return null;

    return datos;
  } catch (error) {
    console.error('[BLACKLIST] Error al buscar patente:', error);
    return null;
  }
}

/**
 * Buscar múltiples patentes en batch
 */
async function buscarPatentesEnBatch(patentes) {
  try {
    if (!patentes || patentes.length === 0) return [];

    const pipeline = redis.pipeline();
    const patentesNorm = patentes.map(normalizarDominio);

    // Verificar existencia de todas las patentes
    patentesNorm.forEach(p => {
      if (p) pipeline.sismember('blacklist:plates', p);
    });

    const resultados = await pipeline.exec();
    const encontradas = [];

    for (let i = 0; i < resultados.length; i++) {
      const [err, existe] = resultados[i];
      if (!err && existe) {
        const datos = await redis.hgetall(`blacklist:${patentesNorm[i]}`);
        if (datos && Object.keys(datos).length > 0) {
          encontradas.push({
            patente: patentes[i],
            encontrada: true,
            datos
          });
        }
      }
    }

    return encontradas;
  } catch (error) {
    console.error('[BLACKLIST] Error en búsqueda batch:', error);
    return [];
  }
}

/**
 * Iniciar sincronización automática
 */
function iniciarSincronizacion() {
  if (isInitialized) {
    console.log('[BLACKLIST] ⚠️  Sincronización ya está activa');
    return;
  }

  const intervalo = parseInt(process.env.BLACKLIST_SYNC_INTERVAL) || 30000;
  
  // Carga inicial
  cargarBlacklistCompleta()
    .then(() => {
      console.log('[BLACKLIST] ✅ Carga inicial completada');
      
      // Programar sincronizaciones periódicas
      syncInterval = setInterval(async () => {
        try {
          await sincronizarBlacklist();
        } catch (error) {
          console.error('[BLACKLIST] Error en sincronización periódica:', error);
        }
      }, intervalo);

      // Sincronización completa cada 1 hora
      setInterval(async () => {
        console.log('[BLACKLIST] 🔄 Sincronización completa programada...');
        try {
          await cargarBlacklistCompleta();
        } catch (error) {
          console.error('[BLACKLIST] Error en sincronización completa:', error);
        }
      }, 3600000); // 1 hora

      isInitialized = true;
      console.log(`[BLACKLIST] ✅ Sincronización automática iniciada (cada ${intervalo}ms)`);
    })
    .catch(error => {
      console.error('[BLACKLIST] ❌ Error en carga inicial:', error);
    });
}

/**
 * Detener sincronización
 */
function detenerSincronizacion() {
  if (syncInterval) {
    clearInterval(syncInterval);
    syncInterval = null;
    isInitialized = false;
    console.log('[BLACKLIST] ⏹️  Sincronización detenida');
  }
}

/**
 * Obtener estadísticas
 */
function getEstadisticas() {
  return {
    ...stats,
    isInitialized,
    lastFullSync,
    lastSyncTimestamp
  };
}

/**
 * Obtener todos los dominios de la blacklist
 */
async function obtenerTodosDominios() {
  try {
    // Obtener todos los dominios del set
    const dominios = await redis.smembers('blacklist:plates');
    
    if (!dominios || dominios.length === 0) {
      return [];
    }

    // Obtener datos completos de cada dominio
    const pipeline = redis.pipeline();
    dominios.forEach(dominio => {
      pipeline.hgetall(`blacklist:${dominio}`);
    });

    const resultados = await pipeline.exec();
    const listado = [];

    resultados.forEach(([err, datos]) => {
      if (!err && datos && Object.keys(datos).length > 0) {
        listado.push(datos);
      }
    });

    // Ordenar por fecha de creación (más recientes primero)
    listado.sort((a, b) => {
      const dateA = new Date(a.creacion || 0);
      const dateB = new Date(b.creacion || 0);
      return dateB - dateA;
    });

    return listado;
  } catch (error) {
    console.error('[BLACKLIST] Error al obtener todos los dominios:', error);
    return [];
  }
}

/**
 * Cerrar conexiones
 */
async function cerrarConexiones() {
  detenerSincronizacion();
  if (mysqlPool) {
    await mysqlPool.end();
    console.log('[BLACKLIST] ✅ Pool MySQL cerrado');
  }
}

module.exports = {
  normalizarDominio,
  cargarBlacklistCompleta,
  sincronizarBlacklist,
  buscarEnBlacklist,
  buscarPatentesEnBatch,
  obtenerTodosDominios,
  iniciarSincronizacion,
  detenerSincronizacion,
  getEstadisticas,
  cerrarConexiones
};
