-- Agregar campo direccion a la tabla lpr_reads
-- Este campo almacenará la dirección del pórtico donde se realizó la detección
-- Evita tener que hacer JOIN con la tabla cameras en cada consulta

ALTER TABLE lpr_reads 
ADD COLUMN IF NOT EXISTS direccion VARCHAR(255);

-- Crear índice para búsquedas por dirección
CREATE INDEX IF NOT EXISTS idx_lpr_reads_direccion ON lpr_reads(direccion);

-- Actualizar registros existentes con la dirección de sus cámaras
UPDATE lpr_reads lr
SET direccion = c.direccion
FROM cameras c
WHERE lr.camera_id = c.id
AND lr.direccion IS NULL;

COMMENT ON COLUMN lpr_reads.direccion IS 'Dirección del pórtico donde se realizó la detección';
