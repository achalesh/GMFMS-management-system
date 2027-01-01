import express from 'express';
import {randomUUID} from 'node:crypto';
import {can} from './policies.js';
import {FormError} from './registration-fields.js';
import {today} from './registry.js';
import {auditChange} from './administration.js';

export const shootStatuses={
 SCHEDULED:'Scheduled',
 SHOT:'Shot Completed',
 TRANSFERRED:'Footage Transferred',
 IN_EDIT:'Sent to Edit',
};

export const shootPriorities={
 NORMAL:'Normal',
 HIGH:'High',
 URGENT:'Urgent',
};

export function shootRoutes(db){
 const r=express.Router();

 r.get('/shoots/',async(req,res)=>{
  const user=res.locals.user;
  const canManage=can(user,'shoots.manage');
  const canLog=can(user,'shoots.log');
  const canView=can(user,'shoots.view');
  if(!canManage&&!canLog&&!canView)throw new FormError('Shoot log access denied.',403);

  const todayStr=today();
  const statusFilter=Object.hasOwn(shootStatuses,req.query.status)?req.query.status:'';
  const segmentFilter=typeof req.query.segment==='string'?req.query.segment.trim().slice(0,120):'';
  const dateFilter=typeof req.query.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(req.query.date)?req.query.date:'';
  const cameramanFilter=typeof req.query.cameraman==='string'?req.query.cameraman.trim().slice(0,36):'';

  const segments=await db.all('SELECT id,name FROM gmf_editor_segments WHERE active=1 ORDER BY name ASC');
  const allRows=await db.all(
   `SELECT s.*, u.username AS cameraman_name, a.username AS assigned_by_name
    FROM gmf_shoots s
    LEFT JOIN gmf_users u ON u.id=s.cameraman_id
    LEFT JOIN gmf_users a ON a.id=s.assigned_by
    ORDER BY CASE WHEN s.status='IN_EDIT' THEN 2 ELSE 1 END,
             CASE COALESCE(s.priority,'NORMAL') WHEN 'URGENT' THEN 1 WHEN 'HIGH' THEN 2 ELSE 3 END,
             s.shoot_date DESC, s.created_at DESC`
  );

  // Pure cameramen see only their own shoots; admins/managers/in-house editors see all shoots
  const canViewAll=canManage||(!canLog&&canView);
  const visible=canViewAll?allRows:allRows.filter(s=>s.cameraman_id===user.id);
  const filtered=visible.filter(s=>
   (!statusFilter||s.status===statusFilter)&&
   (!segmentFilter||(s.segment_name||'')===segmentFilter)&&
   (!dateFilter||s.shoot_date===dateFilter)&&
   (!cameramanFilter||!canViewAll||s.cameraman_id===cameramanFilter)
  );

  const summary={
   today:visible.filter(s=>s.shoot_date===todayStr).length,
   scheduled:visible.filter(s=>s.status==='SCHEDULED').length,
   shot:visible.filter(s=>s.status==='SHOT').length,
   transferred:visible.filter(s=>s.status==='TRANSFERRED'||s.status==='IN_EDIT').length,
  };

  const cameramen=canViewAll?await db.all(
   `SELECT DISTINCT u.id,u.username,u.email FROM gmf_users u
    JOIN gmf_scopes s ON s.user_id=u.id
    WHERE u.active=1 AND s.active=1 AND s.role='CAMERAMAN'
    ORDER BY u.username`
  ):[];

  res.render('shoots',{
   rows:filtered,
   summary,
   segments,
   cameramen,
   canManage,
   canLog,
   canViewAll,
   todayStr,
   shootStatuses,
   shootPriorities,
   filters:{status:statusFilter,segment:segmentFilter,date:dateFilter,cameraman:cameramanFilter},
  });
 });

 r.post('/shoots/',async(req,res)=>{
  const user=res.locals.user;
  const canManage=can(user,'shoots.manage');
  if(!canManage&&!can(user,'shoots.log'))throw new FormError('Only cameramen or admins can record shoots.',403);

  const segmentName=typeof req.body.segment_name==='string'?req.body.segment_name.trim().slice(0,120):'';
  const title=typeof req.body.title==='string'?req.body.title.trim().slice(0,200):'';
  const shootDate=typeof req.body.shoot_date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(req.body.shoot_date)?req.body.shoot_date:today();
  const location=typeof req.body.location==='string'?req.body.location.trim().slice(0,200):'';
  const cameraGear=typeof req.body.camera_gear==='string'?req.body.camera_gear.trim().slice(0,200):'';
  const footagePath=typeof req.body.footage_path==='string'?req.body.footage_path.trim().slice(0,500):'';
  const clipsInfo=typeof req.body.clips_info==='string'?req.body.clips_info.trim().slice(0,150):'';
  const status=Object.hasOwn(shootStatuses,req.body.status)?req.body.status:'SHOT';
  const priority=Object.hasOwn(shootPriorities,req.body.priority)?req.body.priority:'NORMAL';
  const notes=typeof req.body.notes==='string'?req.body.notes.trim().slice(0,2000):'';
  const cameramanId=(canManage&&typeof req.body.cameraman_id==='string'&&req.body.cameraman_id.trim())?req.body.cameraman_id.trim().slice(0,36):user.id;

  if(!title)throw new FormError('Enter a shoot title.');

  const id=randomUUID(),now=Date.now();
  await db.run(
   `INSERT INTO gmf_shoots(id,segment_name,title,shoot_date,location,camera_gear,footage_path,clips_info,priority,status,notes,cameraman_id,assigned_by,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
   [id,segmentName,title,shootDate,location,cameraGear,footagePath,clipsInfo,priority,status,notes,cameramanId,user.id,now,now]
  );
  await auditChange(db,user.id,'shoot.logged',id,title,{segment_name:segmentName,shoot_date:shootDate,priority,status});
  res.redirect('/shoots/');
 });

 r.post('/shoots/:id/update/',async(req,res)=>{
  const shoot=(await db.all('SELECT * FROM gmf_shoots WHERE id=?',[req.params.id]))[0];
  if(!shoot)throw new FormError('Shoot record not found.',404);
  const canManage=can(res.locals.user,'shoots.manage');
  if(!canManage&&shoot.cameraman_id!==res.locals.user.id)throw new FormError('Access denied.',403);

  const status=Object.hasOwn(shootStatuses,req.body.status)?req.body.status:shoot.status;
  const footagePath=typeof req.body.footage_path==='string'?req.body.footage_path.trim().slice(0,500):shoot.footage_path;
  const clipsInfo=typeof req.body.clips_info==='string'?req.body.clips_info.trim().slice(0,150):shoot.clips_info;
  const notes=typeof req.body.notes==='string'?req.body.notes.trim().slice(0,2000):shoot.notes;

  await db.run(
   'UPDATE gmf_shoots SET status=?,footage_path=?,clips_info=?,notes=?,updated_at=? WHERE id=?',
   [status,footagePath,clipsInfo,notes,Date.now(),shoot.id]
  );
  await auditChange(db,res.locals.user.id,'shoot.updated',shoot.id,`Updated status to ${status}`,{status});
  res.redirect('/shoots/');
 });

 r.post('/shoots/:id/delete/',async(req,res)=>{
  const shoot=(await db.all('SELECT * FROM gmf_shoots WHERE id=?',[req.params.id]))[0];
  if(!shoot)throw new FormError('Shoot record not found.',404);
  const canManage=can(res.locals.user,'shoots.manage');
  if(!canManage&&shoot.cameraman_id!==res.locals.user.id)throw new FormError('Access denied.',403);

  await db.run('DELETE FROM gmf_shoots WHERE id=?',[shoot.id]);
  await auditChange(db,res.locals.user.id,'shoot.deleted',shoot.id,'Shoot record removed.',{});
  res.redirect('/shoots/');
 });

 return r;
}
