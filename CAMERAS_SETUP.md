# Configuración de Cámaras - Anillo Circunvalación

## 📋 Cámaras Registradas

### PÓRTICO 1
1. 10.241.0.6
2. 10.241.0.4
3. 10.241.0.5

### PÓRTICO 3
1. 10.241.0.13
2. 10.241.0.12
3. 10.241.0.10
4. 10.241.0.11

### PÓRTICO 6
1. 10.241.0.24
2. 10.241.0.25
3. 10.241.0.22
4. 10.241.0.23

### PÓRTICO 8
1. 10.241.0.18
2. 10.241.0.19
3. 10.241.0.16
4. 10.241.0.17

**Total: 15 cámaras**

## 🚀 Instalación

### 1. Instalar dependencias

```bash
cd C:\D8-Sistemas\backend_lpr
npm install dotenv
```

### 2. Cargar cámaras en la base de datos

```bash
npm run seed:cameras
```

Esto creará la tabla `cameras` e insertará las 15 cámaras con sus configuraciones.

### 3. Reiniciar el backend

```bash
docker compose restart
```

## 📡 Endpoints Disponibles

### Obtener todas las cámaras
```http
GET http://localhost:3000/cameras
```

**Respuesta:**
```json
{
  "success": true,
  "count": 15,
  "data": [
    {
      "id": 1,
      "name": "Pórtico 1 - Cámara 1",
      "ip": "10.241.0.6",
      "port": 554,
      "channel": 1,
      "portico": "PORTICO_1",
      "position": 1,
      "is_active": true
    },
    ...
  ]
}
```

### Obtener cámara por ID
```http
GET http://localhost:3000/cameras/:id
```

### Obtener cámaras por pórtico
```http
GET http://localhost:3000/cameras/portico/PORTICO_1
```

### Obtener URL de streaming
```http
GET http://localhost:3000/cameras/:id/stream-url
```

**Respuesta:**
```json
{
  "success": true,
  "data": {
    "camera_id": 1,
    "camera_name": "Pórtico 1 - Cámara 1",
    "ws_url": "ws://localhost:9999",
    "rtsp_url": "rtsp://cisem:Cisem911+.@10.241.0.6:554/cam/realmonitor?channel=1&subtype=0"
  }
}
```

## 🔧 Estructura de la Base de Datos

### Tabla `cameras`

| Campo | Tipo | Descripción |
|-------|------|-------------|
| id | SERIAL | ID único |
| name | VARCHAR(100) | Nombre descriptivo |
| ip | VARCHAR(50) | Dirección IP (UNIQUE) |
| port | INTEGER | Puerto RTSP (default: 554) |
| username | VARCHAR(100) | Usuario de la cámara |
| password | VARCHAR(100) | Contraseña de la cámara |
| channel | INTEGER | Canal de la cámara (default: 1) |
| portico | VARCHAR(50) | Identificador del pórtico |
| position | INTEGER | Posición en el pórtico |
| is_active | BOOLEAN | Estado activo/inactivo |
| created_at | TIMESTAMP | Fecha de creación |
| updated_at | TIMESTAMP | Fecha de actualización |

## 🔐 Credenciales

Por defecto, todas las cámaras usan:
- **Usuario**: cisem
- **Contraseña**: Cisem911+.

Estas credenciales se toman de las variables de entorno:
- `CAMERA_USER`
- `CAMERA_PASSWORD`

## 📝 Notas

- Las cámaras se crean con `is_active = true` por defecto
- La IP es única (no se pueden duplicar)
- El seed usa `ON CONFLICT DO NOTHING` para evitar duplicados
- Las contraseñas se almacenan en la base de datos (considerar encriptación para producción)

## 🔄 Próximos Pasos

1. ✅ Tabla de cámaras creada
2. ✅ Endpoints REST para gestión
3. ⏳ Frontend para seleccionar cámara
4. ⏳ Streaming dinámico por cámara
5. ⏳ Múltiples cámaras simultáneas
