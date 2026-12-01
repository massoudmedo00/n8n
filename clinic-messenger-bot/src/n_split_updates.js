// تحويل قائمة التعديلات إلى عناصر (عنصر لكل موعد) لعقدة Google Sheets
return ($input.first().json.status_items || []).map((x) => ({ json: x }));
