-- Agregar campo is_test a la tabla lpr_reads
-- Este campo permite identificar eventos generados para pruebas/simulación
-- del sistema vs eventos reales de cámaras

ALTER TABLE lpr_reads 
ADD COLUMN IF NOT EXISTS is_test BOOLEAN DEFAULT false;

-- Crear índice para filtrar eventos de prueba
CREATE INDEX IF NOT EXISTS idx_lpr_reads_is_test ON lpr_reads(is_test);

-- Comentario en la columna
COMMENT ON COLUMN lpr_reads.is_test IS 'Indica si el evento fue generado para pruebas (true) o es una detección real de cámara (false)';
