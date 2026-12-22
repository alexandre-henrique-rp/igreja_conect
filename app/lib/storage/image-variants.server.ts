/**
 * Geração de variants (lg/md/sm) para imagens usando sharp.
 *
 * **Tamanhos:**
 * - lg: max 1024px (largura ou altura, mantém aspect ratio)
 * - md: max 512px
 * - sm: max 128px (thumbnail)
 *
 * **Formato de saída:** mesmo formato da entrada (jpeg/png/webp/gif), porque a
 * variant é gravada com a extensão do original. Antes, `.png().jpeg().webp()`
 * encadeados deixavam valer só o último: toda variant saía WebP, gravada como
 * .jpg/.png/.gif (A9).
 *
 * **Limite de pixels:** `LIMITE_DE_PIXELS`, bem abaixo do padrão do sharp
 * (268 milhões). Uma imagem pequena em bytes pode declarar dimensões enormes e
 * ocupar gigabytes ao ser decodificada; o sharp recusa pelo cabeçalho, antes
 * de decodificar.
 */
import sharp from "sharp";

export const IMAGE_VARIANTS = ["lg", "md", "sm"] as const;

/** 40 megapixels: cobre foto de celular (até ~8000 × 5000) com folga. */
export const LIMITE_DE_PIXELS = 40_000_000;

type Formato = "jpeg" | "png" | "webp" | "gif";

const FORMATO_POR_MIME: Record<string, Formato> = {
  "image/jpeg": "jpeg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};
export type ImageVariant = (typeof IMAGE_VARIANTS)[number];

const VARIANT_SIZES: Record<ImageVariant, number> = {
  lg: 1024,
  md: 512,
  sm: 128,
};

export interface GeneratedVariant {
  name: ImageVariant;
  buffer: Buffer;
  contentType: string;
  width: number;
  height: number;
}

/**
 * Gera variants lg/md/sm a partir de um buffer de imagem.
 * Retorna os 3 buffers + metadados.
 */
export async function generateImageVariants(
  source: Buffer,
  contentType: string,
): Promise<GeneratedVariant[]> {
  const variants: GeneratedVariant[] = [];
  const formato = FORMATO_POR_MIME[contentType];
  if (!formato) {
    throw new Error(`Formato de imagem sem variants: ${contentType}`);
  }

  for (const name of IMAGE_VARIANTS) {
    const maxSize = VARIANT_SIZES[name];
    const base = sharp(source, { limitInputPixels: LIMITE_DE_PIXELS, animated: formato === "gif" })
      .rotate()
      .resize(maxSize, maxSize, {
        fit: "inside",
        withoutEnlargement: true,
      });
    const saida =
      formato === "jpeg"
        ? base.jpeg({ quality: 80 })
        : formato === "png"
          ? base.png({ compressionLevel: 9 })
          : formato === "webp"
            ? base.webp({ quality: 80 })
            : base.gif();
    const resized = await saida.toBuffer({ resolveWithObject: true });

    variants.push({
      name,
      buffer: resized.data,
      contentType,
      width: resized.info.width,
      height: resized.info.height,
    });
  }

  return variants;
}
