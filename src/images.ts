// Imagens que o usuário anexa: ilustrações do texto e ficha catalográfica.

/** Formatos que o editor, o PDF e o DOCX aceitam, com a extensão de cada um. */
export const MIME_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/svg+xml": "svg",
  "image/webp": "webp",
};
export const IMAGE_ACCEPT = Object.keys(MIME_EXT).join(",");

export interface PickedImage {
  /** A imagem inteira, como data URL. */
  src: string;
  natW: number;
  natH: number;
}

/** Extensão e base64 de uma data URL; null se não for uma imagem aceita. */
export function decodeImage(src: string): { ext: string; b64: string } | null {
  const m = /^data:([^;]+);base64,(.*)$/s.exec(src);
  return m && MIME_EXT[m[1]] ? { ext: MIME_EXT[m[1]], b64: m[2] } : null;
}

/** Só olha o começo, sem percorrer a imagem inteira. */
export const isImage = (src: string) => !!MIME_EXT[/^data:([^;]+);base64,/.exec(src)?.[1] ?? ""];

/** Lê a imagem como data URL e mede o tamanho natural. */
export function readImage(file: File): Promise<PickedImage> {
  return new Promise((resolve, reject) => {
    const unsupported = () => reject(new Error("Formato de imagem não suportado."));
    // Outros formatos até abririam na tela, mas ficariam de fora do PDF e do DOCX.
    if (!MIME_EXT[file.type]) return unsupported();
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Não foi possível ler a imagem."));
    reader.onload = () => {
      const src = String(reader.result);
      const img = new window.Image();
      img.onload = () => resolve({ src, natW: img.naturalWidth, natH: img.naturalHeight });
      img.onerror = unsupported;
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}
