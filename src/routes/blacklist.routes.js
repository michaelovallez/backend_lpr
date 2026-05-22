const express = require('express');
const router = express.Router();
const blacklistManager = require('../blacklist-manager');

/**
 * GET /api/blacklist/all
 * Obtiene todos los dominios con pedido de secuestro activos
 */
router.get('/all', async (req, res) => {
  try {
    const dominios = await blacklistManager.obtenerTodosDominios();
    
    res.json({
      success: true,
      total: dominios.length,
      dominios: dominios
    });
  } catch (error) {
    console.error('[BLACKLIST-API] Error al obtener dominios:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * GET /api/blacklist/search/:dominio
 * Busca un dominio específico en la blacklist
 */
router.get('/search/:dominio', async (req, res) => {
  try {
    const { dominio } = req.params;
    const resultado = await blacklistManager.buscarEnBlacklist(dominio);
    
    if (resultado) {
      res.json({
        success: true,
        encontrado: true,
        datos: resultado
      });
    } else {
      res.json({
        success: true,
        encontrado: false,
        datos: null
      });
    }
  } catch (error) {
    console.error('[BLACKLIST-API] Error al buscar dominio:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * GET /api/blacklist/stats
 * Obtiene estadísticas de la blacklist
 */
router.get('/stats', (req, res) => {
  try {
    const stats = blacklistManager.getEstadisticas();
    res.json({
      success: true,
      stats: stats
    });
  } catch (error) {
    console.error('[BLACKLIST-API] Error al obtener estadísticas:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

module.exports = router;
