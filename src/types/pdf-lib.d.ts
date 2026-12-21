declare module "pdf-lib" {
  export type PDFPage = {
    getRotation(): { angle: number };
    setRotation(rotation: unknown): void;
    getSize(): { width: number; height: number };
    drawText(text: string, options: Record<string, unknown>): void;
    drawImage(image: unknown, options: Record<string, unknown>): void;
  };
  export type PDFFont = {
    widthOfTextAtSize(text: string, size: number): number;
  };
  export type PDFImage = { width: number; height: number };
  export class PDFDocument {
    static load(bytes: ArrayBuffer | Uint8Array, options?: { ignoreEncryption?: boolean }): Promise<PDFDocument>;
    static create(): Promise<PDFDocument>;
    getPageCount(): number;
    getPageIndices(): number[];
    getPages(): PDFPage[];
    copyPages(source: PDFDocument, indices: number[]): Promise<PDFPage[]>;
    addPage(page?: PDFPage | [number, number]): PDFPage;
    setProducer(producer: string): void;
    embedFont(font: unknown): Promise<PDFFont>;
    embedPng(bytes: Uint8Array): Promise<PDFImage>;
    embedJpg(bytes: Uint8Array): Promise<PDFImage>;
    save(): Promise<Uint8Array>;
  }
  export const StandardFonts: { Helvetica: unknown };
  export function degrees(value: number): unknown;
  export function rgb(r: number, g: number, b: number): unknown;
}
