export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const fullImage: Rect = { x: 0, y: 0, width: 1, height: 1 };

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
