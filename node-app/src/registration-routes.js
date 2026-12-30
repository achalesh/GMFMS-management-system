import {deleteRejectedApplication,deletionReasons} from './application-deletion.js';
import {cancelRegistration,withdrawable} from './registration-cancellation.js';
import express from 'express';
import {settings} from './settings.js';
import {correctionTicket,correctionChoices} from './corrections.js';
import multer from 'multer';
import {budget,validCsrf} from './security.js';
import {can} from './policies.js';
import {FormError,fields,titles,catalog,slots} from './registration-fields.js';
import {processUpload,maxFileBytes} from './uploads.js';
import {newDraft,getDraft,saveStep,submit,applicationSelect,getApplication,duplicates,reviewAction} from './registration-services.js';
export function uploadMiddleware(db,cfg){
 const parse=multer({storage:multer.memoryStorage(),limits:{fileSize:maxFileBytes,files:5,fields:80,fieldSize:4096,parts:85}}).fields(slots.map(name=>({name,maxCount:1})));let inFlight=0;
 return async(req,res,next)=>{
 if(req.newsMultipart||req.method!=='POST'||!req.is('multipart/form-data'))return next();
 const correction=['/corrections/edit/','/corrections/edit'].includes(req.path);
 if(!correction&&!['/register/5/','/register/5'].includes(req.path))return res.sendStatus(415);
 if(req.headers.origin&&req.headers.origin!==cfg.origin)return res.sendStatus(403);
 if(inFlight>=3||!await budget(db,cfg.secret,'uploads',req.ip,20))return res.status(429).send('Please wait before uploading again.');
 if(correction)await correctionTicket(db,req.session.correctionHash);else {const draft=await getDraft(db,req.session.draftId);if(draft.submitted||draft.completed<4)return res.sendStatus(409);}
 inFlight++;let done=false;const release=()=>{if(!done){done=true;inFlight--;}};res.once('finish',release);res.once('close',release);
 parse(req,res,error=>{if(error){release();return next(new FormError('Upload up to five files, each no larger than 5 MB.',413));}next();});
 };
}
export function publicRegistration(db,cfg){
 const r=express.Router();
 r.get('/register/',async(req,res)=>{const draft=(await db.all('SELECT submitted,expires_at FROM gmf_drafts WHERE id=?',[req.session.draftId||'']))[0];const hasApplication=(await db.all('SELECT id FROM gmf_applications WHERE id=?',[req.session.submittedApplicationId||req.session.draftId||''])).length>0;res.render('register-start',{hasDraft:!!draft&&!draft.submitted&&draft.expires_at>Date.now(),hasApplication,registrationOpen:(await settings(db,'system')).data.registration_open});});
 r.post('/register/',async(req,res)=>{
 if(!await budget(db,cfg.secret,'new-draft',req.ip,10))throw new FormError('Too many new drafts. Please try again later.',429);
 if(req.session.draftId){try{const d=await getDraft(db,req.session.draftId);if(!d.submitted)return res.redirect('/register/'+Math.min(d.completed+1,6)+'/');}catch(e){if(!(e instanceof FormError))throw e;}}
 req.session.draftId=await newDraft(db);res.redirect('/register/1/');
 });
 async function renderStep(req,res,step,error='',values){
 const d=await getDraft(db,req.session.draftId);if(d.submitted)return res.redirect('/register/complete/');if(step>d.completed+1)throw new FormError('Complete the previous steps first.');
 const locations=step===1?await db.all(`SELECT p.code,p.name,b.code AS block_code,b.name AS block_name,d.code AS district_code,d.name AS district_name FROM gmf_panchayats p JOIN gmf_blocks b ON b.code=p.block_code JOIN gmf_districts d ON d.code=b.district_code JOIN gmf_states s ON s.code=d.state_code WHERE p.active=1 AND b.active=1 AND d.active=1 AND s.active=1 ORDER BY d.name,b.name,p.name`):[];
 const uploads=await db.all('SELECT slot,mime FROM gmf_uploads WHERE owner_id=?',[d.id]);const policy=(await db.all('SELECT consent_version FROM gmf_registration_policy WHERE id=1'))[0];
 const selected=d.data[1]||{};const reviewLocation=(await db.all('SELECT d.name AS district,b.name AS block,p.name AS panchayat FROM gmf_panchayats p JOIN gmf_blocks b ON b.code=p.block_code JOIN gmf_districts d ON d.code=b.district_code WHERE p.code=? AND b.code=? AND d.code=?',[selected.panchayat||'',selected.block||'',selected.district||'']))[0]||{};
 res.render('register-step',{step,reviewLocation,draft:d,values:values||d.data[step]||{},fields:fields[step]||[],titles,catalog,locations,uploads:uploads.map(u=>u.slot),error,requiredDocuments:(await settings(db,'system')).data.required_documents,version:policy.consent_version});
 }
 r.get('/register/complete/',async(req,res)=>{
 const a=(await db.all('SELECT number,status FROM gmf_applications WHERE id=?',[req.session.submittedApplicationId||req.session.draftId||'']))[0];if(!a)throw new FormError('No submitted application in this session.',404);res.render('register-complete',{number:a.number,status:a.status,canWithdraw:withdrawable.includes(a.status)});
 });
 r.get('/register/status/',(req,res)=>res.render('register-status',{result:null,error:'',values:{number:'',mobile:''}}));
 r.post('/register/status/',async(req,res)=>{
 if(!await budget(db,cfg.secret,'status-lookup',req.ip,20))return res.status(429).render('register-status',{result:null,error:'Too many status checks. Please try again in 15 minutes.',values:{number:'',mobile:''}});
 const number=typeof req.body.number==='string'?req.body.number.trim().toUpperCase().slice(0,40):'';
 const rawMobile=typeof req.body.mobile==='string'?req.body.mobile.replace(/\D/g,''):'';
 const mobile=rawMobile.length===12&&rawMobile.startsWith('91')?rawMobile.slice(2):rawMobile.slice(-10);
 if(!/^[A-Z0-9-]{4,40}$/.test(number)||!/^[6-9]\d{9}$/.test(mobile))return res.status(400).render('register-status',{result:null,error:'Enter a valid application reference number and 10-digit mobile number.',values:{number,mobile:''}});
 const row=(await db.all(`SELECT a.number,a.status,a.submitted_at,p.name AS panchayat_name,d.name AS district_name,f.number AS facilitator_number,f.valid_until FROM gmf_applications a JOIN gmf_panchayats p ON p.code=a.panchayat_code JOIN gmf_blocks b ON b.code=p.block_code JOIN gmf_districts d ON d.code=b.district_code LEFT JOIN gmf_facilitators f ON f.application_id=a.id WHERE a.number=? AND a.mobile=?`,[number,mobile]))[0];
 if(!row)return res.status(404).render('register-status',{result:null,error:'No application matched that reference number and mobile number. Please check both and try again.',values:{number,mobile:''}});
 res.render('register-status',{result:row,error:'',values:{number,mobile:''}});
 });
 r.get('/register/files/:slot',async(req,res)=>{
 const d=await getDraft(db,req.session.draftId);const u=(await db.all('SELECT mime,body FROM gmf_uploads WHERE owner_id=? AND slot=?',[d.id,req.params.slot]))[0];if(!u)throw new FormError('File unavailable.',404);sendFile(res,u,req.params.slot,d.data?.[2]?.full_name);
 });
 for(const kind of ['discard','withdraw']){
 const ownedId=req=>kind==='discard'?req.session.draftId:(req.session.submittedApplicationId||req.session.draftId);
 async function renderCancel(req,res,error=''){const id=ownedId(req),row=(await db.all(kind==='discard'?'SELECT revision,submitted FROM gmf_drafts WHERE id=?':'SELECT revision,number,status FROM gmf_applications WHERE id=?',[id||'']))[0];if(!row)throw new FormError('Registration unavailable in this browser session.',404);if(kind==='discard'&&row.submitted||kind==='withdraw'&&!withdrawable.includes(row.status))throw new FormError('This cancellation action is unavailable.',409);res.render('register-cancel',{kind,revision:row.revision,number:row.number||'',error,reason:typeof req.body?.reason==='string'?req.body.reason:''});}
 r.get('/register/'+kind+'/',(req,res)=>renderCancel(req,res));
 r.post('/register/'+kind+'/',async(req,res)=>{if(!await budget(db,cfg.secret,'registration-cancel',req.ip,20))throw new FormError('Too many cancellation attempts.',429);try{await cancelRegistration(db,ownedId(req),kind,req.body);if(kind==='discard'){delete req.session.draftId;return res.redirect('/register/');}res.redirect('/register/complete/');}catch(e){if(!(e instanceof FormError)||e.status!==400)throw e;res.status(400);await renderCancel(req,res,e.message);}});
 }
 r.get('/register/:step/',async(req,res)=>{const step=Number(req.params.step);if(!Number.isInteger(step)||step<1||step>6)throw new FormError('Page unavailable.',404);await renderStep(req,res,step);});
 r.post('/register/:step/',async(req,res)=>{
 const step=Number(req.params.step);if(!Number.isInteger(step)||step<1||step>6)throw new FormError('Page unavailable.',404);
 if(!await budget(db,cfg.secret,'registration-save',req.ip,120))throw new FormError('Too many changes. Please try again later.',429);
 try{
 if(step===6){await submit(db,req.session.draftId,req.body.revision,req.body);req.session.submittedApplicationId=req.session.draftId;return res.redirect('/register/complete/');}
 const processed={};if(step===5){const crop=['crop_x','crop_y','crop_zoom'].map((key,i)=>Number(req.body[key]??[50,50,1][i]));for(const slot of slots)if(req.files?.[slot]?.[0])processed[slot]=await processUpload(req.files[slot][0],slot==='photo',crop);}
 await saveStep(db,req.session.draftId,step,req.body.revision,req.body,processed);res.redirect(`/register/${step+1}/`);
 }catch(e){if(!(e instanceof FormError))throw e;res.status(e.status);await renderStep(req,res,step,e.message,req.body);}
 });
 return r;
}
function sendFile(res,u,slot,fullName,preview=false){
 const clean=value=>String(value||'').replace(/[\x00-\x1f\x7f<>:"/\\|?*]/g,' ').replace(/\s+/g,' ').trim().replace(/[. ]+$/g,'').slice(0,150);
 const name=clean(fullName)||'Applicant';
 const type=({identity:'Identity',recommendation:'Recommendation',photo:'Photo'})[slot.replace(/^doc_/,'')]||clean(slot)||'Document';
 const extension=({'application/pdf':'pdf','image/png':'png','image/jpeg':'jpg'})[u.mime]||'bin';
 res.attachment(`${name} - ${type}.${extension}`);
 if(slot==='photo'||preview)res.set('Content-Disposition',res.get('Content-Disposition').replace(/^attachment/,'inline'));
 res.set({'Content-Type':u.mime,'X-Content-Type-Options':'nosniff','Cache-Control':'no-store'});
 res.send(Buffer.from(u.body,'base64'));
}
export function staffApplications(db,cfg){
 const r=express.Router();
 r.get('/applications/',async(req,res)=>{
 const sortOptions=[['submitted','Submission date'],['reference','Reference'],['name','Name'],['panchayat','Panchayat'],['status','Status']];
 const columns={submitted:'a.submitted_at',reference:'a.number',name:'LOWER(a.full_name)',panchayat:'LOWER(p.name)',status:'a.status'};
 const sort=Object.hasOwn(columns,req.query.sort)?req.query.sort:'submitted';
 const direction=['asc','desc'].includes(req.query.direction)?req.query.direction:(sort==='submitted'?'desc':'asc');
 const statusGroup=['submitted','approved','other'].includes(req.query.status)?req.query.status:'all';
 const rows=(await db.all(applicationSelect+` ORDER BY ${columns[sort]} ${direction.toUpperCase()}, a.number ASC`)).filter(a=>can(res.locals.user,'applications.view',a)).filter(a=>statusGroup==='all'||(statusGroup==='submitted'?a.status==='SUBMITTED':statusGroup==='approved'?a.status==='APPROVED':!['SUBMITTED','APPROVED'].includes(a.status)));
 if(!res.locals.user.superuser&&!res.locals.user.scopes?.some(s=>can({...res.locals.user,scopes:[s]},'applications.view',{district_code:s.district_code,block_code:s.block_code})))throw new FormError('Access denied.',403);
 res.render('applications',{rows,sortOptions,sort,direction,statusGroup});
 });
 r.get('/applications/:id/',async(req,res)=>{
 const a=await getApplication(db,req.params.id,res.locals.user),warnings=await duplicates(db,a);
 const events=await db.all('SELECT action,from_status,to_status,reason,created_at FROM gmf_review_events WHERE application_id=? ORDER BY created_at',[a.id]);
 const uploads=await db.all('SELECT slot,mime FROM gmf_uploads WHERE owner_id=?',[a.id]);const facilitator=(await db.all('SELECT number,role,valid_until FROM gmf_facilitators WHERE application_id=?',[a.id]))[0];
 const approvedCorrection=(await db.all("SELECT * FROM gmf_approved_corrections WHERE application_id=? AND state IN ('OPEN','SUBMITTED') ORDER BY created_at DESC",[a.id]))[0];
 res.render('application-detail',{approvedCorrection,correctionChoices,application:a,fields,catalog,events,uploads,facilitator,warnings:warnings.length,canDelete:can(res.locals.user,'applications.delete',a)&&a.status==='REJECTED'&&!facilitator,canReview:can(res.locals.user,'applications.review',a),canApprove:can(res.locals.user,'applications.approve',a),canContacts:can(res.locals.user,'contacts.view',a)});
 });
 r.get('/applications/:id/delete/',async(req,res)=>{const a=await getApplication(db,req.params.id,res.locals.user,'applications.delete');if(a.status!=='REJECTED'||(await db.all('SELECT id FROM gmf_facilitators WHERE application_id=?',[a.id])).length)throw new FormError('Only rejected applications without a facilitator record can be deleted.',409);res.render('application-delete',{application:a,reasons:deletionReasons,error:''});});
 r.post('/applications/:id/delete/',async(req,res)=>{try{await deleteRejectedApplication(db,res.locals.user.id,req.params.id,req.body);res.redirect('/applications/');}catch(e){if(!(e instanceof FormError)||e.status!==400)throw e;const a=await getApplication(db,req.params.id,res.locals.user,'applications.delete');res.status(400).render('application-delete',{application:a,reasons:deletionReasons,error:e.message});}});
 r.post('/applications/:id/',async(req,res)=>{await reviewAction(db,res.locals.user.id,req.params.id,req.body,cfg);res.redirect(`/applications/${req.params.id}/`);});
 r.get('/applications/:id/files/:slot',async(req,res)=>{
 const a=await getApplication(db,req.params.id,res.locals.user);if(!can(res.locals.user,'contacts.view',a))throw new FormError('File unavailable.',404);
 const u=(await db.all('SELECT mime,body FROM gmf_uploads WHERE owner_id=? AND slot=?',[a.id,req.params.slot]))[0];if(!u)throw new FormError('File unavailable.',404);sendFile(res,u,req.params.slot,a.full_name,req.query.preview==='1'&&['photo','recommendation','doc_recommendation'].includes(req.params.slot));
 });
 return r;
}
