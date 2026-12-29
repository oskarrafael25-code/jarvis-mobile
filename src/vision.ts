import type { ChatAttachment } from "./assistant";
import { parseDataUrl, validateImageFile } from "./assistant";

const MAX_VISION_DIMENSION = 1600;
const COMPRESS_SIZE_THRESHOLD = 900 * 1024;

export async function prepareVisionAttachment(
  file: File
): Promise<{ ok: true; attachment: ChatAttachment } | { ok: false; reason: string }> {
  const check = validateImageFile(file);
  if (!check.ok) {
    return check;
  }

  const rawDataUrl = await new Promise<string | null>((resolve) => {
    const reader = new FileReader();
    reader.onload = () =>
      resolve(typeof reader.result === "string" ? reader.result : null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });

  if (!rawDataUrl) {
    return { ok: false, reason: "Could not read the selected image file." };
  }

  // Keep small images and GIFs untouched to preserve crisp text and animation frames
  if (file.type === "image/gif" || file.size <= COMPRESS_SIZE_THRESHOLD) {
    const parsed = parseDataUrl(rawDataUrl);
    if (!parsed) return { ok: false, reason: "Could not parse the selected image." };
    return {
      ok: true,
      attachment: {
        name: file.name || "screenshot.png",
        mimeType: parsed.mimeType,
        data: parsed.data,
        previewUrl: rawDataUrl,
      },
    };
  }

  // Downscale oversized mobile photos/screenshots to <=1600px for faster vision analysis
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Image decode failed"));
      el.src = rawDataUrl;
    });

    const scale = Math.min(
      1,
      MAX_VISION_DIMENSION / Math.max(img.naturalWidth || 1, img.naturalHeight || 1)
    );
    const targetW = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const targetH = Math.max(1, Math.round((img.naturalHeight || 1) * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const outMime = file.type === "image/png" ? "image/png" : "image/jpeg";
    const compressedUrl =
      outMime === "image/png"
        ? canvas.toDataURL("image/png")
        : canvas.toDataURL("image/jpeg", 0.86);

    const chosenUrl = compressedUrl.length < rawDataUrl.length ? compressedUrl : rawDataUrl;
    const parsed = parseDataUrl(chosenUrl);
    if (!parsed) throw new Error("Encode failed");

    return {
      ok: true,
      attachment: {
        name: file.name || "screenshot.png",
        mimeType: parsed.mimeType,
        data: parsed.data,
        previewUrl: chosenUrl,
      },
    };
  } catch {
    const parsed = parseDataUrl(rawDataUrl);
    if (!parsed) return { ok: false, reason: "Could not read the selected image file." };
    return {
      ok: true,
      attachment: {
        name: file.name || "screenshot.png",
        mimeType: parsed.mimeType,
        data: parsed.data,
        previewUrl: rawDataUrl,
      },
    };
  }
}

const IMAGE_FOLLOWUP_REGEX =
  /\b(this|that|the)\s+(image|picture|photo|screenshot|diagram|chart|screen|slide|document|error)\b|\bwhat(?:'s| is)\s+(in|on|written)\b|\bread\s+(the|this|that)\b|\bzoom\b/i;

export function looksLikeImageFollowUp(text: string): boolean {
  return IMAGE_FOLLOWUP_REGEX.test(text.trim());
}
