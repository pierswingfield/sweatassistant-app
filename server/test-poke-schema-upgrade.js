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
 run(`
   const d=require('./server/db').db;
   d.pragma('foreign_keys = OFF');
   d.exec(${JSON.stringify(`
     DROP TABLE team_pokes;
     CREATE TABLE team_pokes (
       id TEXT PRIMARY KEY, team_id TEXT NOT NULL, sender_id INTEGER NOT NULL,
       request_key TEXT NOT NULL, day_key TEXT NOT NULL, sticker TEXT NOT NULL,
       sender_name TEXT NOT NULL, sent_at TEXT NOT NULL, expires_at TEXT NOT NULL,
       FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
       UNIQUE(sender_id, request_key), UNIQUE(sender_id, day_key)
     );
     INSERT INTO users (email, encrypted_password, priority) VALUES ('recipient@test.local', '', 200), ('pending@test.local', '', 200);
     INSERT INTO team_pokes VALUES ('legacy-poke','team1',1,'deduplicate-this','2026-11-24','good-luck','Fixture','2026-11-24T02:00:00Z','2026-11-24T14:00:00Z');
     INSERT INTO team_poke_recipients VALUES ('legacy-poke',2,1), ('legacy-poke',3,0);
   `)});
   d.close();
 `);
 const verifyPokes = `
   const assert=require('node:assert/strict');
   const d=require('./server/db').db;
   assert.deepEqual(d.prepare('SELECT * FROM team_poke_recipients ORDER BY user_id').all(), [
     { poke_id:'legacy-poke', user_id:2, push_claimed:1 }, { poke_id:'legacy-poke', user_id:3, push_claimed:0 }
   ]);
   assert.equal(d.prepare("SELECT request_key FROM team_pokes WHERE id='legacy-poke'").pluck().get(),'deduplicate-this');
   assert.deepEqual(d.pragma('foreign_key_check'),[]);
   assert.equal(d.pragma('integrity_check',{simple:true}),'ok');
 `;
 run(verifyPokes + `
   const write=d.prepare("INSERT INTO team_pokes VALUES (?, ?, 1, ?, '2026-11-24', 'rest-up', 'Fixture', '2026-11-24T02:00:00Z','2026-11-24T14:00:00Z')");
   assert.equal(write.run('new-poke','team2','new-request').changes,1);
   assert.throws(()=>write.run('duplicate-key','team3','deduplicate-this'), /UNIQUE constraint/);
   assert.throws(()=>write.run('second-today','team1','another-request'), /UNIQUE constraint/);
   assert.equal(d.prepare("INSERT INTO users (email, encrypted_password, priority) VALUES ('new@test.local', '', 200)").run().lastInsertRowid,4);
   d.close();
 `);
 run(verifyPokes + "assert.equal(d.prepare('SELECT COUNT(*) FROM team_pokes').pluck().get(),2);d.close()");
 console.log('PASS old SQLite startup: 1 existing user retained, 3 poke and 3 workout tables created, old workout preserved, poke IDs and pending and claimed recipients preserved, Team/day and request-key constraints intact after restart, integrity ok');
} finally {fs.rmSync(dir,{recursive:true,force:true});}
