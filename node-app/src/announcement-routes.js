import express from 'express';
import {randomUUID} from 'node:crypto';
import {can} from './policies.js';
import {FormError} from './registration-fields.js';
import {today} from './registry.js';
import {ownFacilitator} from './facilitator-accounts.js';
import {auditChange} from './administration.js';

export async function announcementsForFacilitator(db,f){
 const t=today();
 const rows=await db.all(`SELECT id,title,body,priority,scope,district_code,block_code,expires_on,created_at FROM gmf_announcements WHERE active=1 AND (expires_on='' OR expires_on>=?) ORDER BY created_at DESC LIMIT 50`,[t]);
 return rows.filter(a=>a.scope==='STATE'||(a.scope==='DISTRICT'&&a.district_code===f.district_code)||(a.scope==='BLOCK'&&a.block_code===f.block_code));
}

export function announcementRoutes(db){
 const r=express.Router();

 r.get('/my/announcements/',async(req,res)=>{
  const {f}=await ownFacilitator(db,req.session.userId);
  const rows=await announcementsForFacilitator(db,f);
  res.render('my-announcements',{rows,f});
 });

 r.get('/announcements/',async(req,res)=>{
  if(!can(res.locals.user,'trainings.manage')&&!can(res.locals.user,'accounts.manage'))throw new FormError('Access denied.',403);
  const rows=await db.all(`SELECT a.*,u.username AS author FROM gmf_announcements a LEFT JOIN gmf_users u ON u.id=a.created_by WHERE a.active=1 ORDER BY a.created_at DESC LIMIT 100`);
  const districts=await db.all('SELECT code,name FROM gmf_districts WHERE active=1 ORDER BY name');
  const blocks=await db.all('SELECT code,name,district_code FROM gmf_blocks WHERE active=1 ORDER BY name');
  res.render('announcements',{rows,districts,blocks,error:''});
 });

 r.post('/announcements/',async(req,res)=>{
  if(!can(res.locals.user,'trainings.manage')&&!can(res.locals.user,'accounts.manage'))throw new FormError('Access denied.',403);
  const title=typeof req.body.title==='string'?req.body.title.trim().slice(0,180):'';
  const body=typeof req.body.body==='string'?req.body.body.trim().slice(0,2000):'';
  const priority=['INFO','IMPORTANT'].includes(req.body.priority)?req.body.priority:'INFO';
  const scope=['STATE','DISTRICT','BLOCK'].includes(req.body.scope)?req.body.scope:'STATE';
  const district=scope==='STATE'?'':(typeof req.body.district==='string'?req.body.district.trim():'');
  const block=scope==='BLOCK'?(typeof req.body.block==='string'?req.body.block.trim():''):'';
  const expires=typeof req.body.expires_on==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(req.body.expires_on)?req.body.expires_on:'';

  if(!title||!body)throw new FormError('Title and message are required.');
  if(scope==='DISTRICT'&&!district)throw new FormError('Select a district for district-level announcements.');
  if(scope==='BLOCK'&&!block)throw new FormError('Select a block for block-level announcements.');

  const id=randomUUID();
  await db.run('INSERT INTO gmf_announcements(id,title,body,priority,scope,district_code,block_code,expires_on,active,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,1,?,?)',[id,title,body,priority,scope,district||null,block||null,expires,req.session.userId,Date.now()]);
  await auditChange(db,req.session.userId,'announcement.created',id,title,{priority,scope});
  res.redirect('/announcements/');
 });

 r.post('/announcements/:id/delete/',async(req,res)=>{
  if(!can(res.locals.user,'trainings.manage')&&!can(res.locals.user,'accounts.manage'))throw new FormError('Access denied.',403);
  await db.run('UPDATE gmf_announcements SET active=0 WHERE id=?',[req.params.id]);
  await auditChange(db,req.session.userId,'announcement.removed',req.params.id,'Announcement removed.',{});
  res.redirect('/announcements/');
 });

 return r;
}
