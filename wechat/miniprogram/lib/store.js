'use strict';
const E=require('./engine'), config=require('../config');
const STORAGE='levi.cultivation.v03.local';
const cloud=!!config.cloudEnv;
function newId(){let s='';for(let i=0;i<4;i++)s+=Math.floor(Math.random()*65536).toString(16).padStart(4,'0');return s==='0000000000000000'?'0000000000000001':s;}
function validate(s){if(!s||s.schema!==1||s.ruleset!==3||!Array.isArray(s.tasks)||!Array.isArray(s.log)||!Array.isArray(s.mastery)||s.mastery.length!==5||!Number.isSafeInteger(s.rev)||!Number.isSafeInteger(s.xp)||!Number.isSafeInteger(s.realm)||s.realm<0||s.realm>7||typeof s.id!=='string')throw Error('档案损坏或版本不支持，请先备份，未重置');return s;}
function persist(s){if(JSON.stringify(s).length*3>650000)throw Error('原型档案容量不足，请备份');wx.setStorageSync(STORAGE,s);}
async function request(data){const r=await wx.cloud.callFunction({name:'cultivation',data});const v=r.result;if(!v||!v.ok){const e=Error(v&&v.message||'云端请求失败');if(v&&v.state)e.state=validate(v.state);throw e;}return v;}
async function load(){if(cloud)return validate((await request({op:'get',offset:-new Date().getTimezoneOffset()})).state);const old=wx.getStorageSync(STORAGE);if(old!==''&&old!==undefined&&old!==null)return validate(old);const s=E.init(newId(),-new Date().getTimezoneOffset(),Date.now());persist(s);return s;}
async function apply(old,action){if(cloud){const r=await request({op:'action',expectedRev:old.rev,action});return {state:validate(r.state),result:r.result};}const r=E.transition(old,action,Date.now());if(r.state!==old)persist(r.state);return r;}
module.exports={load,apply,cloud};
