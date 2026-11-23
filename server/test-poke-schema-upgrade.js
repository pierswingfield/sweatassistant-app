const assert = require('node:assert/strict');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path'); const {spawnSync} = require('node:child_process');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dibs-poke-upgrade-')); const file=path.join(dir,'old.db');
const env={...process.env,DB_PATH:file,ENCRYPTION_KEY:'a'.repeat(64)};
function run(code){const r=spawnSync(process.execPath,['-e',code],{cwd:path.join(__dirname,'..'),env,encoding:'utf8'});assert.equal(r.status,0,r.stderr);return r.stdout;}
try {
 run(`const d=require('./server/db').db;d.prepare("INSERT INTO users (email,encrypted_password,priority) VALUES ('old@test.local','',200)").run();d.exec('DROP TABLE team_poke_preferences; DROP TABLE team_poke_recipients; DROP TABLE team_pokes; DROP TABLE workout_exercises; DROP TABLE workout_custom_exercises; DROP TABLE workout_logs');d.close()`);
 const out=run(`const d=require('./server/db').db;console.log('users='+d.prepare('SELECT count(*) n FROM users').get().n);console.log('poke_tables='+d.prepare("SELECT count(*) n FROM sqlite_master WHERE type='table' AND name LIKE 'team_poke%'").get().n);console.log('workout_tables='+d.prepare("SELECT count(*) n FROM sqlite_master WHERE type='table' AND name LIKE 'workout_%'").get().n);console.log('integrity='+d.pragma('integrity_check',{simple:true}));d.close()`);
 assert.match(out,/users=1/); assert.match(out,/poke_tables=3/); assert.match(out,/workout_tables=3/); assert.match(out,/integrity=ok/);
 run(`const d=require('./server/db').db;d.exec("DROP TABLE workout_exercises; DROP TABLE workout_logs; CREATE TABLE workout_logs (id TEXT PRIMARY KEY,user_id INTEGER NOT NULL,gym_id TEXT NOT NULL,class_key TEXT NOT NULL,class_name TEXT NOT NULL,start_at TEXT NOT NULL,start_ts INTEGER NOT NULL,detailed INTEGER NOT NULL,updated_at TEXT NOT NULL,UNIQUE(user_id,gym_id,class_key)); INSERT INTO workout_logs VALUES ('old-workout',1,'gym','e:1','Old','2020-01-01',1,0,'2020-01-01')");d.close()`);
 const migrated=run(`const d=require('./server/db').db;console.log('booking_column='+d.prepare("PRAGMA table_info(workout_logs)").all().filter(c=>c.name==='booking_id').length);console.log('old_logs='+d.prepare('SELECT count(*) n FROM workout_logs').get().n);console.log('integrity='+d.pragma('integrity_check',{simple:true}));d.close()`);
 assert.match(migrated,/booking_column=1/);assert.match(migrated,/old_logs=1/);assert.match(migrated,/integrity=ok/);
 console.log('PASS old SQLite startup: 1 existing user retained, 3 poke and 3 workout tables created, old workout preserved, integrity ok');
} finally {fs.rmSync(dir,{recursive:true,force:true});}
