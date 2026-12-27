const cards=[['revenue','إجمالي المبيعات','money'],['orders','إجمالي الطلبات'],['completed','الطلبات المكتملة'],['cancelled','الطلبات الملغاة'],['average_order','متوسط قيمة الطلب','money'],['completion_rate','نسبة إتمام الطلبات','percent']];

export function reportSections(data) {
  const total=(rows,key)=>rows.reduce((sum,r)=>sum+Number(r[key]),0);
  const statuses=Object.entries(data.statuses);
  return [
    {name:'ملخص',headers:['المؤشر','القيمة'],rows:cards.map(([id,label,type])=>[label,type==='percent'?Number(data.overview[id])/100:Number(data.overview[id])]),formats:{2:'0.00'},special:cards.map(([, ,type])=>type)},
    {name:'المبيعات والطلبات',headers:['من','إلى','المبيعات (MAD)','الطلبات',...statuses.map(([,s])=>s.label)],rows:data.series.map(r=>[r.from,r.to,Number(r.revenue),r.orders,...statuses.map(([id])=>r.statuses[id] || 0)]),formats:{3:'#,##0.00 "MAD"'},totals:['المجموع','',Number(data.overview.revenue),data.overview.orders,...statuses.map(([id])=>data.series.reduce((n,r)=>n+(r.statuses[id] || 0),0))]},
    {name:'المنتجات الأكثر مبيعاً',headers:['المنتج','التصنيف','الكمية المباعة','المبيعات (MAD)'],rows:data['top-products'].map(r=>[r.name,r.category || 'غير مصنف',Number(r.quantity),Number(r.revenue)]),formats:{4:'#,##0.00 "MAD"'},totals:['المجموع','',total(data['top-products'],'quantity'),Number(data.overview.revenue)]},
    {name:'المبيعات حسب التصنيف',headers:['التصنيف','الكمية المباعة','المبيعات (MAD)','النسبة'],rows:data.categories.map(r=>[r.name || 'غير مصنف',Number(r.quantity),Number(r.revenue),r.percentage/100]),formats:{3:'#,##0.00 "MAD"',4:'0.00%'},totals:['المجموع',total(data.categories,'quantity'),Number(data.overview.revenue),Number(data.overview.revenue)>0?1:0]},
    {name:'الطلبات حسب المدينة',headers:['المدينة','الطلبات','تم التسليم','المبيعات (MAD)'],rows:data.cities.map(r=>[r.name || 'غير محددة',Number(r.orders),Number(r.completed),Number(r.revenue)]),formats:{4:'#,##0.00 "MAD"'},totals:['المجموع',data.overview.orders,data.overview.completed,Number(data.overview.revenue)]},
    {name:'المخزون الحالي',headers:['المؤشر','القيمة'],rows:[['منتجات نفد مخزونها',Number(data.stock.out)],['منتجات بمخزون منخفض',Number(data.stock.low)],['الكمية الإجمالية المتوفرة',Number(data.stock.total_quantity)]],formats:{}},
  ];
}

const notes='الفترة حسب تاريخ إنشاء الطلب وحالته الحالية. المبيعات للطلبات المسلّمة فقط. متوسط الطلب = المبيعات / الطلبات المسلّمة. التصنيف الحالي للمنتج. المخزون الحالي مستقل عن الفترة.';

export async function createReportWorkbook(data) {
  const {default:ExcelJS}=await import('exceljs');
  const workbook=new ExcelJS.Workbook();
  workbook.creator='ELECTRO ADAM'; workbook.created=new Date(data.generated_at);
  for(const section of reportSections(data)) {
    const sheet=workbook.addWorksheet(section.name,{views:[{rightToLeft:true,state:'frozen',ySplit:5}]});
    sheet.columns=section.headers.map((h,i)=>({width:i===0?38:22}));
    sheet.addRow(['ELECTRO ADAM — التقارير']);
    sheet.addRow([`الفترة: ${data.period.from} - ${data.period.to} | Africa/Casablanca | MAD`]);
    sheet.addRow([`تاريخ التصدير: ${data.generated_at}`]);
    sheet.addRow([notes]);
    for(let row=1;row<=4;row++) {sheet.mergeCells(row,1,row,section.headers.length);sheet.getRow(row).alignment={horizontal:'right',vertical:'middle',wrapText:true};}
    sheet.getRow(4).height=55;
    sheet.addRow(section.headers);
    section.rows.forEach(r=>sheet.addRow(r));
    if(!section.rows.length){sheet.addRow(['لا توجد بيانات لهذه الفترة.']);}
    if(section.totals) sheet.addRow(section.totals);
    sheet.eachRow((row,index)=>{
      row.font={name:'Arial',size:11,color:{argb:'FF08265F'}};
      row.alignment={...row.alignment,horizontal:'right',vertical:'middle',wrapText:true};
      if(index===1 || index===5){row.font={...row.font,bold:true,color:{argb:'FFFFFFFF'}};row.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF08265F'}};row.height=30;}
      else if(index>5){row.height=32;if(index%2===0)row.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFF5F7FD'}};}
      if(section.totals && index===sheet.rowCount){row.font={...row.font,bold:true};row.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFFFF2E8'}};}
    });
    Object.entries(section.formats || {}).forEach(([column,format])=>{sheet.getColumn(Number(column)).numFmt=format;});
    if(section.special) section.special.forEach((type,i)=>{sheet.getCell(i+6,2).numFmt=type==='money'?'#,##0.00 "MAD"':type==='percent'?'0.00%':'#,##0';});
    sheet.autoFilter={from:{row:5,column:1},to:{row:5,column:section.headers.length}};
  }
  return workbook.xlsx.writeBuffer();
}

export async function createReportPdf(data, fontBytes) {
  const [{jsPDF},{autoTable}]=await Promise.all([import('jspdf'),import('jspdf-autotable')]);
  if(!fontBytes) {
    const response=await fetch('/fonts/Amiri-Regular.ttf');
    if(!response.ok)throw new Error('تعذر تحميل الخط العربي.');
    fontBytes=new Uint8Array(await response.arrayBuffer());
  }
  let binary=''; for(let i=0;i<fontBytes.length;i+=8192)binary+=String.fromCharCode(...fontBytes.subarray(i,i+8192));
  const doc=new jsPDF({orientation:'landscape',unit:'mm',format:'a4'});
  doc.addFileToVFS('Amiri.ttf',btoa(binary));doc.addFont('Amiri.ttf','Amiri','normal');doc.setFont('Amiri');doc.setLanguage('ar-MA');
  doc.setProperties({title:'ELECTRO ADAM - التقارير',subject:`${data.period.from} - ${data.period.to} | MAD`});
  const sections=reportSections(data);
  sections.forEach((section,index)=>{
    if(index)doc.addPage();
    doc.setFontSize(18);doc.setTextColor('#08265f');doc.text(section.name,282,17,{align:'right'});
    doc.setFontSize(10);doc.text(`ELECTRO ADAM | ${data.period.from} - ${data.period.to} | Africa/Casablanca | MAD`,282,25,{align:'right'});
    doc.setFontSize(9);doc.text(doc.splitTextToSize(notes,265),282,33,{align:'right'});
    const format=(r)=>r.map((v,i)=>{
      const f=section.formats?.[i+1];
      return f?.includes('%')?`${(Number(v)*100).toFixed(2)}%`:f?.includes('MAD')?`${Number(v).toFixed(2)} MAD`:String(v);
    }).reverse();
    const rows=section.rows.map((r,i)=>{
      if(!section.special)return format(r);
      const type=section.special[i];return [type==='money'?`${r[1].toFixed(2)} MAD`:type==='percent'?`${(r[1]*100).toFixed(2)}%`:String(r[1]),r[0]];
    });
    autoTable(doc,{startY:50,margin:{top:18,right:15,bottom:17,left:15},head:[[...section.headers].reverse()],body:rows.length?rows:[section.headers.map((_,i)=>i===0?'لا توجد بيانات لهذه الفترة.':'').reverse()],foot:section.totals?[format(section.totals)]:[],showFoot:'lastPage',
      styles:{font:'Amiri',fontStyle:'normal',fontSize:11,halign:'right',textOptions:{isInputVisual:false,isOutputVisual:true,isOutputRtl:false},cellPadding:3,overflow:'linebreak',textColor:'#08265f'},
      headStyles:{fillColor:'#08265f',textColor:'#ffffff',fontStyle:'normal'},footStyles:{fillColor:'#fff2e8',textColor:'#08265f',fontStyle:'normal'},alternateRowStyles:{fillColor:'#f5f7fd'},
    });
  });
  for(let p=1;p<=doc.getNumberOfPages();p++){doc.setPage(p);doc.setFontSize(9);doc.text(`${p} / ${doc.getNumberOfPages()}`,15,203);}
  return doc.output('arraybuffer');
}

export async function downloadReport(data,format) {
  const bytes=format==='xlsx'?await createReportWorkbook(data):await createReportPdf(data);
  const blob=new Blob([bytes],{type:format==='xlsx'?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'application/pdf'});
  const url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download=`electro-adam-reports-${data.period.from}-${data.period.to}.${format}`;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
