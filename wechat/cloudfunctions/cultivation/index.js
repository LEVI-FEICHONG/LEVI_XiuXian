'use strict';
const cloud=require('wx-server-sdk'),crypto=require('crypto'),E=require('./engine');
cloud.init({env:cloud.DYNAMIC_CURRENT_ENV});
const db=cloud.database({throwOnNotFound:false});
exports.main=async event=>{
  const {OPENID,APPID}=cloud.getWXContext();
  if(!OPENID||!APPID)return {ok:false,message:'微信身份不可用'};
  if(!event||!['get','action'].includes(event.op))return {ok:false,message:'无效请求'};
  const id=crypto.createHash('sha256').update(APPID+':'+OPENID).digest('hex').slice(0,32);
  const collection='levi_profiles';
  try {
    const response=await db.runTransaction(async tx=>{
      const ref=tx.collection(collection).doc(id);
      const r=await ref.get();
      const doc=Array.isArray(r.data)?r.data[0]:r.data;
      let state=doc&&doc.state;
      if(!state){
        if(event.op!=='get')return {ok:false,message:'请先初始化档案'};
        if(doc)return {ok:false,message:'云端档案损坏，未重置'};
        try{state=E.init(crypto.randomBytes(8).toString('hex'),event.offset,Date.now());}catch(e){return {ok:false,message:e.message};}
        await ref.set({data:{state}});
        return {ok:true,state};
      }
      if(event.op==='get')return {ok:true,state};
      if(event.expectedRev!==state.rev)return {ok:false,message:'档案已更新，请确认最新状态后再操作',state};
      if(!event.action||typeof event.action!=='object'||JSON.stringify(event.action).length>2048)return {ok:false,message:'操作参数无效'};
      let next;
      try{next=E.transition(state,event.action,Date.now());}catch(e){return {ok:false,message:e.message};}
      if(Buffer.byteLength(JSON.stringify(next.state),'utf8')>650000)return {ok:false,message:'原型档案容量已满'};
      if(next.state!==state)await ref.set({data:{state:next.state}});
      return {ok:true,state:next.state,result:next.result};
    });
    return {...response,serverTime:Date.now()};
  }catch(e){return {ok:false,message:'云端事务未确认，请刷新档案后再试'};}
};
