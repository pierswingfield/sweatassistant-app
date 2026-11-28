const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dibs-history-migration-')),file=path.join(dir,'history.db'),env={...process.env,DB_PATH:file,ENCRYPTION_KEY:'a'.repeat(64)},cwd=path.join(__dirname,'..');
function run(code){const p=spawnSync(process.execPath,['-e',code],{cwd,env,encoding:'utf8'});assert.equal(p.status,0,p.stderr);}
try {
 run(`const d=require('./server/db');const k=require('./server/testkit');const h=require('./server/class-history');const u=k.createUser(d,'migration-history@test.local','enc:pw');h.upsertEntries(u,'psycle-london',[{bookingId:'prior',eventId:'event',status:'attended',startAt:'2020-01-01T10:00:00Z',name:'Fixture'}]);d.db.exec('ALTER TABLE class_history DROP COLUMN attendee_kind');d.db.close()`);
 run(`const a=require('node:assert/strict');const d=require('./server/db').db;const row=d.prepare("SELECT booking_id,status,attendee_kind FROM class_history WHERE booking_id='prior'").get();a.deepEqual(row,{booking_id:'prior',status:'attended',attendee_kind:null});a.deepEqual(d.pragma('foreign_key_check'),[]);a.equal(d.pragma('integrity_check',{simple:true}),'ok');d.close()`);
 run(`const a=require('node:assert/strict');const d=require('./server/db').db;a.equal(d.prepare("SELECT count(*) n FROM class_history WHERE booking_id='prior'").get().n,1);a.equal(d.pragma('integrity_check',{simple:true}),'ok');d.close()`);
 console.log('PASS history attendee migration: legacy booking retained as unknown, integrity and foreign keys ok across restart');
} finally {fs.rmSync(dir,{recursive:true,force:true})}
