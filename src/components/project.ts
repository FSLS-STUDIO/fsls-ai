import engineSource from './fsls-ldb.js?raw';

export function withLdb(files: SourceFile[]) {
  if (files.some(f => f.filename === 'fsls-ldb.js') || !files.some(f => f.source.includes('fsls-ldb.js'))) return files;
  return [...files, { filename: 'fsls-ldb.js', source: engineSource }];
}

export type SourceFile = { filename: string; source: string };

export function download(name: string, data: Blob) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(data);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

// ZIP store mode keeps the exported bytes identical to the editor.
export function archive(files: SourceFile[]) {
  const encoder = new TextEncoder();
  const entries: BlobPart[] = [];
  const directory: BlobPart[] = [];
  let offset = 0;
  let size = 0;
  for (const file of withLdb(files)) {
    const name = encoder.encode(file.filename);
    const data = encoder.encode(file.source);
    let crc = -1;
    for (const byte of data) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    const header = new DataView(new ArrayBuffer(30));
    header.setUint32(0, 0x04034b50, true);
    header.setUint16(4, 20, true);
    header.setUint16(6, 2048, true);
    header.setUint16(12, 33, true);
    header.setUint32(14, ~crc, true);
    header.setUint32(18, data.length, true);
    header.setUint32(22, data.length, true);
    header.setUint16(26, name.length, true);
    entries.push(header.buffer, name, data);
    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    new Uint8Array(central.buffer).set(new Uint8Array(header.buffer, 4), 6);
    central.setUint32(42, offset, true);
    directory.push(central.buffer, name);
    offset += 30 + name.length + data.length;
    size += 46 + name.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  return new Blob([...entries, ...directory, end.buffer], { type: 'application/zip' });
}

export function preview(files: SourceFile[], html: SourceFile) {
  const resources = new Map(withLdb(files).map(f => [f.filename, f.source]));
  const folder = html.filename.slice(0, html.filename.lastIndexOf('/') + 1);
  const policy = "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; form-action 'none'; base-uri 'none';\">";
  return policy + html.source.replace(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>\s*<\/script>|<link\b[^>]*\bhref=["']([^"']+)["'][^>]*>/gi,
    (tag, script, style) => {
      const url = new URL(script || style, 'https://preview.invalid/' + folder);
      const source = resources.get(url.pathname.slice(1));
      if (source === undefined || url.origin !== 'https://preview.invalid') return tag;
      if (script) return '<script>' + source.replace(/<\/script/gi, '<\\/script') + '</script>';
      return /\.css$/i.test(url.pathname) ? '<style>' + source.replace(/<\/style/gi, '<\\/style') + '</style>' : tag;
    });
}
