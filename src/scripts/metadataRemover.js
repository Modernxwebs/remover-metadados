/**
 * metadataRemover.js
 * Browser-side metadata removal engine.
 * File contents are processed locally. Website connections are documented separately.
 */

// ─── Helpers ───────────────────────────────────────────────────────────────

/**
 * Read a File as an ArrayBuffer
 * @param {File} file
 * @returns {Promise<ArrayBuffer>}
 */
async function readAsArrayBuffer(file) {
  if (typeof file.arrayBuffer === 'function') {
    return file.arrayBuffer();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(/** @type {ArrayBuffer} */(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(file);
  });
}

/**
 * Check if a file or extension is a convertible image format.
 * @param {string} fileNameOrExt
 * @returns {boolean}
 */
export function isImageFile(fileNameOrExt) {
  const ext = (fileNameOrExt.includes('.') ? fileNameOrExt.split('.').pop() : fileNameOrExt)?.toLowerCase() ?? '';
  return ['jpg', 'jpeg', 'png', 'webp', 'avif', 'heic', 'heif', 'tif', 'tiff', 'bmp', 'gif', 'svg'].includes(ext);
}

/**
 * Check if the browser natively supports canvas encoding to a specific MIME type.
 * @param {string} mime
 * @returns {boolean}
 */
export function canCanvasEncodeMime(mime) {
  if (typeof document === 'undefined') return false;
  try {
    const c = document.createElement('canvas');
    c.width = 1;
    c.height = 1;
    return c.toDataURL(mime).startsWith(`data:${mime}`);
  } catch {
    return false;
  }
}

/**
 * Check if the browser natively supports canvas encoding to AVIF.
 * @returns {boolean}
 */
export function canCanvasEncodeAvif() {
  return canCanvasEncodeMime('image/avif');
}

/**
 * Re-encode an image through a canvas to strip metadata.
 * Works for JPEG, PNG, WebP, AVIF, GIF, BMP, HEIC (after conversion), TIFF (limited).
 * @param {File | Blob} file
 * @param {string} outputMime
 * @param {number} [quality]
 * @returns {Promise<Blob>}
 */
function stripViaCanvas(file, outputMime = 'image/jpeg', quality = 0.95) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        return reject(new Error('Canvas context unavailable'));
      }
      // If converting transparent pixels to JPEG, paint white background first
      if (outputMime === 'image/jpeg') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(img, 0, 0);
      canvas.toBlob(
        (blob) => {
          URL.revokeObjectURL(url);
          if (blob) resolve(blob);
          else reject(new Error('Canvas toBlob failed'));
        },
        outputMime,
        quality
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Image load failed'));
    };
    img.src = url;
  });
}

function applyOrientationToCanvas(sourceCanvas, orientation) {
  if (!orientation || orientation === 1 || orientation < 1 || orientation > 8) return sourceCanvas;
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const out = document.createElement('canvas');
  const swap = orientation >= 5 && orientation <= 8;
  out.width = swap ? h : w;
  out.height = swap ? w : h;
  const ctx = out.getContext('2d');
  if (!ctx) return sourceCanvas;
  switch (orientation) {
    case 2: ctx.transform(-1, 0, 0, 1, w, 0); break;
    case 3: ctx.transform(-1, 0, 0, -1, w, h); break;
    case 4: ctx.transform(1, 0, 0, -1, 0, h); break;
    case 5: ctx.transform(0, 1, 1, 0, 0, 0); break;
    case 6: ctx.transform(0, 1, -1, 0, h, 0); break;
    case 7: ctx.transform(0, -1, -1, 0, h, w); break;
    case 8: ctx.transform(0, -1, 1, 0, 0, w); break;
  }
  ctx.drawImage(sourceCanvas, 0, 0);
  return out;
}

function decodeTiffToCanvas(UTIF, buffer) {
  const ifds = UTIF.decode(buffer);
  if (!ifds || ifds.length === 0) return null;
  const first = ifds[0];
  UTIF.decodeImage(buffer, first);
  const rgba = UTIF.toRGBA8(first);
  const canvas = document.createElement('canvas');
  canvas.width = first.width;
  canvas.height = first.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const imgData = ctx.createImageData(first.width, first.height);
  imgData.data.set(rgba);
  ctx.putImageData(imgData, 0, 0);
  const orientation = Array.isArray(first.t274) ? Number(first.t274[0]) : Number(first.t274);
  return applyOrientationToCanvas(canvas, orientation);
}

/**
 * Load any image File or Blob into an HTMLCanvasElement with EXIF stripped.
 * Handles JPG, PNG, WebP, AVIF, SVG, BMP, GIF, HEIC/HEIF, TIFF.
 * @param {File | Blob} file
 * @returns {Promise<HTMLCanvasElement>}
 */
export async function fileToCanvas(file) {
  const fileName = (file instanceof File) ? file.name : '';
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';

  // HEIC / HEIF decoding
  if (['heic', 'heif'].includes(ext)) {
    try {
      const decodeHeic = await getHeicDecoder();
      if (decodeHeic) {
        const jpegBlob = await decodeHeic({ blob: file, type: 'image/jpeg', quality: 0.95 });
        return blobToCanvas(jpegBlob);
      }
    } catch (e) {
      console.warn('HEIC decode fallback:', e);
    }
  }

  // TIFF decoding
  if (['tif', 'tiff'].includes(ext)) {
    try {
      const UTIF = await getUtif();
      if (UTIF) {
        const buffer = await readAsArrayBuffer(file);
        const canvas = decodeTiffToCanvas(UTIF, buffer);
        if (canvas) return canvas;
      }
    } catch (e) {
      console.warn('UTIF decode fallback:', e);
    }
  }

  return blobToCanvas(file);
}

function blobToCanvas(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        return reject(new Error('Canvas context unavailable'));
      }
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      resolve(canvas);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Falha ao decodificar imagem para o formato selecionado'));
    };
    img.src = url;
  });
}

/**
 * Convert canvas to clean JPEG Blob.
 * @param {HTMLCanvasElement} canvas
 * @param {number} [quality=0.95]
 * @returns {Promise<Blob>}
 */
export async function canvasToJpeg(canvas, quality = 0.95) {
  const exportCanvas = document.createElement('canvas');
  exportCanvas.width = canvas.width;
  exportCanvas.height = canvas.height;
  const ctx = exportCanvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context unavailable');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(canvas, 0, 0);

  return new Promise((resolve, reject) => {
    exportCanvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Canvas to JPEG failed'));
    }, 'image/jpeg', quality);
  });
}

/**
 * Convert canvas to clean PNG Blob.
 * @param {HTMLCanvasElement} canvas
 * @returns {Promise<Blob>}
 */
export async function canvasToPng(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Canvas to PNG failed'));
    }, 'image/png');
  });
}

/**
 * Convert canvas to clean WebP Blob.
 * @param {HTMLCanvasElement} canvas
 * @param {number} [quality=0.95]
 * @returns {Promise<Blob>}
 */
export async function canvasToWebp(canvas, quality = 0.95) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Canvas to WebP failed'));
    }, 'image/webp', quality);
  });
}

/**
 * Convert canvas to clean AVIF Blob with multi-tier fallback (native -> WASM -> WebP fallback).
 * @param {HTMLCanvasElement} canvas
 * @param {number} [quality=0.85]
 * @returns {Promise<Blob>}
 */
export async function canvasToAvif(canvas, quality = 0.85) {
  // Tier 1: Native canvas encoding (supported in Safari 16.4+, Chrome with flags, etc.)
  if (canCanvasEncodeAvif()) {
    try {
      const blob = await new Promise((resolve) => {
        canvas.toBlob((b) => resolve(b), 'image/avif', quality);
      });
      if (blob && blob.type === 'image/avif') {
        return blob;
      }
    } catch (e) {
      console.warn('Native AVIF canvas encoding failed, trying WASM:', e);
    }
  }

  // Tier 2: @jsquash/avif WebAssembly encoder
  try {
    const encodeAvif = await getAvifEncoder();
    if (encodeAvif) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const buffer = await encodeAvif(imgData, { quality: Math.round(quality * 100) });
        return new Blob([buffer], { type: 'image/avif' });
      }
    }
  } catch (wasmErr) {
    console.warn('WASM AVIF encode error, using WebP fallback:', wasmErr);
  }

  // Tier 3: WebP fallback (modern efficient format)
  return canvasToWebp(canvas, quality);
}

// ─── PNG chunk stripper ─────────────────────────────────────────────────────

/**
 * Strip all metadata chunks from a PNG file.
 * Keeps: IHDR, IDAT, IEND, PLTE, tRNS, gAMA, cHRM, sRGB, sBIT, bKGD, pHYs, sPLT, hIST
 * Removes: tEXt, iTXt, zTXt, eXIf, tIME, and any private chunks
 * @param {ArrayBuffer} buffer
 * @returns {ArrayBuffer}
 */
function stripPngMetadata(buffer) {
  const view = new DataView(buffer);
  const KEEP = new Set(['IHDR', 'IDAT', 'IEND', 'PLTE', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'sBIT', 'bKGD', 'pHYs', 'sPLT', 'hIST', 'acTL', 'fcTL', 'fdAT']);

  // Verify PNG signature
  const PNG_SIG = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
  for (let i = 0; i < 8; i++) {
    if (view.getUint8(i) !== PNG_SIG[i]) throw new Error('Not a valid PNG file');
  }

  const chunks = [];
  let offset = 8;
  let sawIend = false;
  while (offset < buffer.byteLength) {
    if (offset + 12 > buffer.byteLength) throw new Error('Truncated PNG chunk header');
    const length = view.getUint32(offset);
    if (length > buffer.byteLength - offset - 12) throw new Error('Invalid PNG chunk length');
    const typeBytes = new Uint8Array(buffer, offset + 4, 4);
    const type = String.fromCharCode(...typeBytes);
    const chunkEnd = offset + 12 + length; // len + type + data + crc

    if (KEEP.has(type)) {
      chunks.push(new Uint8Array(buffer, offset, chunkEnd - offset));
    }
    offset = chunkEnd;
    if (type === 'IEND') {
      sawIend = true;
      break;
    }
  }
  if (!sawIend) throw new Error('PNG missing IEND chunk');

  // Reassemble
  const total = 8 + chunks.reduce((sum, c) => sum + c.byteLength, 0);
  const out = new Uint8Array(total);
  out.set(PNG_SIG, 0);
  let pos = 8;
  for (const chunk of chunks) {
    out.set(chunk, pos);
    pos += chunk.byteLength;
  }
  return out.buffer;
}

// ─── SVG metadata stripper ──────────────────────────────────────────────────

/**
 * Strip metadata from SVG by removing <metadata>, <title>, <desc>, <script>,
 * XML comments, and editor/provenance attributes across all elements.
 * @param {string} svgText
 * @returns {string}
 */
function stripSvgMetadata(svgText) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgText, 'image/svg+xml');
  if (doc.querySelector('parsererror')) {
    throw new Error('Invalid or malformed SVG file');
  }
  const root = doc.documentElement;

  // Remove metadata, title, desc, and script elements
  const toRemove = doc.querySelectorAll('metadata, desc, title, script');
  toRemove.forEach(el => el.remove());

  // Remove XML comments (often hold editor/author/timestamp notes)
  const comments = [];
  const walker = doc.createTreeWalker(doc, NodeFilter.SHOW_COMMENT);
  let node;
  while ((node = walker.nextNode())) {
    comments.push(node);
  }
  comments.forEach(c => c.parentNode?.removeChild(c));

  // Remove editor/provenance attributes on every element while keeping xlink if still used
  const metaPrefixes = ['inkscape:', 'sodipodi:', 'dc:', 'cc:', 'rdf:', 'adobe:'];
  let usesXlink = false;
  const allElements = [root, ...root.querySelectorAll('*')];
  for (const el of allElements) {
    for (const attr of Array.from(el.attributes)) {
      if (attr.name.startsWith('xlink:')) {
        usesXlink = true;
      } else if (metaPrefixes.some(prefix => attr.name.startsWith(prefix))) {
        el.removeAttribute(attr.name);
      }
    }
  }

  // Remove unused editor/provenance namespace declarations on all elements
  const nsAttrs = ['xmlns:dc', 'xmlns:cc', 'xmlns:rdf', 'xmlns:inkscape', 'xmlns:sodipodi'];
  if (!usesXlink) nsAttrs.push('xmlns:xlink');
  for (const el of allElements) {
    nsAttrs.forEach(attr => el.removeAttribute(attr));
  }

  return new XMLSerializer().serializeToString(doc);
}

// ─── PDF metadata stripper ─────────────────────────────────────────────────

class PdfCleanupError extends Error {
  constructor(code, cause) {
    super(code, { cause });
    this.code = code;
  }
}

export function getPdfCleanupErrorMessage(error, lang) {
  if (!(error instanceof PdfCleanupError)) return null;
  if (error.code === 'PDF_ENCRYPTED') {
    return lang === 'en'
      ? 'This PDF is protected. Choose an unencrypted copy.'
      : 'Este PDF é protegido. Selecione uma cópia sem criptografia.';
  }
  return lang === 'en'
    ? 'Could not process this PDF. Choose a copy that opens in your PDF reader.'
    : 'Não foi possível processar este PDF. Selecione uma cópia que abra no seu leitor de PDF.';
}

/**
 * Strip metadata from PDF using pdf-lib.
 * Clears standard Info fields and detaches catalog metadata references.
 * @param {ArrayBuffer} buffer
 * @returns {Promise<Uint8Array>}
 */
async function stripPdfMetadata(buffer) {
  const { PDFDocument, PDFName, EncryptedPDFError } = await import('pdf-lib');
  try {
    // pdf-lib cannot decrypt PDFs, including PDFs with an empty open password.
    const pdfDoc = await PDFDocument.load(buffer, {
      throwOnInvalidObject: true,
      updateMetadata: false,
    });
    if (pdfDoc.context.trailerInfo.Encrypt) throw new EncryptedPDFError();
    if (pdfDoc.getPageCount() === 0) throw new Error('PDF has no readable pages');

    pdfDoc.setTitle('');
    pdfDoc.setAuthor('');
    pdfDoc.setSubject('');
    pdfDoc.setKeywords([]);
    pdfDoc.setProducer('');
    pdfDoc.setCreator('');
    pdfDoc.catalog.delete(PDFName.of('Metadata'));
    pdfDoc.catalog.delete(PDFName.of('PieceInfo'));
    for (const page of pdfDoc.getPages()) {
      page.node.delete(PDFName.of('Metadata'));
      page.node.delete(PDFName.of('PieceInfo'));
    }
    const infoRef = pdfDoc.context.trailerInfo.Info;
    const infoDict = infoRef ? pdfDoc.context.lookup(infoRef) : null;
    if (infoDict && typeof infoDict.delete === 'function') {
      infoDict.delete(PDFName.of('CreationDate'));
      infoDict.delete(PDFName.of('ModDate'));
    }

    // Preserve the existing form appearances during the metadata-only rewrite.
    return await pdfDoc.save({ updateFieldAppearances: false });
  } catch (error) {
    // pdf-lib's compiled Error subclasses can lose their prototype.
    const encrypted = error instanceof EncryptedPDFError || error?.message === new EncryptedPDFError().message;
    const code = encrypted ? 'PDF_ENCRYPTED' : 'PDF_PROCESSING_FAILED';
    throw new PdfCleanupError(code, error);
  }
}

// ─── DOCX / XLSX / PPTX / ODT / ODS / ODP (Office Open XML & ODF) ───────────

function findZipKey(zip, targetPath) {
  const lower = targetPath.toLowerCase();
  return Object.keys(zip.files).find(k => k.toLowerCase() === lower) || null;
}

function normalizeZipPath(target) {
  return String(target || '').replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
}

function pruneXmlReferences(xmlText, removedLowerPaths, mode) {
  if (typeof DOMParser === 'undefined' || removedLowerPaths.size === 0) return xmlText;
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  if (doc.querySelector('parsererror')) return xmlText;
  let changed = false;

  if (mode === 'rels') {
    for (const el of Array.from(doc.querySelectorAll('Relationship'))) {
      const target = normalizeZipPath(el.getAttribute('Target'));
      if (removedLowerPaths.has(target)) {
        el.remove();
        changed = true;
      }
    }
  } else if (mode === 'content-types') {
    for (const el of Array.from(doc.querySelectorAll('Override'))) {
      const partName = normalizeZipPath(el.getAttribute('PartName'));
      if (removedLowerPaths.has(partName)) {
        el.remove();
        changed = true;
      }
    }
  } else if (mode === 'odf-manifest') {
    for (const el of Array.from(doc.getElementsByTagName('*'))) {
      if (el.localName !== 'file-entry') continue;
      const fullPath = normalizeZipPath(el.getAttribute('manifest:full-path') || el.getAttribute('full-path'));
      if (removedLowerPaths.has(fullPath)) {
        el.remove();
        changed = true;
      }
    }
  }

  return changed ? new XMLSerializer().serializeToString(doc) : xmlText;
}

/**
 * Strip metadata from Office files (docx, xlsx, pptx, odt, ods, odp).
 * Clears standard property XML, removes custom properties and thumbnails,
 * prunes dangling package references, and keeps ODF mimetype first and stored.
 * @param {ArrayBuffer} buffer
 * @returns {Promise<Blob>}
 */
async function stripOfficeMetadata(buffer) {
  const JSZip = await getJSZip();
  const zip = await JSZip.loadAsync(buffer);

  const CLEAN_CORE = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"
  xmlns:dc="http://purl.org/dc/elements/1.1/"
  xmlns:dcterms="http://purl.org/dc/terms/"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
</cp:coreProperties>`;

  const CLEAN_APP = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">
  <Application>Office</Application>
</Properties>`;

  const removedLowerPaths = new Set();

  // Microsoft Office (docx, xlsx, pptx)
  const coreKey = findZipKey(zip, 'docProps/core.xml');
  if (coreKey) zip.file(coreKey, CLEAN_CORE);

  const appKey = findZipKey(zip, 'docProps/app.xml');
  if (appKey) zip.file(appKey, CLEAN_APP);

  for (const key of Object.keys(zip.files)) {
    const lower = key.toLowerCase();
    if (
      lower === 'docprops/custom.xml' ||
      lower.startsWith('docprops/thumbnail.') ||
      lower.startsWith('thumbnails/thumbnail.')
    ) {
      zip.remove(key);
      removedLowerPaths.add(lower);
    }
  }

  // OpenDocument Format (odt, ods, odp) — preserve original office:version
  const metaKey = findZipKey(zip, 'meta.xml');
  if (metaKey) {
    const originalMeta = await zip.file(metaKey).async('text');
    const versionMatch = originalMeta.match(/office:version=["']([^"']+)["']/);
    const odfVersion = versionMatch ? versionMatch[1] : '1.2';
    const cleanOdfMeta = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-meta xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
  xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0"
  xmlns:dc="http://purl.org/dc/elements/1.1/"
  office:version="${odfVersion}">
  <office:meta></office:meta>
</office:document-meta>`;
    zip.file(metaKey, cleanOdfMeta);
  }

  // Prune dangling references to removed entries
  if (removedLowerPaths.size > 0) {
    const relsKey = findZipKey(zip, '_rels/.rels');
    if (relsKey) {
      const updated = pruneXmlReferences(await zip.file(relsKey).async('text'), removedLowerPaths, 'rels');
      zip.file(relsKey, updated);
    }
    const contentTypesKey = findZipKey(zip, '[Content_Types].xml');
    if (contentTypesKey) {
      const updated = pruneXmlReferences(await zip.file(contentTypesKey).async('text'), removedLowerPaths, 'content-types');
      zip.file(contentTypesKey, updated);
    }
    const manifestKey = findZipKey(zip, 'META-INF/manifest.xml');
    if (manifestKey) {
      const updated = pruneXmlReferences(await zip.file(manifestKey).async('text'), removedLowerPaths, 'odf-manifest');
      zip.file(manifestKey, updated);
    }
  }

  // ODF requires `mimetype` to be the first ZIP entry and stored uncompressed.
  const mimetypeKey = findZipKey(zip, 'mimetype');
  if (mimetypeKey) {
    const outZip = new JSZip();
    const mimetypeBytes = await zip.file(mimetypeKey).async('uint8array');
    outZip.file('mimetype', mimetypeBytes, { compression: 'STORE' });
    for (const key of Object.keys(zip.files)) {
      if (key === mimetypeKey || zip.files[key].dir) continue;
      const data = await zip.file(key).async('uint8array');
      outZip.file(key, data, { compression: 'DEFLATE' });
    }
    return outZip.generateAsync({ type: 'blob' });
  }

  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}

// ─── Main dispatch ──────────────────────────────────────────────────────────

/**
 * Remove metadata from a single File, with optional output format selection.
 * @param {File} file
 * @param {(progress: number) => void} [onProgress]
 * @param {{ format?: 'original' | 'jpg' | 'png' | 'webp' | 'avif' | 'all', quality?: number, lang?: string }} [options]
 * @returns {Promise<{ blob: Blob; filename: string; files?: Array<{ blob: Blob; filename: string }> }>}
 */
export async function removeMetadata(file, onProgress, options = {}) {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const baseName = file.name.replace(/\.[^.]+$/, '');
  const targetFormat = options?.format || 'original';
  onProgress?.(10);

  // ── Specific output format conversion for images ─────────
  if (targetFormat !== 'original' && isImageFile(file.name)) {
    onProgress?.(25);
    const canvas = await fileToCanvas(file);
    onProgress?.(60);

    if (targetFormat === 'jpg' || targetFormat === 'jpeg') {
      const blob = await canvasToJpeg(canvas, options.quality || 0.95);
      onProgress?.(100);
      return { blob, filename: `${baseName}.jpg` };
    }

    if (targetFormat === 'png') {
      const blob = await canvasToPng(canvas);
      onProgress?.(100);
      return { blob, filename: `${baseName}.png` };
    }

    if (targetFormat === 'webp') {
      const blob = await canvasToWebp(canvas, options.quality || 0.95);
      onProgress?.(100);
      return { blob, filename: `${baseName}.webp` };
    }

    if (targetFormat === 'avif') {
      const blob = await canvasToAvif(canvas, options.quality || 0.85);
      const outputExt = blob.type === 'image/avif' ? 'avif' : 'webp';
      onProgress?.(100);
      return { blob, filename: `${baseName}.${outputExt}` };
    }

    if (targetFormat === 'all') {
      const [jpgBlob, pngBlob, webpBlob, avifBlob] = await Promise.all([
        canvasToJpeg(canvas, options.quality || 0.95),
        canvasToPng(canvas),
        canvasToWebp(canvas, options.quality || 0.95),
        canvasToAvif(canvas, options.quality || 0.85),
      ]);
      const avifExt = avifBlob.type === 'image/avif' ? 'avif' : 'webp';
      const files = [
        { blob: jpgBlob, filename: `${baseName}.jpg` },
        { blob: pngBlob, filename: `${baseName}.png` },
        { blob: webpBlob, filename: `${baseName}.webp` },
        { blob: avifBlob, filename: `${baseName}.${avifExt}` },
      ];
      onProgress?.(90);
      const zipBlob = await bundleAsZip(files);
      const zipSuffix = options?.lang === 'en' ? 'all-formats' : 'todos-formatos';
      onProgress?.(100);
      return {
        blob: zipBlob,
        filename: `${baseName}-${zipSuffix}.zip`,
        files,
      };
    }
  }

  // ── Default / Original format preservation ───────────────
  // ── Images via canvas re-encode ──────────────────────────
  if (['jpg', 'jpeg'].includes(ext)) {
    const blob = await stripViaCanvas(file, 'image/jpeg', 0.95);
    onProgress?.(100);
    return { blob, filename: `${baseName}.jpg` };
  }

  if (ext === 'webp') {
    const blob = await stripViaCanvas(file, 'image/webp', 0.95);
    onProgress?.(100);
    return { blob, filename: `${baseName}.webp` };
  }

  if (ext === 'avif') {
    onProgress?.(30);
    const canvas = await fileToCanvas(file);
    const blob = await canvasToAvif(canvas, 0.85);
    const outputExt = blob.type === 'image/avif' ? 'avif' : 'webp';
    onProgress?.(100);
    return { blob, filename: `${baseName}.${outputExt}` };
  }

  if (ext === 'gif') {
    const blob = await stripViaCanvas(file, 'image/png'); // GIF → PNG (strips all)
    onProgress?.(100);
    return { blob, filename: `${baseName}.png` };
  }

  if (ext === 'bmp') {
    const blob = await stripViaCanvas(file, 'image/png');
    onProgress?.(100);
    return { blob, filename: `${baseName}.png` };
  }

  if (['heic', 'heif'].includes(ext)) {
    onProgress?.(15);
    try {
      const decodeHeic = await getHeicDecoder();
      if (decodeHeic) {
        onProgress?.(40);
        const jpegBlob = await decodeHeic({
          blob: file,
          type: 'image/jpeg',
          quality: 0.95,
        });
        onProgress?.(80);

        // Re-encode via canvas for 100% EXIF & GPS sanitization
        const jpegFile = new File([jpegBlob], `${baseName}.jpg`, { type: 'image/jpeg' });
        const blob = await stripViaCanvas(jpegFile, 'image/jpeg', 0.95).catch(() => jpegBlob);
        onProgress?.(100);
        return { blob, filename: `${baseName}.jpg` };
      }
    } catch (err) {
      console.warn('heic-to conversion error, trying native canvas fallback:', err);
    }

    // Fallback: try canvas directly (works in Safari/iOS/macOS with native HEIC decoding)
    try {
      const blob = await stripViaCanvas(file, 'image/jpeg', 0.95);
      onProgress?.(100);
      return { blob, filename: `${baseName}.jpg` };
    } catch (fallbackErr) {
      throw new Error('Falha ao processar arquivo HEIC. Não foi possível decodificar a imagem.');
    }
  }

  // ── PNG chunk-level strip with canvas fallback ───────────
  if (ext === 'png') {
    try {
      const buffer = await readAsArrayBuffer(file);
      onProgress?.(40);
      const cleaned = stripPngMetadata(buffer);
      onProgress?.(100);
      return { blob: new Blob([cleaned], { type: 'image/png' }), filename: `${baseName}.png` };
    } catch (pngErr) {
      console.warn('PNG chunk strip failed, falling back to canvas re-encode:', pngErr);
      const blob = await stripViaCanvas(file, 'image/png');
      onProgress?.(100);
      return { blob, filename: `${baseName}.png` };
    }
  }

  // ── TIFF — decode via UTIF or fallback to native canvas ──
  if (['tif', 'tiff'].includes(ext)) {
    try {
      const UTIF = await getUtif();
      if (UTIF) {
        onProgress?.(30);
        const buffer = await readAsArrayBuffer(file);
        const canvas = decodeTiffToCanvas(UTIF, buffer);
        if (canvas) {
          onProgress?.(80);
          const blob = await new Promise((resolve, reject) => {
            canvas.toBlob((b) => b ? resolve(b) : reject(new Error('Canvas toBlob failed')), 'image/png');
          });
          onProgress?.(100);
          return { blob, filename: `${baseName}.png` };
        }
      }
    } catch (utifErr) {
      console.warn('UTIF decode failed, attempting canvas fallback:', utifErr);
    }

    // Native browser fallback (Safari/macOS)
    try {
      const blob = await stripViaCanvas(file, 'image/png');
      onProgress?.(100);
      return { blob, filename: `${baseName}.png` };
    } catch {
      throw new Error('TIFF não pôde ser processado neste navegador');
    }
  }

  // ── SVG ──────────────────────────────────────────────────
  if (ext === 'svg') {
    const text = await file.text();
    onProgress?.(50);
    const cleaned = stripSvgMetadata(text);
    onProgress?.(100);
    return { blob: new Blob([cleaned], { type: 'image/svg+xml' }), filename: `${baseName}.svg` };
  }

  // ── PDF ──────────────────────────────────────────────────
  if (ext === 'pdf') {
    const buffer = await readAsArrayBuffer(file);
    onProgress?.(30);
    const cleaned = await stripPdfMetadata(buffer);
    onProgress?.(100);
    return { blob: new Blob([cleaned], { type: 'application/pdf' }), filename: `${baseName}.pdf` };
  }

  // ── Office Open XML ──────────────────────────────────────
  if (['docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp'].includes(ext)) {
    const buffer = await readAsArrayBuffer(file);
    onProgress?.(30);
    const blob = await stripOfficeMetadata(buffer);
    onProgress?.(100);
    return { blob, filename: file.name };
  }

  // ── Audio: MP3 / M4A / AAC — strip ID3 by re-reading ───
  if (['mp3'].includes(ext)) {
    // For MP3: strip ID3 tags by finding audio data start
    const buffer = await readAsArrayBuffer(file);
    onProgress?.(50);
    const stripped = stripMp3Id3(buffer);
    onProgress?.(100);
    return { blob: new Blob([stripped], { type: 'audio/mpeg' }), filename: file.name };
  }

  // ── MP4 / MOV / M4V — metadata strip (offset-preserving) ──
  if (['mp4', 'm4v', 'mov'].includes(ext)) {
    onProgress?.(20);
    try {
      const blob = await stripMp4Metadata(file);
      onProgress?.(100);
      return { blob, filename: file.name };
    } catch (err) {
      throw new Error(`Não foi possível processar o arquivo de vídeo: ${file.name}. ${err?.message ?? ''}`);
    }
  }

  // ── Fallback: unsupported format ──────────────────────────
  throw new Error(`Formato não suportado: .${ext}`);
}

// ─── MP3 ID3 stripper ──────────────────────────────────────────────────────

/**
 * Strip ID3v2 tags from the beginning of an MP3 file (including stacked tags)
 * and trailing ID3v1 / APEv2 tags from the end.
 * @param {ArrayBuffer} buffer
 * @returns {ArrayBuffer}
 */
function stripMp3Id3(buffer) {
  const view = new DataView(buffer);
  let start = 0;

  // Strip one or more leading ID3v2 headers (starts with "ID3")
  while (
    start + 10 <= buffer.byteLength &&
    view.getUint8(start) === 0x49 &&     // I
    view.getUint8(start + 1) === 0x44 && // D
    view.getUint8(start + 2) === 0x33    // 3
  ) {
    const b1 = view.getUint8(start + 6) & 0x7f;
    const b2 = view.getUint8(start + 7) & 0x7f;
    const b3 = view.getUint8(start + 8) & 0x7f;
    const b4 = view.getUint8(start + 9) & 0x7f;
    const flags = view.getUint8(start + 5);
    const hasFooter = (flags & 0x10) !== 0;
    const tagSize = (b1 << 21) | (b2 << 14) | (b3 << 7) | b4;
    const nextStart = start + 10 + tagSize + (hasFooter ? 10 : 0);
    if (nextStart <= start || nextStart > buffer.byteLength) {
      start = buffer.byteLength;
      break;
    }
    start = nextStart;
  }

  // Strip trailing ID3v1 (128 bytes starting with "TAG") and APEv2 tags ("APETAGEX")
  let end = buffer.byteLength;
  let strippedTail = true;
  while (strippedTail && end > start) {
    strippedTail = false;
    if (
      end - start >= 128 &&
      view.getUint8(end - 128) === 0x54 && // T
      view.getUint8(end - 127) === 0x41 && // A
      view.getUint8(end - 126) === 0x47    // G
    ) {
      end -= 128;
      strippedTail = true;
      continue;
    }
    if (
      end - start >= 32 &&
      view.getUint8(end - 32) === 0x41 && // A
      view.getUint8(end - 31) === 0x50 && // P
      view.getUint8(end - 30) === 0x45 && // E
      view.getUint8(end - 29) === 0x54 && // T
      view.getUint8(end - 28) === 0x41 && // A
      view.getUint8(end - 27) === 0x47 && // G
      view.getUint8(end - 26) === 0x45 && // E
      view.getUint8(end - 25) === 0x58    // X
    ) {
      const version = view.getUint32(end - 24, true);
      const apeSize = view.getUint32(end - 20, true); // includes footer, excludes header
      const flags = view.getUint32(end - 12, true);
      const hasHeader = (flags & 0x80000000) !== 0;
      const totalApeBytes = apeSize + (version === 2000 && hasHeader ? 32 : 0);
      if (totalApeBytes >= 32 && totalApeBytes <= end - start) {
        end -= totalApeBytes;
        strippedTail = true;
      }
    }
  }

  if (start >= end) return new ArrayBuffer(0);
  return buffer.slice(start, end);
}

// ─── MP4 / MOV / M4V metadata stripper ─────────────────────────────────────

const MP4_CONTAINERS = new Set([
  'moov', 'trak', 'mdia', 'minf', 'stbl', 'dinf', 'edts',
  'moof', 'traf', 'mvex', 'mfra',
]);
const MP4_TIMESTAMP_BOXES = new Set(['mvhd', 'tkhd', 'mdhd']);
const XMP_UUID = [
  0xbe, 0x7a, 0xcf, 0xcb, 0x97, 0xa9, 0x42, 0xe8,
  0x9c, 0x71, 0x99, 0x94, 0x91, 0xe3, 0xaf, 0xac,
];

/**
 * Find user data, meta, XMP UUID boxes, and header timestamps inside MP4/MOV containers.
 * Read only box headers so large media payloads stay in the original File.
 */
async function collectMp4Metadata(file, start, end, ranges, movie) {
  for (let offset = start; offset < end;) {
    // Read at most a normal header, extended size, and UUID / FullBox version+flags.
    const buffer = await readAsArrayBuffer(file.slice(offset, Math.min(offset + 32, end)));
    const bytes = new Uint8Array(buffer);
    const view = new DataView(buffer);
    if (bytes.length < 8) throw new Error('Cabeçalho de vídeo incompleto.');

    const type = String.fromCharCode(...bytes.subarray(4, 8));
    let size = view.getUint32(0);
    let headerSize = 8;
    if (size === 1) {
      if (bytes.length < 16) throw new Error('Cabeçalho de vídeo incompleto.');
      size = Number(view.getBigUint64(8));
      headerSize = 16;
    } else if (size === 0) {
      size = end - offset;
    }

    const minSize = headerSize + (type === 'uuid' ? XMP_UUID.length : 0);
    if (!Number.isSafeInteger(size) || size < minSize || size > end - offset) {
      throw new Error('Tamanho inválido ou dados de vídeo incompletos.');
    }

    if (movie) {
      if (type === 'moov') movie.hasMovie = true;
      if (type === 'mdat' && size > headerSize) movie.hasMedia = true;
    }

    const boxEnd = offset + size;
    if (
      type === 'udta' ||
      type === 'meta' ||
      (type === 'uuid' && XMP_UUID.every((byte, i) => bytes[headerSize + i] === byte))
    ) {
      ranges.push({ offset, size, rawZero: false });
    } else if (MP4_TIMESTAMP_BOXES.has(type) && size >= headerSize + 12 && bytes.length >= headerSize + 4) {
      const version = bytes[headerSize];
      if (version === 0 && size >= headerSize + 12) {
        ranges.push({ offset: offset + headerSize + 4, size: 8, rawZero: true });
      } else if (version === 1 && size >= headerSize + 20) {
        ranges.push({ offset: offset + headerSize + 4, size: 16, rawZero: true });
      }
    } else if (movie ? type === 'moov' || type === 'moof' : MP4_CONTAINERS.has(type)) {
      await collectMp4Metadata(file, offset + headerSize, boxEnd, ranges);
    }
    offset = boxEnd;
  }
}

function makeMp4FreeHeader(size) {
  const extended = size > 0xffffffff;
  const bytes = new Uint8Array(extended ? 16 : 8);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, extended ? 1 : size);
  view.setUint32(4, 0x66726565); // free
  if (extended) view.setBigUint64(8, BigInt(size));
  return bytes;
}

/**
 * Replace metadata boxes with zero-filled free boxes of the same size and zero
 * header creation/modification timestamps in place. Keeping every box in place
 * preserves both chunk offsets and fragment indexes.
 */
async function stripMp4Metadata(file) {
  const ranges = [];
  const movie = { hasMovie: false, hasMedia: false };
  await collectMp4Metadata(file, 0, file.size, ranges, movie);
  if (!movie.hasMovie || !movie.hasMedia) {
    throw new Error('Estrutura do vídeo incompleta: faltam informações do filme ou dados de mídia.');
  }

  const parts = [];
  let cursor = 0;
  let zeroBlock;
  for (const { offset, size, rawZero } of ranges) {
    if (offset < cursor) continue;
    if (cursor < offset) parts.push(file.slice(cursor, offset));

    let padding = size;
    if (!rawZero) {
      const header = makeMp4FreeHeader(size);
      parts.push(header);
      padding = size - header.byteLength;
    }

    if (padding > 0) {
      zeroBlock ??= new Blob([new Uint8Array(64 * 1024)]);
      while (padding >= zeroBlock.size) {
        parts.push(zeroBlock);
        padding -= zeroBlock.size;
      }
      if (padding > 0) parts.push(zeroBlock.slice(0, padding));
    }
    cursor = offset + size;
  }

  if (cursor < file.size) parts.push(file.slice(cursor));
  return new Blob(parts, { type: file.type || 'video/mp4' });
}

// ─── Bulk ZIP download ──────────────────────────────────────────────────────

let _jszipPromise = null;

/**
 * Load JSZip from the local bundle or the locally served vendor copy.
 * @returns {Promise<any>}
 */
export async function getJSZip() {
  if (typeof window !== 'undefined' && window.JSZip) return window.JSZip;
  if (!_jszipPromise) {
    _jszipPromise = import('jszip').then(mod => mod.default || mod);
  }
  return _jszipPromise;
}

let _heicDecoderPromise = null;

/**
 * Load the patched HEIC worker (heic-to wrapper, libheif 1.23.7 / libde265 1.1.3).
 * Supports modern iPhone HEIC/HEIF containers, grid images, and burst photos.
 * @returns {Promise<((opts: { blob: Blob, type?: string, quality?: number }) => Promise<Blob>) | null>}
 */
export async function getHeicDecoder() {
  if (!_heicDecoderPromise) {
    // Keep the unmodified LGPL decoder separate and replaceable. Use its CSP
    // build, which does not require unsafe-eval, and never load a remote script.
    _heicDecoderPromise = new Promise((resolve, reject) => {
      if (typeof document === 'undefined') return resolve(null);
      if (typeof window.metadataRemoverHeicTo === 'function') return resolve(window.metadataRemoverHeicTo);
      const script = document.createElement('script');
      script.type = 'module';
      script.src = '/heic-loader.js';
      script.onload = () => typeof window.metadataRemoverHeicTo === 'function'
        ? resolve(window.metadataRemoverHeicTo)
        : reject(new Error('Local HEIC decoder has no compatible export'));
      script.onerror = () => reject(new Error('Local HEIC decoder module failed to load'));
      document.head.appendChild(script);
    })
      .catch(err => { console.error('Local HEIC decoder could not load:', err); return null; });
  }
  return _heicDecoderPromise;
}

let _utifPromise = null;

/**
 * Load UTIF library reliably (ESM dynamic import with fallback).
 * @returns {Promise<any>}
 */
export async function getUtif() {
  if (!_utifPromise) {
    _utifPromise = import('utif').then(mod => mod.default || mod);
  }
  return _utifPromise;
}

let _avifEncoderPromise = null;

/**
 * Load @jsquash/avif WebAssembly encoder with local WASM binary fallback.
 * @returns {Promise<any>}
 */
export async function getAvifEncoder() {
  if (_avifEncoderPromise) return _avifEncoderPromise;

  _avifEncoderPromise = (async () => {
    try {
      const mod = await import('@jsquash/avif/encode.js');
      const encode = mod.encode || mod.default;
      if (typeof encode === 'function') {
        try {
          if (typeof mod.init === 'function') {
            await mod.init({ locateFile: () => '/vendor/avif_enc.wasm' });
          }
        } catch (initErr) {
          console.warn('Avif encoder init warning:', initErr);
        }
        return encode;
      }
    } catch (err) {
      console.warn('Failed to load @jsquash/avif:', err);
    }
    return null;
  })();

  return _avifEncoderPromise;
}

/**
 * Bundle multiple processed Blobs into a ZIP for download.
 * Handles nested multi-format items (from 'all' formats).
 * @param {Array<{ blob: Blob; filename: string; files?: Array<{ blob: Blob; filename: string }> }>} files
 * @returns {Promise<Blob>}
 */
export async function bundleAsZip(files) {
  const JSZip = await getJSZip();
  const zip = new JSZip();
  const usedNames = new Set();

  function addFile(filename, blob) {
    let finalName = filename;
    let counter = 1;
    const dotIdx = filename.lastIndexOf('.');
    const base = dotIdx !== -1 ? filename.slice(0, dotIdx) : filename;
    const ext = dotIdx !== -1 ? filename.slice(dotIdx) : '';

    while (usedNames.has(finalName)) {
      finalName = `${base} (${counter})${ext}`;
      counter++;
    }
    usedNames.add(finalName);
    zip.file(finalName, blob);
  }

  for (const item of files) {
    if (!item) continue;
    if (Array.isArray(item.files)) {
      for (const sub of item.files) {
        if (sub?.blob && sub?.filename) {
          addFile(sub.filename, sub.blob);
        }
      }
    } else if (item.blob && item.filename) {
      addFile(item.filename, item.blob);
    }
  }

  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}

/**
 * Trigger a file download in the browser.
 * @param {Blob} blob
 * @param {string} filename
 */
export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 100);
}
