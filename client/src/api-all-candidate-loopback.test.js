// Real client merge + real loopback server route, synthetic registry/providers only.
import { beforeAll, afterAll, expect, it, vi } from 'vitest';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
vi.mock('./main.js',()=>({debugLog:vi.fn()}));
vi.mock('./cache.js',async()=>{const actual=await vi.importActual('./cache.js');return {...actual,getCachedSWR:async(_key,{fetcher})=>({data:await (await fetcher()).json()}),setOfflineSnapshot:vi.fn(),getOfflineSnapshot:vi.fn(),setCached:vi.fn(),clearApiCache:vi.fn()}});
const nativeFetch=globalThis.fetch,root=path.resolve(process.cwd(),'..'),temp=mkdtempSync(path.join(tmpdir(),'dibs-client-all-'));let child,base,api,setToken;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function availablePort(){return new Promise((resolve,reject)=>{const s=createServer();s.on('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p))})})}
beforeAll(async()=>{const port=await availablePort();base=`http://127.0.0.1:${port}`;child=spawn(process.execPath,['-r',path.join(root,'Documentation/QA/gym-preview/all-candidate-preload.cjs'),'server.js'],{cwd:path.join(root,'server'),env:{PATH:process.env.PATH,PORT:String(port),NODE_ENV:'test',DB_PATH:path.join(temp,'test.db'),JWT_SECRET:'local-only-jwt-secret',ENCRYPTION_KEY:'a'.repeat(64)},stdio:'ignore'});let ready=false;for(let i=0;i<120;i++){if(child.exitCode!==null)throw Error('server exited');try{if((await nativeFetch(base+'/api/config')).ok){ready=true;break}}catch{}await wait(50)}if(!ready)throw Error('server startup timeout');
 vi.stubGlobal('fetch',(url,opts)=>{if(!String(url).startsWith('/api/'))throw Error('non-loopback request forbidden');return nativeFetch(base+url,opts)});({api,setToken}=await import('./api.js'));
},15000);
afterAll(async()=>{vi.unstubAllGlobals();if(child){const exit=new Promise(r=>child.once('exit',r));child.kill('SIGTERM');await Promise.race([exit,wait(1500)])}rmSync(temp,{recursive:true,force:true})});
async function choose(name){localStorage.clear();localStorage.setItem('appUserId',name);const r=await nativeFetch(base+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:`${name}@fixture.invalid`,password:'fixture-local-password-123'})});expect(r.status).toBe(200);setToken((await r.json()).token)}
it('merges zero, one and eighteen links without leaking synthetic provider IDs',async()=>{await choose('zero');expect(await api.getTimetable()).toEqual([]);await choose('one');const one=await api.getTimetable();expect(one).toHaveLength(1);expect(one[0].gymId).toBe('fixture-00');await choose('many');const rows=await api.getTimetable({startDate:'2099-01-01',endDate:'2099-01-08'});expect(rows).toHaveLength(16);expect(new Set(rows.map(r=>r.gymId)).size).toBe(16);expect(rows.every(r=>r.id==='same-event-id')).toBe(true);expect(rows.some(r=>['fixture-16','fixture-17'].includes(r.gymId))).toBe(false);const progressive=await api.getTimetableProgressive({startDate:'2099-01-01',endDate:'2099-01-08'},{graceMs:200,silent:true});expect(progressive).toHaveLength(16);expect(new Set(progressive.map(r=>r.gymId)).size).toBe(16);expect(progressive.every(r=>r.id==='same-event-id')).toBe(true)},15000);
