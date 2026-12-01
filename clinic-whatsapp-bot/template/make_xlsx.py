# يولّد قالب Google Sheets (ارفعه إلى Google Drive وافتحه بـ Google Sheets)
import json, os
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment
here = os.path.dirname(os.path.abspath(__file__))
data = json.load(open(os.path.join(here, 'sheet_template.json'), encoding='utf-8'))
wb = Workbook(); wb.remove(wb.active)
head_fill = PatternFill('solid', fgColor='1F6F5C')
widths = {'Settings': [22, 45, 45], 'Services': [28, 14, 30], 'Appointments': [16, 13, 9, 26, 16, 20, 16, 18, 26],
          'Conversations': [16, 22, 60, 30, 18], 'Handoffs': [18, 16, 22, 30, 45, 12]}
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
out = os.path.join(here, 'قالب_بوت_العيادة.xlsx')
wb.save(out); print('saved', out)
