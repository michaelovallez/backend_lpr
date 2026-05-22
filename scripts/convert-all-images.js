const sharp = require('sharp');
const fs = require('fs').promises;
const path = require('path');

class BulkImageConverter {
  constructor(ftpBasePath) {
    this.ftpBasePath = ftpBasePath;
    this.converted = 0;
    this.errors = 0;
    this.totalSize = { jpg: 0, webp: 0 };
  }

  async findAllJPGs(dir) {
    const files = [];
    
    try {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      
      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        
        if (entry.isDirectory()) {
          const subFiles = await this.findAllJPGs(fullPath);
          files.push(...subFiles);
        } else if (/\.(jpg|jpeg|JPG|JPEG)$/i.test(entry.name)) {
          files.push(fullPath);
        }
      }
    } catch (error) {
      console.error(`Error al leer directorio ${dir}:`, error.message);
    }
    
    return files;
  }

  async convertAndDelete(jpgPath) {
    try {
      const webpPath = jpgPath.replace(/\.(jpg|jpeg|JPG|JPEG)$/i, '.webp');
      
      // Verificar si ya existe el WebP
      try {
        await fs.access(webpPath);
        console.log(`⏭️  Ya existe: ${path.basename(webpPath)}`);
        // Si existe el WebP, eliminar el JPG
        await fs.unlink(jpgPath);
        return { converted: false, deleted: true };
      } catch {
        // No existe, continuar con conversión
      }

      // Obtener tamaño original
      const jpgStats = await fs.stat(jpgPath);
      this.totalSize.jpg += jpgStats.size;

      // Convertir
      await sharp(jpgPath)
        .webp({ quality: 85, effort: 4 })
        .toFile(webpPath);

      // Obtener tamaño convertido
      const webpStats = await fs.stat(webpPath);
      this.totalSize.webp += webpStats.size;

      // Eliminar original
      await fs.unlink(jpgPath);

      this.converted++;
      
      if (this.converted % 100 === 0) {
        const reduction = ((1 - this.totalSize.webp / this.totalSize.jpg) * 100).toFixed(1);
        console.log(`✓ Convertidos: ${this.converted} | Reducción promedio: ${reduction}%`);
      }

      return { converted: true, deleted: true };
    } catch (error) {
      this.errors++;
      console.error(`✗ Error en ${path.basename(jpgPath)}:`, error.message);
      return { converted: false, deleted: false };
    }
  }

  async convertAll() {
    console.log('🔍 Buscando archivos JPG...\n');
    const jpgFiles = await this.findAllJPGs(this.ftpBasePath);
    
    console.log(`📊 Encontrados: ${jpgFiles.length} archivos JPG`);
    console.log(`📁 Ruta base: ${this.ftpBasePath}\n`);
    
    if (jpgFiles.length === 0) {
      console.log('✅ No hay archivos JPG para convertir\n');
      return;
    }

    console.log('🚀 Iniciando conversión masiva...\n');
    const startTime = Date.now();

    // Procesar en lotes de 10 para no sobrecargar
    const batchSize = 10;
    for (let i = 0; i < jpgFiles.length; i += batchSize) {
      const batch = jpgFiles.slice(i, i + batchSize);
      await Promise.all(batch.map(file => this.convertAndDelete(file)));
    }

    const endTime = Date.now();
    const duration = ((endTime - startTime) / 1000).toFixed(1);
    const reduction = ((1 - this.totalSize.webp / this.totalSize.jpg) * 100).toFixed(1);

    console.log('\n╔════════════════════════════════════════╗');
    console.log('║     CONVERSIÓN MASIVA COMPLETADA      ║');
    console.log('╚════════════════════════════════════════╝\n');
    console.log(`✓ Archivos convertidos: ${this.converted}`);
    console.log(`✗ Errores: ${this.errors}`);
    console.log(`⏱️  Tiempo total: ${duration}s`);
    console.log(`💾 Espacio JPG: ${this.formatBytes(this.totalSize.jpg)}`);
    console.log(`💾 Espacio WebP: ${this.formatBytes(this.totalSize.webp)}`);
    console.log(`📉 Reducción total: ${reduction}%`);
    console.log(`💰 Espacio ahorrado: ${this.formatBytes(this.totalSize.jpg - this.totalSize.webp)}\n`);
  }

  formatBytes(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
  }
}

// Ejecutar
const ftpPath = process.env.FTP_DATA_PATH || '../ftp-data';
const converter = new BulkImageConverter(ftpPath);

converter.convertAll()
  .then(() => {
    console.log('✅ Proceso completado exitosamente\n');
    process.exit(0);
  })
  .catch(error => {
    console.error('❌ Error fatal:', error);
    process.exit(1);
  });
