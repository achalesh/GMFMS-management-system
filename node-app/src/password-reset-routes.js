import express from 'express';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {budget,hashPassword} from './security.js';
import {sendMail} from './mailer.js';
import {auditChange} from './administration.js';

const sha=value=>createHash('sha256').update(value).digest('hex');

export function passwordResetRoutes(db,cfg){
 const r=express.Router();

 r.get('/accounts/forgot/',(req,res)=>res.render('forgot-password',{sent:false,error:'',mailConfigured:!!cfg.smtp}));

 r.post('/accounts/forgot/',async(req,res)=>{
  if(!await budget(db,cfg.secret,'pwd-reset',req.ip,10,900000))
   return res.status(429).render('forgot-password',{sent:false,error:'Too many reset requests. Please try again in 15 minutes.',mailConfigured:!!cfg.smtp});

  const identifier=typeof req.body.identifier==='string'?req.body.identifier.trim().toLowerCase().slice(0,254):'';
  if(!identifier)return res.status(400).render('forgot-password',{sent:false,error:'Enter your username or registered email address.',mailConfigured:!!cfg.smtp});

  const user=(await db.all('SELECT id,username,email,active FROM gmf_users WHERE (LOWER(username)=? OR LOWER(email)=?) AND active=1 LIMIT 1',[identifier,identifier]))[0];
  if(user&&user.email&&!user.email.endsWith('@no-email.invalid')&&cfg.smtp){
   const token=randomBytes(32).toString('hex');
   const expiresAt=Date.now()+3600000; // 1 hour
   await db.run('INSERT INTO gmf_password_resets(id,user_id,digest,expires_at,used,created_at) VALUES (?,?,?,?,0,?)',[randomUUID(),user.id,sha(token),expiresAt,Date.now()]);
   const resetUrl=`${cfg.origin}/accounts/reset/?token=${token}`;
   try{
    await sendMail(cfg.smtp,{
     to:user.email,
     subject:'Gramaswaraj: Password reset link',
     text:[
      `Hello ${user.username},`,
      '',
      'We received a request to reset your Gramaswaraj portal password.',
      `Reset link (valid for 1 hour): ${resetUrl}`,
      '',
      'If you did not request this, you can safely ignore this email.',
      '',
      '---',
      `നമസ്കാരം ${user.username},`,
      '',
      'നിങ്ങളുടെ ഗ്രാമസ്വരാജ് പാസ്‌വേഡ് മാറ്റാനുള്ള അഭ്യർത്ഥന ലഭിച്ചു.',
      `ലിങ്ക് (1 മണിക്കൂർ സാധുത): ${resetUrl}`,
      '',
      'നിങ്ങളല്ല ഇത് ആവശ്യപ്പെട്ടതെങ്കിൽ ഈ ഇമെയിൽ അവഗണിക്കുക.',
     ].join('\n'),
    });
    await auditChange(db,user.id,'auth.password_reset_sent',user.id,'Password reset email requested.',{});
   }catch{}
  }

  // Always show generic confirmation to prevent account enumeration
  res.render('forgot-password',{sent:true,error:'',mailConfigured:!!cfg.smtp});
 });

 r.get('/accounts/reset/',async(req,res)=>{
  const token=typeof req.query.token==='string'?req.query.token.trim():'';
  if(!/^[a-f0-9]{64}$/.test(token))return res.status(400).render('reset-password',{token:'',error:'This reset link is invalid or has expired.',done:false});
  const row=(await db.all('SELECT id,expires_at,used FROM gmf_password_resets WHERE digest=? LIMIT 1',[sha(token)]))[0];
  if(!row||row.used||row.expires_at<Date.now())return res.status(410).render('reset-password',{token:'',error:'This reset link is invalid or has expired. Please request a new one.',done:false});
  res.render('reset-password',{token,error:'',done:false});
 });

 r.post('/accounts/reset/',async(req,res)=>{
  if(!await budget(db,cfg.secret,'pwd-reset-submit',req.ip,15,900000))
   return res.status(429).render('reset-password',{token:'',error:'Too many attempts. Please try again later.',done:false});

  const token=typeof req.body.token==='string'?req.body.token.trim():'';
  const password=typeof req.body.password==='string'?req.body.password:'';
  const confirm=typeof req.body.confirm_password==='string'?req.body.confirm_password:'';

  if(!/^[a-f0-9]{64}$/.test(token))return res.status(400).render('reset-password',{token:'',error:'This reset link is invalid or has expired.',done:false});
  if(password.length<12||password.length>256)return res.status(400).render('reset-password',{token,error:'Password must be between 12 and 256 characters.',done:false});
  if(password!==confirm)return res.status(400).render('reset-password',{token,error:'Passwords do not match.',done:false});

  const row=(await db.all('SELECT id,user_id,expires_at,used FROM gmf_password_resets WHERE digest=? LIMIT 1',[sha(token)]))[0];
  if(!row||row.used||row.expires_at<Date.now())return res.status(410).render('reset-password',{token:'',error:'This reset link is invalid or has expired. Please request a new one.',done:false});

  const encoded=await hashPassword(password);
  await db.run('UPDATE gmf_users SET password_hash=? WHERE id=?',[encoded,row.user_id]);
  await db.run('UPDATE gmf_password_resets SET used=1 WHERE user_id=?',[row.user_id]);
  await db.run('UPDATE gmf_account_meta SET must_change=0,revision=revision+1 WHERE id=?',[row.user_id]);
  for(const session of await db.all('SELECT id,payload FROM gmf_sessions')){
   try{if(JSON.parse(session.payload).userId===row.user_id)await db.run('DELETE FROM gmf_sessions WHERE id=?',[session.id]);}catch{}
  }
  await auditChange(db,row.user_id,'auth.password_reset_completed',row.user_id,'Password reset via single-use email link.',{});
  res.render('reset-password',{token:'',error:'',done:true});
 });

 return r;
}
