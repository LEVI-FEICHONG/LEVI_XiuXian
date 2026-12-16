'use strict';
const E=require('./engine'), config=require('../config');
const STORAGE='levi.cultivation.v03.local';
const SYNCED_EMPTY=STORAGE+'.syncedEmpty';
const cloud=!!config.cloudEnv;
function newId(){let s='';for(let i=0;i<4;i++)s+=Math.floor(Math.random()*65536).toString(16).padStart(4,'0');return s==='0000000000000000'?'0000000000000001':s;}
function validate(s){
  if(!s||s.schema!==1||s.ruleset!==3||!Array.isArray(s.tasks)||!Array.isArray(s.log)||!Array.isArray(s.mastery)||s.mastery.length!==5||!Number.isSafeInteger(s.rev)||!Number.isSafeInteger(s.xp)||!Number.isSafeInteger(s.realm)||s.realm<0||s.realm>7||typeof s.id!=='string')throw Error('档案损坏或版本不支持，请先备份，未重置');
  if(s.abode!==undefined||s.encounters!==undefined||s.gear!==undefined){
    try{require('./backup').validateTimeline(s);}
    catch(e){throw Error('洞府、奇遇或灵鱼记录异常，请先备份，未重置');}
  }
  return s;
}
function persist(s){if(JSON.stringify(s).length*3>650000)throw Error('原型档案容量不足，请备份');wx.setStorageSync(STORAGE,s);}
// 页面日期按最近一次云响应校正。奖励仍由云函数在事务中按服务端时间结算。
let clockOffset=0;
function now(){return Date.now()+clockOffset;}
async function request(data){
  const r=await wx.cloud.callFunction({name:'cultivation',data});
  const v=r.result;
  if(v&&Number.isSafeInteger(v.serverTime))clockOffset=v.serverTime-Date.now();
  if(!v||!v.ok){
    const e=Error(v&&v.message||'云端请求失败');
    if(v&&v.state)e.state=validate(v.state);
    throw e;
  }
  return v;
}
async function load(){if(cloud)return validate((await request({op:'get',offset:-new Date().getTimezoneOffset()})).state);const old=wx.getStorageSync(STORAGE);if(old!==''&&old!==undefined&&old!==null)return validate(old);const s=E.init(newId(),-new Date().getTimezoneOffset(),Date.now());persist(s);return s;}

function currentLocal(old) {
  const saved=validate(wx.getStorageSync(STORAGE));
  if(saved.id!==old.id||saved.rev!==old.rev||saved.lastTime!==old.lastTime||saved.offset!==old.offset){
    const e=Error('档案已更新，请确认最新状态后再操作');
    e.state=saved;
    throw e;
  }
  return saved;
}

async function apply(old,action){
  if(cloud){
    const r=await request({op:'action',expectedRev:old.rev,action});
    return {state:validate(r.state),result:r.result};
  }
  const saved=currentLocal(old);
  const r=E.transition(saved,action,Date.now());
  // 旧档首次取名或购入法宝会启用额外的读档校验，写入前先保证能重新打开。
  if(!saved.gear&&r.state.gear)validate(r.state);
  if(r.state!==saved)persist(r.state);
  return r;
}

// 设备从第一次确认快照起就绑定档案 ID，即使修为和版本均为零。
function noteSynced(summary) {
  if(!cloud&&summary.rev===0)wx.setStorageSync(SYNCED_EMPTY,summary.id);
}

function canRestore(s) {
  if(cloud||!s||s.rev!==0)return false;
  try {
    if(wx.getStorageSync(SYNCED_EMPTY)===s.id)return false;
    const initial=E.init(s.id,s.offset,s.lastTime);
    const keys=Object.keys(initial);
    return keys.length===Object.keys(s).length&&
      keys.every(key=>JSON.stringify(s[key])===JSON.stringify(initial[key]));
  } catch(e) {
    return false;
  }
}

function prepareRestore(old,text) {
  if(!canRestore(old))throw Error('只能在全新的本地空档中恢复');
  const s=require('./backup').parseBackup(text);
  if(s.lastTime>Date.now())throw Error('备份时间晚于手机时间，请校准后重试');
  return {
    summary:E.summary(s),logCount:s.log.length,
    restore(){
      // 确认弹窗期间，其他操作可能已经写入新进度。
      if(!canRestore(currentLocal(old)))throw Error('档案已有内容，未恢复');
      persist(s);
      return s;
    }
  };
}

module.exports={load,apply,cloud,now,noteSynced,canRestore,prepareRestore};
