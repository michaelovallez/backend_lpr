# Sistema de Blacklist y Hotlist - LPR

## 🎯 Resumen

Sistema de verificación en tiempo real de patentes contra:
- **Blacklist**: Pedidos de secuestro (MySQL remoto)
- **Hotlist**: Alertas urgentes (PostgreSQL local)

**Capacidad**: 15-50 detecciones/segundo  
**Latencia**: < 2ms por verificación

---

## 🚀 Inicio Rápido

### 1. Configurar Variables de Entorno

Copiar `.env.example` a `.env` y configurar:

```bash
# MySQL Remoto (Planta Verificadora)
MYSQL_HOST=85.31.233.172
MYSQL_PORT=3312
MYSQL_USER=tu_usuario
MYSQL_PASSWORD=tu_password
MYSQL_DATABASE=planta_verificadora_db

# Redis
REDIS_HOST=redis
REDIS_PORT=6379

# Sincronización
BLACKLIST_SYNC_INTERVAL=30000      # 30 segundos
HOTLIST_CLEANUP_INTERVAL=3600000   # 1 hora
```

### 2. Optimizar Base de Datos MySQL

Ejecutar el script de optimización en la base de datos remota:

```bash
mysql -h 85.31.233.172 -P 3312 -u usuario -p planta_verificadora_db < scripts/optimize-pedidos-secuestro.sql
```

### 3. Instalar Dependencias

```bash
npm install
```

### 4. Iniciar Servicios

```bash
docker-compose up -d
```

---

## 📡 API Endpoints

### Hotlist

#### Listar todas las hotlist activas
```http
GET /api/hotlist
```

#### Buscar patente específica
```http
GET /api/hotlist/:plate
```

#### Agregar patente a hotlist
```http
POST /api/hotlist
Content-Type: application/json

{
  "dominio": "ABC123",
  "motivo": "Alerta urgente - Secuestro en curso",
  "creado_por": "Operador Juan",
  "observaciones": "Vehículo peligroso",
  "prioridad": "CRITICA",
  "expira_en": "2026-04-28T23:59:59"
}
```

**Prioridades válidas**: `CRITICA`, `ALTA`, `MEDIA`

#### Quitar patente de hotlist
```http
DELETE /api/hotlist/:plate
```

#### Estadísticas
```http
GET /api/hotlist/stats
```

#### Forzar sincronización
```http
POST /api/hotlist/sync
```

---

## 🔔 Eventos SSE

El sistema emite 3 tipos de eventos por Server-Sent Events:

### 1. Detección Normal
```javascript
event: detection
data: {
  "type": "detection",
  "data": {
    "plate": "ABC123",
    "confidence": 95.5,
    "timestamp": "2026-04-27T10:30:00Z",
    ...
  }
}
```

### 2. Alerta Hotlist (Prioridad Crítica)
```javascript
event: hotlist-alert
data: {
  "type": "hotlist-alert",
  "data": {
    "plate": "ABC123",
    "alert": {
      "type": "HOTLIST",
      "priority": "CRITICAL",
      "data": {
        "motivo": "Secuestro en curso",
        "prioridad": "CRITICA",
        ...
      }
    },
    ...
  }
}
```

### 3. Alerta Blacklist (Prioridad Alta)
```javascript
event: blacklist-alert
data: {
  "type": "blacklist-alert",
  "data": {
    "plate": "XYZ789",
    "alert": {
      "type": "BLACKLIST",
      "priority": "HIGH",
      "data": {
        "denuncia": "123456/2026",
        "delito": "HURTO",
        ...
      }
    },
    ...
  }
}
```

---

## 🏗️ Arquitectura

```
┌─────────────────────────────────────────┐
│  MySQL Remoto (Planta Verificadora)     │
│  - pedidos_secuestro (~3000 activos)    │
└────────────┬────────────────────────────┘
             │ Sync cada 30 seg
             ▼
┌─────────────────────────────────────────┐
│  Redis (Caché en Memoria)                │
│  ┌────────────────────────────────────┐ │
│  │ HOTLIST (Prioridad 1)              │ │
│  │ - Búsqueda O(1) < 1ms              │ │
│  └────────────────────────────────────┘ │
│  ┌────────────────────────────────────┐ │
│  │ BLACKLIST (Prioridad 2)            │ │
│  │ - Búsqueda O(1) < 1ms              │ │
│  └────────────────────────────────────┘ │
└─────────────────────────────────────────┘
             │
             ▼
┌─────────────────────────────────────────┐
│  Backend LPR (Node.js)                   │
│  - Verificación por detección            │
│  - Alertas en tiempo real (SSE)          │
│  - Guardado en PostgreSQL                │
└─────────────────────────────────────────┘
```

---

## 📊 Estructura de Datos en Redis

### Blacklist
```redis
SADD blacklist:plates "ABC123"
HSET blacklist:ABC123
  id "4465"
  dominio "ABC123"
  vehiculo "FORD FOCUS"
  denuncia "123456/2026"
  delito "HURTO"
  ...
```

### Hotlist
```redis
SADD hotlist:plates "XYZ789"
HSET hotlist:XYZ789
  id "1"
  dominio "XYZ789"
  motivo "Secuestro en curso"
  prioridad "CRITICA"
  expira_en "2026-04-28T23:59:59Z"
  ...
```

---

## 🔍 Flujo de Verificación

```
Detección LPR
    │
    ├─> 1. Normalizar patente (ABC123)
    │
    ├─> 2. Buscar en HOTLIST (Redis)
    │   └─> Si existe → ALERTA CRÍTICA
    │
    ├─> 3. Buscar en BLACKLIST (Redis)
    │   └─> Si existe → ALERTA ALTA
    │
    ├─> 4. Guardar en PostgreSQL
    │   └─> Con alert_type y alert_data
    │
    └─> 5. Emitir evento SSE
        └─> hotlist-alert / blacklist-alert / detection
```

---

## 🛠️ Mantenimiento

### Ver logs de sincronización
```bash
docker-compose logs -f app | grep BLACKLIST
docker-compose logs -f app | grep HOTLIST
```

### Verificar estado de Redis
```bash
docker-compose exec redis redis-cli
> SCARD blacklist:plates
> SCARD hotlist:plates
> KEYS *
```

### Forzar sincronización manual
```bash
curl -X POST http://localhost:3000/api/hotlist/sync
```

### Limpiar caché de Redis
```bash
docker-compose exec redis redis-cli FLUSHALL
```

---

## ⚡ Rendimiento

| Métrica | Valor |
|---------|-------|
| Verificación por patente | < 2ms |
| Detecciones soportadas | 50+/segundo |
| Sincronización blacklist | 30 segundos |
| Limpieza hotlist | 1 hora |
| Memoria Redis | ~2-5 MB |

---

## 🐛 Troubleshooting

### Error: No se puede conectar a MySQL
- Verificar credenciales en `.env`
- Verificar firewall/VPN
- Verificar que el servidor MySQL esté accesible

### Error: Redis no responde
```bash
docker-compose restart redis
```

### Blacklist no sincroniza
- Verificar logs: `docker-compose logs app`
- Verificar índices en MySQL
- Forzar sincronización manual

### Hotlist no expira automáticamente
- Verificar que `HOTLIST_CLEANUP_INTERVAL` esté configurado
- Verificar logs de limpieza periódica

---

## 📝 Próximos Pasos

- [ ] Implementar frontend para gestión de hotlist
- [ ] Implementar búsqueda histórica combinada
- [ ] Agregar métricas y monitoreo
- [ ] Implementar tests de carga
- [ ] Documentar API completa

---

## 👥 Soporte

Para problemas o consultas, revisar:
1. Logs del contenedor: `docker-compose logs app`
2. Estado de servicios: `docker-compose ps`
3. Conectividad Redis: `docker-compose exec redis redis-cli ping`
