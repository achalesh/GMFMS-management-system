import express from 'express';
import {can} from './policies.js';
import {FormError,catalog} from './registration-fields.js';
import {settings} from './settings.js';
import {accountAction,changePassword,updateSettings,roles} from './administration.js';
import {budget} from './security.js';
import {sendMail} from './mailer.js';
import {auditChange} from './administration.js';
export function administrationRoutes(db,cfg){const r=express.Router();
 const requireCap=cap=>(req,res,next)=>{if(!can(res.locals.user,cap))throw new FormError('Administration access denied.',403);next();};
 const rate=async(req)=>{if(!await budget(db,cfg.secret,'administration',resUser(req),30,3600000))throw new FormError('Too many account or settings changes. Try again later.',429);};const resUser=req=>req.session.userId;
 r.get('/accounts/password/',(req,res)=>res.render('password',{error:''}));r.post('/accounts/password/',async(req,res)=>{await rate(req);try{if(req.body.password!==req.body.confirm_password)throw new FormError('New passwords must match.');await changePassword(db,req.session.userId,req.body);await new Promise((resolve,reject)=>req.session.destroy(e=>e?reject(e):resolve()));res.clearCookie('gmf.sid');res.redirect('/accounts/login/');}catch(e){if(!(e instanceof FormError))throw e;res.status(e.status).render('password',{error:e.message});}});
 r.get('/administration/',(req,res)=>{const access={accounts:can(res.locals.user,'accounts.manage'),organization:can(res.locals.user,'organization.change'),system:can(res.locals.user,'system.change'),audit:can(res.locals.user,'audit.view')};if(!Object.values(access).some(Boolean))throw new FormError('Administration access denied.',403);res.render('administration',{access,smtpConfigured:Boolean(cfg.smtp),mailResult:null});});
 r.post('/administration/test-email/',requireCap('accounts.manage'),async(req,res)=>{
  await rate(req);
  const access={accounts:can(res.locals.user,'accounts.manage'),organization:can(res.locals.user,'organization.change'),system:can(res.locals.user,'system.change'),audit:can(res.locals.user,'audit.view')};
  const to=typeof req.body.to==='string'?req.body.to.trim().toLowerCase().slice(0,254):'';
  if(!/^\S+@\S+\.\S+$/.test(to))return res.status(400).render('administration',{access,smtpConfigured:Boolean(cfg.smtp),mailResult:{ok:false,message:'Enter a valid recipient email address.'}});
  if(!cfg.smtp)return res.status(400).render('administration',{access,smtpConfigured:false,mailResult:{ok:false,message:'SMTP is not configured. Set SMTP_HOST, SMTP_USER, SMTP_PASS and SMTP_FROM in environment variables.'}});
  try{
   await sendMail(cfg.smtp,{to,subject:'Gramaswaraj Portal — Test Email',text:'Your SMTP configuration is working correctly.\nSent at '+new Date().toISOString()});
   await auditChange(db,req.session.userId,'system.test_email',to,'Test email sent successfully.',{to});
   res.render('administration',{access,smtpConfigured:true,mailResult:{ok:true,message:'Test email sent successfully to '+to+'.'}});
  }catch(err){
   res.status(502).render('administration',{access,smtpConfigured:true,mailResult:{ok:false,message:'SMTP failed: '+(err?.message||'Check SMTP host, port, user and password in hPanel.')}});
  }
 });
 r.get('/administration/accounts/',requireCap('accounts.manage'),async(req,res)=>{const users=await db.all('SELECT u.id,u.username,u.email,u.active,u.superuser,COALESCE(m.revision,1) AS revision FROM gmf_users u LEFT JOIN gmf_account_meta m ON m.id=u.id ORDER BY u.username LIMIT 1000');const scopes=await db.all('SELECT id,user_id,role,scope,district_code,block_code FROM gmf_scopes WHERE active=1');const districts=await db.all('SELECT code,name FROM gmf_districts WHERE active=1 ORDER BY name'),blocks=await db.all('SELECT code,name,district_code FROM gmf_blocks WHERE active=1 ORDER BY name');const facilitatorLinks=new Map((await db.all('SELECT user_id,facilitator_id FROM gmf_facilitator_accounts')).map(link=>[link.user_id,link.facilitator_id]));for(const user of users)user.facilitator_id=facilitatorLinks.get(user.id);res.render('accounts',{users,scopes,roles,districts,blocks});});
 r.post('/administration/accounts/',requireCap('accounts.manage'),async(req,res)=>{await rate(req);if(['create','password'].includes(req.body.action)&&req.body.password!==req.body.confirm_password)throw new FormError('Passwords must match.');await accountAction(db,req.session.userId,req.body);res.redirect('/administration/accounts/');});
 for(const kind of ['organization','system']){const cap=kind==='organization'?'organization.change':'system.change';r.get('/administration/'+kind+'/',requireCap(cap),async(req,res)=>{const value=await settings(db,kind),policy=(await db.all('SELECT prefix,validity_days,consent_version FROM gmf_registration_policy WHERE id=1'))[0];res.render('settings',{kind,value,policy,catalog,error:'',errorField:'',reason:''});});r.post('/administration/'+kind+'/',requireCap(cap),async(req,res)=>{await rate(req);try{await updateSettings(db,req.session.userId,kind,req.body);res.redirect('/administration/'+kind+'/');}catch(e){if(!(e instanceof FormError)||e.status!==400||kind!=='organization')throw e;const value=await settings(db,kind);for(const key of Object.keys(value.data))if(typeof req.body[key]==='string')value.data[key]=req.body[key];value.revision=req.body.revision;res.status(400).render('settings',{kind,value,policy:{},catalog,error:e.message,errorField:e.field||'',reason:typeof req.body.reason==='string'?req.body.reason:''});}});}
 r.get('/administration/audit/',requireCap('audit.view'),async(req,res)=>{const raw=req.query.page||'1';if(typeof raw!=='string'||!/^\d{1,5}$/.test(raw))throw new FormError('Invalid audit page.');const page=Math.max(1,Number(raw)),offset=(page-1)*50;const rows=await db.all(`SELECT a.action,a.created_at,u.username,d.entity,d.reason,d.changes FROM gmf_audit a LEFT JOIN gmf_users u ON u.id=a.user_id LEFT JOIN gmf_audit_details d ON d.id=a.id ORDER BY a.created_at DESC,a.id DESC LIMIT 51 OFFSET ${offset}`);res.render('audit',{rows:rows.slice(0,50),page,more:rows.length>50});});
 return r;}
