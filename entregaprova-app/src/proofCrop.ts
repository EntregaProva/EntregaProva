export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const fullImage: Rect = { x: 0, y: 0, width: 1, height: 1 };

export type CropHandle = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

export function rotateCrop({ x, y, width, height }: Rect): Rect {
  return { x: Math.max(0, 1 - (y + height)), y: x, width: height, height: width };
}

export function resizeCrop(crop: Rect, handle: CropHandle, dx: number, dy: number): Rect {
  const right = Math.min(1, crop.x + crop.width);
  const bottom = Math.min(1, crop.y + crop.height);
  const minWidth = Math.min(0.06, crop.width);
  const minHeight = Math.min(0.06, crop.height);
  const x = handle.includes("w") ? Math.max(0, Math.min(right - minWidth, crop.x + dx)) : crop.x;
  const y = handle.includes("n") ? Math.max(0, Math.min(bottom - minHeight, crop.y + dy)) : crop.y;
  const endX = handle.includes("e") ? Math.min(1, Math.max(x + minWidth, right + dx)) : right;
  const endY = handle.includes("s") ? Math.min(1, Math.max(y + minHeight, bottom + dy)) : bottom;
  return { x, y, width: endX - x, height: endY - y };
}

/** Converte o guia em fração da imagem de origem, com object-fit: cover centralizado. */
export function cropFromCover(video: Rect, guide: Rect, image: { width: number; height: number }): Rect {
  const scale = Math.max(video.width / image.width, video.height / image.height);
  const renderedWidth = image.width * scale;
  const renderedHeight = image.height * scale;
  const originX = video.x + (video.width - renderedWidth) / 2;
  const originY = video.y + (video.height - renderedHeight) / 2;
  const clamp = (value: number) => Math.min(1, Math.max(0, value));
  const left = clamp((guide.x - originX) / renderedWidth);
  const top = clamp((guide.y - originY) / renderedHeight);
  const right = clamp((guide.x + guide.width - originX) / renderedWidth);
  const bottom = clamp((guide.y + guide.height - originY) / renderedHeight);
  return { x: left, y: top, width: right - left, height: bottom - top };
}
