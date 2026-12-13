process.env.ENCRYPTION_KEY='a'.repeat(64); process.env.NODE_ENV='test';
const assert=require('assert'), fs=require('fs'), path=require('path');
global.fetch = async () => { throw new Error('network forbidden in fixture check'); };
const root=process.cwd(), {getGymConfig}=require(path.join(root,'server/gyms.config'));
const MarianaTekProvider=require(path.join(root,'server/providers/marianatek'));
const f=x=>JSON.parse(fs.readFileSync(x));
async function run(id,label,pages,expected){
 const gym=getGymConfig(id);assert.equal(gym.enabled,false);const p=new MarianaTekProvider(gym);let calls=0;
 p.classListRequest=async url=>{const q=new URLSearchParams(url.split('?')[1]);assert.equal(q.get('region'),'48541');const n=+(q.get('page')||1);calls++;return {ok:true,status:200,headers:{get:()=>null},json:async()=>pages[n-1]};};
 const rows=await p.fetchTimetable({startDate:'2026-12-05',endDate:'2026-12-05',pageSize:20});
 assert.equal(rows.length,expected);assert(rows.every(r=>r.releaseAt && r.gymId===id));assert(!rows.some(r=>String(r.id)==='foreign-region-fixture'));assert.equal(calls,pages.length);console.log(`PASS ${label}: ${rows.length} normalized rows, ${calls} fake pages, region 48541`);
}
(async()=>{
 let k=f(path.join(root,'Documentation/Services/gym-expansion-evidence-2026-11-22/karve-london-public-2026-12-05.json')).pages; k[0].results.push({...k[0].results[0],id:'foreign-region-fixture',location:{...k[0].results[0].location,region:{id:'48542'}}}); await run('karve-london','KARVE observed London + foreign-region fixture',k,22);
 let x=f(path.join(root,'Documentation/Services/gym-expansion-evidence-2026-11-22/1rebel-2026-11-23-public-catalogue.json')).classes;
 let c=x.map(r=>({id:r.id,name:r.name,start_datetime:r.start,booking_start_datetime:r.release,class_type:r.type,location:{...r.location,region:{id:'48541'}},classroom:r.room,instructors:r.instructors,spot_options:{waitlist_availability:r.has_waitlist?1:0,standby_availability:r.has_standby?1:0}}));
 let pages=[];for(let i=0;i<c.length;i+=20)pages.push({results:c.slice(i,i+20),meta:{pagination:{pages:Math.ceil(c.length/20)}},next:i+20<c.length?'https://example.invalid/api/customer/v1/classes?page='+(i/20+2):null});await run('1rebel-uk','1Rebel reconstructed sanitized catalogue',pages,384);
})().catch(e=>{console.error('FAIL offline adapter:',e.message);process.exit(1)});
