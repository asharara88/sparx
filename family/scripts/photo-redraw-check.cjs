// node scripts/photo-redraw-check.cjs (from family/): runs lib/photos.ts `downscale` itself in Chromium on a JPEG that carries GPS, XMP, a comment and a trailer, and reads the result with lib/jpeg.ts. Not part of npm test (it needs a browser).
const { chromium } = require('playwright');
const ts = require(process.cwd() + '/node_modules/typescript');
const fs = require('fs');
const js = (f) => ts.transpileModule(fs.readFileSync(f, 'utf8'), { compilerOptions: { module: 'ESNext', target: 'ES2022' } }).outputText;
const files = {
  '/photos.js': js('lib/photos.ts').replace('"@/lib/supabase/client"', '"/stub.js"').replace('"@/lib/jpeg"', '"/jpeg.js"'),
  '/jpeg.js': js('lib/jpeg.ts'),
  '/stub.js': 'export const supabaseBrowser = () => ({});',
  '/': '<!doctype html><title>t</title>',
};
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const p = await b.newPage();
  await p.route('http://t.local/**', (r) => { const u = new URL(r.request().url()).pathname; r.fulfill({ status: files[u] ? 200 : 404, contentType: u.endsWith('.js') ? 'text/javascript' : 'text/html', body: files[u] || '' }); });
  await p.goto('http://t.local/');
  const out = await p.evaluate(async () => {
    const { downscale, CANNOT_READ } = await import('/photos.js');
    const { jpegMeta, isClean } = await import('/jpeg.js');
    // A 2400 x 1800 picture, and a small 16 x 12 one, each given an EXIF block with GPS, XMP, a comment and a trailer.
    const make = async (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = '#6c381b'; x.fillRect(0, 0, w, h); x.fillStyle = '#f9eee0'; x.fillRect(w / 4, h / 4, w / 2, h / 2); return new Uint8Array(await (await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9))).arrayBuffer()); };
    const seg = (m, body) => { const o = new Uint8Array(4 + body.length); o.set([0xff, m, (body.length + 2) >> 8, (body.length + 2) & 255]); o.set(body, 4); return o; };
    const txt = (s) => Uint8Array.from(s, (ch) => ch.charCodeAt(0));
    const tiff = (() => { const b = []; const u16 = (n) => b.push(n >> 8 & 255, n & 255); const u32 = (n) => b.push(n >>> 24 & 255, n >>> 16 & 255, n >>> 8 & 255, n & 255); b.push(0x4d, 0x4d); u16(42); u32(8); u16(1); u16(0x8825); u16(4); u32(1); u32(26); u32(0); u16(2); u16(1); u16(2); u32(2); b.push(0x4e, 0, 0, 0); u16(2); u16(5); u32(3); u32(56); u32(0); for (const [n, d] of [[25, 1], [12, 1], [1728, 100]]) { u32(n); u32(d); } return new Uint8Array(b); })();
    const dirty = (p) => new Uint8Array([...p.subarray(0, 20), ...seg(0xe1, new Uint8Array([...txt('Exif\0\0'), ...tiff])), ...seg(0xe1, txt('http://ns.adobe.com/xap/1.0/\0<x>12 Palm Street</x>')), ...seg(0xfe, txt("Dana's phone")), ...p.subarray(20), ...txt('MotionPhoto_Data')]);
    const res = {};
    for (const [name, w, h] of [['large', 2400, 1800], ['small', 16, 12]]) {
      const src = dirty(await make(w, h));
      const before = jpegMeta(src);
      const blob = await downscale(new File([src], 'p.jpg', { type: 'image/jpeg' }));
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const bmp = await createImageBitmap(blob);
      const text = Array.from(bytes, (c) => String.fromCharCode(c)).join('');
      res[name] = { before, after: jpegMeta(bytes), clean: isClean(jpegMeta(bytes)), sameObject: false, size: [bmp.width, bmp.height], bytesIn: src.length, bytesOut: bytes.length, leaks: ['Exif', 'Palm Street', "Dana's phone", 'MotionPhoto'].filter((s) => text.includes(s)) };
    }
    let refused = null; try { await downscale(new File([txt('not a picture at all')], 'x.jpg', { type: 'image/jpeg' })); refused = 'UPLOADED'; } catch (e) { refused = e.message === CANNOT_READ ? 'refused' : e.message; }
    res.notAPicture = refused;
    return res;
  });
  console.log(JSON.stringify(out, null, 1));
  await b.close();
})();
