/** Shrinks a picture in the browser so any size can be chosen and still fits the server's limit. */

const TOO_BIG = "That image could not be made small enough. Choose another one.";

function draw(bitmap: ImageBitmap, side: number, type: string, quality: number): Promise<Blob | null> {
  const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) return Promise.resolve(null);
  if (type === "image/jpeg") { context.fillStyle = "#FFF"; context.fillRect(0, 0, canvas.width, canvas.height); } // JPEG has no see-through
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/** The file as it is when already small enough; otherwise a smaller copy (WebP keeps a logo's transparency). */
export async function compressImage(file: File, maxBytes: number, maxSide: number): Promise<File> {
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file); } catch { throw new Error("That image could not be read. Choose another one."); }
  try {
    if (file.size <= maxBytes && Math.max(bitmap.width, bitmap.height) <= maxSide) return file;
    for (let side = maxSide; side >= 128; side = Math.round(side * 0.75)) {
      for (const quality of [0.9, 0.8, 0.65]) {
        let blob = await draw(bitmap, side, "image/webp", quality);
        // A browser that cannot write WebP hands back PNG: use JPEG for photos, keep PNG for see-through formats.
        if (blob && blob.type !== "image/webp") blob = await draw(bitmap, side, file.type === "image/jpeg" ? "image/jpeg" : "image/png", quality);
        if (blob && blob.size <= maxBytes) {
          const extension = blob.type.split("/")[1].replace("jpeg", "jpg");
          return new File([blob], `${file.name.replace(/\.[^.]+$/, "") || "image"}.${extension}`, { type: blob.type });
        }
      }
    }
    throw new Error(TOO_BIG);
  } finally {
    bitmap.close();
  }
}
