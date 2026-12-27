import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import ExcelJS from 'exceljs';
import {createReportWorkbook,createReportPdf,reportSections} from '../src/services/reportExport.js';

// Isolated empty-result API contract, never a runtime source or a shop database record.
const empty={period:{from:'2026-11-08',to:'2026-11-08'},generated_at:'2026-11-08T12:00:00Z',
  overview:{revenue:0,orders:0,completed:0,cancelled:0,average_order:0,completion_rate:0},series:[],
  statuses:{new:{label:'جديدة'},confirmed:{label:'مؤكدة'},shipping:{label:'قيد الشحن'},delivered:{label:'تم التسليم'},cancelled:{label:'ملغاة'}},
  stock:{out:0,low:0,total_quantity:0},'top-products':[],categories:[],cities:[]};

test('Excel report is a real XLSX with Arabic RTL sheets, typed numeric zeros, selected period and totals',async()=>{
  const bytes=await createReportWorkbook(empty),workbook=new ExcelJS.Workbook();await workbook.xlsx.load(bytes);
  assert.equal(workbook.worksheets.length,6);
  for(const sheet of workbook.worksheets){assert.equal(sheet.views[0].rightToLeft,true);assert(sheet.getCell('A2').text.includes(empty.period.from));}
  assert.equal(workbook.worksheets[0].getCell('B6').value,0);
  assert.equal(workbook.worksheets[0].getCell('B6').numFmt,'#,##0.00 "MAD"');
  assert.equal(workbook.worksheets[0].getCell('B11').numFmt,'0.00%');
  assert.equal(workbook.worksheets[2].lastRow.getCell(4).value,0);
});

test('PDF report embeds Arabic font and produces six readable report pages even without sales',async()=>{
  const font=new Uint8Array(await fs.readFile(new URL('../public/fonts/Amiri-Regular.ttf',import.meta.url)));
  const bytes=await createReportPdf(empty,font),text=Buffer.from(bytes).toString('latin1');
  assert(text.startsWith('%PDF-'));assert(text.includes('/FontFile2'));assert(text.includes('/Lang (ar-MA)'));
  assert.equal((text.match(/\/Type \/Page\b/g)||[]).length,6);
  assert.equal(reportSections(empty).length,6);
});
