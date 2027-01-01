import 'dotenv/config';
import {config} from './config.js';
import {database} from './database.js';
import {createApp} from './app.js';
import {schemaVersion,migrate} from './schema.js';
try{
 const cfg=config(),db=await database(cfg);
 let versions=await db.all('SELECT MAX(version) AS version FROM gmf_schema');
 // Versions 7–11 add correction history, personal accounts, training and private news/media tables.
 if([6,7,8,9,10].includes(versions[0]?.version)&&schemaVersion===11){await migrate(db);versions=await db.all('SELECT MAX(version) AS version FROM gmf_schema');}
 if(versions[0]?.version!==schemaVersion)throw Error('Run database migration first');
 // Ensure additive tables exist cleanly without breaking schema 11 checks
 await db.run(`CREATE TABLE IF NOT EXISTS gmf_announcements (id VARCHAR(36) PRIMARY KEY, title VARCHAR(180) NOT NULL, body TEXT NOT NULL, priority VARCHAR(20) NOT NULL DEFAULT 'INFO', scope VARCHAR(10) NOT NULL DEFAULT 'STATE', district_code VARCHAR(30), block_code VARCHAR(30), expires_on VARCHAR(10) NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1, created_by VARCHAR(36) NOT NULL, created_at BIGINT NOT NULL)`);
 await db.run(`CREATE TABLE IF NOT EXISTS gmf_password_resets (id VARCHAR(36) PRIMARY KEY, user_id VARCHAR(36) NOT NULL, digest VARCHAR(64) NOT NULL UNIQUE, expires_at BIGINT NOT NULL, used INTEGER NOT NULL DEFAULT 0, created_at BIGINT NOT NULL)`);
 await db.run(`CREATE TABLE IF NOT EXISTS gmf_editor_segments (id VARCHAR(36) PRIMARY KEY, name VARCHAR(120) NOT NULL UNIQUE, active INTEGER NOT NULL DEFAULT 1, created_by VARCHAR(36) NOT NULL, created_at BIGINT NOT NULL)`);
 await db.run(`CREATE TABLE IF NOT EXISTS gmf_editor_jobs (id VARCHAR(36) PRIMARY KEY, segment_name VARCHAR(120) NOT NULL DEFAULT '', title VARCHAR(200) NOT NULL, part_label VARCHAR(80) NOT NULL DEFAULT '', video_path VARCHAR(500) NOT NULL DEFAULT '', news_id VARCHAR(36), assigned_to VARCHAR(36) NOT NULL, assigned_by VARCHAR(36) NOT NULL, due_date VARCHAR(10) NOT NULL, priority VARCHAR(15) NOT NULL DEFAULT 'NORMAL', status VARCHAR(20) NOT NULL DEFAULT 'PENDING', progress INTEGER NOT NULL DEFAULT 0, instructions TEXT NOT NULL, editor_notes TEXT NOT NULL, created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL)`);
 for(const col of [`ALTER TABLE gmf_editor_jobs ADD COLUMN segment_name VARCHAR(120) NOT NULL DEFAULT ''`,`ALTER TABLE gmf_editor_jobs ADD COLUMN part_label VARCHAR(80) NOT NULL DEFAULT ''`]){try{await db.run(col);}catch{}}
 await db.run(`CREATE TABLE IF NOT EXISTS gmf_editor_attendance (id VARCHAR(36) PRIMARY KEY, user_id VARCHAR(36) NOT NULL, work_date VARCHAR(10) NOT NULL, punch_in_at BIGINT NOT NULL, punch_out_at BIGINT, note VARCHAR(500) NOT NULL DEFAULT '', created_at BIGINT NOT NULL)`);
 await db.run(`CREATE TABLE IF NOT EXISTS gmf_shoots (id VARCHAR(36) PRIMARY KEY, segment_name VARCHAR(120) NOT NULL DEFAULT '', title VARCHAR(200) NOT NULL, shoot_date VARCHAR(10) NOT NULL, location VARCHAR(200) NOT NULL DEFAULT '', camera_gear VARCHAR(200) NOT NULL DEFAULT '', footage_path VARCHAR(500) NOT NULL DEFAULT '', clips_info VARCHAR(150) NOT NULL DEFAULT '', priority VARCHAR(15) NOT NULL DEFAULT 'NORMAL', status VARCHAR(20) NOT NULL DEFAULT 'SHOT', notes TEXT NOT NULL, cameraman_id VARCHAR(36) NOT NULL, assigned_by VARCHAR(36), created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL)`);
 for(const col of [`ALTER TABLE gmf_shoots ADD COLUMN priority VARCHAR(15) NOT NULL DEFAULT 'NORMAL'`,`ALTER TABLE gmf_shoots ADD COLUMN assigned_by VARCHAR(36)`]){try{await db.run(col);}catch{}}
 const app=await createApp(db,cfg);const server=app.listen(cfg.port,cfg.production?'0.0.0.0':'127.0.0.1',()=>console.log(`Gramaswaraj listening on port ${cfg.port}`));
 for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>server.close(async()=>{await db.close();process.exit(0);}));
}catch{console.error('Startup failed. Check configuration and run db:migrate first.');process.exitCode=1;}
