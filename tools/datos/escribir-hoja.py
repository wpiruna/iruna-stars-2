"""Writes the bars Julián marked into datos/plantilla.ods, cell by cell, keeping styles and dropdowns.

Usage: python3 -I tools/datos/escribir-hoja.py <sheet.ods> <values.json> <out.ods>  (write to a copy, check, then replace)
values.json: {"<dorsal>": {"velocidad": 7, "rasgo": "Leñador", "piel": "Clara", ...}, ...}  (only the cells to
write; numbers 1-10 for the bars, text for Rasgo, Celebración, Tiro especial, Frase and for the five columns of how
he looks, which are added after the last one, with their dropdowns, the first time they are needed)
"""
import json, re, sys, unicodedata, zipfile

src, values_file, out = sys.argv[1:4]
values = {int(k): v for k, v in json.load(open(values_file, encoding='utf-8')).items()}

def norm(s):
    s = unicodedata.normalize('NFD', s.lower())
    return ''.join(ch for ch in s if unicodedata.category(ch) != 'Mn').strip()

KEYS = {'velocidad': 'velocidad', 'resistencia': 'resistencia', 'potencia': 'potencia', 'precision': 'precision', 'pase': 'pase',
        'habilidad': 'habilidad', 'defensa': 'defensa', 'agresividad': 'agresividad', 'reflejos': 'reflejos',
        'colocacion': 'colocacion', 'salida': 'salida', 'rasgo': 'rasgo', 'celebracion': 'celebracion', 'tiro especial': 'tiro', 'frase': 'frase'}
# What the dropdown of Celebración offers: the names of the page with buttons (and of `PARTY` in src/render/party.ts).
PARTIES = ['Cada vez una', 'Puño al cielo', 'Saca músculo', 'Va por el banquillo', 'Piña', 'Aizkolari', 'La trainera', 'El tiburón',
           'Natación sincronizada', 'El selfi', 'Llamada a casa', 'A dormir', 'El avión', 'Corazones',
           'El bailoteo', 'Besos a la grada']
LOOKS = {'barba': ('Barba', ['Sin barba', 'De tres días', 'Con barba']),
         'color': ('Color de barba', ['Negra', 'Castaña', 'Rubia', 'Pelirroja', 'Canosa']),
         'piel': ('Piel', ['Muy clara', 'Clara', 'Media', 'Morena', 'Oscura']),
         'complexion': ('Complexión', ['Delgado', 'Normal', 'Fuerte', 'Corpulento']),
         'altura': ('Altura', ['Bajo', 'Normal', 'Alto', 'Muy alto'])}
TEXT_KEYS = {'rasgo', 'celebracion', 'tiro', 'frase', *LOOKS}
CELL = re.compile(r'<table:(covered-)?table-cell\b([^>]*?)(/>|>(.*?)</table:(?:covered-)?table-cell>)', re.S)

def cells_of(row):
    """Logical cells of a row: list of (attrs, inner, covered), with repeats expanded up to 40 columns."""
    out = []
    for m in CELL.finditer(row):
        covered, attrs, inner = bool(m.group(1)), m.group(2), m.group(4)
        rep = re.search(r'\s*table:number-columns-repeated="(\d+)"', attrs)
        n = int(rep.group(1)) if rep else 1
        if rep and len(out) + n > 40:
            out.append((attrs, inner, covered))  # the long tail stays as it is
            continue
        clean = re.sub(r'\s*table:number-columns-repeated="\d+"', '', attrs)
        for _ in range(n):
            out.append((clean if rep else attrs, inner, covered))
    return out

def cell_xml(attrs, inner, covered):
    tag = 'table:covered-table-cell' if covered else 'table:table-cell'
    return f'<{tag}{attrs}/>' if inner is None else f'<{tag}{attrs}>{inner}</{tag}>'

def text(inner):
    return re.sub(r'<[^>]+>', '', inner or '').strip()

def text_cell(attrs, value):
    keep = re.sub(r'\s*(office:value-type|office:value|calcext:value-type|office:string-value)="[^"]*"', '', attrs)
    safe = value.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
    return (f'{keep} office:value-type="string" calcext:value-type="string"', f'<text:p>{safe}</text:p>', False)

def number_cell(attrs, value):
    keep = re.sub(r'\s*(office:value-type|office:value|calcext:value-type|office:string-value)="[^"]*"', '', attrs)
    return (f'{keep} office:value-type="float" office:value="{value}" calcext:value-type="float"', f'<text:p>{value}</text:p>', False)

with zipfile.ZipFile(src) as z:
    items = [(info, z.read(info.filename)) for info in z.infolist()]
content = next(data for info, data in items if info.filename == 'content.xml').decode('utf-8')
start = content.index('table:name="Jugadores"')
end = content.index('</table:table>', start)
table = content[start:end]
rows = list(re.finditer(r'<table:table-row\b[^>]*>.*?</table:table-row>', table, re.S))
header = cells_of(rows[0].group(0))
col = {}
for i, (attrs, inner, covered) in enumerate(header):
    k = norm(text(inner))
    if k in KEYS: col[KEYS[k]] = i
    if k == 'dorsal': col['dorsal'] = i
missing = [k for k in KEYS.values() if k not in col]
assert not missing, f'faltan columnas: {missing}'

written = {}
new_table = table

# The columns of how he looks: right after the last one with a title, taking their place from the empty tail.
norm_looks = {norm(title): k for k, (title, _) in LOOKS.items()}
for i, (attrs, inner, covered) in enumerate(header):
    if norm(text(inner)) in norm_looks: col[norm_looks[norm(text(inner))]] = i
add = [k for k in LOOKS if k not in col and any(k in v for v in values.values())]
end_of_header = max(i for i, (_, inner, _) in enumerate(header) if text(inner)) + 1
style = re.search(r'table:style-name="[^"]*"', header[end_of_header - 1][0]).group(0)
for n, k in enumerate(add): col[k] = end_of_header + n
def widen(cells, make):
    """Puts the new cells before the empty tail of a row (whatever it repeats, it gives up as many)."""
    while len(cells) < end_of_header: cells.append(('', None, False))
    for n, k in enumerate(add): cells.insert(end_of_header + n, make(k))
    attrs, inner, covered = cells[-1]
    rep = re.search(r'table:number-columns-repeated="(\d+)"', attrs)
    if rep: cells[-1] = (attrs.replace(rep.group(0), f'table:number-columns-repeated="{int(rep.group(1)) - len(add)}"'), inner, covered)
    return cells

def row_xml(row, cells):
    return re.match(r'<table:table-row\b[^>]*>', row).group(0) + ''.join(cell_xml(*c) for c in cells) + '</table:table-row>'

for m in reversed(rows[1:]):
    row = m.group(0)
    cells = cells_of(row)
    if len(cells) <= col['dorsal']: continue
    if add: cells = widen(cells, lambda k: (f' table:content-validation-name="aspecto-{k}"', None, False))
    try:
        dorsal = int(float(text(cells[col['dorsal']][1])))
    except ValueError:
        dorsal = None
    if dorsal not in values:
        if add: new_table = new_table[:m.start()] + row_xml(row, cells) + new_table[m.end():]
        continue
    for key, value in values[dorsal].items():
        if key not in col: continue
        attrs, inner, covered = cells[col[key]]
        if key in TEXT_KEYS:
            if not isinstance(value, str) or not value: continue
            cells[col[key]] = text_cell(attrs, value)
        else:
            if not isinstance(value, int) or not 1 <= value <= 10: continue
            cells[col[key]] = number_cell(attrs, value)
        written.setdefault(dorsal, {})[key] = value
    new_table = new_table[:m.start()] + row_xml(row, cells) + new_table[m.end():]

if add:
    head = widen(cells_of(rows[0].group(0)), lambda k: (f' {style} office:value-type="string" calcext:value-type="string"', f'<text:p>{LOOKS[k][0]}</text:p>', False))
    new_table = new_table[:rows[0].start()] + row_xml(rows[0].group(0), head) + new_table[rows[0].end():]

content = content[:start] + new_table + content[end:]
if any('celebracion' in v for v in written.values()):
    used = re.search(r'table:content-validation-name="([^"]*)"', cells_of(rows[1].group(0))[col['celebracion']][0])
    if used:
        options = ';'.join(f'&quot;{o}&quot;' for o in PARTIES)
        content = re.sub(r'(<table:content-validation table:name="%s" table:condition=")[^"]*"' % re.escape(used.group(1)),
                         lambda m: f'{m.group(1)}of:cell-content-is-in-list({options})"', content, count=1)
if add:
    lists = ''.join('<table:content-validation table:name="aspecto-%s" table:condition="of:cell-content-is-in-list(%s)" table:allow-empty-cell="true" '
                    'table:display-list="unsorted" table:base-cell-address="Jugadores.A2"/>' % (k, ';'.join(f'&quot;{o}&quot;' for o in LOOKS[k][1])) for k in add)
    content = content.replace('</table:content-validations>', lists + '</table:content-validations>', 1)
with zipfile.ZipFile(out, 'w') as z:
    for info, data in items:
        if info.filename == 'content.xml': data = content.encode('utf-8')
        # ODF: "mimetype" first and uncompressed; the rest deflated.
        z.writestr(info, data, compress_type=zipfile.ZIP_STORED if info.filename == 'mimetype' else zipfile.ZIP_DEFLATED)
print(json.dumps({'jugadores': len(written), 'barras': sum(len(v) for v in written.values())}))
