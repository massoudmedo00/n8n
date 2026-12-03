# يولّد قالب Google Sheets (ارفعه إلى Google Drive وافتحه بـ Google Sheets)
import json, os
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment
here = os.path.dirname(os.path.abspath(__file__))
data = json.load(open(os.path.join(here, 'sheet_template.json'), encoding='utf-8'))
wb = Workbook(); wb.remove(wb.active)
head_fill = PatternFill('solid', fgColor='1F6F5C')
widths = {'Patients': [16, 24, 14, 10, 22, 18, 18, 12, 40], 'Clinic': [10, 24, 45, 50], 'Appointments': [16, 13, 9, 26, 14, 20, 16, 18, 22, 10, 22], 'Handoffs': [18, 10, 22, 22, 14, 30, 45, 40, 12]}
for name, rows in data.items():
    ws = wb.create_sheet(name)
    ws.sheet_view.rightToLeft = True
    for r in rows:
        ws.append(r)
    for c in ws[1]:
        c.font = Font(bold=True, color='FFFFFF'); c.fill = head_fill; c.alignment = Alignment(horizontal='center')
    for i, w in enumerate(widths.get(name, []), start=1):
        col = ws.cell(row=1, column=i).column_letter
        ws.column_dimensions[col].width = w
        for row in range(1, 2000):  # نص عادي حتى لا يغيّر Sheets صيغة التاريخ والساعة والهاتف
            ws.cell(row=row, column=i).number_format = '@'
    ws.freeze_panes = 'A2'
out = os.path.join(here, 'قالب_بوت_مسنجر.xlsx')
wb.save(out); print('saved', out)
