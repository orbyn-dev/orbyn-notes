export type PdfErrorCode = "password" | "damaged" | "unavailable";
export class PdfOpenError extends Error {
  constructor(readonly code: PdfErrorCode) {
    super(code);
    this.name = "PdfOpenError";
  }
}
export type PdfPage = {
  /** CSS pixels at 100%. */
  width: number;
  height: number;
  /** Draws the page and its selectable text at this CSS width. Rejects with AbortError on abort. */
  render(target: { canvas: HTMLCanvasElement; text: HTMLElement; width: number; signal: AbortSignal }): Promise<void>;
};
export type PdfFile = {
  pages: number;
  /** One-based. */
  page(number: number): Promise<PdfPage>;
  close(): Promise<void>;
};
/** Takes ownership of `bytes`: the caller must not use them afterwards. */
export type OpenPdf = (bytes: Uint8Array, signal: AbortSignal) => Promise<PdfFile>;
