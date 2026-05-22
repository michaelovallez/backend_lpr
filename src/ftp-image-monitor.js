const chokidar = require('chokidar');
const sharp = require('sharp');
const fs = require('fs').promises;
const path = require('path');

class FTPImageMonitor {
  constructor() {
    this.ftpBasePath = process.env.FTP_DATA_PATH || '../ftp-data';
    this.watcher = null;
    this.processing = new Set();
  }

  async start() {
    console.log('[FTP-MONITOR] Iniciando monitoreo de imágenes FTP...');
    console.log(`[FTP-MONITOR] Ruta base: ${this.ftpBasePath}`);

    const watchPath = path.join(this.ftpBasePath, '**/*.{jpg,jpeg,JPG,JPEG}');
    
    this.watcher = chokidar.watch(watchPath, {
      persistent: true,
      ignoreInitial: true,
      usePolling: true,
      interval: 1000,
      awaitWriteFinish: {
        stabilityThreshold: 2000,
        pollInterval: 100
      },
      depth: 10
    });

    this.watcher
      .on('add', async (filePath) => {
        await this.handleNewImage(filePath);
      })
      .on('error', (error) => {
        console.error('[FTP-MONITOR] Error en watcher:', error);
      })
      .on('ready', () => {
        console.log('[FTP-MONITOR] ✓ Monitoreo activo');
      });
  }

  async handleNewImage(jpgPath) {
    if (this.processing.has(jpgPath)) {
      return;
    }

    this.processing.add(jpgPath);

    try {
      console.log(`[FTP-MONITOR] Nueva imagen detectada: ${path.basename(jpgPath)}`);

      const webpPath = jpgPath.replace(/\.(jpg|jpeg|JPG|JPEG)$/i, '.webp');

      await this.convertToWebP(jpgPath, webpPath);

      await this.deleteOriginalJPG(jpgPath);

      console.log(`[FTP-MONITOR] ✓ Conversión completada: ${path.basename(webpPath)}`);

      return webpPath;

    } catch (error) {
      console.error(`[FTP-MONITOR] ✗ Error al procesar ${path.basename(jpgPath)}:`, error.message);
      return null;
    } finally {
      this.processing.delete(jpgPath);
    }
  }

  async convertToWebP(jpgPath, webpPath) {
    try {
      await sharp(jpgPath)
        .webp({
          quality: 85,
          effort: 4
        })
        .toFile(webpPath);

      const jpgStats = await fs.stat(jpgPath);
      const webpStats = await fs.stat(webpPath);
      const reduction = ((1 - webpStats.size / jpgStats.size) * 100).toFixed(1);

      console.log(`[FTP-MONITOR] Conversión: ${this.formatBytes(jpgStats.size)} → ${this.formatBytes(webpStats.size)} (${reduction}% reducción)`);

    } catch (error) {
      console.error('[FTP-MONITOR] Error en conversión sharp:', error.message);
      throw error;
    }
  }

  async deleteOriginalJPG(jpgPath) {
    try {
      await fs.unlink(jpgPath);
      console.log(`[FTP-MONITOR] ✓ JPG eliminado: ${path.basename(jpgPath)}`);
    } catch (error) {
      console.error(`[FTP-MONITOR] ✗ Error al eliminar JPG ${path.basename(jpgPath)}:`, error.message);
      console.error(`[FTP-MONITOR] Código de error:`, error.code);
      throw error;
    }
  }

  formatBytes(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
  }

  async stop() {
    if (this.watcher) {
      await this.watcher.close();
      console.log('[FTP-MONITOR] Monitoreo detenido');
    }
  }

  getRelativePath(absolutePath) {
    return path.relative(this.ftpBasePath, absolutePath);
  }
}

module.exports = FTPImageMonitor;
