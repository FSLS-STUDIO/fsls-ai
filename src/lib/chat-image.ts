export type DraftImage = { name: string; dataUrl: string };

export async function prepareChatImage(file: File): Promise<DraftImage> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Choose a JPG, PNG, or WebP image.');
  if (file.size > 12_000_000) throw new Error('Choose an image smaller than 12 MB.');
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('This image could not be opened. Try another file.'); });
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d')!;
    for (const limit of [1500, 1050, 720]) {
      const scale = Math.min(1, limit / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
      if (dataUrl.startsWith('data:image/jpeg;base64,') && dataUrl.length < 1_300_000) return { name: file.name, dataUrl };
    }
    throw new Error('This image is too large after compression. Try a smaller one.');
  } finally {
    bitmap.close();
  }
}
