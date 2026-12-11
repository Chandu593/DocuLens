declare module 'pdf-parse' {
  interface PdfData { text: string; numpages: number; info: Record<string, unknown>; }
  function pdf(data: Buffer, options?: { pagerender?: (pageData: any) => Promise<string> }): Promise<PdfData>;
  export default pdf;
}
