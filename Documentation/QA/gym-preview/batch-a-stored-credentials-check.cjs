'use strict';
// Local mock login and re-login only; never real credentials or network.
require('./loopback-only-preload.cjs');
process.env.NODE_ENV='test';process.env.ENCRYPTION_KEY='a'.repeat(64);process.env.JWT_SECRET='local-only-jwt-secret';
const fs=require('fs'),os=require('os'),path=require('path'),assert=require('assert');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dibs-batch-a-auth-'));process.env.DB_PATH=path.join(dir,'test.db');
const reg=require('../../../server/gyms.config');for(const id of ['1rebel-uk','karve-london'])reg.getGymConfig(id).enabled=true;
const db=require('../../../server/db'),auth=require('../../../server/auth');
(async()=>{const uid=db.createAccount('local@fixture.invalid','local-account-password-123');for(const [id,email] of [['1rebel-uk','dev@1rebel.mock'],['karve-london','dev@karve.mock']]){
 await auth.linkGymAccount(uid,id,email,'synthetic-gym-password',true);
 let link=db.getUserGym(uid,id);assert.equal(link.gym_email,email);assert.equal(link.remember_login,1);assert(link.encrypted_password && !link.encrypted_password.includes('synthetic-gym-password'));assert(db.getUserSession(uid,id)?.accessToken);
 db.db.prepare('UPDATE user_gyms SET session_json = NULL WHERE user_id = ? AND gym_id = ?').run(uid,id);
 await auth.triggerAutoRelogin(uid,id);assert(db.getUserSession(uid,id)?.accessToken);console.log(`PASS ${id}: mock link, encrypted remembered credential and local reconnect`);
 }})().catch(e=>{console.error('FAIL mock credential flow:',e.message);process.exitCode=1}).finally(()=>{try{db.db.close()}catch{}fs.rmSync(dir,{recursive:true,force:true})});
