"""Makes the files of tests/site/other-apps.test.js: the payments example of the site, filled with invented names and saved by
other programs. Needs openpyxl, xlwt and LibreOffice. The files are kept beside this script, so the tests need none of them.
   python3 make.py"""
import csv, datetime as D, os, subprocess, tempfile
import openpyxl, xlwt
from openpyxl.styles import Font
from openpyxl.utils.datetime import CALENDAR_MAC_1904

HERE = os.path.dirname(os.path.abspath(__file__))
HEAD = ['שם משפחה', 'שם פרטי', 'כיתה', 'סכום', 'תאריך', 'אמצעי תשלום']
d = D.date
ROWS = [['דוגמני', 'אורי', 'ג1', 180, d(2026, 12, 1), 'אשראי'], ['דוגמני', 'נועה', 'ג1', 1250.5, d(2027, 1, 15), 'מזומן'],
        ['לדוגמה', 'תמר', 'ד2', 90, d(2027, 2, 3), 'אשראי'], ['לדוגמה', 'יונתן', 'ד2', 45.9, d(2027, 3, 31), 'העברה']]
TOTAL = ['סה"כ', '', '', 1566.4, '', '']


def fill(ws, rows=ROWS, fmt='DD/MM/YYYY', total=True, text=False):
    for r in [HEAD] + rows + ([TOTAL] if total else []):
        ws.append([f'{v:,.2f}' if text and isinstance(v, (int, float)) else None if v == '' else v for v in r])
    for r in ws.iter_rows(min_row=2):
        for c in r:
            if isinstance(c.value, D.date): c.number_format = fmt
    for c in ws[1]: c.font = Font(bold=True)


def book(name, change=None, epoch=None, iso=False, **k):
    wb = openpyxl.Workbook(); ws = wb.active; ws.title = 'תשלומים'
    if epoch: wb.epoch = epoch
    wb.iso_dates = iso
    fill(ws, **k)
    if change: change(wb, ws)
    wb.save(os.path.join(HERE, name)); return name


def old(name, mac=False, hide=()):
    wb = xlwt.Workbook(encoding='utf-8'); wb.dates_1904 = mac; ws = wb.add_sheet('תשלומים'); date = xlwt.easyxf(num_format_str='DD/MM/YYYY')
    for y, r in enumerate([HEAD] + ROWS + [TOTAL]):
        for x, v in enumerate(r):
            if v != '': ws.write(y, x, D.datetime(v.year, v.month, v.day) if isinstance(v, D.date) else v, *([date] if isinstance(v, D.date) else []))
        if y in hide: ws.row(y).hidden = True
    wb.save(os.path.join(HERE, name)); return name


def libre(src, name, to):
    with tempfile.TemporaryDirectory() as t:
        subprocess.run(['soffice', '--headless', f'-env:UserInstallation=file://{t}/profile', '--convert-to', to, '--outdir', t, os.path.join(HERE, src)], check=True, capture_output=True)
        made = [f for f in os.listdir(t) if f.startswith(os.path.splitext(src)[0])][0]
        os.replace(os.path.join(t, made), os.path.join(HERE, name))


def merge(wb, ws): ws.merge_cells('A2:A3'); ws.merge_cells('C2:C3'); ws.merge_cells('A4:A5'); ws.merge_cells('C4:C5')
def hide(wb, ws): ws.row_dimensions[3].hidden = True
def cover(wb, ws):
    c = wb.create_sheet('הסבר', 0); c.append(['תשלומי הורים לשנת תשפ״ז']); c.append(['הנתונים בגיליון הבא'])
def two(wb, ws): fill(wb.create_sheet('ינואר'), rows=[['לדוגמה', 'תמר', 'ד2', 70, d(2027, 1, 20), 'מזומן']], total=False)
def secret(wb, ws): two(wb, ws); wb['ינואר'].sheet_state = 'hidden'
def formula(wb, ws): ws['D2'] = '=90*2'
def errors(wb, ws): ws['D2'] = '=1/0'


book('openpyxl.xlsx'); old('xlwt.xls')
book('openpyxl-1904.xlsx', epoch=CALENDAR_MAC_1904); old('xlwt-1904.xls', mac=True)
book('openpyxl-iso.xlsx', iso=True)
book('text-amounts.xlsx', text=True)
book('merged.xlsx', merge); book('hidden-row.xlsx', hide); old('hidden-row.xls', hide=[2])
book('cover-sheet.xlsx', cover); book('two-sheets.xlsx', two); book('hidden-sheet.xlsx', secret)
book('formula.xlsx', formula); book('error.tmp.xlsx', errors)
X, S, C = 'xlsx:Calc MS Excel 2007 XML', 'xls:MS Excel 97', 'csv:Text - txt - csv (StarCalc):44,34,76,1,,0,false,true,false'
for src, base in [('openpyxl.xlsx', 'libreoffice'), ('openpyxl-1904.xlsx', 'libreoffice-1904'), ('merged.xlsx', 'libreoffice-merged'), ('hidden-row.xlsx', 'libreoffice-hidden'), ('two-sheets.xlsx', 'libreoffice-two')]:
    libre(src, base + '.xlsx', X); libre(src, base + '.xls', S)
libre('openpyxl.xlsx', 'libreoffice.csv', C); libre('error.tmp.xlsx', 'error.xlsx', X); libre('error.tmp.xlsx', 'error.xls', S); libre('formula.xlsx', 'formula-saved.xlsx', X)
book('us.tmp.xlsx', fmt='MM/DD/YYYY'); libre('us.tmp.xlsx', 'american.csv', C)
for f in os.listdir(HERE):
    if '.tmp.' in f: os.remove(os.path.join(HERE, f))
