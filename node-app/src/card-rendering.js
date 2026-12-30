import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import {fileURLToPath} from 'node:url';
import {FormError} from './registration-fields.js';

// Portrait CR80: 54 mm x 85.6 mm (matches Gramaswaraj_ID_Studio.html 546 x 869)
export const cardWidth=54*72/25.4,cardHeight=85.6*72/25.4;
const sx=cardWidth/546,sy=cardHeight/869;

export const fontPath=fileURLToPath(new URL('../assets/fonts/NotoSansMalayalam-Regular.ttf',import.meta.url));
export const logoPath=fileURLToPath(new URL('../public/img/gramaswaraj-logo.png',import.meta.url));
export const latinFontPath=fileURLToPath(new URL('../assets/fonts/Vera.ttf',import.meta.url));
export const barlowFontPath=fileURLToPath(new URL('../assets/cards/BarlowCondensed-Regular.ttf',import.meta.url));
export const frontBgPath=fileURLToPath(new URL('../assets/cards/media-front-bg.png',import.meta.url));
export const backBgPath=fileURLToPath(new URL('../assets/cards/media-back-bg.png',import.meta.url));

export const qrPng=url=>QRCode.toBuffer(url,{type:'png',width:600,margin:2,errorCorrectionLevel:'M'});

function drawTextFit(doc,value,x,y,size,maxWidth,color='#161616',align='left',font='Barlow'){
 const str=String(value||'').trim();
 if(!str)return;
 let pts=size;
 doc.font(font).fontSize(pts);
 let w=doc.widthOfString(str);
 while(w>maxWidth&&pts>size*0.58){
  pts-=0.3;
  doc.fontSize(pts);
  w=doc.widthOfString(str);
 }
 // Use baseline offset close to SVG y coordinate
 const left=align==='center'?x-w/2:align==='right'?x-w:x;
 doc.fillColor(color).text(str,left,y-pts*0.78,{lineBreak:false});
}

function drawFront(doc,s,portrait){
 doc.image(frontBgPath,0,0,{width:cardWidth,height:cardHeight});

 // White cover over template name/designation area (exact ID Studio coords)
 doc.rect(156*sx,603*sy,383*sx,92*sy).fill('#FFFFFF');

 // Rounded portrait photo frame (x=237, y=313, w=223, h=286, r=22)
 doc.save();
 doc.roundedRect(237*sx,313*sy,223*sx,286*sy,22*sx).clip();
 doc.image(portrait,237*sx,313*sy,{cover:[223*sx,286*sy],align:'center',valign:'center'});
 doc.restore();

 // Name & Designation (exact ID Studio colors #391780 / #36177e, centered at x=348)
 drawTextFit(doc,(s.name||'').toUpperCase(),348*sx,643*sy,42*sy,370*sx,'#391780','center','Barlow');
 const designation=s.designation||'MEDIA FACILITATOR';
 drawTextFit(doc,designation,348*sx,680*sy,33*sy,370*sx,'#36177e','center','Barlow');

 // Subtle ID line below designation when space permits
 if(s.number){
  drawTextFit(doc,s.number,348*sx,706*sy,19*sy,340*sx,'#0F6FA8','center','Barlow');
 }

 if(s.preview){
  doc.save().opacity(0.22).rotate(-24,{origin:[cardWidth/2,cardHeight/2]});
  drawTextFit(doc,'PREVIEW',cardWidth/2,cardHeight/2,24,cardWidth-20,'#B00020','center','Latin');
  doc.restore();
 }
}

function drawBack(doc,s,qr){
 doc.image(backBgPath,0,0,{width:cardWidth,height:cardHeight});

 // White cover over template address/contact area (exact ID Studio coords)
 doc.rect(18*sx,347*sy,512*sx,156*sy).fill('#FFFFFF');

 // QR code replacing Residential Address (exact ID Studio coords x=174, y=173, w=162, h=160)
 doc.image(qr,174*sx,173*sy,{width:162*sx,height:160*sy});

 // 4 contact/blood rows matching Gramaswaraj_ID_Studio.html
 const website=String(s.website||'www.gramaswaraj.in').replace(/^https?:\/\//,'').replace(/\/$/,'');
 const rows=[
  ['Blood Group : ',s.blood_group||'Not recorded'],
  ['Mobile No : ',s.mobile||s.phone||'Not recorded'],
  ['Emergency contact : ',s.emergency_mobile||s.phone||'Not recorded'],
  ['Website: ',website||'www.gramaswaraj.in'],
 ];
 rows.forEach(([label,val],i)=>{
  const y=(383+38*i)*sy;
  const pts=31*sy;
  doc.font('Barlow').fontSize(pts);
  const labelW=doc.widthOfString(label);
  doc.fillColor('#cb2821').text(label,38*sx,y-pts*0.78,{lineBreak:false});
  const vx=40*sx+labelW+1;
  drawTextFit(doc,val,vx,y,pts,520*sx-vx,'#161616','left','Barlow');
 });

 if(s.preview){
  drawTextFit(doc,'DEVELOPMENT PREVIEW',cardWidth/2,515*sy,14*sy,cardWidth-20,'#B00020','center','Latin');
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
   doc.registerFont('Barlow',barlowFontPath);
   if(print){
    doc.addPage({size:'A4',margin:0});
    doc.font('Latin').fontSize(10).fillColor('#1E2E7A').text('Print at 100% / actual size (54 x 85.6 mm). Cut along the card borders.',36,26,{lineBreak:false});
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
   reject(new FormError('Unable to render ID card PDF: '+(e?.message||'unknown error')));
  }
 });
}

export async function renderCards(snapshot,portrait,url){
 const qr=await qrPng(url);
 return {pdf:await pdf(snapshot,portrait,qr,false),print_pdf:await pdf(snapshot,portrait,qr,true)};
}
