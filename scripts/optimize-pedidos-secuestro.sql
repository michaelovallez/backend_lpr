-- ============================================
-- OPTIMIZACIÓN DE TABLA pedidos_secuestro
-- Para búsquedas masivas en tiempo real (LPR)
-- ============================================

USE planta_verificadora_db;

-- 1. ÍNDICE COMPUESTO (dominio + activo)
-- Este índice permite búsquedas rápidas por patente activa
-- Crear índice normal (no único) porque puede haber registros con dominio 'SIN DATOS'
ALTER TABLE `pedidos_secuestro` 
ADD INDEX IF NOT EXISTS `idx_dominio_activo` (`dominio`, `activo`) USING BTREE
COMMENT 'Índice para búsqueda rápida de patentes activas';

-- 2. ÍNDICE EN CREACION PARA SYNC INCREMENTAL
-- Para obtener solo registros nuevos desde última sincronización
ALTER TABLE `pedidos_secuestro` 
ADD INDEX IF NOT EXISTS `idx_creacion_activo` (`creacion`, `activo`) USING BTREE
COMMENT 'Índice para sincronización incremental';

-- 3. AGREGAR COLUMNA UPDATED_AT (si no existe)
-- Para trackear modificaciones
ALTER TABLE `pedidos_secuestro` 
ADD COLUMN `updated_at` TIMESTAMP NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP
AFTER `creacion`;

-- 4. ÍNDICE EN UPDATED_AT
ALTER TABLE `pedidos_secuestro` 
ADD INDEX IF NOT EXISTS `idx_updated_at` (`updated_at`) USING BTREE
COMMENT 'Índice para detectar modificaciones';

-- 5. ÍNDICES PARA BÚSQUEDAS HISTÓRICAS
-- Motor
ALTER TABLE `pedidos_secuestro` 
ADD INDEX IF NOT EXISTS `idx_motor` (`motor`) USING BTREE
COMMENT 'Índice para búsqueda por motor';

-- Chasis
ALTER TABLE `pedidos_secuestro` 
ADD INDEX IF NOT EXISTS `idx_chasis` (`chasis`) USING BTREE
COMMENT 'Índice para búsqueda por chasis';

-- Marca + Modelo (búsqueda combinada)
ALTER TABLE `pedidos_secuestro` 
ADD INDEX IF NOT EXISTS `idx_marca_modelo` (`marca`, `modelo`) USING BTREE
COMMENT 'Índice para búsqueda por marca y modelo';

-- 6. OPTIMIZAR TABLA
ANALYZE TABLE `pedidos_secuestro`;

-- 7. VERIFICAR ÍNDICES CREADOS
SHOW INDEX FROM `pedidos_secuestro`;

-- 8. ESTADÍSTICAS DE LA TABLA
SELECT 
  table_name AS 'Tabla',
  ROUND(((data_length + index_length) / 1024 / 1024), 2) AS 'Tamaño (MB)',
  table_rows AS 'Filas Estimadas',
  ROUND((index_length / 1024 / 1024), 2) AS 'Tamaño Índices (MB)'
FROM information_schema.TABLES
WHERE table_schema = 'planta_verificadora_db'
  AND table_name = 'pedidos_secuestro';

-- ============================================
-- QUERIES DE PRUEBA (para verificar rendimiento)
-- ============================================

-- Test 1: Búsqueda por dominio (debe usar idx_dominio_activo)
EXPLAIN SELECT * FROM pedidos_secuestro WHERE dominio = 'ABC123' AND activo = 1;

-- Test 2: Sincronización incremental (debe usar idx_creacion_activo)
EXPLAIN SELECT * FROM pedidos_secuestro 
WHERE activo = 1 AND creacion > '2026-04-27 00:00:00'
ORDER BY creacion DESC;

-- Test 3: Búsqueda por motor (debe usar idx_motor)
EXPLAIN SELECT * FROM pedidos_secuestro WHERE motor = 'ABC123456';

-- Test 4: Búsqueda por chasis (debe usar idx_chasis)
EXPLAIN SELECT * FROM pedidos_secuestro WHERE chasis = 'XYZ789012';

-- ============================================
-- NOTAS DE EJECUCIÓN
-- ============================================
-- 1. Ejecutar este script en la base de datos MySQL remota
-- 2. Verificar que los índices se crearon correctamente
-- 3. Los índices UNIQUE pueden fallar si hay duplicados
--    En ese caso, limpiar duplicados primero:
--    
--    SELECT dominio, activo, COUNT(*) as duplicados
--    FROM pedidos_secuestro
--    GROUP BY dominio, activo
--    HAVING COUNT(*) > 1;
