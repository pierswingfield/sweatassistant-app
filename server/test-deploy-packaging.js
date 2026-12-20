const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const assert=require('node:assert/strict');
const {execFileSync,execSync}=require('node:child_process');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'dibs-deploy-packaging-'));
try {
 const source=path.join(root,'source'), dest=path.join(root,'dest');
 for (const dir of ['server/exercise-catalog','server/data','server/nested/data','data']) fs.mkdirSync(path.join(source,dir),{recursive:true});
 fs.mkdirSync(dest);
 fs.copyFileSync(path.join(__dirname,'..','deploy.sh'),path.join(source,'deploy.sh'));
 for (const [file,value] of [['docker-compose.yml',''],['server/exercise-catalog/exercises.json','[]'],['server/exercise-catalog/free-exercise-db-LICENSE.md','license'],['server/exercise-catalog/free-exercise-db-PROVENANCE.md','source'],['server/data/private.txt','private'],['server/nested/data/private.txt','private'],['data/app.db','private'],['.env','private']]) fs.writeFileSync(path.join(source,file),value);
 const plan=execFileSync('bash',['deploy.sh','--experiment','--print'],{cwd:source,encoding:'utf8'});
 const line=plan.split('\n').find(x=>x.trimStart().startsWith('rsync ')); assert.ok(line,'rsync command missing');
 const command=line.trim().replace(/ oracle:.*$/,` ${dest}/`); assert.notEqual(command,line.trim(),'remote destination missing');
 execSync(command,{cwd:source,stdio:'pipe'});
 for (const file of ['exercises.json','free-exercise-db-LICENSE.md','free-exercise-db-PROVENANCE.md']) assert.ok(fs.existsSync(path.join(dest,'server/exercise-catalog',file)),`${file} must reach deploy build context`);
 for (const file of ['data/app.db','.env','server/data/private.txt','server/nested/data/private.txt']) assert.ok(!fs.existsSync(path.join(dest,file)),`${file} must remain excluded`);
 // Every target records what it shipped, as the last step after the runtime check.
 for (const target of ['--dev','--experiment','--prod']) {
  const out=execFileSync('bash',['deploy.sh',target,'--print'],{cwd:source,encoding:'utf8'});
  const steps=out.split('\n');
  const write=steps.findIndex(x=>/DEPLOYED_COMMIT/.test(x)&&/ssh/.test(x));
  const verify=steps.findIndex(x=>/node --version/.test(x));
  assert.ok(write>=0,`${target}: DEPLOYED_COMMIT write missing`);
  assert.ok(write>verify,`${target}: DEPLOYED_COMMIT must be written after the runtime check`);
  assert.match(out,/\[4\/4\] write DEPLOYED_COMMIT/,`${target}: step count`);
 }
 // In a git checkout the file holds the full 40-character SHA.
 execFileSync('git',['init','-q'],{cwd:source});
 execFileSync('git',['-c','user.name=t','-c','user.email=t@t','commit','-q','--allow-empty','-m','x'],{cwd:source});
 const sha=execFileSync('git',['rev-parse','HEAD'],{cwd:source,encoding:'utf8'}).trim();
 const gitPlan=execFileSync('bash',['deploy.sh','--experiment','--print'],{cwd:source,encoding:'utf8'});
 assert.match(sha,/^[0-9a-f]{40}$/);
 assert.ok(gitPlan.includes(`echo\\ ${sha}\\ \\>\\ `)||gitPlan.includes(sha),'DEPLOYED_COMMIT must carry the full HEAD sha');
 console.log('PASS deploy packaging: exercise catalog included; private data and env excluded; DEPLOYED_COMMIT written last');
} finally { fs.rmSync(root,{recursive:true,force:true}); }
