import type { AttachedImageDraft } from '../types.ts';

export async function processAndCompressImage(
  file: File,
  maxDimension = 1024,
  quality = 0.76
): Promise<AttachedImageDraft> {
  return new Promise((resolve, reject) => {
    // If not an image, reject
    if (!file.type.startsWith('image/')) {
      reject(new Error(`File "${file.name}" is not an image.`));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Failed to read file "${file.name}".`));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error(`Failed to load image "${file.name}".`));
      img.onload = () => {
        let { width, height } = img;

        // Downscale while preserving aspect ratio
        if (width > maxDimension || height > maxDimension) {
          if (width > height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas 2D context not available.'));
          return;
        }

        // Draw image onto canvas
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        // Export as JPEG for compact size and fast multimodal processing
        const mimeType = 'image/jpeg';
        const dataUrl = canvas.toDataURL(mimeType, quality);
        const dataBase64 = dataUrl.replace(/^data:[^;]+;base64,/, '');

        // Estimate size in bytes
        const sizeBytes = Math.round((dataBase64.length * 3) / 4);
        const id = `img_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

        resolve({
          id,
          name: file.name || 'screenshot.jpg',
          mimeType,
          dataBase64,
          previewUrl: dataUrl,
          sizeBytes,
        });
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}
