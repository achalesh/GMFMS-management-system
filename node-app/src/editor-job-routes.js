import express from 'express';
import {randomUUID} from 'node:crypto';
import {can} from './policies.js';
import {FormError} from './registration-fields.js';
import {today} from './registry.js';
import {auditChange} from './administration.js';
import {sendMail} from './mailer.js';

function csvCell(v){
 const s=String(v??'');
 return /[",\n\r]/.test(s)?'"'+s.replaceAll('"','""')+'"':s;
}

function buildWeeklySchedule(rows,startDateStr){
 const days=[];
 const base=new Date(`${startDateStr}T00:00:00+05:30`);
 for(let i=0;i<7;i++){
  const d=new Date(base.getTime()+i*86400000);
  const date=d.toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'});
  const label=d.toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata',weekday:'short',day:'numeric',month:'short'});
  days.push({date,label,items:rows.filter(r=>r.due_date===date)});
 }
 return days;
}

export const jobStatuses={PENDING:'Pending',IN_PROGRESS:'In Progress',REVIEW:'Ready for Review',COMPLETED:'Completed'};
export const jobPriorities={NORMAL:'Normal',HIGH:'High',URGENT:'Urgent'};

function formatTimeIST(ms){
 if(!ms)return '—';
 return new Date(Number(ms)).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',hour12:true});
}

function formatDuration(ms){
 if(!ms||ms<=0)return '0m';
 const mins=Math.floor(ms/60000);
 const h=Math.floor(mins/60),m=mins%60;
 return h>0?`${h}h ${m}m`:`${m}m`;
}

export function editorJobRoutes(db,cfg){
 const r=express.Router();

 r.get('/editor-jobs/',async(req,res)=>{
  const user=res.locals.user;
  const canManage=can(user,'editor_jobs.manage');
  const canView=can(user,'editor_jobs.view');
  if(!canManage&&!canView)throw new FormError('Editor dashboard access denied.',403);

  const todayStr=today();
  const statusFilter=Object.hasOwn(jobStatuses,req.query.status)?req.query.status:'';
  const editorFilter=typeof req.query.editor==='string'?req.query.editor.trim().slice(0,36):'';
  const segmentFilter=typeof req.query.segment==='string'?req.query.segment.trim().slice(0,120):'';
  const dueFilter=req.query.due==='today'?'today':'';

  const segments=await db.all(
   'SELECT id,name FROM gmf_editor_segments WHERE active=1 ORDER BY name ASC'
  );

  const allRows=await db.all(
   `SELECT j.*, u.username AS editor_name, a.username AS assigned_by_name, n.heading AS news_heading, n.number AS news_number
    FROM gmf_editor_jobs j
    LEFT JOIN gmf_users u ON u.id=j.assigned_to
    LEFT JOIN gmf_users a ON a.id=j.assigned_by
    LEFT JOIN gmf_news n ON n.id=j.news_id
    ORDER BY CASE WHEN j.status='COMPLETED' THEN 2 ELSE 1 END,
             CASE j.priority WHEN 'URGENT' THEN 1 WHEN 'HIGH' THEN 2 ELSE 3 END,
             j.due_date ASC, j.created_at DESC`
  );

  const visible=canManage?allRows:allRows.filter(j=>j.assigned_to===user.id);
  const filtered=visible.filter(j=>
   (!statusFilter||j.status===statusFilter)&&
   (!editorFilter||j.assigned_to===editorFilter)&&
   (!segmentFilter||(j.segment_name||'')===segmentFilter)&&
   (!dueFilter||j.due_date===todayStr)
  );

  const summary={
   total:visible.length,
   today:visible.filter(j=>j.due_date===todayStr&&j.status!=='COMPLETED').length,
   pending:visible.filter(j=>j.status==='PENDING').length,
   inProgress:visible.filter(j=>j.status==='IN_PROGRESS').length,
   review:visible.filter(j=>j.status==='REVIEW').length,
   completed:visible.filter(j=>j.status==='COMPLETED').length,
  };

  // Attendance for the signed-in user (today) — max 1 punch-in and 1 punch-out per day
  const myTodayRaw=await db.all(
   'SELECT * FROM gmf_editor_attendance WHERE user_id=? AND work_date=? ORDER BY punch_in_at DESC',
   [user.id,todayStr]
  );
  const now=Date.now();
  const todayRecord=myTodayRaw[0]||null;
  const openPunch=todayRecord&&!todayRecord.punch_out_at?todayRecord:null;
  const dayCompleted=Boolean(todayRecord&&todayRecord.punch_out_at);
  const workedMs=todayRecord?Math.max(0,(todayRecord.punch_out_at?Number(todayRecord.punch_out_at):now)-Number(todayRecord.punch_in_at)):0;
  const myAttendance={
   isPunchedIn:Boolean(openPunch),
   dayCompleted,
   openPunchTime:openPunch?formatTimeIST(openPunch.punch_in_at):'',
   inTime:todayRecord?formatTimeIST(todayRecord.punch_in_at):'',
   outTime:todayRecord&&todayRecord.punch_out_at?formatTimeIST(todayRecord.punch_out_at):'',
   sessions:myTodayRaw.slice(0,1).map(p=>({
    id:p.id,
    inTime:formatTimeIST(p.punch_in_at),
    outTime:p.punch_out_at?formatTimeIST(p.punch_out_at):'Active',
    duration:formatDuration((p.punch_out_at?Number(p.punch_out_at):now)-Number(p.punch_in_at)),
    note:p.note||'',
   })),
   totalDuration:formatDuration(workedMs),
  };

  // Detect assigned active job cards not updated today (IST start of day)
  const todayStartMs=new Date(`${todayStr}T00:00:00+05:30`).getTime();
  const staleJobs=allRows
   .filter(j=>j.assigned_to===user.id&&j.status!=='COMPLETED'&&Number(j.updated_at)<todayStartMs)
   .map(j=>({id:j.id,title:j.title,part_label:j.part_label||'',priority:j.priority}));

  let editors=[];
  let newsItems=[];
  let attendanceLog=[];
  let prefill=null;
  if(canManage){
   const fromShootId=typeof req.query.from_shoot==='string'?req.query.from_shoot.trim().slice(0,36):'';
   if(fromShootId){
    const sh=(await db.all('SELECT * FROM gmf_shoots WHERE id=?',[fromShootId]))[0];
    if(sh){
     prefill={
      shoot_id:sh.id,
      segment_name:sh.segment_name||'',
      title:sh.title||'',
      video_path:sh.footage_path||'',
      priority:Object.hasOwn(jobPriorities,sh.priority)?sh.priority:'NORMAL',
      instructions:[sh.location?`Location: ${sh.location}`:'',sh.clips_info?`Clips: ${sh.clips_info}`:'',sh.notes||''].filter(Boolean).join(' | '),
     };
    }
   }
   editors=await db.all(
    `SELECT DISTINCT u.id,u.username,u.email FROM gmf_users u
     JOIN gmf_scopes s ON s.user_id=u.id
     WHERE u.active=1 AND s.active=1 AND s.role IN ('INHOUSE_EDITOR','EDITOR')
     ORDER BY u.username`
   );
   newsItems=await db.all(
    `SELECT id,number,heading,programme_date FROM gmf_news
     WHERE status IN ('SUBMITTED','APPROVED')
     ORDER BY updated_at DESC LIMIT 80`
   );
   const rawLog=await db.all(
    `SELECT a.*, u.username AS editor_name
     FROM gmf_editor_attendance a
     LEFT JOIN gmf_users u ON u.id=a.user_id
     ORDER BY a.punch_in_at DESC LIMIT 60`
   );
   attendanceLog=rawLog.map(p=>({
    editorName:p.editor_name||'—',
    workDate:p.work_date,
    inTime:formatTimeIST(p.punch_in_at),
    outTime:p.punch_out_at?formatTimeIST(p.punch_out_at):'',
    duration:formatDuration((p.punch_out_at?Number(p.punch_out_at):now)-Number(p.punch_in_at)),
    active:!p.punch_out_at,
    note:p.note||'',
   }));
  }

  res.render('editor-jobs',{
   autoRefresh:true,
   rows:filtered,
   summary,
   weeklySchedule:buildWeeklySchedule(visible,todayStr),
   showPunch:!canManage,
   myAttendance,
   staleJobs,
   attendanceLog,
   segments,
   segmentsOpen:req.query.segments==='open'||!segments.length,
   focusSegmentInput:req.query.segments==='open',
   editors,
   newsItems,
   prefill,
   canManage,
   todayStr,
   jobStatuses,
   jobPriorities,
   filters:{status:statusFilter,editor:editorFilter,segment:segmentFilter,due:dueFilter},
   error:'',
  });
 });

 r.post('/editor-jobs/attendance/punch-in/',async(req,res)=>{
  const user=res.locals.user;
  if(!can(user,'editor_jobs.view')||can(user,'editor_jobs.manage'))throw new FormError('Punch-in is only for editors.',403);
  const workDate=today();
  const existing=(await db.all('SELECT id FROM gmf_editor_attendance WHERE user_id=? AND work_date=? LIMIT 1',[user.id,workDate]))[0];
  if(!existing){
   const id=randomUUID(),now=Date.now();
   const note=typeof req.body.note==='string'?req.body.note.trim().slice(0,500):'';
   await db.run(
    'INSERT INTO gmf_editor_attendance(id,user_id,work_date,punch_in_at,punch_out_at,note,created_at) VALUES (?,?,?,?,NULL,?,?)',
    [id,user.id,workDate,now,note,now]
   );
   await auditChange(db,user.id,'editor_attendance.punch_in',id,`Punched in at ${formatTimeIST(now)}`,{work_date:workDate});
  }
  res.redirect('/editor-jobs/');
 });

 r.post('/editor-jobs/attendance/punch-out/',async(req,res)=>{
  const user=res.locals.user;
  if(!can(user,'editor_jobs.view')||can(user,'editor_jobs.manage'))throw new FormError('Punch-out is only for editors.',403);
  const workDate=today();
  const open=(await db.all('SELECT * FROM gmf_editor_attendance WHERE user_id=? AND work_date=? AND punch_out_at IS NULL ORDER BY punch_in_at DESC LIMIT 1',[user.id,workDate]))[0];
  if(open){
   const now=Date.now();
   const extraNote=typeof req.body.note==='string'?req.body.note.trim().slice(0,500):'';
   const note=extraNote?(open.note?`${open.note} | ${extraNote}`:extraNote):open.note;
   await db.run('UPDATE gmf_editor_attendance SET punch_out_at=?,note=? WHERE id=?',[now,note,open.id]);
   await auditChange(db,user.id,'editor_attendance.punch_out',open.id,`Punched out at ${formatTimeIST(now)}`,{duration:formatDuration(now-Number(open.punch_in_at))});
  }
  res.redirect('/editor-jobs/');
 });

 r.post('/editor-jobs/segments/',async(req,res)=>{
  if(!can(res.locals.user,'editor_jobs.manage'))throw new FormError('Only admins/managers can record segments.',403);
  const name=typeof req.body.name==='string'?req.body.name.trim().replace(/\s+/g,' ').slice(0,120):'';
  if(!name)throw new FormError('Enter a segment name.');
  const existing=(await db.all('SELECT id,active FROM gmf_editor_segments WHERE name=?',[name]))[0];
  if(existing){
   if(!existing.active){
    await db.run('UPDATE gmf_editor_segments SET active=1 WHERE id=?',[existing.id]);
    await auditChange(db,req.session.userId,'editor_segment.restored',existing.id,name,{name});
   }
  }else{
   const id=randomUUID();
   await db.run(
    'INSERT INTO gmf_editor_segments(id,name,active,created_by,created_at) VALUES (?,?,1,?,?)',
    [id,name,req.session.userId,Date.now()]
   );
   await auditChange(db,req.session.userId,'editor_segment.added',id,name,{name});
  }
  res.redirect('/editor-jobs/?segments=open#segments');
 });

 r.post('/editor-jobs/segments/:id/delete/',async(req,res)=>{
  if(!can(res.locals.user,'editor_jobs.manage'))throw new FormError('Access denied.',403);
  await db.run('UPDATE gmf_editor_segments SET active=0 WHERE id=?',[req.params.id]);
  await auditChange(db,req.session.userId,'editor_segment.deleted',req.params.id,'Segment removed.',{});
  res.redirect('/editor-jobs/?segments=open#segments');
 });

 r.post('/editor-jobs/',async(req,res)=>{
  if(!can(res.locals.user,'editor_jobs.manage'))throw new FormError('Only admins/managers can assign job cards.',403);
  const segmentName=typeof req.body.segment_name==='string'?req.body.segment_name.trim().slice(0,120):'';
  const title=typeof req.body.title==='string'?req.body.title.trim().slice(0,200):'';
  const partLabel=typeof req.body.part_label==='string'?req.body.part_label.trim().slice(0,80):'';
  const videoPath=typeof req.body.video_path==='string'?req.body.video_path.trim().slice(0,500):'';
  const newsId=typeof req.body.news_id==='string'&&req.body.news_id.trim()?req.body.news_id.trim().slice(0,36):null;
  const assignedTo=typeof req.body.assigned_to==='string'?req.body.assigned_to.trim().slice(0,36):'';
  const dueDate=typeof req.body.due_date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(req.body.due_date)?req.body.due_date:today();
  const priority=Object.hasOwn(jobPriorities,req.body.priority)?req.body.priority:'NORMAL';
  const instructions=typeof req.body.instructions==='string'?req.body.instructions.trim().slice(0,2000):'';

  if(!title)throw new FormError('Enter a title.');
  if(!assignedTo)throw new FormError('Select an editor to assign this job card.');
  const target=(await db.all('SELECT id,username,email FROM gmf_users WHERE id=? AND active=1',[assignedTo]))[0];
  if(!target)throw new FormError('Selected editor account is unavailable.');

  const id=randomUUID(),now=Date.now();
  await db.run(
   `INSERT INTO gmf_editor_jobs(id,segment_name,title,part_label,video_path,news_id,assigned_to,assigned_by,due_date,priority,status,progress,instructions,editor_notes,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,'PENDING',0,?,'',?,?)`,
   [id,segmentName,title,partLabel,videoPath,newsId,assignedTo,req.session.userId,dueDate,priority,instructions,now,now]
  );

  // Auto-mark originating shoot as Sent to Edit when assigned from /shoots/
  const fromShootId=typeof req.body.from_shoot==='string'?req.body.from_shoot.trim().slice(0,36):'';
  if(fromShootId){
   await db.run("UPDATE gmf_shoots SET status='IN_EDIT',updated_at=? WHERE id=?",[now,fromShootId]);
   await auditChange(db,req.session.userId,'shoot.sent_to_edit',fromShootId,`Job card created: ${title}`,{job_id:id});
  }

  await auditChange(db,req.session.userId,'editor_job.assigned',id,title,{segment_name:segmentName,part_label:partLabel,assigned_to:assignedTo,due_date:dueDate,priority,from_shoot:fromShootId||null});

  // Non-blocking email notification if SMTP is configured
  if(cfg?.smtp&&target.email){
   sendMail(cfg.smtp,{
    to:target.email,
    subject:`[${priority}] New Editing Job Assigned: ${title}`,
    text:`Hello ${target.username},\n\nA new editing job card has been assigned to you.\n\nSegment: ${segmentName||'—'}\nTitle: ${title}${partLabel?' ('+partLabel+')':''}\nDue Date: ${dueDate}\nPriority: ${priority}\nPath: ${videoPath||'—'}\nInstructions: ${instructions||'—'}\n\nOpen dashboard: ${cfg.origin}/editor-jobs/`,
   }).catch(()=>{});
  }

  res.redirect('/editor-jobs/');
 });

 r.post('/editor-jobs/:id/update/',async(req,res)=>{
  const job=(await db.all('SELECT * FROM gmf_editor_jobs WHERE id=?',[req.params.id]))[0];
  if(!job)throw new FormError('Job card not found.',404);
  const canManage=can(res.locals.user,'editor_jobs.manage');
  if(!canManage&&job.assigned_to!==res.locals.user.id)throw new FormError('Access denied.',403);

  const status=Object.hasOwn(jobStatuses,req.body.status)?req.body.status:job.status;
  const rawProgress=Number(req.body.progress);
  const progress=status==='COMPLETED'?100:(Number.isFinite(rawProgress)?Math.min(100,Math.max(0,Math.round(rawProgress))):job.progress);
  const notes=typeof req.body.editor_notes==='string'?req.body.editor_notes.trim().slice(0,2000):job.editor_notes;

  await db.run(
   'UPDATE gmf_editor_jobs SET status=?,progress=?,editor_notes=?,updated_at=? WHERE id=?',
   [status,progress,notes,Date.now(),job.id]
  );
  await auditChange(db,req.session.userId,'editor_job.updated',job.id,`Updated status to ${status} (${progress}%)`,{status,progress});
  res.redirect('/editor-jobs/');
 });

 r.post('/editor-jobs/:id/delete/',async(req,res)=>{
  if(!can(res.locals.user,'editor_jobs.manage'))throw new FormError('Access denied.',403);
  await db.run('DELETE FROM gmf_editor_jobs WHERE id=?',[req.params.id]);
  await auditChange(db,req.session.userId,'editor_job.deleted',req.params.id,'Job card removed.',{});
  res.redirect('/editor-jobs/');
 });

 r.get('/editor-jobs/reports/',async(req,res)=>{
  const user=res.locals.user;
  const canManage=can(user,'editor_jobs.manage');
  const canView=can(user,'editor_jobs.view');
  if(!canManage&&!canView)throw new FormError('Report access denied.',403);

  const todayStr=today();
  const monthStart=todayStr.slice(0,8)+'01';
  const from=typeof req.query.from==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(req.query.from)?req.query.from:monthStart;
  const to=typeof req.query.to==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(req.query.to)?req.query.to:todayStr;
  const editorFilter=canManage&&typeof req.query.editor==='string'?req.query.editor.trim().slice(0,36):'';
  const targetUserId=canManage?editorFilter:user.id;

  const editors=canManage?await db.all(
   `SELECT DISTINCT u.id,u.username,u.email FROM gmf_users u
    JOIN gmf_scopes s ON s.user_id=u.id
    WHERE u.active=1 AND s.active=1 AND s.role IN ('INHOUSE_EDITOR','EDITOR')
    ORDER BY u.username`
  ):[];

  const allJobs=await db.all(
   `SELECT j.*, u.username AS editor_name
    FROM gmf_editor_jobs j
    LEFT JOIN gmf_users u ON u.id=j.assigned_to
    WHERE j.due_date>=? AND j.due_date<=?
    ${targetUserId?'AND j.assigned_to=?':''}
    ORDER BY j.due_date DESC, j.updated_at DESC`,
   targetUserId?[from,to,targetUserId]:[from,to]
  );

  const completedCount=allJobs.filter(j=>j.status==='COMPLETED').length;
  const workSummary={
   total:allJobs.length,
   completed:completedCount,
   review:allJobs.filter(j=>j.status==='REVIEW').length,
   inProgress:allJobs.filter(j=>j.status==='IN_PROGRESS').length,
   pending:allJobs.filter(j=>j.status==='PENDING').length,
   completionRate:allJobs.length?Math.round((completedCount/allJobs.length)*100):0,
  };

  const now=Date.now();
  const rawAttendance=await db.all(
   `SELECT a.*, u.username AS editor_name
    FROM gmf_editor_attendance a
    LEFT JOIN gmf_users u ON u.id=a.user_id
    WHERE a.work_date>=? AND a.work_date<=?
    ${targetUserId?'AND a.user_id=?':''}
    ORDER BY a.work_date DESC, a.punch_in_at DESC`,
   targetUserId?[from,to,targetUserId]:[from,to]
  );

  const totalWorkedMs=rawAttendance.reduce((sum,p)=>sum+Math.max(0,(p.punch_out_at?Number(p.punch_out_at):now)-Number(p.punch_in_at)),0);
  const daysPresent=new Set(rawAttendance.map(p=>p.work_date+(targetUserId?'':':'+p.user_id))).size;
  const attendanceSummary={
   daysPresent,
   sessions:rawAttendance.length,
   totalDuration:formatDuration(totalWorkedMs),
  };

  const attendanceRows=rawAttendance.map(p=>({
   id:p.id,
   editorName:p.editor_name||'—',
   workDate:p.work_date,
   inTime:formatTimeIST(p.punch_in_at),
   outTime:p.punch_out_at?formatTimeIST(p.punch_out_at):'',
   duration:formatDuration((p.punch_out_at?Number(p.punch_out_at):now)-Number(p.punch_in_at)),
   active:!p.punch_out_at,
   note:p.note||'',
  }));

  res.render('editor-reports',{
   canManage,
   editors,
   filters:{from,to,editor:editorFilter},
   workSummary,
   workRows:allJobs,
   jobStatuses,
   attendanceSummary,
   attendanceRows,
  });
 });

 r.get('/editor-jobs/reports/export/',async(req,res)=>{
  const user=res.locals.user;
  const canManage=can(user,'editor_jobs.manage');
  const canView=can(user,'editor_jobs.view');
  if(!canManage&&!canView)throw new FormError('Export access denied.',403);

  const todayStr=today();
  const monthStart=todayStr.slice(0,8)+'01';
  const from=typeof req.query.from==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(req.query.from)?req.query.from:monthStart;
  const to=typeof req.query.to==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(req.query.to)?req.query.to:todayStr;
  const editorFilter=canManage&&typeof req.query.editor==='string'?req.query.editor.trim().slice(0,36):'';
  const targetUserId=canManage?editorFilter:user.id;
  const type=req.query.type==='attendance'?'attendance':'work';

  if(type==='attendance'){
   const rows=await db.all(
    `SELECT a.*, u.username AS editor_name FROM gmf_editor_attendance a
     LEFT JOIN gmf_users u ON u.id=a.user_id
     WHERE a.work_date>=? AND a.work_date<=? ${targetUserId?'AND a.user_id=?':''}
     ORDER BY a.work_date DESC, a.punch_in_at DESC`,
    targetUserId?[from,to,targetUserId]:[from,to]
   );
   const now=Date.now();
   const lines=[['Date','Editor','Punch In (IST)','Punch Out (IST)','Duration','Status','Note'].map(csvCell).join(',')];
   for(const p of rows){
    lines.push([p.work_date,p.editor_name||'',formatTimeIST(p.punch_in_at),p.punch_out_at?formatTimeIST(p.punch_out_at):'',formatDuration((p.punch_out_at?Number(p.punch_out_at):now)-Number(p.punch_in_at)),p.punch_out_at?'Completed':'Punched In',p.note||''].map(csvCell).join(','));
   }
   res.set('Content-Disposition',`attachment; filename="attendance-report-${from}-to-${to}.csv"`);
   return res.type('text/csv').send(lines.join('\r\n'));
  }

  const rows=await db.all(
   `SELECT j.*, u.username AS editor_name FROM gmf_editor_jobs j
    LEFT JOIN gmf_users u ON u.id=j.assigned_to
    WHERE j.due_date>=? AND j.due_date<=? ${targetUserId?'AND j.assigned_to=?':''}
    ORDER BY j.due_date DESC, j.updated_at DESC`,
   targetUserId?[from,to,targetUserId]:[from,to]
  );
  const lines=[['Due Date','Editor','Segment','Title','Part','Priority','Status','Progress (%)','Path','Editor Notes'].map(csvCell).join(',')];
  for(const j of rows){
   lines.push([j.due_date,j.editor_name||'',j.segment_name||'',j.title||'',j.part_label||'',j.priority||'NORMAL',jobStatuses[j.status]||j.status,j.progress||0,j.video_path||'',j.editor_notes||''].map(csvCell).join(','));
  }
  res.set('Content-Disposition',`attachment; filename="editor-work-report-${from}-to-${to}.csv"`);
  return res.type('text/csv').send(lines.join('\r\n'));
 });

 r.post('/editor-jobs/attendance/:id/override/',async(req,res)=>{
  if(!can(res.locals.user,'editor_jobs.manage'))throw new FormError('Only admins/managers can override attendance.',403);
  const rec=(await db.all('SELECT * FROM gmf_editor_attendance WHERE id=?',[req.params.id]))[0];
  if(!rec)throw new FormError('Attendance record not found.',404);
  const outHHMM=typeof req.body.punch_out_time==='string'?req.body.punch_out_time.trim():'';
  if(!/^\d{2}:\d{2}$/.test(outHHMM))throw new FormError('Enter a valid punch-out time (HH:MM).');
  const outMs=new Date(`${rec.work_date}T${outHHMM}:00+05:30`).getTime();
  if(!Number.isFinite(outMs)||outMs<Number(rec.punch_in_at))throw new FormError('Punch-out time must be after punch-in time.');
  const note=typeof req.body.note==='string'?req.body.note.trim().slice(0,250):'';
  const mergedNote=note?(rec.note?`${rec.note} | Admin override: ${note}`:`Admin override: ${note}`):rec.note;
  await db.run('UPDATE gmf_editor_attendance SET punch_out_at=?,note=? WHERE id=?',[outMs,mergedNote,rec.id]);
  await auditChange(db,req.session.userId,'editor_attendance.override',rec.id,`Set punch-out to ${outHHMM} IST`,{punch_out_time:outHHMM,note});
  res.redirect('/editor-jobs/reports/');
 });

 return r;
}
