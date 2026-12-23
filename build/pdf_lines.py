"""Text lines with positions from a PDF page, using pypdfium2 (reads the PDF only).
Coordinates are PDF points with the origin at the TOP-left (y grows downwards)."""
import pypdfium2 as pdfium

def page_lines(page, split_gap=None):
    """[(x0, y0, x1, y1, text)] for one pypdfium2 page, top to bottom. With split_gap (pt), a line is split where the
    space between two characters is wider than that (a figure's label printed on the same row as the text)."""
    W, H = page.get_size()
    tp = page.get_textpage()
    n = tp.count_chars()
    chars = []
    for i in range(n):
        code = pdfium.raw.FPDFText_GetUnicode(tp.raw, i)   # per index, so codes and boxes stay aligned
        if not code: continue
        ch = chr(code)
        if ch in '\r\n\x00\x02': continue
        l, b, r, t = tp.get_charbox(i, loose=True)
        if r - l <= 0 and ch != ' ': continue
        chars.append((H - t, H - b, l, r, ch))            # top, bottom, left, right
    tp.close()
    chars.sort(key=lambda c: (round(c[0] / 3), c[2]))
    lines = []
    for top, bot, l, r, ch in chars:
        mid = (top + bot) / 2
        for ln in lines:
            if abs(ln['mid'] - mid) <= max(2.5, (bot - top) * 0.45):
                ln['ch'].append((l, r, ch)); ln['y0'] = min(ln['y0'], top); ln['y1'] = max(ln['y1'], bot)
                break
        else:
            lines.append({'mid': mid, 'y0': top, 'y1': bot, 'ch': [(l, r, ch)]})
    out = []
    for ln in lines:
        cs = sorted(ln['ch'])
        parts = [[]]
        for c in cs:
            if split_gap and parts[-1] and c[0] - parts[-1][-1][1] > split_gap: parts.append([])
            parts[-1].append(c)
        for cs in parts:
            s, last = '', None
            for l, r, ch in cs:
                if last is not None and l - last > 2.2 and not s.endswith(' '): s += ' '
                s += ch; last = r
            s = ' '.join(s.split())
            if s: out.append((cs[0][0], ln['y0'], max(c[1] for c in cs), ln['y1'], s))
    out.sort(key=lambda o: o[1])
    return out, (W, H)

if __name__ == '__main__':
    import sys
    pdf = pdfium.PdfDocument(sys.argv[1])
    lines, (W, H) = page_lines(pdf[int(sys.argv[2]) - 1 if len(sys.argv) > 2 else 0])
    print('page', round(W), round(H), 'lines', len(lines))
    for x0, y0, x1, y1, s in lines[:45]:
        print('%6.1f %6.1f %6.1f | %s' % (x0, y0, y1, s[:80]))
