import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createCanvas,DOMMatrix,ImageData,Path2D} from '@napi-rs/canvas';
globalThis.DOMMatrix=DOMMatrix;globalThis.ImageData=ImageData;globalThis.Path2D=Path2D;
const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
const dir=path.resolve('backend/storage/framework/testing/reports-browser');
const bytes=new Uint8Array(await fs.readFile(path.join(dir,'actual.pdf')));
const task=getDocument({data:bytes,useSystemFonts:false}); const pdf=await task.promise;
assert(pdf.numPages>=6);
for(let i=1;i<=pdf.numPages;i++){
  const page=await pdf.getPage(i),viewport=page.getViewport({scale:1.4});
  const canvas=createCanvas(Math.ceil(viewport.width),Math.ceil(viewport.height));
  await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
  const text=(await page.getTextContent()).items.map(x=>x.str).join(' ');
  assert(text.length>40);assert(!text.includes('undefined'));assert(!text.includes('NaN'));
  await fs.writeFile(path.join(dir,`pdf-${i}.png`),canvas.toBuffer('image/png'));
}
console.log(`PDF: rendered ${pdf.numPages} Arabic pages; font, text, tables and pagination ready for visual review.`);
await task.destroy();
