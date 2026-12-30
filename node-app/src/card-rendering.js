import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import {fileURLToPath} from 'node:url';
import {FormError} from './registration-fields.js';

// Portrait CR80: 54 mm x 85.6 mm
export const cardWidth=54*72/25.4,cardHeight=85.6*72/25.4;
export const fontPath=fileURLToPath(new URL('../assets/fonts/NotoSansMalayalam-Regular.ttf',import.meta.url));
export const logoPath=fileURLToPath(new URL('../public/img/gramaswaraj-logo.png',import.meta.url));
export const qrPng=url=>QRCode.toBuffer(url,{type:'png',width:600,margin:2,errorCorrectionLevel:'M'});
export const latinFontPath=fileURLToPath(new URL('../assets/fonts/Vera.ttf',import.meta.url));

function measureRuns(doc,word,pts){
 let w=0;
 doc.fontSize(pts);
 for(const run of word){doc.font(run.font);w+=doc.widthOfString(run.value);}
 return w;
}

export function text(doc,value,x,y,width,height,size=8,color='#1E2E7A',align='left'){
 const runs=word=>word.split(/([\u0d00-\u0d7f\u200c\u200d]+)/u).filter(Boolean).map(v=>({value:v,font:/[\u0d00-\u0d7f]/u.test(v)?'CardText':'Latin'}));
 const words=String(value||'').split(/\s+/u).filter(Boolean).map(runs);
 if(!words.length)return;
 for(const word of words)for(const run of word){
  doc.font(run.font);
  for(const ch of run.value)if(!/[\u200c\u200d]/u.test(ch)&&!doc._font.font.hasGlyphForCodePoint(ch.codePointAt(0)))
   throw new FormError('A card field uses unsupported characters. Configure a suitable card font before issuing.');
 }
 for(let pts=size;pts>=Math.max(3.5,size-2.5);pts-=0.4){
  doc.fontSize(pts);
  const lines=[[]];let used=0,bad=false;
  doc.font('Latin');
  const space=doc.widthOfString(' '),leading=pts*1.32;
  for(const word of words){
   const w=measureRuns(doc,word,pts);
   if(w>width){bad=true;break;}
   if(used&&used+space+w>width){lines.push([]);used=0;}
   lines.at(-1).push({word,width:w});
   used+=(used?space:0)+w;
  }
  if(bad||lines.length*leading>height)continue;
  lines.forEach((line,i)=>{
   const lineWidth=line.reduce((acc,it)=>acc+it.width,0)+Math.max(0,line.length-1)*space;
   let left=align==='center'?x+(width-lineWidth)/2:align==='right'?x+width-lineWidth:x;
   for(const item of line){
    for(const run of item.word){
     doc.font(run.font).fontSize(pts).fillColor(color).text(run.value,left,y+i*leading,{lineBreak:false});
     left+=doc.widthOfString(run.value);
    }
    left+=space;
   }
  });
  return;
 }
 throw new FormError('Card text does not fit the print area. Use a shorter printable name or location.');
}

function drawFront(doc,s,portrait){
 const W=cardWidth,H=cardHeight;
 doc.rect(0,0,W,H).fill('#FFFFFF');

 // Left subtle light-grey sweep
 doc.save();
 doc.moveTo(0,0).lineTo(66,0).bezierCurveTo(32,58,28,125,44,194).lineTo(0,194).closePath().fill('#EEF2F7');
 doc.restore();

 // Left blue ribbon wave
 doc.save();
 const blueGrad=doc.linearGradient(0,0,46,194);
 blueGrad.stop(0,'#06489A').stop(0.45,'#0D8BE0').stop(1,'#043D82');
 doc.moveTo(0,0).lineTo(56,0).bezierCurveTo(22,55,20,128,36,194).lineTo(0,194).closePath().fill(blueGrad);
 doc.restore();

 // Left orange-gold ribbon wave
 doc.save();
 const orangeGrad=doc.linearGradient(0,0,34,194);
 orangeGrad.stop(0,'#FCD33A').stop(0.55,'#F59313').stop(1,'#E76207');
 doc.moveTo(0,0).lineTo(31,0).bezierCurveTo(6,62,8,126,28,194).lineTo(0,194).closePath().fill(orangeGrad);
 doc.restore();

 // Logo centered above wordmark (shifted slightly right of the ribbon)
 const cx=W/2+15;
 doc.save();
 doc.roundedRect(cx-21,9,42,46,4).fill('#FFFFFF').strokeColor('#1B5DA8').lineWidth(0.7).stroke();
 doc.image(logoPath,cx-18,12,{fit:[36,40],align:'center',valign:'center'});
 doc.restore();

 // GRAMA SWARAJ two-tone wordmark
 doc.font('Latin').fontSize(11.5);
 const wGrama=doc.widthOfString('GRAMA');
 const wSwaraj=doc.widthOfString('SWARAJ');
 const wordLeft=cx-(wGrama+wSwaraj)/2;
 doc.fillColor('#1E2E7A').text('GRAMA',wordLeft,59,{lineBreak:false});
 doc.fillColor('#C92A2A').text('SWARAJ',wordLeft+wGrama,59,{lineBreak:false});

 text(doc,s.network||'Digital Media & Broadcasting Network',36,72,110,9,4.5,'#1B2B44','center');

 // Rounded portrait frame
 const px=cx-31,py=83,pw=62,ph=78;
 doc.save();
 doc.roundedRect(px,py,pw,ph,7).clip();
 doc.image(portrait,px,py,{cover:[pw,ph],align:'center',valign:'center'});
 doc.restore();
 doc.roundedRect(px,py,pw,ph,7).strokeColor('#2C3E7A').lineWidth(0.9).stroke();

 // Name, Malayalam name, role, ID
 text(doc,(s.name||'').toUpperCase(),36,164,110,16,8.2,'#1E2E7A','center');
 if(s.name_ml){
  text(doc,s.name_ml,36,175,110,10,5.8,'#1B2B44','center');
  text(doc,`MEDIA FACILITATOR · ${s.number}`,36,184,110,9,4.6,'#0B63A8','center');
 }else{
  text(doc,'MEDIA FACILITATOR',36,176,110,9,5.5,'#1E2E7A','center');
  text(doc,`${s.number} · ${s.panchayat}`,36,184,110,9,4.6,'#0B63A8','center');
 }

 // Bottom strip: KERALA GRAMA PANCHAYATH ASSOCIATION
 doc.rect(0,194,W,12).fill('#0F6FA8');
 text(doc,'KERALA GRAMA PANCHAYATH ASSOCIATION',4,197,W-8,8,5.1,'#FFFFFF','center');

 // Bottom cyan + indigo split banner with bold MEDIA
 doc.rect(0,207,W,H-207).fill('#00A6DC');
 doc.save();
 doc.moveTo(0,207).lineTo(W,233).lineTo(W,H).lineTo(0,H).closePath().fill('#2A2C87');
 doc.restore();
 text(doc,'MEDIA',6,214,W-12,26,22,'#FFFFFF','center');

 if(s.preview){
  doc.save().opacity(0.22).rotate(-24,{origin:[W/2,H/2]});
  text(doc,'PREVIEW',8,108,W-16,28,20,'#B00020','center');
  doc.restore();
 }
}

function drawBack(doc,s,qr){
 const W=cardWidth,H=cardHeight;
 doc.rect(0,0,W,H).fill('#FFFFFF');

 // Top sweeping wave header (matching attached mockup)
 doc.save();
 const topOrange=doc.linearGradient(0,0,W,36);
 topOrange.stop(0,'#F59313').stop(0.6,'#F9B21D').stop(1,'#E76207');
 doc.moveTo(0,0).lineTo(W,0).lineTo(W,38).bezierCurveTo(105,16,45,16,0,28).closePath().fill(topOrange);
 doc.restore();

 doc.save();
 const topBlue=doc.linearGradient(0,0,W,30);
 topBlue.stop(0,'#06489A').stop(0.55,'#0D8BE0').stop(1,'#043D82');
 doc.moveTo(0,0).lineTo(118,0).bezierCurveTo(85,18,40,22,0,34).closePath().fill(topBlue);
 doc.restore();

 // Top-right logo inside white rounded box
 doc.save();
 doc.roundedRect(W-38,12,28,31,3).fill('#FFFFFF').strokeColor('#1B5DA8').lineWidth(0.6).stroke();
 doc.image(logoPath,W-36,14,{fit:[24,27],align:'center',valign:'center'});
 doc.restore();

 // QR code replacing Residential Address!
 const qrSize=68;
 const qrX=(W-qrSize)/2;
 const qrY=42;
 doc.save();
 doc.roundedRect(qrX-4,qrY-4,qrSize+8,qrSize+8,6).fill('#FFFFFF').strokeColor('#0F6FA8').lineWidth(0.8).stroke();
 doc.image(qr,qrX,qrY,{width:qrSize,height:qrSize});
 doc.restore();
 text(doc,'SCAN TO VERIFY',10,qrY+qrSize+6,W-20,8,5.5,'#0F6FA8','center');

 // Facilitator details (matching red label style from attached card)
 const left=10,rw=W-20;
 let y=126;
 const row=(label,val)=>{
  doc.font('Latin').fontSize(5.4).fillColor('#C92A2A').text(label,left,y,{lineBreak:false});
  const lw=doc.widthOfString(label+' ');
  text(doc,val,left+lw,y,rw-lw,9,5.4,'#1E2E7A');
  y+=9.5;
 };
 row('Blood Group :',s.blood_group||'Not recorded');
 row('ID Number :',s.number);
 row('Panchayat :',s.panchayat);
 row('Valid Until :',s.valid_until);
 row('Website :',String(s.website||'www.gramaswaraj.in').replace(/^https?:\/\//,''));

 // Organization block (navy heading + dark address)
 y+=3;
 text(doc,(s.organization||'KERALA GRAMA PANCHAYATH ASSOCIATION').toUpperCase(),left,y,rw,9,4.9,'#1E2E7A');
 y+=8;
 text(doc,s.network||'Digital Media and Broadcasting Network',left,y,rw,8,4.7,'#1B2B44');
 y+=7;
 text(doc,s.address||'Panchayath Bhavan, Vellayambalam, Thiruvananthapuram 695033',left,y,rw,22,4.6,'#1B2B44');
 text(doc,`${s.block} Block · ${s.district} | ${s.card_number} · ${s.issued_on}`,left,197,rw,9,3.9,'#4A5E7A','center');

 // Bottom solid cyan MEDIA banner (matching attached mockup)
 doc.rect(0,207,W,H-207).fill('#00A6DC');
 text(doc,'MEDIA',6,214,W-12,26,22,'#FFFFFF','center');

 if(s.preview){
  text(doc,'DEVELOPMENT PREVIEW',10,192,W-20,6,3.8,'#B00020','center');
 }
}

function draw(doc,s,portrait,qr,back,x=0,y=0){
 doc.save().translate(x,y);
 doc.rect(0,0,cardWidth,cardHeight).clip();
 if(!back)drawFront(doc,s,portrait);
 else drawBack(doc,s,qr);
 doc.restore();
}

async function pdf(s,portrait,qr,print){
 return new Promise((resolve,reject)=>{
  const doc=new PDFDocument({autoFirstPage:false,margin:0,compress:true,info:{Title:'Gramaswaraj Media Facilitator ID Card',Author:'Gramaswaraj'}});
  const chunks=[];
  doc.on('data',c=>chunks.push(c));
  doc.on('error',reject);
  doc.on('end',()=>resolve(Buffer.concat(chunks)));
  try{
   doc.registerFont('CardText',fontPath);
   doc.registerFont('Latin',latinFontPath);
   if(print){
    doc.addPage({size:'A4',margin:0});
    text(doc,'Print at 100% / actual size (54 × 85.6 mm). Cut along the card borders.',36,26,520,20,10,'#1E2E7A');
    draw(doc,s,portrait,qr,false,36,64);
    draw(doc,s,portrait,qr,true,220,64);
    doc.strokeColor('#777777').lineWidth(0.4).rect(36,64,cardWidth,cardHeight).rect(220,64,cardWidth,cardHeight).stroke();
   }else{
    for(const back of [false,true]){
     doc.addPage({size:[cardWidth,cardHeight],margin:0});
     draw(doc,s,portrait,qr,back);
    }
   }
   doc.end();
  }catch(e){
   doc.destroy();
   reject(e);
  }
 });
}

export async function renderCards(snapshot,portrait,url){
 const qr=await qrPng(url);
 return {pdf:await pdf(snapshot,portrait,qr,false),print_pdf:await pdf(snapshot,portrait,qr,true)};
}
