import PDFDocument from 'pdfkit';
import {barlowFontPath,fontPath,latinFontPath,logoPath,qrPng} from './card-rendering.js';

export async function renderTrainingCertificate({name,number,panchayat,district,title,trainer,session_date,mode,venue,attendance,verifyUrl,organization}){
 const qr=verifyUrl?await qrPng(verifyUrl):null;
 return new Promise((resolve,reject)=>{
  const doc=new PDFDocument({size:'A4',layout:'landscape',margin:0,compress:true,info:{Title:`Training Certificate - ${title}`,Author:'Gramaswaraj'}});
  const chunks=[];
  doc.on('data',c=>chunks.push(c));
  doc.on('error',reject);
  doc.on('end',()=>resolve(Buffer.concat(chunks)));
  try{
   doc.registerFont('Barlow',barlowFontPath);
   doc.registerFont('CardText',fontPath);
   doc.registerFont('Latin',latinFontPath);

   const W=doc.page.width,H=doc.page.height;
   doc.rect(0,0,W,H).fill('#F7FAFD');

   // Outer navy + inner electric lime/gold double frame
   doc.lineWidth(8).strokeColor('#0C1B33').rect(24,24,W-48,H-48).stroke();
   doc.lineWidth(2).strokeColor('#C59B27').rect(38,38,W-76,H-76).stroke();

   // Top navy banner accent
   doc.rect(38,38,W-76,112).fill('#0C1B33');
   doc.rect(38,146,W-76,4).fill('#E4FF3A');

   // Framed emblem
   doc.roundedRect(W/2-28,50,56,58,8).fill('#FFFFFF');
   doc.image(logoPath,W/2-22,55,{fit:[44,48],align:'center',valign:'center'});

   doc.font('Barlow').fontSize(20).fillColor('#FFFFFF').text('GRAMASWARAJ',0,112,{width:W,align:'center'});
   doc.font('Latin').fontSize(9).fillColor('#E4FF3A').text(String(organization||'Kerala Grama Panchayath Association').toUpperCase()+' · DIGITAL MEDIA & BROADCASTING NETWORK',0,132,{width:W,align:'center'});

   // Certificate title
   doc.font('Barlow').fontSize(38).fillColor('#0C1B33').text('CERTIFICATE OF PARTICIPATION',0,178,{width:W,align:'center'});
   doc.font('Latin').fontSize(12).fillColor('#4A5E7A').text('This is to certify that',0,226,{width:W,align:'center'});

   // Participant Name
   doc.font('Barlow').fontSize(34).fillColor('#1E2E7A').text(String(name||'').toUpperCase(),60,252,{width:W-120,align:'center'});
   doc.lineWidth(1).strokeColor('#C4D4E5').moveTo(W/2-210,295).lineTo(W/2+210,295).stroke();

   // Subtitle info
   doc.font('Latin').fontSize(12).fillColor('#1B2B44').text(`Media Facilitator (${number}) · ${panchayat} Grama Panchayat, ${district}`,60,308,{width:W-120,align:'center'});
   doc.font('Latin').fontSize(12).fillColor('#4A5E7A').text('has successfully participated in the official training session',60,336,{width:W-120,align:'center'});

   // Training title
   doc.font('Barlow').fontSize(26).fillColor('#0C1B33').text(String(title||''),60,362,{width:W-120,align:'center'});

   const details=`Date: ${session_date}   |   Trainer: ${trainer}   |   Mode: ${mode}   |   Attendance: ${attendance}`;
   doc.font('Latin').fontSize(11).fillColor('#1B2B44').text(details,60,404,{width:W-120,align:'center'});
   if(venue){
    doc.font('Latin').fontSize(10).fillColor('#4A5E7A').text(`Venue / Link: ${venue}`,60,424,{width:W-120,align:'center'});
   }

   // Malayalam motto
   doc.font('CardText').fontSize(11).fillColor('#0C1B33').text('സ്വാശ്രയ ഗ്രാമങ്ങൾ • ശക്തമായ ഗ്രാമപഞ്ചായത്തുകൾ • സുശക്തമായ കേരളം',60,460,{width:W-120,align:'center'});

   // Bottom QR + Signatory block
   if(qr){
    doc.roundedRect(70,484,74,74,6).fill('#FFFFFF').strokeColor('#0C1B33').lineWidth(0.8).stroke();
    doc.image(qr,74,488,{width:66,height:66});
    doc.font('Latin').fontSize(7.5).fillColor('#4A5E7A').text('Scan to verify facilitator',58,560,{width:100,align:'center'});
   }

   doc.lineWidth(0.8).strokeColor('#0C1B33').moveTo(W-260,536).lineTo(W-76,536).stroke();
   doc.font('Latin').fontSize(10).fillColor('#0C1B33').text('Authorized Signatory',W-260,542,{width:184,align:'center'});
   doc.font('Latin').fontSize(8.5).fillColor('#4A5E7A').text('Gramaswaraj · KGPA',W-260,556,{width:184,align:'center'});

   doc.end();
  }catch(e){
   doc.destroy();
   reject(e);
  }
 });
}
