# 📸 Sistema de Conversión Automática de Imágenes JPG → WebP

## 🎯 Descripción

El sistema ahora convierte automáticamente todas las imágenes JPG que llegan por FTP a formato WebP, eliminando los archivos JPG originales para ahorrar espacio en disco.

## ✨ Características

- ✅ **Monitoreo automático** de la carpeta FTP
- ✅ **Conversión JPG → WebP** con calidad 85%
- ✅ **Eliminación automática** de archivos JPG originales
- ✅ **Reducción de tamaño** típica del 25-35%
- ✅ **Almacenamiento de rutas** en base de datos PostgreSQL
- ✅ **Endpoint HTTP** para servir imágenes

## 🚀 Instalación

### 1. Instalar nuevas dependencias

```bash
cd backend_lpr
npm install
```

Esto instalará:
- `sharp` - Conversión de imágenes de alto rendimiento
- `chokidar` - Monitoreo de sistema de archivos

### 2. Ejecutar migración de base de datos

```bash
npm run migrate:images
```

Esto agregará las columnas:
- `plate_image_path` - Ruta de imagen de patente
- `vehicle_image_path` - Ruta de imagen de vehículo
- `scene_image_path` - Ruta de imagen de escena

### 3. Configurar variable de entorno (opcional)

En tu archivo `.env`:

```env
FTP_DATA_PATH=../ftp-data
```

## 📁 Estructura de Archivos

```
proyecto_lpr/
├── ftp-data/
│   └── cisem/
│       └── 10.241.0.19/
│           ├── imagen1.webp  ✅ (convertida)
│           ├── imagen2.webp  ✅ (convertida)
│           └── ...
└── backend_lpr/
    └── src/
        └── ftp-image-monitor.js  (nuevo módulo)
```

## 🔄 Flujo de Trabajo

1. **Cámara envía JPG** → Servidor FTP
2. **Monitor detecta** nuevo archivo JPG
3. **Sharp convierte** JPG → WebP (calidad 85%)
4. **Sistema elimina** JPG original
5. **Ruta guardada** en PostgreSQL (cuando se asocia con detección)

## 📊 Ejemplo de Conversión

```
Original JPG:  245 KB
Convertido WebP: 178 KB
Reducción: 27.3%
```

## 🌐 Endpoints

### Servir imágenes estáticas

```
GET http://localhost:3000/images/cisem/10.241.0.19/imagen.webp
```

Las imágenes se sirven directamente desde la carpeta FTP.

### Ejemplo de uso en frontend

```javascript
// Obtener detección con rutas de imágenes
const response = await fetch('http://localhost:3000/reads?limit=1');
const detection = response.data[0];

// Construir URLs de imágenes
const plateImageUrl = `http://localhost:3000/images/${detection.plate_image_path}`;
const vehicleImageUrl = `http://localhost:3000/images/${detection.vehicle_image_path}`;
const sceneImageUrl = `http://localhost:3000/images/${detection.scene_image_path}`;

// Usar en <img> tags
<img src={plateImageUrl} alt="Patente" />
```

## 🔧 Configuración Avanzada

### Ajustar calidad de WebP

En `src/ftp-image-monitor.js`:

```javascript
await sharp(jpgPath)
  .webp({
    quality: 85,  // 0-100 (85 es un buen balance)
    effort: 4     // 0-6 (mayor = mejor compresión, más lento)
  })
  .toFile(webpPath);
```

### Cambiar extensiones monitoreadas

En `src/ftp-image-monitor.js`:

```javascript
const watchPath = path.join(this.ftpBasePath, '**/*.{jpg,jpeg,JPG,JPEG}');
```

## 📝 Logs

El sistema registra cada conversión:

```
[FTP-MONITOR] Nueva imagen detectada: IMG_20240429_103045.jpg
[FTP-MONITOR] Conversión: 245 KB → 178 KB (27.3% reducción)
[FTP-MONITOR] JPG original eliminado: IMG_20240429_103045.jpg
[FTP-MONITOR] ✓ Conversión completada: IMG_20240429_103045.webp
```

## 🐛 Troubleshooting

### Las imágenes no se convierten

1. Verifica que el monitor esté activo:
   ```bash
   docker-compose logs backend | grep "FTP-MONITOR"
   ```

2. Verifica permisos de la carpeta FTP:
   ```bash
   ls -la ftp-data/cisem/
   ```

3. Verifica que sharp esté instalado correctamente:
   ```bash
   docker-compose exec backend npm list sharp
   ```

### Error: "Cannot find module 'sharp'"

Reconstruye el contenedor:
```bash
docker-compose down
docker-compose build backend --no-cache
docker-compose up -d
```

### Las imágenes antiguas siguen en JPG

El monitor solo procesa imágenes nuevas. Para convertir imágenes existentes, puedes:

1. Reiniciar el backend (procesará todas las imágenes existentes)
2. O crear un script de conversión masiva

## 🔒 Seguridad

- Las imágenes se sirven como archivos estáticos
- No hay procesamiento en tiempo real
- Las rutas se validan automáticamente por Express

## 📈 Rendimiento

- **Conversión**: ~50-100ms por imagen (depende del tamaño)
- **Reducción de espacio**: 25-35% típicamente
- **Sin impacto** en detecciones LPR (proceso asíncrono)

## 🎉 Beneficios

- ✅ **Ahorro de espacio** en disco (25-35%)
- ✅ **Carga más rápida** en frontend
- ✅ **Menor ancho de banda** para transmisión
- ✅ **Formato moderno** soportado por todos los navegadores actuales
- ✅ **Proceso automático** sin intervención manual

## 📞 Soporte

Para problemas o consultas sobre la conversión de imágenes:
1. Revisa los logs del backend
2. Verifica que las dependencias estén instaladas
3. Confirma que la migración de base de datos se ejecutó correctamente
