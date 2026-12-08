import { platform, type OcrBox, type PixelRect, type Shot } from './platform/platform'

/** Reads boxes of a shot in memory (Windows OCR, one engine). Lines per box, same order. */
export function readBoxes(shot: Shot, boxes: OcrBox[]): Promise<string[][]> {
  return boxes.length ? platform().ocr.read(shot.id, boxes) : Promise.resolve([])
}

/** Mean colour of each rect of a shot. */
export function shotColors(shot: Shot, rects: PixelRect[]): Promise<[number, number, number][]> {
  return rects.length ? platform().ocr.colors(shot.id, rects) : Promise.resolve([])
}

/** Creates the OCR engine early; errors are ignored (the first read reports them). */
export function warmEngine(): Promise<void> {
  return platform()
    .ocr.warm()
    .catch(() => undefined)
}
