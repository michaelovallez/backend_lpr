const express = require('express');
const router = express.Router();
const {
  crearHotlist,
  obtenerHotlistActivas,
  obtenerHotlistPorDominio,
  actualizarHotlist,
  eliminarHotlist,
  obtenerEstadisticas
} = require('../hotlist-db');
const {
  agregarAHotlist,
  quitarDeHotlist,
  sincronizarHotlist
} = require('../hotlist-manager');

/**
 * GET /api/hotlist
 * Obtener todas las hotlist activas
 */
router.get('/', async (req, res) => {
  try {
    const hotlists = await obtenerHotlistActivas();
    res.json({
      success: true,
      count: hotlists.length,
      data: hotlists
    });
  } catch (error) {
    console.error('[API] Error al obtener hotlist:', error);
    res.status(500).json({
      success: false,
      error: 'Error al obtener hotlist',
      message: error.message
    });
  }
});

/**
 * GET /api/hotlist/stats
 * Obtener estadísticas de hotlist
 */
router.get('/stats', async (req, res) => {
  try {
    const stats = await obtenerEstadisticas();
    res.json({
      success: true,
      data: stats
    });
  } catch (error) {
    console.error('[API] Error al obtener estadísticas:', error);
    res.status(500).json({
      success: false,
      error: 'Error al obtener estadísticas',
      message: error.message
    });
  }
});

/**
 * GET /api/hotlist/:plate
 * Buscar una patente específica
 */
router.get('/:plate', async (req, res) => {
  try {
    const { plate } = req.params;
    const hotlist = await obtenerHotlistPorDominio(plate);
    
    if (!hotlist) {
      return res.status(404).json({
        success: false,
        error: 'Patente no encontrada en hotlist'
      });
    }

    res.json({
      success: true,
      data: hotlist
    });
  } catch (error) {
    console.error('[API] Error al buscar patente:', error);
    res.status(500).json({
      success: false,
      error: 'Error al buscar patente',
      message: error.message
    });
  }
});

/**
 * POST /api/hotlist
 * Agregar patente a hotlist
 */
router.post('/', async (req, res) => {
  try {
    const { dominio, motivo, creado_por, observaciones, prioridad, expira_en } = req.body;

    // Validaciones
    if (!dominio || !dominio.trim()) {
      return res.status(400).json({
        success: false,
        error: 'El dominio (patente) es obligatorio'
      });
    }

    if (!motivo || !motivo.trim()) {
      return res.status(400).json({
        success: false,
        error: 'El motivo es obligatorio'
      });
    }

    // Validar prioridad
    const prioridadesValidas = ['CRITICA', 'ALTA', 'MEDIA'];
    if (prioridad && !prioridadesValidas.includes(prioridad.toUpperCase())) {
      return res.status(400).json({
        success: false,
        error: 'Prioridad inválida. Debe ser: CRITICA, ALTA o MEDIA'
      });
    }

    // Validar fecha de expiración
    if (expira_en) {
      const expiraDate = new Date(expira_en);
      if (isNaN(expiraDate.getTime())) {
        return res.status(400).json({
          success: false,
          error: 'Fecha de expiración inválida'
        });
      }
      if (expiraDate < new Date()) {
        return res.status(400).json({
          success: false,
          error: 'La fecha de expiración debe ser futura'
        });
      }
    }

    // Crear en PostgreSQL
    const hotlist = await crearHotlist({
      dominio: dominio.trim(),
      motivo: motivo.trim(),
      creado_por: creado_por?.trim() || null,
      observaciones: observaciones?.trim() || null,
      prioridad: prioridad?.toUpperCase() || 'ALTA',
      expira_en: expira_en || null
    });

    // Agregar a Redis
    await agregarAHotlist(hotlist);

    console.log(`[API] ✅ Patente agregada a hotlist: ${hotlist.dominio}`);

    res.status(201).json({
      success: true,
      message: 'Patente agregada a hotlist exitosamente',
      data: hotlist
    });

  } catch (error) {
    console.error('[API] Error al agregar a hotlist:', error);
    
    if (error.message.includes('ya existe')) {
      return res.status(409).json({
        success: false,
        error: error.message
      });
    }

    res.status(500).json({
      success: false,
      error: 'Error al agregar a hotlist',
      message: error.message
    });
  }
});

/**
 * PUT /api/hotlist/:plate
 * Actualizar hotlist
 */
router.put('/:plate', async (req, res) => {
  try {
    const { plate } = req.params;
    const { motivo, observaciones, prioridad, expira_en } = req.body;

    const data = {};
    if (motivo !== undefined) data.motivo = motivo;
    if (observaciones !== undefined) data.observaciones = observaciones;
    if (prioridad !== undefined) data.prioridad = prioridad.toUpperCase();
    if (expira_en !== undefined) data.expira_en = expira_en;

    const hotlist = await actualizarHotlist(plate, data);

    if (!hotlist) {
      return res.status(404).json({
        success: false,
        error: 'Patente no encontrada'
      });
    }

    // Actualizar en Redis
    await agregarAHotlist(hotlist);

    res.json({
      success: true,
      message: 'Hotlist actualizada exitosamente',
      data: hotlist
    });

  } catch (error) {
    console.error('[API] Error al actualizar hotlist:', error);
    res.status(500).json({
      success: false,
      error: 'Error al actualizar hotlist',
      message: error.message
    });
  }
});

/**
 * DELETE /api/hotlist/:plate
 * Quitar patente de hotlist (soft delete)
 */
router.delete('/:plate', async (req, res) => {
  try {
    const { plate } = req.params;

    const hotlist = await eliminarHotlist(plate);

    if (!hotlist) {
      return res.status(404).json({
        success: false,
        error: 'Patente no encontrada'
      });
    }

    // Quitar de Redis
    await quitarDeHotlist(plate);

    console.log(`[API] ✅ Patente quitada de hotlist: ${plate}`);

    res.json({
      success: true,
      message: 'Patente quitada de hotlist exitosamente',
      data: hotlist
    });

  } catch (error) {
    console.error('[API] Error al quitar de hotlist:', error);
    res.status(500).json({
      success: false,
      error: 'Error al quitar de hotlist',
      message: error.message
    });
  }
});

/**
 * POST /api/hotlist/sync
 * Forzar sincronización manual
 */
router.post('/sync', async (req, res) => {
  try {
    const count = await sincronizarHotlist();
    res.json({
      success: true,
      message: 'Sincronización completada',
      count
    });
  } catch (error) {
    console.error('[API] Error en sincronización:', error);
    res.status(500).json({
      success: false,
      error: 'Error en sincronización',
      message: error.message
    });
  }
});

module.exports = router;
