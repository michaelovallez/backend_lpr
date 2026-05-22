-- ============================================
-- OPTIMIZACIÓN DE TABLA pedidos_secuestro
-- Para búsquedas masivas en tiempo real (LPR)
-- VERSIÓN SIMPLE - Compatible con MySQL 8.4
-- ============================================

USE planta_verificadora_db;

-- NOTA: Si algún índice ya existe, comentar esa línea

-- 1. ÍNDICE COMPUESTO (dominio + activo)
-- Índice normal (no único) porque puede haber múltiples pedidos de la misma patente
CREATE INDEX idx_dominio_activo ON pedidos_secuestro (dominio, activo) USING BTREE;

-- 2. ÍNDICE EN CREACION PARA SYNC INCREMENTAL
CREATE INDEX idx_creacion_activo ON pedidos_secuestro (creacion, activo) USING BTREE;

-- 3. AGREGAR COLUMNA UPDATED_AT (comentar si ya existe)
ALTER TABLE pedidos_secuestro 
ADD COLUMN updated_at TIMESTAMP NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP
AFTER creacion;

-- 4. ÍNDICE EN UPDATED_AT
CREATE INDEX idx_updated_at ON pedidos_secuestro (updated_at) USING BTREE;

-- 5. ÍNDICES PARA BÚSQUEDAS HISTÓRICAS

-- Motor
CREATE INDEX idx_motor ON pedidos_secuestro (motor) USING BTREE;

-- Chasis
CREATE INDEX idx_chasis ON pedidos_secuestro (chasis) USING BTREE;

-- Marca + Modelo (búsqueda combinada)
CREATE INDEX idx_marca_modelo ON pedidos_secuestro (marca, modelo) USING BTREE;

-- 6. OPTIMIZAR TABLA
ANALYZE TABLE pedidos_secuestro;

-- 7. VERIFICAR ÍNDICES CREADOS
SHOW INDEX FROM pedidos_secuestro;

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
-- PARA ELIMINAR ÍNDICES (si necesitas rehacer)
-- ============================================
-- DROP INDEX idx_dominio_activo ON pedidos_secuestro;
-- DROP INDEX idx_creacion_activo ON pedidos_secuestro;
-- DROP INDEX idx_updated_at ON pedidos_secuestro;
-- DROP INDEX idx_motor ON pedidos_secuestro;
-- DROP INDEX idx_chasis ON pedidos_secuestro;
-- DROP INDEX idx_marca_modelo ON pedidos_secuestro;
