import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import puppeteer from 'puppeteer';
import sharp from 'sharp';
import { exiftoolPath } from 'exiftool-vendored';
import JSZip from 'jszip';
import { PDFDocument, PDFName, PDFString } from 'pdf-lib';

// Run against `astro dev --background`. External traffic is intercepted so that
// fixture coordinates and filenames cannot reach analytics or map providers.
const origin = process.env.TEST_ORIGIN || 'http://localhost:4321';
const dir = await mkdtemp(path.join(tmpdir(), 'metadata-verification-'));
const tool = await exiftoolPath();
const exif = (...args) => execFileSync(tool, args, { encoding: 'utf8' });
const metadata = file => JSON.parse(exif('-j', '-G1', '-n', file))[0];
const rows = [];
const checks = [];
let heicRuntimeVersions = null;
const check = (name, fn) => { fn(); checks.push(name); };
const fixtures = [];
const width = 48, height = 32;
const pixels = Buffer.alloc(width * height * 3);
for (let i = 0; i < pixels.length; i++) pixels[i] = (i * 73 + (i >> 4) * 19) % 256;
const image = () => sharp(pixels, { raw: { width, height, channels: 3 } });
for (const ext of ['jpg', 'png', 'webp', 'avif', 'tiff', 'gif']) {
  const input = path.join(dir, `fixture.${ext}`);
  let pipeline = image();
  if (ext === 'jpg') pipeline = pipeline.jpeg({ quality: 91 });
  else pipeline = pipeline[ext]();
  await pipeline.toFile(input);
  if (['jpg', 'png', 'webp', 'avif', 'tiff'].includes(ext)) {
    exif('-overwrite_original', '-Artist=Audit Test Author', '-GPSLatitude=23.55', '-GPSLatitudeRef=S', '-GPSLongitude=46.63', '-GPSLongitudeRef=W', input);
  } else exif('-overwrite_original', '-Comment=Audit Test Comment', input);
  fixtures.push({ ext, input });
}
// Small uncompressed BMP with the same generated RGB pixels.
const stride = Math.ceil(width * 3 / 4) * 4;
const bmp = Buffer.alloc(54 + stride * height);
bmp.write('BM'); bmp.writeUInt32LE(bmp.length, 2); bmp.writeUInt32LE(54, 10);
bmp.writeUInt32LE(40, 14); bmp.writeInt32LE(width, 18); bmp.writeInt32LE(height, 22);
bmp.writeUInt16LE(1, 26); bmp.writeUInt16LE(24, 28);
for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
  const src = (y * width + x) * 3, dst = 54 + (height - 1 - y) * stride + x * 3;
  bmp[dst] = pixels[src + 2]; bmp[dst + 1] = pixels[src + 1]; bmp[dst + 2] = pixels[src];
}
await writeFile(path.join(dir, 'fixture.bmp'), bmp);
fixtures.push({ ext: 'bmp', input: path.join(dir, 'fixture.bmp') });
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="32"><title>Audit Test Author</title><desc>Audit Test Description</desc><metadata>Audit Test Metadata</metadata><rect width="48" height="32" fill="red"/></svg>';
await writeFile(path.join(dir, 'fixture.svg'), svg);
fixtures.push({ ext: 'svg', input: path.join(dir, 'fixture.svg') });
if (process.env.HEIC_FIXTURE) {
  const input = path.join(dir, 'fixture.heic');
  await writeFile(input, await readFile(process.env.HEIC_FIXTURE));
  exif('-overwrite_original', '-Artist=Audit Test Author', input);
  fixtures.push({ ext: 'heic', input });
}

const browser = await puppeteer.launch({
  headless: true,
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : process.platform === 'darwin' ? { executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' } : {}),
});
const page = await browser.newPage();
const external = [];
await page.setRequestInterception(true);
page.on('request', request => {
  if (request.url().startsWith(origin) || /^(data:|blob:|about:)/.test(request.url())) return request.continue();
  external.push(request.url());
  const type = request.resourceType();
  return request.respond({ status: 200,
    contentType: type === 'script' ? 'application/javascript' : type === 'stylesheet' ? 'text/css' : 'text/html',
    body: type === 'script' || type === 'stylesheet' ? '' : '<!doctype html><title>Intercepted external request</title>',
  });
});
const consoleErrors = [];
page.on('pageerror', err => consoleErrors.push(String(err)));
if (process.env.DEBUG_BROWSER === '1') page.on('console', message => {
  if (['warn', 'error'].includes(message.type())) console.error(message.text().slice(0, 1200));
});

async function clean(input, format = 'original', lang = 'pt-BR') {
  const bytes = [...await readFile(input)];
  const result = await page.evaluate(async ({ bytes, name, format, lang }) => {
    const { removeMetadata } = await import('/src/scripts/metadataRemover.js');
    const result = await removeMetadata(new File([new Uint8Array(bytes)], name), undefined, { format, lang });
    return { name: result.filename, mime: result.blob.type, bytes: [...new Uint8Array(await result.blob.arrayBuffer())] };
  }, { bytes, name: path.basename(input), format, lang });
  const output = path.join(dir, `out-${format}-${lang}-${result.name}`);
  await writeFile(output, Buffer.from(result.bytes));
  return { output, name: result.name, mime: result.mime };
}

async function inspect(input, lang = 'en') {
  const bytes = [...await readFile(input)];
  return page.evaluate(async ({ bytes, name, lang }) => {
    const { inspectFileMetadata } = await import('/src/scripts/metadataViewer.js');
    const r = await inspectFileMetadata(new File([new Uint8Array(bytes)], name), lang);
    return {
      isImage: r.isImage,
      gps: r.gps,
      camera: r.camera,
      documentInfo: r.documentInfo,
      mediaInfo: r.mediaInfo,
      assessment: r.assessment,
    };
  }, { bytes, name: path.basename(input), lang });
}
const selectedTags = tags => Object.fromEntries(Object.entries(tags).filter(([key]) => /:(Artist|GPSLatitude|GPSLongitude|Comment|Title|Author|Creator|Producer|Subject|Keywords)$/.test(key)));
function pngChunks(buffer, type) {
  const chunks = [];
  for (let pos = 8; pos + 12 <= buffer.length;) {
    const n = buffer.readUInt32BE(pos), kind = buffer.toString('ascii', pos + 4, pos + 8);
    if (kind === type) chunks.push(buffer.subarray(pos, pos + n + 12));
    pos += n + 12;
  }
  return Buffer.concat(chunks);
}

function mp4Box(type, ...payload) {
  const header = Buffer.alloc(8);
  header.writeUInt32BE(8 + payload.reduce((size, bytes) => size + bytes.length, 0));
  header.write(type, 4, 'ascii');
  return Buffer.concat([header, ...payload]);
}

try {
  await page.goto(origin, { waitUntil: 'networkidle0' });
  for (const { ext, input } of fixtures) {
    const before = selectedTags(metadata(input));
    const { output, name, mime } = await clean(input);
    if (ext === 'heic') {
      const versions = await page.evaluate(() => window.metadataRemoverDecoderVersions?.());
      heicRuntimeVersions = versions;
      check('HEIC: patched native codec versions linked at runtime', () => assert.deepEqual(versions, { libheif: '1.23.7', libde265: '1.1.3' }));
    }
    const tags = metadata(output), after = selectedTags(tags);
    check(`${ext}: selected personal tags removed`, () => assert.equal(Object.keys(after).length, 0));
    if (!['bmp', 'svg'].includes(ext)) assert.ok(Object.keys(before).length, `${ext}: fixture must contain metadata`);
    const expectedExt = ['heic'].includes(ext) ? 'jpg' : ['tiff', 'gif', 'bmp'].includes(ext) ? 'png' : ext;
    check(`${ext}: documented default output`, () => assert.ok(name.endsWith(`.${ext === 'avif' && mime === 'image/webp' ? 'webp' : expectedExt}`)));
    let pixelComparison = 'not compared';
    if (!['svg', 'heic'].includes(ext)) {
      const a = await (ext === 'bmp' ? image() : sharp(input)).ensureAlpha().raw().toBuffer();
      const b = await sharp(output).ensureAlpha().raw().toBuffer();
      let changed = 0;
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) changed++;
      pixelComparison = `${changed} of ${a.length} channel values changed`;
      if (['png', 'bmp', 'gif'].includes(ext)) check(`${ext}: fixture pixels preserved`, () => assert.ok(b.equals(a), `${ext}: decoded pixel mismatch`));
    }
    if (ext === 'png') {
      const inputBytes = await readFile(input), outputBytes = await readFile(output);
      check('PNG: original IDAT bytes preserved', () => assert.deepEqual(pngChunks(outputBytes, 'IDAT'), pngChunks(inputBytes, 'IDAT')));
    }
    rows.push({ format: ext, output: name.split('.').pop(), mime, before, after, pixelComparison,
      inputSha256: createHash('sha256').update(await readFile(input)).digest('hex'),
      outputSha256: createHash('sha256').update(await readFile(output)).digest('hex') });
  }
  // A format explicitly selected by the user always takes the conversion path.
  for (const format of ['jpg', 'png', 'webp', 'avif']) {
    const result = await clean(fixtures.find(f => f.ext === 'png').input, format);
    check(`PNG → ${format}: personal tags absent`, () => assert.equal(Object.keys(selectedTags(metadata(result.output))).length, 0));
  }
  // Verify EN locale filename for multi-format ZIP download
  const allEn = await clean(fixtures.find(f => f.ext === 'png').input, 'all', 'en');
  check('PNG → all (en): English ZIP filename', () => assert.equal(allEn.name, 'fixture-all-formats.zip'));

  // SVG comments, child editor attributes, preserved xlink:href, malformed rejection, and viewer detection
  const svgRichInput = path.join(dir, 'rich.svg');
  const svgRich = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="10" height="10"><!-- SECRET SVG COMMENT --><metadata><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator>Alice Secret</dc:creator></rdf:RDF></metadata><defs><rect id="r" width="5" height="5"/></defs><use xlink:href="#r" inkscape:label="SecretLayer"/></svg>';
  await writeFile(svgRichInput, svgRich);
  const svgRichInspected = await inspect(svgRichInput, 'en');
  check('SVG viewer: detects embedded metadata/author/comments', () => {
    assert.equal(svgRichInspected.assessment.level, 'warning');
    assert.equal(svgRichInspected.documentInfo.Author, 'Alice Secret');
  });
  const svgRichOut = await clean(svgRichInput);
  const svgRichOutText = await readFile(svgRichOut.output, 'utf8');
  check('SVG: comments and child editor attrs stripped while xlink:href stays valid', () => {
    assert.ok(!svgRichOutText.includes('SECRET SVG COMMENT'));
    assert.ok(!svgRichOutText.includes('SecretLayer'));
    assert.ok(!svgRichOutText.includes('Alice Secret'));
    assert.ok(svgRichOutText.includes('xlink:href'));
    assert.ok(svgRichOutText.includes('xmlns:xlink'));
  });
  const svgBrokenInput = path.join(dir, 'broken.svg');
  await writeFile(svgBrokenInput, '<svg><unclosed');
  await assert.rejects(clean(svgBrokenInput), /malformed SVG/i);
  checks.push('SVG: malformed XML rejected instead of emitting parsererror');

  // AVIF viewer and GPS altitude 0 m preservation
  const avifInspected = await inspect(fixtures.find(f => f.ext === 'avif').input, 'en');
  check('AVIF viewer: detects GPS and author metadata', () => {
    assert.equal(avifInspected.isImage, true);
    assert.equal(avifInspected.assessment.level, 'danger');
    assert.ok(avifInspected.gps);
  });
  const jpgAlt0Input = path.join(dir, 'alt0.jpg');
  await image().jpeg().toFile(jpgAlt0Input);
  exif('-overwrite_original', '-GPSLatitude=10', '-GPSLatitudeRef=N', '-GPSLongitude=20', '-GPSLongitudeRef=E', '-GPSAltitude=0', '-GPSAltitudeRef=Above Sea Level', jpgAlt0Input);
  const jpgAlt0Inspected = await inspect(jpgAlt0Input, 'en');
  check('JPEG viewer: preserves GPS altitude 0 m', () => assert.equal(jpgAlt0Inspected.gps?.altitude, 0));

  for (const ext of ['gif', 'tiff']) {
    const input = path.join(dir, `animated.${ext}`);
    await sharp(Buffer.concat([pixels, Buffer.from(pixels.map(n => 255 - n))]), {
      raw: { width, height: height * 2, channels: 3, pageHeight: height },
    })[ext]().toFile(input);
    assert.equal((await sharp(input, { animated: true }).metadata()).pages, 2);
    const result = await clean(input);
    const info = await sharp(result.output).metadata();
    check(`${ext}: default PNG has one frame/page`, () => { assert.equal(info.format, 'png'); assert.equal(info.pages || 1, 1); assert.equal(info.height, height); });
  }
  // Transparent pixels survive PNG export; JPEG deliberately composites white.
  const transparent = path.join(dir, 'transparent.png');
  await sharp({ create: { width: 2, height: 2, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toFile(transparent);
  const opaqueResult = await clean(transparent, 'jpg');
  const rgb = await sharp(opaqueResult.output).raw().toBuffer();
  check('JPEG conversion composites transparency on white', () => assert.ok(rgb.every(value => value >= 254)));
  // Exercise Office package properties, dangling reference cleanup, ODF mimetype STORE, and viewer XML safety.
  for (const ext of ['docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp']) {
    const zip = new JSZip();
    const isOdf = ['odt', 'ods', 'odp'].includes(ext);
    if (isOdf) zip.file('mimetype', `application/vnd.oasis.opendocument.text`, { compression: 'STORE' });
    zip.file('[Content_Types].xml', '<Types><Override PartName="/docProps/custom.xml" ContentType="application/xml"/></Types>');
    zip.file('_rels/.rels', '<Relationships><Relationship Id="rId3" Target="docProps/custom.xml"/><Relationship Id="rId4" Target="docProps/thumbnail.png"/></Relationships>');
    zip.file('docProps/core.xml', '<cp:coreProperties xmlns:cp="urn:cp" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title/><dc:creator>Audit &amp; Test Author</dc:creator><dc:title>LaterTitle</dc:title></cp:coreProperties>');
    zip.file('docProps/app.xml', '<app><Company>Audit Test Company</Company></app>');
    zip.file('docProps/custom.xml', '<custom>Audit Test Secret</custom>');
    zip.file('docProps/thumbnail.png', 'Audit Test Thumbnail');
    zip.file('meta.xml', '<office:document-meta xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" office:version="1.3"><office:meta>Audit Test Author</office:meta></office:document-meta>');
    zip.file('META-INF/manifest.xml', '<manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"><manifest:file-entry manifest:full-path="Thumbnails/thumbnail.png"/></manifest>');
    zip.file('Thumbnails/thumbnail.png', 'Audit ODF Thumbnail');
    zip.file('word/comments.xml', '<comment>Audit Test Comment</comment>');
    const input = path.join(dir, `fixture.${ext}`);
    await writeFile(input, await zip.generateAsync({ type: 'nodebuffer' }));
    if (ext === 'docx') {
      const docxInspected = await inspect(input, 'en');
      check('DOCX viewer: decodes XML entities and handles self-closing tags', () => {
        assert.equal(docxInspected.documentInfo['Original Author'], 'Audit & Test Author');
        assert.ok(!docxInspected.documentInfo.Title);
        assert.ok(docxInspected.documentInfo['Custom Properties']);
      });
    }
    const result = await clean(input);
    const outBuf = await readFile(result.output);
    const outputZip = await JSZip.loadAsync(outBuf);
    check(`${ext}: document properties cleared and dangling refs pruned`, () => {
      assert.equal(outputZip.file('docProps/custom.xml'), null);
      assert.equal(outputZip.file('docProps/thumbnail.png'), null);
      assert.equal(outputZip.file('Thumbnails/thumbnail.png'), null);
    });
    assert.ok(!(await outputZip.file('_rels/.rels').async('string')).includes('docProps/custom.xml'));
    assert.ok(!(await outputZip.file('[Content_Types].xml').async('string')).includes('docProps/custom.xml'));
    assert.ok(!(await outputZip.file('META-INF/manifest.xml').async('string')).includes('Thumbnails/thumbnail.png'));
    for (const name of ['docProps/core.xml', 'docProps/app.xml', 'meta.xml']) {
      assert.ok(!(await outputZip.file(name).async('string')).includes('Audit'));
    }
    if (isOdf) {
      const firstNameLen = outBuf.readUInt16LE(26);
      const firstName = outBuf.subarray(30, 30 + firstNameLen).toString('utf8');
      const firstMethod = outBuf.readUInt16LE(8);
      check(`${ext}: mimetype stays first and uncompressed (STORE)`, () => {
        assert.equal(firstName, 'mimetype');
        assert.equal(firstMethod, 0);
      });
      assert.ok((await outputZip.file('meta.xml').async('string')).includes('office:version="1.3"'));
    }
    assert.ok((await outputZip.file('word/comments.xml').async('string')).includes('Audit Test Comment'));
    rows.push({ format: ext, output: ext, verified: 'Synthetic package properties cleared, dangling refs pruned; ODF mimetype stored first. Comment entry retained.' });
  }
  // PDF standard fields, CreationDate/ModDate removal, page-level Metadata/PieceInfo detach, and viewer XMP/custom detection.
  const pdf = await PDFDocument.create();
  const pdfPage = pdf.addPage();
  const pdfField = pdf.getForm().createTextField('reference');
  pdfField.setText('Ref-103');
  pdfField.addToPage(pdfPage);
  pdf.setAuthor('Audit Test Author');
  pdf.setTitle('Audit Test Title');
  pdf.setCreationDate(new Date('2025-05-01T12:00:00Z'));
  pdf.setModificationDate(new Date('2025-05-02T12:00:00Z'));
  const info = pdf.context.lookup(pdf.context.trailerInfo.Info);
  info.set(PDFName.of('CustomSecret'), PDFString.of('Audit Test Custom Secret'));
  const xmp = pdf.context.stream('<x:xmpmeta xmlns:x="adobe:ns:meta/">Audit Test XMP Author</x:xmpmeta>', { Type: 'Metadata', Subtype: 'XML' });
  pdf.catalog.set(PDFName.of('Metadata'), pdf.context.register(xmp));
  const pageXmp = pdf.context.stream('<x:xmpmeta xmlns:x="adobe:ns:meta/">Page Metadata</x:xmpmeta>', { Type: 'Metadata', Subtype: 'XML' });
  pdfPage.node.set(PDFName.of('Metadata'), pdf.context.register(pageXmp));
  const pdfInput = path.join(dir, 'fixture.pdf'); await writeFile(pdfInput, await pdf.save());
  const pdfInspected = await inspect(pdfInput, 'en');
  check('PDF viewer: detects XMP stream, page metadata, and custom Info', () => {
    assert.equal(pdfInspected.assessment.level, 'warning');
    assert.ok(pdfInspected.documentInfo['XMP Metadata Stream']);
    assert.ok(pdfInspected.documentInfo['Page-Level Metadata / PieceInfo']);
    assert.equal(pdfInspected.documentInfo['Custom Info: CustomSecret'], 'Audit Test Custom Secret');
  });
  const pdfOut = await clean(pdfInput);
  const pdfTags = metadata(pdfOut.output);
  const reopenedPdf = await PDFDocument.load(await readFile(pdfOut.output));
  check('PDF: cleaned PDF reopens with page and form value intact', () => {
    assert.equal(reopenedPdf.getPageCount(), 1);
    assert.equal(reopenedPdf.getForm().getTextField('reference').getText(), 'Ref-103');
    assert.equal(reopenedPdf.getPages()[0].node.get(PDFName.of('Metadata')), undefined);
  });
  check('PDF: standard author, title, and dates cleared', () => {
    assert.ok(!pdfTags['PDF:Author']);
    assert.ok(!pdfTags['PDF:Title']);
    assert.ok(!pdfTags['PDF:CreateDate']);
    assert.ok(!pdfTags['PDF:ModifyDate']);
  });
  rows.push({ format: 'pdf', output: 'pdf', before: selectedTags(metadata(pdfInput)), after: selectedTags(pdfTags), createDateRemoved: !pdfTags['PDF:CreateDate'], modifyDateRemoved: !pdfTags['PDF:ModifyDate'], customSecretRemains: pdfTags['PDF:CustomSecret'] === 'Audit Test Custom Secret', detachedXmpBytesRemain: (await readFile(pdfOut.output)).includes(Buffer.from('Audit Test XMP Author')) });

  // Model the encryption trailer that must block the rewrite before serialization.
  const protectedPdf = await PDFDocument.create();
  protectedPdf.addPage();
  protectedPdf.context.trailerInfo.Encrypt = protectedPdf.context.register(protectedPdf.context.obj({ Filter: 'Standard' }));
  const protectedPdfInput = path.join(dir, 'protected.pdf');
  await writeFile(protectedPdfInput, await protectedPdf.save());
  await assert.rejects(clean(protectedPdfInput), /PDF_ENCRYPTED/);
  checks.push('PDF: encryption trailer blocks cleaning and produces no download');
  // ID3 envelope (stacked ID3v2 + ID3v1 + APEv2) around synthetic audio bytes, plus COMM parsing.
  const audio = Buffer.from([0xff, 0xfb, 0x90, 0x64, 1, 2, 3, 4]);
  const commPayload = Buffer.concat([Buffer.from([0x03]), Buffer.from('eng'), Buffer.from('desc\0'), Buffer.from('Real comment')]);
  const commHeader = Buffer.alloc(10); commHeader.write('COMM', 0, 'ascii'); commHeader.writeUInt32BE(commPayload.length, 4);
  const id3 = Buffer.concat([Buffer.from([73, 68, 51, 4, 0, 0, 0, 0, 0, 10 + commPayload.length]), commHeader, commPayload]);
  const id3Second = Buffer.from([73, 68, 51, 3, 0, 0, 0, 0, 0, 0]);
  const ape = Buffer.alloc(32); ape.write('APETAGEX', 0, 'ascii'); ape.writeUInt32LE(2000, 8); ape.writeUInt32LE(32, 12);
  const tail = Buffer.alloc(128); tail.write('TAG', 0, 'ascii'); tail.write('Audit Test Title', 3, 'ascii'); tail.write('Audit Test Artist', 33, 'ascii');
  const mp3Input = path.join(dir, 'fixture.mp3'); await writeFile(mp3Input, Buffer.concat([id3, id3Second, audio, ape, tail]));
  const mp3Inspected = await inspect(mp3Input, 'en');
  check('MP3 viewer: strips COMM language/description prefix and reads ID3v1 fallback', () => {
    assert.equal(mp3Inspected.mediaInfo.Comment, 'Real comment');
    assert.equal(mp3Inspected.mediaInfo.Title, 'Audit Test Title');
    assert.equal(mp3Inspected.mediaInfo.Artist, 'Audit Test Artist');
  });
  const mp3Out = await clean(mp3Input);
  const mp3Bytes = await readFile(mp3Out.output);
  check('MP3: stacked ID3v2, ID3v1, and APEv2 envelopes removed; audio bytes preserved', () => assert.deepEqual(mp3Bytes, audio));
  rows.push({ format: 'mp3', output: 'mp3', verified: 'Synthetic stacked ID3v2, ID3v1 and APEv2 envelopes removed; enclosed bytes unchanged. Other tag families and playback not checked.' });

  // Uninspected format must not report Clean
  const webmInput = path.join(dir, 'fixture.webm');
  await writeFile(webmInput, Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
  const webmInspected = await inspect(webmInput, 'en');
  check('Viewer: uninspected format reports uninspected instead of clean', () => assert.equal(webmInspected.assessment.level, 'uninspected'));

  // Synthetic QuickTime MOV with moov/meta (keys + ilst) GPS & mvhd timestamp
  const qtFtyp = mp4Box('ftyp', Buffer.from('qt  '), Buffer.alloc(4), Buffer.from('qt  '));
  const qtMvhd = mp4Box('mvhd', Buffer.alloc(100));
  qtMvhd.writeUInt32BE(0xe6000000, 12);
  const qtHdlr = mp4Box('hdlr', Buffer.alloc(4), Buffer.alloc(4), Buffer.from('mdta'), Buffer.alloc(12));
  const qtKeyName = Buffer.from('com.apple.quicktime.location.ISO6709');
  const qtKeyEntry = Buffer.concat([Buffer.alloc(4), Buffer.from('mdta'), qtKeyName]);
  qtKeyEntry.writeUInt32BE(qtKeyEntry.length, 0);
  const qtKeys = mp4Box('keys', Buffer.alloc(4), Buffer.from([0, 0, 0, 1]), qtKeyEntry);
  const qtData = mp4Box('data', Buffer.from([0, 0, 0, 1, 0, 0, 0, 0]), Buffer.from('+37.7749-122.4194+010.0/'));
  const qtItem = mp4Box('\x00\x00\x00\x01', qtData);
  const qtMeta = mp4Box('meta', qtHdlr, qtKeys, mp4Box('ilst', qtItem));
  const qtInput = path.join(dir, 'quicktime-gps.mov');
  await writeFile(qtInput, Buffer.concat([qtFtyp, mp4Box('moov', qtMvhd, qtMeta), mp4Box('mdat', Buffer.from('Synthetic video'))]));
  const qtInspected = await inspect(qtInput, 'en');
  check('MOV viewer: detects QuickTime meta ISO6709 GPS and altitude', () => {
    assert.equal(qtInspected.assessment.level, 'danger');
    assert.equal(qtInspected.gps?.latitude, 37.7749);
    assert.equal(qtInspected.gps?.longitude, -122.4194);
    assert.equal(qtInspected.gps?.altitude, 10);
  });
  const qtOut = await clean(qtInput);
  const qtOutBytes = await readFile(qtOut.output);
  check('MOV: moov/meta GPS erased and mvhd timestamp zeroed', () => {
    assert.ok(!qtOutBytes.includes(Buffer.from('+37.7749-122.4194')));
    assert.ok(!qtOutBytes.includes(qtKeyName));
    assert.ok(!qtOutBytes.includes(Buffer.from([0xe6, 0x00, 0x00, 0x00])));
  });

  // Synthetic fast-start layout with metadata inside and outside the movie box.
  const ftyp = mp4Box('ftyp', Buffer.from('isom'), Buffer.alloc(4), Buffer.from('isom'));
  const sample = mp4Box('mdat', Buffer.from('Synthetic video sample'));
  const secret = Buffer.from('Private video metadata');
  const userData = mp4Box('udta', secret);
  const xmpUuid = Buffer.from('be7acfcb97a942e89c71999491e3afac', 'hex');
  const xmpBox = mp4Box('uuid', Buffer.alloc(8), xmpUuid, secret);
  xmpBox.writeUInt32BE(1);
  xmpBox.writeBigUInt64BE(BigInt(xmpBox.length), 8);
  const otherUuid = Buffer.from(xmpUuid);
  otherUuid[15] ^= 1;
  const other = mp4Box('uuid', otherUuid, Buffer.from('Unrelated UUID payload'));
  const chunkOffsets = mp4Box('stco', Buffer.alloc(12));
  chunkOffsets.writeUInt32BE(1, 12);
  const makeMovie = data => {
    const track = ['stbl', 'minf', 'mdia', 'trak'].reduce((child, type) => mp4Box(type, child), chunkOffsets);
    return mp4Box('moov', track, data);
  };
  chunkOffsets.writeUInt32BE(ftyp.length + makeMovie(userData).length + xmpBox.length + other.length + 8, 16);
  const mp4Bytes = Buffer.concat([ftyp, makeMovie(userData), xmpBox, other, sample]);
  const mp4Input = path.join(dir, 'offsets.mp4');
  await writeFile(mp4Input, mp4Bytes);
  const mp4Out = await clean(mp4Input);
  const mp4Output = await readFile(mp4Out.output);
  const freeBox = original => mp4Box('free', Buffer.alloc(original.length - 8));
  const expectedMp4 = Buffer.concat([ftyp, makeMovie(freeBox(userData)), freeBox(xmpBox), other, sample]);
  check('MP4: metadata bytes erased while chunk offsets, media data and unrelated UUIDs stay intact', () => {
    assert.deepEqual(mp4Output, expectedMp4);
  });
  const truncatedMp4 = path.join(dir, 'truncated.mp4');
  await writeFile(truncatedMp4, mp4Bytes.subarray(0, -1));
  await assert.rejects(clean(truncatedMp4), /dados de vídeo incompletos/);
  checks.push('MP4: truncated box rejected');
  rows.push({ format: 'mp4', output: 'mp4', verified: 'Synthetic fast-start container. Selected metadata erased with media data and offsets preserved. Truncated media box rejected.' });

  // Network regression: inspect sample, visit GPS tab, opt in, switch files, clear.
  for (const route of ['/ver-metadados/', '/en/metadata-viewer/']) {
    await page.goto(`${origin}${route}`, { waitUntil: 'networkidle0' });
    const start = external.length;
    await page.click('#viewer-sample-btn');
    await page.waitForFunction(() => document.querySelector('#gps-lat-val')?.textContent !== '—');
    await page.click('#tab-btn-gps');
    await new Promise(resolve => setTimeout(resolve, 250));
    check(`${route}: no map request before consent`, () => assert.equal(external.slice(start).filter(url => /openstreetmap|google\.com\/maps/.test(url)).length, 0));
    assert.equal(await page.$eval('#gps-map-iframe', el => el.getAttribute('src')), null);
    const snapshot = await page.$eval('#gps-map-iframe', el => el.referrerPolicy);
    assert.equal(snapshot, 'no-referrer');
    const [mapRequest] = await Promise.all([
      page.waitForRequest(request => request.url().startsWith('https://www.openstreetmap.org/export/embed.html')),
      page.click('#btn-load-map'),
    ]);
    const marker = new URL(mapRequest.url()).searchParams.get('marker');
    const displayedLatitude = await page.$eval('#gps-lat-val', el => el.textContent);
    check(`${route}: request shares selected coordinates only after consent`, () => assert.ok(marker.startsWith(String(Number(displayedLatitude)))));
    await page.click('#viewer-sample-btn');
    await page.waitForFunction(() => document.querySelector('#gps-map-iframe')?.getAttribute('src') === null);
    check(`${route}: switching files resets consent`, () => assert.equal(external.slice(start).filter(url => url.startsWith('https://www.openstreetmap.org/export/embed.html')).length, 1));
    await page.click('#viewer-clear-all-btn');
    assert.equal(await page.$eval('#gps-map-iframe', el => el.getAttribute('src')), null);
  }
  assert.deepEqual(consoleErrors, []);
  const engine = await readFile('src/scripts/metadataRemover.js');
  const vendorSha256 = {};
  for (const file of ['heic-to.js', 'avif_enc.wasm', 'exifr.full.umd.js', 'jszip.min.js']) {
    vendorSha256[file] = createHash('sha256').update(await readFile(`public/vendor/${file}`)).digest('hex');
  }
  const report = {
    generatedAt: new Date().toISOString(),
    engineSha256: createHash('sha256').update(engine).digest('hex'),
    vendorSha256,
    heicRuntimeVersions,
    environment: { browser: await browser.version(), exiftool: exif('-ver').trim(), sharp: sharp.versions.sharp, node: process.version },
    method: 'Maintainer-run browser fixtures, checked with ExifTool, sharp and direct ZIP/byte inspection. Not a third-party security audit or proof for every file.',
    checks, results: rows,
    notVerified: ['Every C2PA variant or AI generator', 'Watermarks or steganography', 'Every browser, color profile, malformed file or encryption mode', 'Full Office application compatibility', 'Video playback and complete metadata coverage', ...(process.env.HEIC_FIXTURE ? [] : ['HEIC (set HEIC_FIXTURE to exercise a real container)'])],
  };
  await writeFile(path.join(dir, 'results.json'), JSON.stringify(report, null, 2) + '\n');
  if (process.argv.includes('--publish')) await writeFile('public/verification-results.json', JSON.stringify(report, null, 2) + '\n');
  console.log(`${checks.length} checks passed. Results and outputs: ${dir}`);
} finally {
  await browser.close();
}
