/**
 * metadataViewer.js
 * 100% client-side metadata extraction & inspection engine.
 * Inspects EXIF, GPS, IPTC, XMP, SVG, PDF, Office/ODF, MP4/MOV/M4V/M4A, and MP3 metadata locally in the browser.
 * Supports both pt-BR and en locales.
 */

import { getJSZip } from './metadataRemover.js';

const XMP_UUID = [
  0xbe, 0x7a, 0xcf, 0xcb, 0x97, 0xa9, 0x42, 0xe8,
  0x9c, 0x71, 0x99, 0x94, 0x91, 0xe3, 0xaf, 0xac,
];

const MP4_CONTAINERS = new Set([
  'moov', 'trak', 'mdia', 'minf', 'stbl', 'dinf', 'edts',
  'moof', 'traf', 'mvex', 'mfra',
]);

const QT_EPOCH_MS = Date.UTC(1904, 0, 1, 0, 0, 0);

// Cache exifr promise
let _exifrPromise = null;
export async function getExifr() {
  if (typeof window !== 'undefined' && window.exifr) {
    return window.exifr;
  }
  if (_exifrPromise) return _exifrPromise;

  _exifrPromise = (async () => {
    // 1. Try ESM dynamic import
    try {
      const mod = await import('exifr');
      return mod.default || mod;
    } catch (err) {
      console.warn('Dynamic import of exifr failed, trying vendor script fallback:', err);
    }

    // 2. Try window or vendor script
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      if (window.exifr) return window.exifr;
      try {
        await new Promise((resolve, reject) => {
          const s = document.createElement('script');
          s.src = '/vendor/exifr.full.umd.js';
          s.onload = resolve;
          s.onerror = reject;
          document.head.appendChild(s);
        });
        if (window.exifr) return window.exifr;
      } catch (scriptErr) {
        console.error('Vendor exifr failed:', scriptErr);
      }
    }
    throw new Error('Could not load EXIF parser library.');
  })();

  return _exifrPromise;
}

/**
 * Format bytes to human readable string
 * @param {number} bytes
 * @param {string} [lang]
 * @returns {string}
 */
export function formatBytes(bytes, lang = 'pt-BR') {
  if (bytes === 0) return '0 B';
  if (!bytes || isNaN(bytes)) return lang === 'en' ? 'Unknown' : 'Desconhecido';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(2)} MB`;
}

/**
 * Format date to localized string
 * @param {Date | string | number} d
 * @param {string} [lang]
 * @returns {string}
 */
export function formatDate(d, lang = 'pt-BR') {
  if (!d) return lang === 'en' ? 'Not specified' : 'Não informado';
  try {
    const date = d instanceof Date ? d : new Date(d);
    if (isNaN(date.getTime())) return String(d);
    const locale = lang === 'en' ? 'en-US' : 'pt-BR';
    return date.toLocaleString(locale, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return String(d);
  }
}

/**
 * Convert decimal degrees to DMS format
 * @param {number} deg
 * @param {boolean} isLat
 * @param {string} [lang]
 * @returns {string}
 */
export function toDms(deg, isLat, lang = 'pt-BR') {
  if (typeof deg !== 'number' || isNaN(deg)) return '';
  const isEn = lang === 'en';
  const dir = isLat
    ? (deg >= 0 ? 'N' : 'S')
    : (deg >= 0 ? (isEn ? 'E' : 'L') : (isEn ? 'W' : 'O'));
  const abs = Math.abs(deg);
  const d = Math.floor(abs);
  const m = Math.floor((abs - d) * 60);
  const s = ((abs - d - m / 60) * 3600).toFixed(2);
  return `${d}° ${m}' ${s}" ${dir}`;
}

/**
 * Format exposure time (e.g. 0.004 -> 1/250s)
 * @param {number} t
 * @returns {string}
 */
export function formatExposureTime(t) {
  if (!t || isNaN(t)) return '';
  if (t >= 1) return `${t.toFixed(1)}s`;
  const denom = Math.round(1 / t);
  return `1/${denom}s (${t.toFixed(4)}s)`;
}

/**
 * Read File or Blob as ArrayBuffer
 * @param {Blob} file
 * @returns {Promise<ArrayBuffer>}
 */
export async function readAsArrayBuffer(file) {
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

function readSynchsafe32(view, offset) {
  return ((view.getUint8(offset) & 0x7f) << 21) |
         ((view.getUint8(offset + 1) & 0x7f) << 14) |
         ((view.getUint8(offset + 2) & 0x7f) << 7) |
         (view.getUint8(offset + 3) & 0x7f);
}

function decodeId3Text(encoding, rawBytes, isComment = false) {
  let payload = rawBytes;
  if (isComment) {
    // COMM / COM frame: 3-byte language code + null-terminated short description + comment body
    if (payload.length <= 3) return '';
    payload = payload.subarray(3);
    if (encoding === 1 || encoding === 2) {
      let sep = -1;
      for (let i = 0; i + 1 < payload.length; i += 2) {
        if (payload[i] === 0 && payload[i + 1] === 0) {
          sep = i + 2;
          break;
        }
      }
      if (sep !== -1) payload = payload.subarray(sep);
    } else {
      const sep = payload.indexOf(0);
      if (sep !== -1) payload = payload.subarray(sep + 1);
    }
  }
  let text = '';
  if (encoding === 0) {
    text = new TextDecoder('iso-8859-1').decode(payload);
  } else if (encoding === 1 || encoding === 2) {
    text = new TextDecoder('utf-16').decode(payload);
  } else {
    text = new TextDecoder('utf-8').decode(payload);
  }
  return text.replace(/\0+$/, '').trim();
}

/**
 * Parse ID3v2 (2.2 / 2.3 / 2.4), ID3v1, and APEv2 tags from MP3 ArrayBuffer
 * @param {ArrayBuffer} buffer
 * @param {string} [lang]
 * @returns {Record<string, string>}
 */
export function parseMp3Tags(buffer, lang = 'pt-BR') {
  const isEn = lang === 'en';
  const tags = {};
  const view = new DataView(buffer);

  const labelMap = {
    title: isEn ? 'Title' : 'Título',
    artist: isEn ? 'Artist' : 'Artista',
    album: isEn ? 'Album' : 'Álbum',
    year: isEn ? 'Year' : 'Ano',
    genre: isEn ? 'Genre' : 'Gênero',
    track: isEn ? 'Track' : 'Faixa',
    comment: isEn ? 'Comment' : 'Comentário',
    composer: isEn ? 'Composer' : 'Compositor',
    encoder: isEn ? 'Encoder Software' : 'Software/Codificador',
  };

  // Parse ID3v2.2 / v2.3 / v2.4 (may have stacked headers)
  let tagStart = 0;
  while (
    tagStart + 10 <= buffer.byteLength &&
    view.getUint8(tagStart) === 0x49 && // 'I'
    view.getUint8(tagStart + 1) === 0x44 && // 'D'
    view.getUint8(tagStart + 2) === 0x33    // '3'
  ) {
    const majorVer = view.getUint8(tagStart + 3);
    const flags = view.getUint8(tagStart + 5);
    const tagSize = readSynchsafe32(view, tagStart + 6);
    const hasFooter = (flags & 0x10) !== 0;

    let offset = tagStart + 10;
    const tagEnd = Math.min(tagStart + 10 + tagSize, buffer.byteLength);

    if ((flags & 0x40) !== 0 && offset + 4 <= tagEnd) {
      if (majorVer === 4) {
        const extSize = readSynchsafe32(view, offset);
        offset += Math.max(extSize, 4);
      } else {
        const extSize = view.getUint32(offset);
        offset += 4 + extSize;
      }
    }

    const headerLen = majorVer === 2 ? 6 : 10;
    while (offset + headerLen <= tagEnd) {
      if (view.getUint8(offset) === 0) break;
      const frameId = majorVer === 2
        ? String.fromCharCode(view.getUint8(offset), view.getUint8(offset + 1), view.getUint8(offset + 2))
        : String.fromCharCode(view.getUint8(offset), view.getUint8(offset + 1), view.getUint8(offset + 2), view.getUint8(offset + 3));

      let frameSize = 0;
      if (majorVer === 2) {
        frameSize = (view.getUint8(offset + 3) << 16) | (view.getUint8(offset + 4) << 8) | view.getUint8(offset + 5);
      } else if (majorVer === 4) {
        frameSize = readSynchsafe32(view, offset + 4);
      } else {
        frameSize = view.getUint32(offset + 4);
      }

      if (frameSize <= 0 || offset + headerLen + frameSize > tagEnd) break;

      const frameDataOffset = offset + headerLen;
      if (frameSize > 1) {
        try {
          const encoding = view.getUint8(frameDataOffset);
          const rawBytes = new Uint8Array(buffer, frameDataOffset + 1, frameSize - 1);
          const isComm = frameId === 'COMM' || frameId === 'COM';
          const text = decodeId3Text(encoding, rawBytes, isComm);

          if (text) {
            if (frameId === 'TIT2' || frameId === 'TT2') tags[labelMap.title] ??= text;
            else if (frameId === 'TPE1' || frameId === 'TP1') tags[labelMap.artist] ??= text;
            else if (frameId === 'TALB' || frameId === 'TAL') tags[labelMap.album] ??= text;
            else if (frameId === 'TYER' || frameId === 'TDRC' || frameId === 'TYE') tags[labelMap.year] ??= text;
            else if (frameId === 'TCON' || frameId === 'TCO') tags[labelMap.genre] ??= text;
            else if (frameId === 'TRCK' || frameId === 'TRK') tags[labelMap.track] ??= text;
            else if (isComm) tags[labelMap.comment] ??= text;
            else if (frameId === 'TCOM' || frameId === 'TCM') tags[labelMap.composer] ??= text;
            else if (frameId === 'TSSE' || frameId === 'TEN') tags[labelMap.encoder] ??= text;
          }
        } catch {}
      }
      offset += headerLen + frameSize;
    }

    const nextStart = tagStart + 10 + tagSize + (hasFooter ? 10 : 0);
    if (nextStart <= tagStart) break;
    tagStart = nextStart;
  }

  // Check ID3v1 (last 128 bytes) — fill any missing fields
  let tailEnd = buffer.byteLength;
  if (tailEnd >= 128) {
    if (
      view.getUint8(tailEnd - 128) === 0x54 && // 'T'
      view.getUint8(tailEnd - 127) === 0x41 && // 'A'
      view.getUint8(tailEnd - 126) === 0x47    // 'G'
    ) {
      const dec = new TextDecoder('iso-8859-1');
      const v1Title = dec.decode(new Uint8Array(buffer, tailEnd - 125, 30)).replace(/\0+$/, '').trim();
      const v1Artist = dec.decode(new Uint8Array(buffer, tailEnd - 95, 30)).replace(/\0+$/, '').trim();
      const v1Album = dec.decode(new Uint8Array(buffer, tailEnd - 65, 30)).replace(/\0+$/, '').trim();
      const v1Year = dec.decode(new Uint8Array(buffer, tailEnd - 35, 4)).replace(/\0+$/, '').trim();
      if (v1Title && !tags[labelMap.title]) tags[labelMap.title] = v1Title;
      if (v1Artist && !tags[labelMap.artist]) tags[labelMap.artist] = v1Artist;
      if (v1Album && !tags[labelMap.album]) tags[labelMap.album] = v1Album;
      if (v1Year && !tags[labelMap.year]) tags[labelMap.year] = v1Year;
      tailEnd -= 128;
    }
  }

  // Detect trailing APEv2 tag
  if (tailEnd >= 32) {
    const sig = String.fromCharCode(...new Uint8Array(buffer, tailEnd - 32, 8));
    if (sig === 'APETAGEX') {
      tags[isEn ? 'APEv2 Tag' : 'Tag APEv2'] = isEn ? 'Present' : 'Presente';
    }
  }

  return tags;
}

/**
 * Parse XML string using DOMParser and return the Document (or null on failure).
 * @param {string} xmlText
 * @returns {Document | null}
 */
function parseXmlDoc(xmlText) {
  if (typeof DOMParser === 'undefined') return null;
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  if (doc.querySelector('parsererror')) return null;
  return doc;
}

/**
 * Get text content of the first element matching a local name in an XML document.
 * Safely handles namespaces, self-closing tags, and XML entity decoding.
 * @param {Document | null} doc
 * @param {string} localName
 * @returns {string}
 */
function getXmlTagText(doc, localName) {
  if (!doc) return '';
  const target = localName.toLowerCase();
  const els = doc.getElementsByTagName('*');
  for (let i = 0; i < els.length; i++) {
    const el = els[i];
    if ((el.localName || el.nodeName).toLowerCase() === target) {
      return (el.textContent || '').trim();
    }
  }
  return '';
}

function findZipKey(zip, targetPath) {
  const lower = targetPath.toLowerCase();
  return Object.keys(zip.files).find(k => k.toLowerCase() === lower) || null;
}

/**
 * Parse Office document metadata (DOCX, XLSX, PPTX, ODT, ODS, ODP)
 * @param {ArrayBuffer} buffer
 * @param {string} [lang]
 * @returns {Promise<Record<string, string>>}
 */
export async function parseOfficeMetadata(buffer, lang = 'pt-BR') {
  const isEn = lang === 'en';
  const JSZip = await getJSZip();
  const zip = await JSZip.loadAsync(buffer);
  const data = {};

  // Microsoft Office core.xml
  const coreKey = findZipKey(zip, 'docProps/core.xml');
  if (coreKey) {
    const coreDoc = parseXmlDoc(await zip.file(coreKey).async('text'));
    const title = getXmlTagText(coreDoc, 'title');
    const creator = getXmlTagText(coreDoc, 'creator');
    const lastModifiedBy = getXmlTagText(coreDoc, 'lastModifiedBy');
    const revision = getXmlTagText(coreDoc, 'revision');
    const created = getXmlTagText(coreDoc, 'created');
    const modified = getXmlTagText(coreDoc, 'modified');
    const description = getXmlTagText(coreDoc, 'description');
    const subject = getXmlTagText(coreDoc, 'subject');
    const keywords = getXmlTagText(coreDoc, 'keywords');

    if (title) data[isEn ? 'Title' : 'Título'] = title;
    if (creator) data[isEn ? 'Original Author' : 'Autor Original'] = creator;
    if (lastModifiedBy) data[isEn ? 'Last Modified By' : 'Última Modificação Por'] = lastModifiedBy;
    if (revision) data[isEn ? 'Revision Number' : 'Número de Revisão'] = revision;
    if (created) data[isEn ? 'Creation Date' : 'Data de Criação'] = formatDate(created, lang);
    if (modified) data[isEn ? 'Last Modification Date' : 'Data da Última Modificação'] = formatDate(modified, lang);
    if (subject) data[isEn ? 'Subject' : 'Assunto'] = subject;
    if (description) data[isEn ? 'Description' : 'Descrição'] = description;
    if (keywords) data[isEn ? 'Keywords' : 'Palavras-chave'] = keywords;
  }

  // Microsoft Office app.xml
  const appKey = findZipKey(zip, 'docProps/app.xml');
  if (appKey) {
    const appDoc = parseXmlDoc(await zip.file(appKey).async('text'));
    const appName = getXmlTagText(appDoc, 'Application');
    const appVer = getXmlTagText(appDoc, 'AppVersion');
    const company = getXmlTagText(appDoc, 'Company');
    const totalTime = getXmlTagText(appDoc, 'TotalTime');
    const pages = getXmlTagText(appDoc, 'Pages');
    const words = getXmlTagText(appDoc, 'Words');

    if (appName) data[isEn ? 'Application' : 'Aplicativo Gerador'] = appVer ? `${appName} (v${appVer})` : appName;
    if (company) data[isEn ? 'Company / Organization' : 'Empresa / Organização'] = company;
    if (totalTime) data[isEn ? 'Total Editing Time' : 'Tempo Total de Edição'] = isEn ? `${totalTime} minutes` : `${totalTime} minutos`;
    if (pages) data[isEn ? 'Total Pages' : 'Total de Páginas'] = pages;
    if (words) data[isEn ? 'Total Words' : 'Total de Palavras'] = words;
  }

  // Custom properties, comments, thumbnails & embedded media detection
  const customKey = findZipKey(zip, 'docProps/custom.xml');
  if (customKey) {
    data[isEn ? 'Custom Properties' : 'Propriedades Personalizadas'] = isEn ? 'Present (docProps/custom.xml)' : 'Presentes (docProps/custom.xml)';
  }

  const allKeys = Object.keys(zip.files).map(k => k.toLowerCase());
  if (allKeys.some(k => /comments|commentauthors|people\.xml|threadedcomments|persons\//.test(k))) {
    data[isEn ? 'Comments / Reviewers' : 'Comentários / Revisores'] = isEn ? 'Present inside document package' : 'Presentes no pacote do documento';
  }
  if (allKeys.some(k => k.startsWith('docprops/thumbnail.') || k.startsWith('thumbnails/thumbnail.'))) {
    data[isEn ? 'Embedded Thumbnail' : 'Miniatura Incorporada'] = isEn ? 'Present' : 'Presente';
  }

  // OpenDocument meta.xml
  const metaKey = findZipKey(zip, 'meta.xml');
  if (metaKey) {
    const metaDoc = parseXmlDoc(await zip.file(metaKey).async('text'));
    const creator = getXmlTagText(metaDoc, 'creator') || getXmlTagText(metaDoc, 'initial-creator');
    const title = getXmlTagText(metaDoc, 'title');
    const generator = getXmlTagText(metaDoc, 'generator');
    const creationDate = getXmlTagText(metaDoc, 'creation-date');
    const date = getXmlTagText(metaDoc, 'date');
    const cycles = getXmlTagText(metaDoc, 'editing-cycles');

    if (title) data[isEn ? 'Title' : 'Título'] = title;
    if (creator) data[isEn ? 'Author / Creator' : 'Autor / Criador'] = creator;
    if (generator) data[isEn ? 'Generating Software' : 'Software Gerador'] = generator;
    if (creationDate) data[isEn ? 'Creation Date' : 'Data de Criação'] = formatDate(creationDate, lang);
    if (date) data[isEn ? 'Last Modification Date' : 'Data da Última Modificação'] = formatDate(date, lang);
    if (cycles) data[isEn ? 'Editing Cycles' : 'Ciclos de Edição'] = cycles;
  }

  return data;
}

const STANDARD_PDF_INFO_KEYS = new Set([
  'Title', 'Author', 'Subject', 'Keywords', 'Producer', 'Creator', 'CreationDate', 'ModDate',
]);

function decodePdfStringValue(val) {
  if (!val) return '';
  if (typeof val.decodeText === 'function') {
    try { return String(val.decodeText()).trim(); } catch {}
  }
  const raw = String(val);
  return raw.replace(/^\(/, '').replace(/\)$/, '').trim();
}

/**
 * Parse PDF document metadata using pdf-lib, including custom Info keys and XMP presence.
 * @param {ArrayBuffer} buffer
 * @param {string} [lang]
 * @returns {Promise<Record<string, string>>}
 */
export async function parsePdfMetadata(buffer, lang = 'pt-BR') {
  const isEn = lang === 'en';
  const { PDFDocument, PDFName } = await import('pdf-lib');
  const pdfDoc = await PDFDocument.load(new Uint8Array(buffer), { ignoreEncryption: true });
  const data = {};

  if (pdfDoc.context.trailerInfo.Encrypt) {
    data[isEn ? 'Encryption' : 'Criptografia'] = isEn ? 'Encrypted / Protected PDF' : 'PDF Criptografado / Protegido';
  }

  const title = pdfDoc.getTitle();
  const author = pdfDoc.getAuthor();
  const subject = pdfDoc.getSubject();
  const keywords = pdfDoc.getKeywords();
  const producer = pdfDoc.getProducer();
  const creator = pdfDoc.getCreator();
  const creationDate = pdfDoc.getCreationDate();
  const modDate = pdfDoc.getModificationDate();
  const pageCount = pdfDoc.getPageCount();

  if (title) data[isEn ? 'Title' : 'Título'] = title;
  if (author) data[isEn ? 'Author' : 'Autor'] = author;
  if (subject) data[isEn ? 'Subject' : 'Assunto'] = subject;
  if (keywords) {
    data[isEn ? 'Keywords' : 'Palavras-chave'] = Array.isArray(keywords) ? keywords.join(', ') : String(keywords);
  }
  if (producer) data[isEn ? 'PDF Producer' : 'Produtor PDF (Producer)'] = producer;
  if (creator) data[isEn ? 'PDF Creator / Software' : 'Criador / Software (Creator)'] = creator;
  if (creationDate) data[isEn ? 'Creation Date' : 'Data de Criação'] = formatDate(creationDate, lang);
  if (modDate) data[isEn ? 'Last Modification Date' : 'Data da Última Modificação'] = formatDate(modDate, lang);
  if (pageCount) data[isEn ? 'Number of Pages' : 'Número de Páginas'] = String(pageCount);

  // Inspect custom Info dictionary keys
  const infoRef = pdfDoc.context.trailerInfo.Info;
  const infoDict = infoRef ? pdfDoc.context.lookup(infoRef) : null;
  if (infoDict && typeof infoDict.entries === 'function') {
    for (const [k, v] of infoDict.entries()) {
      const keyName = k.decodeText ? k.decodeText() : String(k).replace(/^\//, '');
      if (STANDARD_PDF_INFO_KEYS.has(keyName)) continue;
      const resolved = pdfDoc.context.lookup(v);
      const valStr = decodePdfStringValue(resolved);
      if (valStr) {
        data[`${isEn ? 'Custom Info' : 'Info Personalizada'}: ${keyName}`] = valStr;
      }
    }
  }

  // Detect XMP metadata stream on catalog or pages
  const catalogMetaRef = pdfDoc.catalog.get(PDFName.of('Metadata'));
  if (catalogMetaRef) {
    data[isEn ? 'XMP Metadata Stream' : 'Metadados XMP (Catálogo)'] = isEn ? 'Present' : 'Presente';
    try {
      const stream = pdfDoc.context.lookup(catalogMetaRef);
      const contents = stream?.getContents ? stream.getContents() : null;
      if (contents && contents.length > 0 && contents.length < 512 * 1024) {
        const xmpText = new TextDecoder('utf-8', { fatal: false }).decode(contents);
        const xmpDoc = parseXmlDoc(xmpText);
        if (xmpDoc) {
          const xmpAuthor = getXmlTagText(xmpDoc, 'creator');
          const xmpTool = getXmlTagText(xmpDoc, 'CreatorTool');
          const xmpProducer = getXmlTagText(xmpDoc, 'Producer');
          if (xmpAuthor && !data[isEn ? 'Author' : 'Autor']) data[isEn ? 'XMP Author' : 'Autor (XMP)'] = xmpAuthor;
          if (xmpTool) data[isEn ? 'XMP Creator Tool' : 'Software (XMP)'] = xmpTool;
          if (xmpProducer) data[isEn ? 'XMP Producer' : 'Produtor (XMP)'] = xmpProducer;
        }
      }
    } catch {}
  }

  if (pdfDoc.catalog.get(PDFName.of('PieceInfo'))) {
    data[isEn ? 'PieceInfo (Catalog)' : 'PieceInfo (Catálogo)'] = isEn ? 'Present' : 'Presente';
  }

  let pageMetaFound = false;
  for (const page of pdfDoc.getPages()) {
    if (page.node.get(PDFName.of('Metadata')) || page.node.get(PDFName.of('PieceInfo'))) {
      pageMetaFound = true;
      break;
    }
  }
  if (pageMetaFound) {
    data[isEn ? 'Page-Level Metadata / PieceInfo' : 'Metadados / PieceInfo de Página'] = isEn ? 'Present' : 'Presente';
  }

  return data;
}

/**
 * Parse ISO 6709 GPS string (e.g. "+37.7749-122.4194+010.5/")
 * @param {string} str
 */
function parseIso6709(str) {
  const match = String(str || '').trim().match(/^([+-]\d+(?:\.\d+)?)([+-]\d+(?:\.\d+)?)([+-]\d+(?:\.\d+)?)?\/?$/);
  if (!match) return null;
  const lat = Number(match[1]);
  const lon = Number(match[2]);
  const alt = match[3] !== undefined ? Number(match[3]) : undefined;
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon, alt: Number.isFinite(alt) ? alt : undefined };
}

function decodeQtDataAtom(bytes) {
  // QuickTime `data` atom: 4 bytes size + 'data' + 4 bytes type indicator + 4 bytes locale + payload
  if (bytes.length < 16) return '';
  const typeIndicator = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(8);
  const payload = bytes.subarray(16);
  if (typeIndicator === 1) return new TextDecoder('utf-8', { fatal: false }).decode(payload).replace(/\0+$/, '').trim();
  if (typeIndicator === 2) return new TextDecoder('utf-16be', { fatal: false }).decode(payload).replace(/\0+$/, '').trim();
  return '';
}

async function parseQuickTimeMetaBox(file, start, end, out, isEn) {
  let offset = start;
  // ISO FullBox meta starts with 4-byte version/flags = 0; QuickTime meta starts directly with a child atom
  if (end - start >= 4) {
    const probe = new DataView(await readAsArrayBuffer(file.slice(start, start + 4)));
    if (probe.getUint32(0) === 0) offset += 4;
  }

  /** @type {string[]} */
  const keys = [];
  let ilstRange = null;

  for (let pos = offset; pos < end;) {
    if (pos + 8 > end) break;
    const hdrBuf = await readAsArrayBuffer(file.slice(pos, Math.min(pos + 16, end)));
    const hdrView = new DataView(hdrBuf);
    let size = hdrView.getUint32(0);
    let hdrSize = 8;
    const type = String.fromCharCode(...new Uint8Array(hdrBuf, 4, 4));
    if (size === 1) {
      if (hdrBuf.byteLength < 16) break;
      size = Number(hdrView.getBigUint64(8));
      hdrSize = 16;
    } else if (size === 0) {
      size = end - pos;
    }
    if (!Number.isSafeInteger(size) || size < hdrSize || pos + size > end) break;

    if (type === 'keys' && size >= hdrSize + 8 && size <= 1024 * 1024) {
      const kBuf = await readAsArrayBuffer(file.slice(pos + hdrSize, pos + size));
      const kView = new DataView(kBuf);
      const count = kView.getUint32(4);
      let kp = 8;
      for (let i = 0; i < count && kp + 8 <= kBuf.byteLength; i++) {
        const kSize = kView.getUint32(kp);
        if (kSize < 8 || kp + kSize > kBuf.byteLength) break;
        const name = new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(kBuf, kp + 8, kSize - 8));
        keys.push(name);
        kp += kSize;
      }
    } else if (type === 'ilst') {
      ilstRange = { start: pos + hdrSize, end: pos + size };
    }
    pos += size;
  }

  if (ilstRange && ilstRange.end - ilstRange.start <= 4 * 1024 * 1024) {
    const buf = await readAsArrayBuffer(file.slice(ilstRange.start, ilstRange.end));
    const view = new DataView(buf);
    const bytes = new Uint8Array(buf);
    for (let pos = 0; pos + 8 <= buf.byteLength;) {
      const itemSize = view.getUint32(pos);
      if (itemSize < 8 || pos + itemSize > buf.byteLength) break;
      const itemTypeBytes = bytes.subarray(pos + 4, pos + 8);
      const itemIndex = view.getUint32(pos + 4);
      const keyName = (itemIndex >= 1 && itemIndex <= keys.length)
        ? keys[itemIndex - 1]
        : String.fromCharCode(...itemTypeBytes);

      // Find `data` child atom inside item
      for (let dp = pos + 8; dp + 8 <= pos + itemSize;) {
        const dSize = view.getUint32(dp);
        const dType = String.fromCharCode(bytes[dp + 4], bytes[dp + 5], bytes[dp + 6], bytes[dp + 7]);
        if (dSize < 8 || dp + dSize > pos + itemSize) break;
        if (dType === 'data') {
          const text = decodeQtDataAtom(bytes.subarray(dp, dp + dSize));
          if (text) {
            out.tags[keyName] = text;
            const lowerKey = keyName.toLowerCase();
            if (
              lowerKey.includes('location.iso6709') ||
              lowerKey === 'location' ||
              lowerKey.startsWith('location-') ||
              (itemTypeBytes[0] === 0xa9 && String.fromCharCode(...itemTypeBytes.subarray(1)) === 'xyz')
            ) {
              const parsedGps = parseIso6709(text);
              if (parsedGps) out.gps = parsedGps;
            } else if (lowerKey.endsWith('.make')) {
              out.make = text;
            } else if (lowerKey.endsWith('.model')) {
              out.model = text;
            } else if (lowerKey.endsWith('.software') || lowerKey === '©too') {
              out.software = text;
            } else if (lowerKey.endsWith('.creationdate') || lowerKey === '©day') {
              out.creationDate = text;
            } else if (lowerKey.endsWith('.author') || lowerKey === '©art') {
              out.author = text;
            }
          }
        }
        dp += dSize;
      }
      pos += itemSize;
    }
  } else {
    out.tags[isEn ? 'Container Metadata Box (meta)' : 'Caixa de Metadados (meta)'] = isEn ? 'Present' : 'Presente';
  }
}

/**
 * Inspect MP4 / MOV / M4V / M4A container boxes without reading large mdat payloads.
 * @param {File} file
 * @param {string} [lang]
 */
export async function parseMp4Metadata(file, lang = 'pt-BR') {
  const isEn = lang === 'en';
  const out = {
    tags: /** @type {Record<string, string>} */ ({}),
    gps: /** @type {{ lat: number, lon: number, alt?: number } | null} */ (null),
    make: '',
    model: '',
    software: '',
    creationDate: '',
    author: '',
    hasUdta: false,
    hasXmp: false,
    hasMeta: false,
  };

  async function walk(start, end) {
    for (let offset = start; offset < end;) {
      if (end - offset < 8) break;
      const buffer = await readAsArrayBuffer(file.slice(offset, Math.min(offset + 32, end)));
      const bytes = new Uint8Array(buffer);
      const view = new DataView(buffer);
      const type = String.fromCharCode(...bytes.subarray(4, 8));
      let size = view.getUint32(0);
      let headerSize = 8;
      if (size === 1) {
        if (bytes.length < 16) break;
        size = Number(view.getBigUint64(8));
        headerSize = 16;
      } else if (size === 0) {
        size = end - offset;
      }
      if (!Number.isSafeInteger(size) || size < headerSize || offset + size > end) break;
      const boxEnd = offset + size;

      if (type === 'meta') {
        out.hasMeta = true;
        await parseQuickTimeMetaBox(file, offset + headerSize, boxEnd, out, isEn);
      } else if (type === 'udta') {
        out.hasUdta = true;
        out.tags[isEn ? 'User Data Box (udta)' : 'Caixa de Dados de Usuário (udta)'] = isEn ? 'Present' : 'Presente';
        await walk(offset + headerSize, boxEnd);
      } else if (bytes[4] === 0xa9 && String.fromCharCode(bytes[5], bytes[6], bytes[7]) === 'xyz' && size > headerSize + 4 && size <= 4096) {
        // QuickTime/Android `©xyz` atom inside `udta`: 2-byte length + 2-byte lang + ISO6709 string
        const xyzBuf = await readAsArrayBuffer(file.slice(offset + headerSize, boxEnd));
        if (xyzBuf.byteLength > 4) {
          const xyzText = new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(xyzBuf, 4)).replace(/\0+$/, '').trim();
          const parsedGps = parseIso6709(xyzText);
          if (parsedGps) {
            out.gps = parsedGps;
            out.tags['©xyz'] = xyzText;
          }
        }
      } else if (
        type === 'uuid' &&
        size >= headerSize + XMP_UUID.length &&
        XMP_UUID.every((b, i) => bytes[headerSize + i] === b)
      ) {
        out.hasXmp = true;
        out.tags[isEn ? 'XMP Metadata Box (uuid)' : 'Caixa de Metadados XMP (uuid)'] = isEn ? 'Present' : 'Presente';
      } else if (type === 'mvhd' && bytes.length >= headerSize + 12) {
        const ver = bytes[headerSize];
        let creationSec = 0;
        let modSec = 0;
        if (ver === 0 && size >= headerSize + 12) {
          creationSec = view.getUint32(headerSize + 4);
          modSec = view.getUint32(headerSize + 8);
        } else if (ver === 1 && size >= headerSize + 20 && bytes.length >= headerSize + 20) {
          creationSec = Number(view.getBigUint64(headerSize + 4));
          modSec = Number(view.getBigUint64(headerSize + 12));
        }
        if (creationSec > 0) {
          const dt = formatDate(new Date(QT_EPOCH_MS + creationSec * 1000), lang);
          out.tags[isEn ? 'Creation Date (mvhd)' : 'Data de Criação (mvhd)'] = dt;
          if (!out.creationDate) out.creationDate = dt;
        }
        if (modSec > 0) {
          out.tags[isEn ? 'Modification Date (mvhd)' : 'Data de Modificação (mvhd)'] = formatDate(new Date(QT_EPOCH_MS + modSec * 1000), lang);
        }
      } else if (MP4_CONTAINERS.has(type)) {
        await walk(offset + headerSize, boxEnd);
      }
      offset = boxEnd;
    }
  }

  await walk(0, file.size);
  return out;
}

/**
 * Main inspection function for any file.
 * Returns structured metadata sections, GPS info, privacy risk evaluation, and raw key-values.
 * @param {File} file
 * @param {string} [lang]
 */
export async function inspectFileMetadata(file, lang = 'pt-BR') {
  const isEn = lang === 'en';
  const ext = file.name.includes('.') ? (file.name.split('.').pop()?.toLowerCase() ?? '') : '';
  const isImage = ['jpg', 'jpeg', 'png', 'webp', 'avif', 'heic', 'heif', 'tif', 'tiff', 'gif', 'bmp', 'svg'].includes(ext);
  const isPdf = ext === 'pdf';
  const isOffice = ['docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp'].includes(ext);
  const isAudio = ['mp3', 'm4a', 'wav'].includes(ext);
  const isVideo = ['mp4', 'mov', 'm4v', 'webm'].includes(ext);
  const isMp4Family = ['mp4', 'mov', 'm4v', 'm4a'].includes(ext);
  const isSupportedInspector = isImage || isPdf || isOffice || ext === 'mp3' || isMp4Family;

  /** @type {Record<string, string>} */
  const general = {
    [isEn ? 'File Name' : 'Nome do Arquivo']: file.name,
    [isEn ? 'File Size' : 'Tamanho']: formatBytes(file.size, lang),
    [isEn ? 'Format / Extension' : 'Formato / Extensão']: ext ? ext.toUpperCase() : '—',
    [isEn ? 'MIME Type' : 'Tipo MIME']: file.type || (ext ? `application/${ext}` : 'application/octet-stream'),
    [isEn ? 'Last Modified' : 'Última Modificação']: formatDate(file.lastModified, lang),
  };

  /** @type {Record<string, string>} */
  const camera = {};

  /** @type {Record<string, string>} */
  const documentInfo = {};

  /** @type {Record<string, string>} */
  const mediaInfo = {};

  /** @type {{ latitude: number, longitude: number, altitude?: number, dmsLat: string, dmsLon: string } | null} */
  let gps = null;

  /** @type {Record<string, any>} */
  let rawTags = {};

  let inspectionFailed = false;

  // 1. Process Images
  if (isImage) {
    if (ext === 'svg') {
      try {
        const text = await file.text();
        const parser = new DOMParser();
        const doc = parser.parseFromString(text, 'image/svg+xml');
        if (doc.querySelector('parsererror')) {
          inspectionFailed = true;
        } else {
          const root = doc.documentElement;
          const w = root.getAttribute('width');
          const h = root.getAttribute('height');
          const viewBox = root.getAttribute('viewBox');
          if (w && h) general[isEn ? 'Dimensions' : 'Dimensões'] = `${w} × ${h}`;
          if (viewBox) general['ViewBox'] = viewBox;

          const title = getXmlTagText(doc, 'title');
          const desc = getXmlTagText(doc, 'desc');
          const metaEl = doc.querySelector('metadata');
          const metaCreator = getXmlTagText(doc, 'creator');
          const metaPublisher = getXmlTagText(doc, 'publisher');
          const metaText = metaEl ? (metaEl.textContent || '').trim() : '';

          const editorAttrs = [];
          const allEls = [root, ...root.querySelectorAll('*')];
          for (const el of allEls) {
            for (const attr of Array.from(el.attributes)) {
              if (/^(inkscape|sodipodi|dc|cc|rdf|adobe):/i.test(attr.name)) {
                editorAttrs.push(`${attr.name}=${attr.value}`);
              }
            }
          }

          let commentCount = 0;
          const walker = doc.createTreeWalker(doc, NodeFilter.SHOW_COMMENT);
          while (walker.nextNode()) commentCount++;

          if (title) documentInfo[isEn ? 'Title' : 'Título'] = title;
          if (desc) documentInfo[isEn ? 'Description' : 'Descrição'] = desc;
          if (metaCreator) documentInfo[isEn ? 'Author' : 'Autor'] = metaCreator;
          if (metaPublisher) documentInfo[isEn ? 'Publisher' : 'Publicador'] = metaPublisher;
          if (metaEl && metaText) documentInfo[isEn ? 'Embedded Metadata (<metadata>)' : 'Metadados Embutidos (<metadata>)'] = metaText.slice(0, 240);
          const inkscape = root.getAttribute('inkscape:version');
          const docname = root.getAttribute('sodipodi:docname');
          if (inkscape) documentInfo['Software (Inkscape)'] = inkscape;
          if (docname) documentInfo[isEn ? 'Original File Name' : 'Nome Original do Arquivo'] = docname;
          if (editorAttrs.length > 0 && !inkscape && !docname) {
            documentInfo[isEn ? 'Editor Attributes' : 'Atributos de Editor'] = `${editorAttrs.length} (${editorAttrs.slice(0, 3).join(', ')})`;
          }
          if (commentCount > 0) {
            documentInfo[isEn ? 'XML Comments' : 'Comentários XML'] = isEn ? `${commentCount} comment(s)` : `${commentCount} comentário(s)`;
          }

          rawTags = { ...documentInfo, width: w, height: h, viewBox };
          if (!w) delete rawTags.width;
          if (!h) delete rawTags.height;
          if (!viewBox) delete rawTags.viewBox;
        }
      } catch (err) {
        inspectionFailed = true;
        console.warn('SVG metadata parsing error:', err);
      }
    } else {
      try {
        const buffer = await readAsArrayBuffer(file);
        const exifr = await getExifr();
        const parsed = await exifr.parse(buffer, {
          tiff: true,
          xmp: true,
          icc: true,
          iptc: true,
          jfif: true,
          ihdr: true,
        });

        if (parsed) {
          rawTags = { ...parsed };

          // Camera & Device info
          if (parsed.Make) camera[isEn ? 'Make' : 'Fabricante'] = String(parsed.Make);
          if (parsed.Model) camera[isEn ? 'Camera Model' : 'Modelo da Câmera'] = String(parsed.Model);
          if (parsed.LensModel || parsed.Lens) camera[isEn ? 'Lens Model' : 'Lente / Objetiva'] = String(parsed.LensModel || parsed.Lens);
          if (parsed.Software) camera[isEn ? 'Software / Firmware' : 'Software / Firmware'] = String(parsed.Software);
          if (parsed.HostComputer) camera[isEn ? 'Host Device' : 'Dispositivo de Origem'] = String(parsed.HostComputer);

          // Shot parameters
          if (parsed.DateTimeOriginal) camera[isEn ? 'Date Taken' : 'Data e Hora da Captura'] = formatDate(parsed.DateTimeOriginal, lang);
          else if (parsed.CreateDate) camera[isEn ? 'Creation Date' : 'Data de Criação'] = formatDate(parsed.CreateDate, lang);
          else if (parsed.ModifyDate) camera[isEn ? 'Modification Date' : 'Data de Modificação'] = formatDate(parsed.ModifyDate, lang);

          if (parsed.ExposureTime) camera[isEn ? 'Exposure Time' : 'Tempo de Exposição'] = formatExposureTime(parsed.ExposureTime);
          if (parsed.FNumber) camera[isEn ? 'Aperture' : 'Abertura do Diafragma'] = `f/${parsed.FNumber}`;
          if (parsed.ISO) camera[isEn ? 'ISO Speed' : 'Sensibilidade ISO'] = `ISO ${parsed.ISO}`;
          if (parsed.FocalLength) {
            camera[isEn ? 'Focal Length' : 'Distância Focal'] = `${parsed.FocalLength} mm` +
              (parsed.FocalLengthIn35mmFormat ? (isEn ? ` (35mm equiv: ${parsed.FocalLengthIn35mmFormat} mm)` : ` (equiv. 35mm: ${parsed.FocalLengthIn35mmFormat} mm)`) : '');
          }
          if (parsed.ExposureProgram) camera[isEn ? 'Exposure Program' : 'Programa de Exposição'] = String(parsed.ExposureProgram);
          if (parsed.MeteringMode) camera[isEn ? 'Metering Mode' : 'Modo de Medição'] = String(parsed.MeteringMode);
          if (parsed.Flash !== undefined) camera['Flash'] = String(parsed.Flash);
          if (parsed.WhiteBalance) camera[isEn ? 'White Balance' : 'Balanço de Branco'] = String(parsed.WhiteBalance);
          if (parsed.Orientation) camera[isEn ? 'Orientation' : 'Orientação EXIF'] = String(parsed.Orientation);

          // Dimensions & Color
          const w = parsed.ImageWidth || parsed.ExifImageWidth;
          const h = parsed.ImageHeight || parsed.ExifImageHeight;
          if (w && h) {
            const mp = ((w * h) / 1000000).toFixed(1);
            general[isEn ? 'Dimensions' : 'Dimensões'] = `${w} × ${h} px (${mp} Megapixels)`;
          }
          if (parsed.ColorSpace) camera[isEn ? 'Color Space' : 'Espaço de Cor'] = String(parsed.ColorSpace);
          if (parsed.ProfileDescription) camera[isEn ? 'ICC Profile' : 'Perfil ICC'] = String(parsed.ProfileDescription);

          // Copyright & Author
          if (parsed.Artist || parsed.creator || parsed.byline) {
            documentInfo[isEn ? 'Author / Artist' : 'Autor / Artista'] = String(parsed.Artist || parsed.creator || parsed.byline);
          }
          if (parsed.Copyright || parsed.rights) {
            documentInfo[isEn ? 'Copyright' : 'Direitos Autorais (Copyright)'] = String(parsed.Copyright || parsed.rights);
          }
        }

        // GPS coordinates extraction (preserve altitude 0 m!)
        const gpsCoords = await exifr.gps(buffer);
        if (gpsCoords && typeof gpsCoords.latitude === 'number' && typeof gpsCoords.longitude === 'number') {
          const lat = gpsCoords.latitude;
          const lon = gpsCoords.longitude;
          const rawAlt = parsed?.GPSAltitude ?? gpsCoords.altitude;
          const numAlt = rawAlt !== undefined && rawAlt !== null ? Number(rawAlt) : NaN;

          gps = {
            latitude: lat,
            longitude: lon,
            altitude: Number.isFinite(numAlt) ? numAlt : undefined,
            dmsLat: toDms(lat, true, lang),
            dmsLon: toDms(lon, false, lang),
          };
        }
      } catch (err) {
        inspectionFailed = true;
        console.warn('exifr parse warning:', err);
      }
    }
  }

  // 2. Process PDFs
  if (isPdf) {
    try {
      const buffer = await readAsArrayBuffer(file);
      const pdfMeta = await parsePdfMetadata(buffer, lang);
      Object.assign(documentInfo, pdfMeta);
      rawTags = { ...pdfMeta };
    } catch (err) {
      inspectionFailed = true;
      console.warn('PDF inspection warning:', err);
    }
  }

  // 3. Process Office / ODF Documents
  if (isOffice) {
    try {
      const buffer = await readAsArrayBuffer(file);
      const officeMeta = await parseOfficeMetadata(buffer, lang);
      Object.assign(documentInfo, officeMeta);
      rawTags = { ...officeMeta };
    } catch (err) {
      inspectionFailed = true;
      console.warn('Office inspection warning:', err);
    }
  }

  // 4. Process MP3 Audio
  if (ext === 'mp3') {
    try {
      const buffer = await readAsArrayBuffer(file);
      const mp3Meta = parseMp3Tags(buffer, lang);
      Object.assign(mediaInfo, mp3Meta);
      rawTags = { ...mp3Meta };
    } catch (err) {
      inspectionFailed = true;
      console.warn('MP3 inspection warning:', err);
    }
  }

  // 5. Process MP4 / MOV / M4V / M4A containers
  if (isMp4Family) {
    try {
      const mp4 = await parseMp4Metadata(file, lang);
      Object.assign(mediaInfo, mp4.tags);
      rawTags = { ...mp4.tags };
      if (mp4.make) camera[isEn ? 'Make' : 'Fabricante'] = mp4.make;
      if (mp4.model) camera[isEn ? 'Camera Model' : 'Modelo da Câmera'] = mp4.model;
      if (mp4.software) camera[isEn ? 'Software / Firmware' : 'Software / Firmware'] = mp4.software;
      if (mp4.creationDate) camera[isEn ? 'Creation Date' : 'Data de Criação'] = mp4.creationDate;
      if (mp4.author) documentInfo[isEn ? 'Author' : 'Autor'] = mp4.author;
      if (mp4.gps) {
        gps = {
          latitude: mp4.gps.lat,
          longitude: mp4.gps.lon,
          altitude: mp4.gps.alt,
          dmsLat: toDms(mp4.gps.lat, true, lang),
          dmsLon: toDms(mp4.gps.lon, false, lang),
        };
      }
    } catch (err) {
      inspectionFailed = true;
      console.warn('MP4 inspection warning:', err);
    }
  }

  // 6. Calculate Privacy Health Assessment
  const findings = [];
  let riskLevel = 'clean'; // 'clean' | 'warning' | 'danger' | 'uninspected'
  let riskTitle = '';
  let riskDescription = '';

  if (gps) {
    riskLevel = 'danger';
    findings.push(isEn
      ? '📍 Exact GPS Coordinates (physical location where photo/video was captured)'
      : '📍 Coordenadas de GPS Exatas (localização física onde a foto/vídeo foi capturado)'
    );
  }

  const cameraMake = camera[isEn ? 'Make' : 'Fabricante'];
  const cameraModel = camera[isEn ? 'Camera Model' : 'Modelo da Câmera'];
  if (cameraModel || cameraMake) {
    findings.push(isEn
      ? `📷 Device Identifier: ${cameraMake || ''} ${cameraModel || ''}`.trim()
      : `📷 Identificador de Dispositivo: ${cameraMake || ''} ${cameraModel || ''}`.trim()
    );
    if (riskLevel !== 'danger') riskLevel = 'warning';
  }

  const captureDate = camera[isEn ? 'Date Taken' : 'Data e Hora da Captura'] ||
                      camera[isEn ? 'Creation Date' : 'Data de Criação'];
  if (captureDate) {
    findings.push(isEn
      ? `🕒 Exact Capture/Creation Date & Time: ${captureDate}`
      : `🕒 Data e Horário de Captura/Criação: ${captureDate}`
    );
    if (riskLevel !== 'danger') riskLevel = 'warning';
  }

  const authorName = documentInfo[isEn ? 'Author' : 'Autor'] ||
                     documentInfo[isEn ? 'Author / Artist' : 'Autor / Artista'] ||
                     documentInfo[isEn ? 'XMP Author' : 'Autor (XMP)'] ||
                     documentInfo[isEn ? 'Original Author' : 'Autor Original'] ||
                     documentInfo[isEn ? 'Last Modified By' : 'Última Modificação Por'];
  if (authorName) {
    findings.push(isEn
      ? `👤 Author / Username: "${authorName}"`
      : `👤 Nome do Autor / Usuário: "${authorName}"`
    );
    if (riskLevel !== 'danger') riskLevel = 'warning';
  }

  const sw = camera[isEn ? 'Software / Firmware' : 'Software / Firmware'] ||
             documentInfo[isEn ? 'Application' : 'Aplicativo Gerador'] ||
             documentInfo[isEn ? 'Generating Software' : 'Software Gerador'] ||
             documentInfo[isEn ? 'XMP Creator Tool' : 'Software (XMP)'] ||
             documentInfo['Software (Inkscape)'];
  if (sw) {
    findings.push(isEn
      ? `💻 Software / Tool History: ${sw}`
      : `💻 Histórico de Software Utilizado: ${sw}`
    );
    if (riskLevel !== 'danger') riskLevel = 'warning';
  }

  if (
    documentInfo[isEn ? 'Embedded Metadata (<metadata>)' : 'Metadados Embutidos (<metadata>)'] ||
    documentInfo[isEn ? 'XMP Metadata Stream' : 'Metadados XMP (Catálogo)'] ||
    documentInfo[isEn ? 'Custom Properties' : 'Propriedades Personalizadas'] ||
    documentInfo[isEn ? 'Comments / Reviewers' : 'Comentários / Revisores'] ||
    documentInfo[isEn ? 'XML Comments' : 'Comentários XML'] ||
    documentInfo[isEn ? 'Editor Attributes' : 'Atributos de Editor'] ||
    documentInfo[isEn ? 'Page-Level Metadata / PieceInfo' : 'Metadados / PieceInfo de Página'] ||
    Object.keys(documentInfo).some(k => k.startsWith('Custom Info:') || k.startsWith('Info Personalizada:'))
  ) {
    findings.push(isEn
      ? '🗂️ Additional embedded metadata, comments, or custom properties detected'
      : '🗂️ Metadados embutidos, comentários ou propriedades personalizadas adicionais detectados'
    );
    if (riskLevel !== 'danger') riskLevel = 'warning';
  }

  const artist = mediaInfo[isEn ? 'Artist' : 'Artista'];
  const mediaTitle = mediaInfo[isEn ? 'Title' : 'Título'];
  if (artist || mediaTitle) {
    findings.push(isEn
      ? `🎵 Media Metadata (Artist: ${artist || '—'}, Title: ${mediaTitle || '—'})`
      : `🎵 Metadados de Mídia (Artista: ${artist || '—'}, Título: ${mediaTitle || '—'})`
    );
    if (riskLevel !== 'danger') riskLevel = 'warning';
  }

  if (
    mediaInfo[isEn ? 'User Data Box (udta)' : 'Caixa de Dados de Usuário (udta)'] ||
    mediaInfo[isEn ? 'XMP Metadata Box (uuid)' : 'Caixa de Metadados XMP (uuid)'] ||
    mediaInfo[isEn ? 'Container Metadata Box (meta)' : 'Caixa de Metadados (meta)'] ||
    mediaInfo[isEn ? 'APEv2 Tag' : 'Tag APEv2']
  ) {
    findings.push(isEn
      ? '📦 Additional container metadata boxes/tags detected'
      : '📦 Caixas ou tags adicionais de metadados detectadas no contêiner'
    );
    if (riskLevel !== 'danger') riskLevel = 'warning';
  }

  if (riskLevel === 'danger') {
    riskTitle = isEn ? '⚠️ High Privacy Risk Detected!' : '⚠️ Alto Risco de Privacidade Detectado!';
    riskDescription = isEn
      ? 'This file contains exact GPS coordinates. Anyone receiving this file can trace the exact location where it was captured.'
      : 'Este arquivo contém coordenadas de GPS exatas. Qualquer pessoa que receber este arquivo pode ver o local exato onde foi capturado.';
  } else if (riskLevel === 'warning') {
    riskTitle = isEn ? '⚠️ Moderate Privacy Risk' : '⚠️ Risco Moderado de Privacidade';
    riskDescription = isEn
      ? 'This file contains device identification info, capture/creation timestamp, author names, or additional embedded metadata.'
      : 'Este arquivo contém identificação do dispositivo, data de criação/captura, autoria ou metadados embutidos adicionais.';
  } else if (!isSupportedInspector || inspectionFailed) {
    riskLevel = 'uninspected';
    riskTitle = isEn ? 'ℹ️ Format Not Fully Inspected' : 'ℹ️ Formato Não Inspecionado Completamente';
    riskDescription = inspectionFailed
      ? (isEn
          ? 'Could not fully parse this file’s metadata. Check it with a dedicated tool (e.g., ExifTool) before sharing.'
          : 'Não foi possível analisar completamente os metadados deste arquivo. Confira-o com uma ferramenta dedicada (ex.: ExifTool) antes de compartilhar.')
      : (isEn
          ? `The browser viewer does not currently inspect ${ext ? ext.toUpperCase() : 'this format'}. Do not assume this file is clean.`
          : `O visualizador do navegador ainda não inspeciona ${ext ? ext.toUpperCase() : 'este formato'}. Não presuma que o arquivo está limpo.`);
  } else {
    riskTitle = isEn ? '✅ No Supported Risks Detected' : '✅ Nenhum Risco Compatível Detectado';
    riskDescription = isEn
      ? 'No GPS coordinates, author metadata, or device identifiers were found by the checks for this format. This does not guarantee complete anonymity.'
      : 'Nenhum metadado de GPS, autoria ou dispositivo foi encontrado pelas verificações deste formato. Isso não garante anonimização completa.';
  }

  const combinedAllTags = {
    ...general,
    ...camera,
    ...documentInfo,
    ...mediaInfo,
  };

  if (gps) {
    combinedAllTags[isEn ? 'GPS Latitude' : 'Latitude GPS'] = `${gps.latitude.toFixed(6)} (${gps.dmsLat})`;
    combinedAllTags[isEn ? 'GPS Longitude' : 'Longitude GPS'] = `${gps.longitude.toFixed(6)} (${gps.dmsLon})`;
    if (gps.altitude !== undefined) {
      combinedAllTags[isEn ? 'GPS Altitude' : 'Altitude GPS'] = `${gps.altitude} m`;
    }
  }

  const allDataTags = {
    ...combinedAllTags,
    ...rawTags,
  };

  return {
    file,
    ext,
    isImage,
    isPdf,
    isOffice,
    isAudio,
    isVideo,
    general,
    camera,
    documentInfo,
    mediaInfo,
    gps,
    rawTags: allDataTags,
    assessment: {
      level: riskLevel,
      title: riskTitle,
      description: riskDescription,
      findings,
    },
  };
}
