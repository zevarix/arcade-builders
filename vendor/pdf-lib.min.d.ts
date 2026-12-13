// The pinned browser UMD distribution installs PDFLib on globalThis.
export {};
declare global {
  var PDFLib: typeof import('pdf-lib') | undefined;
}
