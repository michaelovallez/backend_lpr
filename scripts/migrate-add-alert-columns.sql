-- Migración: Agregar columnas de alerta a lpr_reads
-- Fecha: 2026-04-27

-- Agregar columnas si no existen
DO $$ 
BEGIN
    -- Agregar alert_type
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'lpr_reads' AND column_name = 'alert_type'
    ) THEN
        ALTER TABLE lpr_reads ADD COLUMN alert_type VARCHAR(20);
        RAISE NOTICE 'Columna alert_type agregada';
    ELSE
        RAISE NOTICE 'Columna alert_type ya existe';
    END IF;

    -- Agregar alert_data
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'lpr_reads' AND column_name = 'alert_data'
    ) THEN
        ALTER TABLE lpr_reads ADD COLUMN alert_data JSONB;
        RAISE NOTICE 'Columna alert_data agregada';
    ELSE
        RAISE NOTICE 'Columna alert_data ya existe';
    END IF;
END $$;

-- Crear índice en alert_type
CREATE INDEX IF NOT EXISTS idx_lpr_reads_alert_type 
ON lpr_reads(alert_type) 
WHERE alert_type IS NOT NULL;

-- Verificar
SELECT column_name, data_type 
FROM information_schema.columns 
WHERE table_name = 'lpr_reads' 
ORDER BY ordinal_position;
