/* A set of problems as a PDF file, made in the browser (no library), loaded only when "Download PDF" is pressed.
   It follows the printed sheet (site.css .printsheet): A4 with 12 mm margins, the site's name over a rule, the title,
   the filters, then each problem's source line, its topics and its picture at the paper's own size (the pictures
   are 144 dots an inch, so a picture's width in points is half its width in dots). A problem is never split over
   two pages. A worksheet's problems are ordered to fill each page, tallest first, and every picture is shrunk
   together by up to 10% when that saves a page, as on the printed sheet.
   Text is real PDF text in Helvetica (a font every PDF reader has, so nothing is embedded); widths are measured
   with Arial, which has Helvetica's widths. The pictures (WebP) are redrawn as JPEG, which PDF holds as is. */
window.SHEETPDF = (function () {
  'use strict';
  const PW = 595.28, PH = 841.89, M = 12 * 72 / 25.4, CW = PW - 2 * M;   // A4 and its margins, in points
  const IND = 22, GAP = 18;                                                // the list's indent; space after a problem
  const ctx = document.createElement('canvas').getContext('2d');
  const width = (s, size, bold) => { ctx.font = (bold ? 'bold ' : '') + size + 'px Arial'; return ctx.measureText(s).width; };

  // text in WinAnsi, the encoding of PDF's own fonts; a character it lacks shows as "?"
  const WIN = { 0x2013: 0x96, 0x2014: 0x97, 0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94, 0x2026: 0x85, 0x2022: 0x95, 0x20AC: 0x80 };
  function pdfStr(s) {
    let o = '(';
    for (const ch of String(s)) {
      let c = ch.codePointAt(0);
      if (WIN[c]) c = WIN[c]; else if (c > 0xFF || (c < 0x20)) c = 0x3F;
      if (c === 0x28 || c === 0x29 || c === 0x5C) o += '\\' + ch;
      else if (c < 0x80) o += String.fromCharCode(c);
      else o += '\\' + c.toString(8).padStart(3, '0');
    }
    return o + ')';
  }

  // a run of pieces ({ t, b: bold }) set as lines no wider than w; a group (one "Key: value") wraps as a whole
  // when it fits on a line, else word by word
  function flow(groups, size, w, gap) {
    const lines = [[]]; let x = 0;
    const put = (t, b) => { const wd = width(t, size, b); lines[lines.length - 1].push({ t, b, x }); x += wd; };
    for (const g of groups) {
      const gw = g.reduce((a, p) => a + width(p.t, size, p.b), 0);
      if (x > 0 && x + gap + gw <= w) x += gap;
      else if (x > 0) { lines.push([]); x = 0; }
      if (gw <= w - x) { g.forEach(p => put(p.t, p.b)); continue; }
      for (const p of g) for (const word of p.t.split(/(?<= )/)) {
        const ww = width(word, size, p.b);
        if (x > 0 && x + ww > w) { lines.push([]); x = 0; }
        put(word, p.b);
      }
    }
    return lines.filter(l => l.length);
  }
  const pairs = (list, sep) => list.map(([k, v]) => [{ t: k + ': ', b: true }, { t: String(v) + (sep || ''), b: false }]);

  // a page's drawing, as PDF operators
  function Page() { this.ops = []; this.imgs = []; }
  Page.prototype.text = function (lines, size, x0, top, lh, grey) {
    lines.forEach((l, i) => {
      const y = PH - (top + i * lh + (lh - size) / 2 + size * 0.8);
      l.forEach(p => this.ops.push('BT ' + (grey ? '0.267 0.267 0.267' : '0 0 0') + ' rg /' + (p.b ? 'F2' : 'F1') + ' ' + size + ' Tf ' + (x0 + p.x).toFixed(2) + ' ' + y.toFixed(2) + ' Td ' + pdfStr(p.t) + ' Tj ET'));
    });
    return lines.length * lh;
  };

  // the pictures as JPEG: drawn on a white canvas at their own size
  function jpeg(url) {
    return new Promise((ok, no) => {
      const im = new Image();
      im.onload = () => {
        const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0);
        c.toBlob(b => b ? b.arrayBuffer().then(buf => ok({ w: c.width, h: c.height, data: new Uint8Array(buf) })) : no(new Error('picture')), 'image/jpeg', 0.9);
      };
      im.onerror = () => no(new Error('A picture could not be loaded.'));
      im.src = url;
    });
  }

  /* o: { brand, title, filters: [[k, v]], meta, items: [{ src, topics: [[k, v]], pic: { url, w, h } | null, nopic }], fit } */
  async function make(o, progress) {
    // each problem's height at full size: its text lines, and its picture
    const items = o.items.map(it => {
      const src = flow([[{ t: it.src, b: false }]], 9, CW - IND, 0);
      const top = it.topics.length ? flow(pairs(it.topics), 9, CW - IND, 12) : [];
      const nop = it.pic ? [] : flow([[{ t: it.nopic, b: false }]], 12, CW - IND, 0);
      const pw = it.pic ? Math.min(it.pic.w / 2, CW - IND) : 0, ph = it.pic ? pw * it.pic.h / it.pic.w : 0;
      const t = src.length * 12.6 + 1 + (top.length ? top.length * 12.6 + 4 : 3) + nop.length * 16.8 + GAP;
      return { it, src, top, nop, pw, ph, t };
    });
    // the sheet's head
    const head = {
      brand: flow([[{ t: o.brand, b: true }]], 11, CW, 0),
      title: flow([[{ t: o.title, b: true }]], 20, CW, 0),
      filt: o.filters && o.filters.length ? flow(pairs(o.filters), 10, CW, 14) : [],
      meta: flow([[{ t: o.meta, b: false }]], 10, CW, 0),
    };
    const headH = head.brand.length * 15.4 + 4 + 1 + 6 + head.title.length * 24 + 4 + (head.filt.length ? 2 + head.filt.length * 14 + 4 : 0) + head.meta.length * 14 + 14;
    const room = first => (first ? PH - 2 * M - headH : PH - 2 * M);
    // pages: in order, or (a worksheet) packed first fit, tallest first, shrinking every picture by up to 10%
    const fitsPage = x => Math.min(1, (PH - 2 * M - x.t) / Math.max(x.ph, 1));     // a picture taller than a page is shrunk to fit one
    const inOrder = f => { const pages = [[]]; let left = room(true); for (const x of items) { const h = x.t + x.ph * Math.min(f, fitsPage(x)); if (h > left && pages[pages.length - 1].length) { pages.push([]); left = room(false); } pages[pages.length - 1].push(x); left -= h; } return pages; };
    const packed = f => {
      const pages = [];
      for (const x of items.slice().sort((a, b) => (b.t + b.ph) - (a.t + a.ph))) {
        const h = x.t + x.ph * Math.min(f, fitsPage(x));
        let pg = pages.find(p => p.left >= h);
        if (!pg) { pg = { left: room(!pages.length) * 0.99, its: [] }; pages.push(pg); }
        pg.left -= h; pg.its.push(x);
      }
      return pages.map(p => p.its);
    };
    const lay = o.fit && items.length > 1 ? packed : inOrder;
    let f = 1, pages = lay(1);
    if (o.fit) for (let i = 1; i <= 10; i++) { const p = lay(1 - i / 100); if (p.length < pages.length) { f = 1 - i / 100; pages = p; break; } }

    // the pictures, one at a time
    const pics = new Map(); let n = 0;
    for (const x of items) if (x.it.pic && !pics.has(x.it.pic.url)) { if (progress) progress(++n, items.length); pics.set(x.it.pic.url, await jpeg(x.it.pic.url)); }

    // drawing
    let num = 0;
    const out = pages.map((list, pi) => {
      const pg = new Page(); let y = M;
      if (pi === 0) {
        y += pg.text(head.brand, 11, M, y, 15.4) + 4;
        pg.ops.push('0 0 0 RG 1 w ' + M.toFixed(2) + ' ' + (PH - y).toFixed(2) + ' m ' + (PW - M).toFixed(2) + ' ' + (PH - y).toFixed(2) + ' l S');
        y += 1 + 6;
        y += pg.text(head.title, 20, M, y, 24) + 4;
        if (head.filt.length) y += 2 + pg.text(head.filt, 10, M, y + 2, 14) + 4;
        y += pg.text(head.meta, 10, M, y, 14) + 14;
      }
      for (const x of list) {
        num++;
        const label = num + '.';
        pg.text([[{ t: label, b: false, x: 0 }]], 12, M + IND - 4 - width(label, 12, false), y - 1.5, 12.6);
        y += pg.text(x.src, 9, M + IND, y, 12.6, true) + 1;
        y += x.top.length ? pg.text(x.top, 9, M + IND, y, 12.6) + 4 : 3;
        if (x.it.pic) {
          const s = Math.min(f, fitsPage(x)), w = x.pw * s, h = x.ph * s, name = 'Im' + (pg.imgs.length + 1);
          pg.imgs.push({ name, pic: pics.get(x.it.pic.url) });
          pg.ops.push('q ' + w.toFixed(2) + ' 0 0 ' + h.toFixed(2) + ' ' + (M + IND).toFixed(2) + ' ' + (PH - y - h).toFixed(2) + ' cm /' + name + ' Do Q');
          y += h;
        } else y += pg.text(x.nop, 12, M + IND, y, 16.8);
        y += GAP;
      }
      return pg;
    });
    return build(out);
  }

  // the file: objects, then the table of their places
  function build(pages) {
    const enc = new TextEncoder(), parts = [], offs = []; let len = 0;
    const add = b => { const u = typeof b === 'string' ? enc.encode(b) : b; parts.push(u); len += u.length; };
    const objs = [];                                         // each: a function that writes its body
    const ref = () => objs.push(null);                       // numbers from 1
    const CAT = ref(), PAGES = ref(), F1 = ref(), F2 = ref();
    const imgObj = new Map(), pageObjs = [];
    for (const pg of pages) {
      for (const im of pg.imgs) if (!imgObj.has(im.pic)) { const n = ref(); imgObj.set(im.pic, n); objs[n - 1] = () => { add('<< /Type /XObject /Subtype /Image /Width ' + im.pic.w + ' /Height ' + im.pic.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + im.pic.data.length + ' >>\nstream\n'); add(im.pic.data); add('\nendstream'); }; }
      const C = ref(), P = ref(); pageObjs.push(P);
      const body = pg.ops.join('\n');
      objs[C - 1] = () => add('<< /Length ' + enc.encode(body).length + ' >>\nstream\n' + body + '\nendstream');
      objs[P - 1] = () => add('<< /Type /Page /Parent ' + PAGES + ' 0 R /MediaBox [0 0 ' + PW + ' ' + PH + '] /Contents ' + C + ' 0 R /Resources << /Font << /F1 ' + F1 + ' 0 R /F2 ' + F2 + ' 0 R >> /XObject << ' +
        pg.imgs.map(im => '/' + im.name + ' ' + imgObj.get(im.pic) + ' 0 R').join(' ') + ' >> >> >>');
    }
    objs[CAT - 1] = () => add('<< /Type /Catalog /Pages ' + PAGES + ' 0 R >>');
    objs[PAGES - 1] = () => add('<< /Type /Pages /Kids [' + pageObjs.map(p => p + ' 0 R').join(' ') + '] /Count ' + pageObjs.length + ' >>');
    objs[F1 - 1] = () => add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    objs[F2 - 1] = () => add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    add('%PDF-1.4\n%'); add(new Uint8Array([0xE2, 0xE3, 0xCF, 0xD3, 0x0A]));   // the usual line saying the file holds binary data
    objs.forEach((w, i) => { offs.push(len); add((i + 1) + ' 0 obj\n'); w(); add('\nendobj\n'); });
    const xref = len;
    add('xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join(''));
    add('trailer\n<< /Size ' + (objs.length + 1) + ' /Root ' + CAT + ' 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
    return new Blob(parts, { type: 'application/pdf' });
  }

  return { make };
})();
