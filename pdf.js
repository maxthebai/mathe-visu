/* Minimaler PDF-Schreiber: eine A4-Seite mit einem JPEG-Bild, ohne externe Bibliothek. */
'use strict';
window.MiniPDF = {
  /** jpeg: Uint8Array, w/h: Bildpixel, opts: {landscape, title} → Blob (application/pdf) */
  fromJpeg(jpeg, w, h, opts = {}) {
    const land = opts.landscape !== false;
    const PW = land ? 842 : 595, PH = land ? 595 : 842, M = 24;
    const s = Math.min((PW - 2 * M) / w, (PH - 2 * M) / h);
    const dw = +(w * s).toFixed(2), dh = +(h * s).toFixed(2);
    const dx = +((PW - dw) / 2).toFixed(2), dy = +((PH - dh) / 2).toFixed(2);
    const enc = new TextEncoder();
    const esc = (t) => String(t).replace(/[\\()]/g, '\\$&').replace(/[^\x20-\x7e]/g, '?');
    const content = `q ${dw} 0 0 ${dh} ${dx} ${dy} cm /Im0 Do Q`;
    const parts = []; const offsets = []; let len = 0;
    const push = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
    const obj = (n, body) => { offsets[n] = len; push(`${n} 0 obj\n`); body(); push(`\nendobj\n`); };
    push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'.replace(/[\u0080-\u00ff]/g, 'X'));
    obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
    obj(2, () => push('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'));
    obj(3, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`));
    obj(4, () => { push(`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`); push(jpeg); push('\nendstream'); });
    obj(5, () => push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
    obj(6, () => push(`<< /Title (${esc(opts.title || 'MatheVisu')}) /Producer (MatheVisu - Dispektrum) /Creator (MatheVisu) >>`));
    const xref = len;
    let x = `xref\n0 7\n0000000000 65535 f \n`;
    for (let i = 1; i <= 6; i++) x += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
    push(x + `trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF`);
    return new Blob(parts, { type: 'application/pdf' });
  },
};
