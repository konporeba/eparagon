export const MAX_BYTES = 20 * 1024 * 1024;
const MAX_SIDE = 3500;

export type FileProblem = 'errorFileType' | 'errorFileSize';
export class FileError extends Error {
  constructor(readonly problem: FileProblem) {
    super(problem);
  }
}

export interface Page {
  id: string;
  blob: Blob;
  mime: 'image/jpeg' | 'application/pdf';
  /** Local address for the preview. Release it with URL.revokeObjectURL. */
  preview: string;
}

/**
 * Turns a photo into an upright JPEG of a sensible size. This also handles
 * iPhone HEIC photos where the browser can open them, and drops hidden data
 * such as the place where the photo was taken.
 */
async function toJpeg(file: Blob): Promise<Blob> {
  const address = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = address;
    await image.decode();
    const scale = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No canvas');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.88));
    if (!blob) throw new Error('No image');
    return blob;
  } finally {
    URL.revokeObjectURL(address);
  }
}

export async function preparePage(file: File): Promise<Page> {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  let blob: Blob;
  if (isPdf) {
    if (file.size > MAX_BYTES) throw new FileError('errorFileSize');
    if ((await file.slice(0, 1024).text()).indexOf('%PDF-') === -1) throw new FileError('errorFileType');
    blob = file.slice(0, file.size, 'application/pdf');
  } else {
    try {
      blob = await toJpeg(file);
    } catch {
      throw new FileError('errorFileType');
    }
  }
  return {
    id: crypto.randomUUID(),
    blob,
    mime: isPdf ? 'application/pdf' : 'image/jpeg',
    preview: URL.createObjectURL(blob),
  };
}
