https://windsurf.com/conversation-share/8bdc2775-e5cd-445e-ad88-c0a1e250d3ef
# LPR Dahua Integration - Prueba Mínima Funcional

Prueba mínima funcional para integrar una cámara LPR Dahua por IP con Node.js, PostgreSQL y Docker.

## 📁 Estructura del Proyecto

```
backend_lpr/
├── docker-compose.yml
├── Dockerfile
├── package.json
├── .env.example
├── .gitignore
├── README.md
└── src/
    ├── index.js        # Servidor principal y endpoints HTTP
    ├── camera.js       # Integración con cámara Dahua
    ├── db.js           # Conexión y operaciones con PostgreSQL
    └── normalizer.js   # Normalización de eventos LPR
```

## 🚀 Inicio Rápido

### 1. Configurar Variables de Entorno

Copia el archivo de ejemplo y configura tus credenciales:

```bash
cp .env.example .env
```

Edita `.env` con los datos de tu cámara:

```env
PORT=3000
DB_HOST=db
DB_PORT=5432
DB_NAME=lpr_test
DB_USER=postgres
DB_PASSWORD=postgres
CAMERA_IP=192.168.1.108
CAMERA_USER=admin
CAMERA_PASSWORD=admin123
```

### 2. Levantar el Proyecto

```bash
docker compose up --build
```

La aplicación estará disponible en `http://localhost:3000`

### 3. Verificar que Funciona

**Verificar salud del sistema:**
```bash
curl http://localhost:3000/health
```

**Consultar últimas lecturas:**
```bash
curl http://localhost:3000/reads
```

**Simular una lectura (útil para pruebas):**
```bash
curl -X POST http://localhost:3000/simulate \
  -H "Content-Type: application/json" \
  -d '{"plate": "ABC123"}'
```

## 📊 Base de Datos

### Estructura de la Tabla `lpr_reads`

| Campo | Tipo | Descripción |
|-------|------|-------------|
| id | SERIAL | ID autoincremental |
| plate | VARCHAR(20) | Patente detectada |
| country | VARCHAR(10) | País de la patente |
| confidence | NUMERIC(5,2) | Confianza de la lectura (0-100) |
| timestamp | TIMESTAMP | Momento de la detección |
| camera_ip | VARCHAR(50) | IP de la cámara |
| camera_name | VARCHAR(100) | Nombre de la cámara |
| direction | VARCHAR(20) | Dirección (Entry/Exit) |
| vehicle_color | VARCHAR(50) | Color del vehículo |
| vehicle_type | VARCHAR(50) | Tipo de vehículo |
| raw_event | JSONB | Evento completo en JSON |
| created_at | TIMESTAMP | Momento de inserción en DB |

### Conectarse Directamente a PostgreSQL

```bash
docker exec -it lpr_postgres psql -U postgres -d lpr_test
```

Consultas útiles:

```sql
-- Ver todas las lecturas
SELECT id, plate, confidence, timestamp, camera_ip FROM lpr_reads ORDER BY timestamp DESC;

-- Contar lecturas por patente
SELECT plate, COUNT(*) as count FROM lpr_reads GROUP BY plate ORDER BY count DESC;

-- Ver evento crudo completo
SELECT raw_event FROM lpr_reads WHERE id = 1;
```

## 🎥 Integración con Cámara Dahua

### Endpoints Probados

La implementación intenta conectarse usando el endpoint estándar de Dahua:

```
/cgi-bin/eventManager.cgi?action=attach&codes=[TrafficJunction]
```

### Alternativas según Firmware

Si tu cámara usa un firmware diferente, prueba estos endpoints alternativos en `src/camera.js`:

```javascript
// Opción 1: Event Manager con todos los eventos
/cgi-bin/eventManager.cgi?action=attach&codes=[All]

// Opción 2: Snap Manager
/cgi-bin/snapManager.cgi?action=attachFileProc&Flags[0]=Event&Events=[TrafficJunction]

// Opción 3: Intelligent Traffic
/cgi-bin/ITC/TrafficEvent?action=attach
```

### Formato de Eventos Esperado

La cámara Dahua típicamente envía eventos en este formato:

```
Code=TrafficJunction;action=Start;index=0;PlateNumber=ABC123;Country=ARG;Confidence=95.5;UTC=1234567890
```

El normalizador extrae estos campos automáticamente.

### Logs de Conexión

Cuando la aplicación se conecta a la cámara, verás logs como:

```
[CAMERA] Intentando conectar a cámara Dahua en 192.168.1.108...
[CAMERA] Probando conexión con la cámara...
[CAMERA] ✓ Cámara respondió correctamente
[CAMERA] ✓ Stream de eventos iniciado
```

### Reconexión Automática

Si la conexión se pierde, la aplicación intentará reconectar automáticamente cada 10 segundos.

## 🧪 Modo de Prueba (Sin Cámara)

Si no tienes acceso a una cámara física, puedes usar el endpoint de simulación:

```bash
# Simular lectura con patente por defecto
curl -X POST http://localhost:3000/simulate

# Simular lectura con patente específica
curl -X POST http://localhost:3000/simulate \
  -H "Content-Type: application/json" \
  -d '{"plate": "XYZ789"}'
```

Esto generará un evento simulado que:
- Se mostrará en consola como JSON
- Se guardará en la base de datos
- Aparecerá en `GET /reads`

## 📝 Logs y Debugging

### Ver Logs en Tiempo Real

```bash
# Logs de la aplicación
docker logs -f lpr_app

# Logs de PostgreSQL
docker logs -f lpr_postgres
```

### Interpretación de Logs

**Conexión exitosa:**
```
[DB] ✓ Conexión exitosa a PostgreSQL
[CAMERA] ✓ Conectado exitosamente a 192.168.1.108
[CAMERA] ✓ Stream de eventos iniciado
```

**Lectura detectada:**
```
========================================
🚗 NUEVA LECTURA DE PATENTE DETECTADA
========================================
{
  "plate": "ABC123",
  "country": "ARG",
  "confidence": 95.5,
  ...
}
========================================
[DB] ✓ Lectura guardada con ID: 1
```

**Errores comunes:**
```
[CAMERA] Conexión rechazada. Verificar IP y que la cámara esté encendida.
[CAMERA] Timeout. La cámara no responde.
[CAMERA] Error HTTP 401: Unauthorized (credenciales incorrectas)
```

## 🔧 Troubleshooting

### La cámara no se conecta

1. Verifica que la IP sea correcta: `ping 192.168.1.108`
2. Verifica credenciales en `.env`
3. Accede a la cámara desde el navegador: `http://192.168.1.108`
4. Revisa los logs: `docker logs -f lpr_app`

### No aparecen lecturas

1. Verifica que el stream esté activo en los logs
2. Prueba con el endpoint de simulación
3. Revisa si tu firmware usa un endpoint diferente
4. Consulta la documentación de tu modelo específico de cámara

### Error de base de datos

1. Verifica que PostgreSQL esté corriendo: `docker ps`
2. Revisa logs de PostgreSQL: `docker logs lpr_postgres`
3. Conéctate manualmente para verificar: `docker exec -it lpr_postgres psql -U postgres`

## 🔄 Detener y Limpiar

```bash
# Detener contenedores
docker compose down

# Detener y eliminar volúmenes (borra la base de datos)
docker compose down -v

# Reconstruir desde cero
docker compose down -v && docker compose up --build
```

## 📈 Próximos Pasos

Esta es una prueba mínima. Para producción considera:

- ✅ Múltiples cámaras simultáneas
- ✅ Normalización por fabricante (Dahua, Hikvision, etc.)
- ✅ Sistema de alertas por lista negra
- ✅ Almacenamiento de imágenes/evidencia
- ✅ WebSocket para actualizaciones en tiempo real
- ✅ Dashboard web para visualización
- ✅ Bus de eventos (Redis/RabbitMQ)
- ✅ Escalabilidad horizontal
- ✅ Monitoreo y métricas

## 📚 Referencias

- [Dahua API Documentation](https://dahuawiki.com/API)
- [Node.js PostgreSQL](https://node-postgres.com/)
- [Docker Compose](https://docs.docker.com/compose/)

## 🆘 Soporte

Para problemas específicos de tu modelo de cámara:
1. Consulta el manual de tu cámara Dahua
2. Verifica la versión de firmware
3. Prueba los endpoints alternativos mencionados arriba
4. Captura el tráfico HTTP con Wireshark para ver el formato exacto

---

**Nota:** Esta implementación está diseñada para ser clara y fácil de entender. En producción, considera agregar manejo de errores más robusto, logging estructurado, y tests automatizados.
