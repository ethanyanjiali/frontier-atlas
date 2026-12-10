// Type 3 glyphs reproduce browser/macOS PDFs whose PDF.js ascent/descent are NaN.
// Entirely synthetic: no user document or installed font is required.
export function type3PdfFixture() {
 const stream=text=>`<< /Length ${Buffer.byteLength(text)} >>\nstream\n${text}\nendstream`;
 const glyphs={
  A:'50 0 m 300 700 l 550 0 l S 130 230 m 470 230 l S',
  L:'70 700 m 70 0 l 530 0 l S',
  S:'530 650 m 400 700 l 150 700 l 70 600 l 70 430 l 530 270 l 530 100 l 430 0 l 150 0 l 70 50 l S',
  T:'30 700 m 570 700 l S 300 700 m 300 0 l S',
 };
 const objects=[
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
  '<< /Type /Font /Subtype /Type3 /FontBBox [0 0 600 750] /FontMatrix [0.001 0 0 0.001 0 0] /CharProcs << /A 6 0 R /L 7 0 R /S 8 0 R /T 9 0 R >> /Encoding << /Type /Encoding /Differences [65 /A 76 /L 83 /S /T] >> /FirstChar 65 /LastChar 84 /Widths ['+Array(20).fill(600).join(' ')+'] /Resources << >> >>',
  stream('BT /F1 32 Tf 1 0 0 1 60 700 Tm (ATLAS) Tj 1 0 0 1 60 600 Tm (ATLAS) Tj ET'),
  ...Object.values(glyphs).map(path=>stream('600 0 d0 60 w '+path)),
 ];
 let pdf='%PDF-1.4\n';const offsets=[];
 objects.forEach((object,i)=>{offsets.push(Buffer.byteLength(pdf));pdf+=`${i+1} 0 obj\n${object}\nendobj\n`;});
 const xref=Buffer.byteLength(pdf);
 pdf+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n`+offsets.map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
 return Buffer.from(pdf);
}
