/**
 * Client-side WebP compression (max 800px edge, target <= 120KB).
 * Never sends raw multi-MB phone photos over slow mobile links or into Firestore docs.
 */
export async function compressToWebP(
  file: File,
  maxEdge = 800,
  maxBytes = 120 * 1024
): Promise<{ dataUrl: string; bytes: number; width: number; height: number }> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('File read failed'));
    reader.readAsDataURL(file);
  });

  const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.drawImage(img, 0, 0, width, height);

  let quality = 0.82;
  let dataUrl = canvas.toDataURL('image/webp', quality);
  let approxBytes = Math.round((dataUrl.length * 3) / 4);

  while (approxBytes > maxBytes && quality > 0.32) {
    quality -= 0.1;
    dataUrl = canvas.toDataURL('image/webp', quality);
    approxBytes = Math.round((dataUrl.length * 3) / 4);
  }

  return { dataUrl, bytes: approxBytes, width, height };
}
