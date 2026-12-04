# Copied unchanged from D:/Olympiad/_maintenance/scripts/mojibake.py (the archive's own garbled-text detector).
"""Detector for garbled text (legacy-font Bangla mojibake) in anything we generate for the user.
STANDING RULE (2026-11-27): zero garbled text in user-facing files. make_pdfs.py refuses to build a PDF whose source
fails this check, and check_links.py / scan_mojibake.py scan the finished PDFs.

What counts as garbled:
  * Bijoy-style ASCII Bangla: tokens with Bijoy marker characters (‡ ˆ © ¨ ¯ ...) or Latin letters in non-word patterns
    (lower->upper inside a word such as "evwjKv", "K‡qKRb"), and common Bijoy words ("Ges", "Kiv", "msL¨v" ...);
  * glyph-name dumps from broken PDFs ("/bn_ka", "/[n(", "/]n/");
  * characters that never belong in our texts: control characters, private-use, unassigned Bengali code points, and
    scripts that only appear as conversion junk (Latin Extended-B/IPA, Arabic, Syriac, Oriya, Tamil, Telugu, CJK ...).
Web addresses, file names and Drive ids are skipped (they legitimately mix case)."""
import re, unicodedata

BIJOY_CH = set("‡†ˆ`¨©¯Ö‰Õ¸ÒÓ¦§¶Ø¤¢£¥ª«»¬®´º¾¿ÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÔÙÚÛÜÝÞßãåæëìïðòõøùýþÿ")
ALLOW = {"BdMO", "BdPhO", "BDPhO", "AoPS", "PhO", "IPhO", "APhO", "IMO", "McGraw", "YouTube", "GitHub", "WhatsApp", "LaTeX", "iOS", "PDFs", "IDs", "URLs"}
GLYPH = re.compile(r"(?:/|।)bn_|/bn\)|/\]n/|/\[n\(")
BIJOY_WORDS = {"Ges", "Kiv", "Ki", "KZ", "nq", "nj", "wK", "gvb", "Zvn‡j", "hw`", "Rb¨", "Gi", "GKwU", "msL¨v", "mgvavb", "Zvi", "n‡e", "K‡i"}
BN_ASSIGNED = set(range(0x0980, 0x0984)) | set(range(0x0985, 0x098D)) | {0x098F, 0x0990} | set(range(0x0993, 0x09A9)) | \
    set(range(0x09AA, 0x09B1)) | {0x09B2} | set(range(0x09B6, 0x09BA)) | set(range(0x09BC, 0x09C5)) | {0x09C7, 0x09C8} | \
    set(range(0x09CB, 0x09CF)) | {0x09D7, 0x09DC, 0x09DD} | set(range(0x09DF, 0x09E4)) | set(range(0x09E6, 0x09FF))

ALLOWED_RANGES = [(0x20, 0x7E), (0xA0, 0xFF), (0x0100, 0x017F), (0x02B0, 0x02FF), (0x0300, 0x036F), (0x0370, 0x03FF), (0x0980, 0x09FF),
                  (0x0964, 0x0965), (0x1D00, 0x1DBF), (0x1E00, 0x1EFF), (0x2000, 0x206F), (0x2070, 0x209F), (0x20A0, 0x20CF), (0x20D0, 0x20FF),
                  (0x2100, 0x214F), (0x2150, 0x218F), (0x2190, 0x21FF), (0x2200, 0x22FF), (0x2300, 0x23FF), (0x2460, 0x24FF),
                  (0x2500, 0x25FF), (0x2600, 0x26FF), (0x2700, 0x27BF), (0x27C0, 0x27EF), (0x2980, 0x29FF), (0x2A00, 0x2AFF),
                  (0x2B00, 0x2BFF), (0xFB00, 0xFB06), (0x1D400, 0x1D7FF), (0x1F300, 0x1FAFF)]

def bad_char(c):
    """Anything outside the scripts and symbol blocks we actually use is conversion junk (control chars, U+FFFF,
    unassigned Bengali, Latin Extended-B/IPA, Ethiopic, Arabic, Oriya, Telugu, CJK, private use, ...)."""
    o = ord(c)
    if c in (chr(9), chr(10), chr(13)): return False
    if 0x0980 <= o <= 0x09FF: return o not in BN_ASSIGNED
    return not any(a <= o <= b for a, b in ALLOWED_RANGES)

# Bangla with a dependent vowel sign at the start of a word is broken extraction order ("িবভাগীয়" for "বিভাগীয়")
BROKEN_BN = re.compile(r"(?:^|[^ঀ-৿])[া-ৌৗঁ-ঃ়্]")

def _bijoy(w):
    if not w or w in ALLOW: return False
    if any(c in BIJOY_CH for c in w) and re.search(r"[A-Za-z]", w): return True
    if w in BIJOY_WORDS: return True
    if len(re.findall(r"[A-Za-z]", w)) >= 4 and re.search(r"[a-z][A-Z]", w) and not re.fullmatch(r"(?:[A-Z]+[a-z]{2,})+[A-Z]*|[a-z]{2,}[A-Z]{1,3}|[A-Z][a-z][A-Z]{2,}|(?:[A-Z][a-z]{2,})+[A-Z][a-z]?|[a-z]+(?:[A-Z][a-z]{2,})+", w): return True
    return False

def idlike(t):
    return bool(re.search(r"https?:|www\.|\.(pdf|html?|php|csv|md|txt|zip)\b|[/\\=_%]|^[A-Za-z0-9-]{20,}$", t))

def bijoy_token(t):
    if idlike(t): return False
    t = t.strip("`*,.;:!?()[]'\"").strip("`*")
    parts = [x for x in re.split(r"[0-9|,.;:?!()\[\]{}'\"“”‘’*+\-·°µ½²³±×÷/]+", t) if x]
    return any(_bijoy(x) for x in parts)

def bad_token(t):
    return bool(GLYPH.search(t)) or bijoy_token(t) or any(bad_char(c) for c in t)

def hits(text):
    """Return a list of (line_no, line) that contain garbled text."""
    out = []
    for i, l in enumerate(text.split("\n"), 1):
        if any(bad_char(c) for c in l) or GLYPH.search(l) or BROKEN_BN.search(l): out.append((i, l)); continue
        toks = [t for t in l.split() if not idlike(t)]
        if any(bijoy_token(t) for t in toks): out.append((i, l))
    return out

def hits_pdf(text):
    """Same check on text extracted from a finished PDF. Chrome's PDF text layer of correctly rendered Unicode Bangla
    contains NUL placeholders and reordered vowel signs (an extraction artefact, not what is displayed); for lines with
    Bengali letters those two artefacts are ignored here. The Markdown source of every PDF is checked strictly
    (hits) before it is built, so broken Bangla cannot reach a PDF."""
    out = []
    for i, l in enumerate(text.split("\n"), 1):
        if re.search("[\u0985-\u09B9]", l):
            l2 = l.replace("\x00", "")
            if any(bad_char(c) for c in l2) or GLYPH.search(l2) or any(bijoy_token(t) for t in l2.split() if not idlike(t)): out.append((i, l))
        elif hits(l): out.append((i, l))
    return out
