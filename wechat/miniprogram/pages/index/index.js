'use strict';
const E=require('../../lib/engine'),S=require('../../lib/store'),{FishBLE}=require('../../lib/ble');
const {companion}=require('../../lib/companion');
const {shopData,shopMethods}=require('./shop');
const {historyData,historyMethods}=require('./history');
const labels={progress:'修炼中',bottleneck:'瓶颈期',ready:'可突破',max:'圆满'};
const kinds=['普通任务 +1','重大事件 +3'],repeats=['一次性','每天','每周'];
const {colors:palette,BURST_MS}=require('../../lib/art');
const forms=['锦背短尾','流光长鳍','背生灵脉','丹珠凝光','金鳞覆身','双角初成','云鬃雷纹','金鬃逐珠'];
const atlas=E.realms.map((name,index)=>({
  index,name,threshold:E.thresholds[index],form:forms[index],
  challenge:E.challengeNames[index],hint:E.challengeHints[index]
}));
const emptyForm=date=>({title:'',criterion:'',category:1,kind:0,repeat:0,start:date,due:'23:59',project:''});
const toast=s=>wx.showToast({title:String(s).slice(0,48),icon:'none',duration:2500});
Page({
  ...historyMethods,...shopMethods,
  data:{...historyData,...shopData,pet:null,tabs:['fish','tasks','abode','history','device'],tab:'fish',atlas,scene:null,guide:null,
    abode:null,place:null,celebrating:false,mode:S.cloud?'云端档案':'本地档案',ready:false,canRestore:false,loading:true,working:false,syncing:false,summary:null,progress:0,phaseText:'',theme:'#38bdf8',realms:E.realms,practices:E.practices,kinds,repeats,rows:[],allTasks:[],logs:[],mastery:[],date:'',today:'',form:emptyForm(''),projectName:'',secret:'',devices:[],connected:false,scanning:false,busy:false,deviceName:'',scanText:'',syncText:'尚未同步',error:''},
  onLoad(){this.alive=true;this.visible=true;this.verified=false;try{this.ble=new FishBLE(p=>{if(this.alive){if(!p.connected){this.verified=false;clearTimeout(this.autoTimer);if(this.data.connected)this.setData({syncText:'已断开，修为仍保存在档案中'});}this.setData(p);}});}catch(e){this.ble=null;this.setData({syncText:'蓝牙不可用，请使用微信真机'});}this.load();},
  onShow(){this.visible=true;if(this.state){this.refresh();if(!this.data.working&&this.verified&&this.lastSyncedRev!==this.state.rev)this.queueSync();}},
  onHide(){this.visible=false;this.purchase=null;clearTimeout(this.dayTimer);clearTimeout(this.autoTimer);},
  onUnload(){this.alive=false;this.visible=false;clearTimeout(this.dayTimer);clearTimeout(this.autoTimer);clearTimeout(this.burstTimer);if(this.ble)this.ble.dispose().catch(()=>{});},
  async load(){
    if(this.data.working||this.loadingProfile)return;
    this.loadingProfile=true;
    this.setData({loading:true,error:''});
    try{
      const s=await S.load();
      if(this.alive)this.openProfile(s);
    }catch(e){
      if(this.alive)this.setData({error:e.message});
    }finally{
      this.loadingProfile=false;
      if(this.alive)this.setData({loading:false});
    }
  },
  openProfile(s,restored=false){
    if(restored||(this.state&&s.id!==this.state.id)){
      clearTimeout(this.autoTimer);
      this.verified=false;
      this.lastSyncedRev=undefined;
      this.setData({secret:'',syncText:'档案已切换，请手动连接并同步'});
    }
    this.visitId=null;
    this.tryId=this.purchase=null;
    this.state=s;
    this.resetJournal();
    const today=E.dateText(E.localDay(S.now(),s.offset));
    this.setData({ready:true,date:today,form:emptyForm(today),guide:null,...historyData,...shopData});
    this.refresh();
  },
  refresh(showToday=false){
    if(!this.state||!this.alive)return;
    const s=this.state,summary=E.summary(s),now=S.now(),day=E.localDay(now,s.offset);
    const today=E.dateText(day);
    // 默认日期随档案时区跨日，保留手选的历史日期和未来计划。
    const date=showToday||!this.data.date||this.data.date===this.data.today?today:this.data.date;
    if(this.data.form.start===this.data.today&&today!==this.data.today)this.setData({'form.start':today});
    clearTimeout(this.dayTimer);
    if(this.visible){
      const midnight=(day+1)*86400000-s.offset*60000;
      this.dayTimer=setTimeout(()=>this.refresh(),midnight-now);
    }
    const rows=E.occurrences(s,E.parseDay(date)).map(x=>({id:x.task.id,title:x.task.title,criterion:x.task.criterion,category:E.practices[x.task.category],kind:x.task.kind==='major'?'重大 +3':'普通 +1',deadline:x.task.due===1440?'24:00':String(Math.floor(x.task.due/60)).padStart(2,'0')+':'+String(x.task.due%60).padStart(2,'0'),done:!!x.done,result:x.done?(x.done.reward?'+'+x.done.reward:x.done.valid?'已记录 · 达上限':'逾期 · 无修为'):'',project:x.task.project}));
    const logs=s.log.slice(-80).reverse().map(x=>({id:x.id,title:x.title,date:E.dateText(x.day),reward:x.reward?'+'+x.reward:x.valid?'0 · 配额已满':'0 · 逾期',kind:x.kind==='major'?'重大':'普通'}));
    const allTasks=s.tasks.filter(x=>x.archived===null).map(t=>({id:t.id,title:t.title,start:E.dateText(t.start),repeat:repeats[['once','daily','weekly'].indexOf(t.repeat)],project:t.project}));
    const guide=this.data.guide;
    const abode=E.abode(s,now);
    const signed=new Set(s.abode?s.abode.days:[]);
    abode.week=Array.from({length:7},(_,i)=>{
      const d=day+i-6;
      return {day:d,label:i===6?'今天':E.dateText(d).slice(5).replace('-','/'),signed:signed.has(d)};
    });
    abode.readyCount=abode.achievements.filter(item=>item.met&&!item.claimed).length;
    const place=abode.homes[this.visitId]||abode.homes[abode.home];
    const pet=companion(s,day);
    const shop=this.shopView();
    const scene=this.makeScene(summary,guide,place,pet,shop.offer||shop.worn);
    this.setData({...shop,...this.journalView(day,scene),summary,abode,place,pet,scene,
      nextRealm:atlas[summary.realm+1]||null,canRestore:this.lastSyncedRev===undefined&&S.canRestore(s),
      phaseText:labels[summary.phase],progress:summary.next===null?100:Math.min(100,Math.floor(summary.xp/summary.next*100)),
      theme:palette[summary.practice],rows,logs,allTasks,
      mastery:s.mastery.map((v,i)=>({name:E.practices[i],value:v,index:i,color:palette[i],glyph:E.practices[i].slice(0,1),active:i===s.practice})),
      today,date,projectName:summary.challenge?summary.challenge.project:''});
  },
  // 图鉴只替换画面，不改档案、结算摘要或 BLE 快照。
  makeScene(summary,guide,place=this.data.place,pet=this.data.pet,item=this.data.worn){
    const {id,realm,practice,tier,phase}=summary;
    const home=place.id,relic=guide||!item?0:item.id;
    return {id,practice,tier,home,relic,trait:pet.trait,mood:pet.mood,charm:pet.charm,realm:guide?guide.index:realm,
      preview:!!guide||!!(item&&!item.equipped)||home!==(this.state.abode?this.state.abode.home:0),
      phase:guide?(guide.index===7?'max':'progress'):phase,burstId:this.burstId||0};
  },
  inspectRealm(e){
    const index=Number(e.currentTarget.dataset.realm);
    if(this.data.working||!this.state||!Number.isInteger(index)||!atlas[index])return;
    const guide=atlas[index];
    this.setData({guide,scene:this.makeScene(this.data.summary,guide)});
  },
  returnToFish(){
    if(this.data.summary)this.setData({guide:null,scene:this.makeScene(this.data.summary,null)});
  },
  previewHome(e){
    if(this.data.tab!=='abode'||this.data.shop||this.data.working||!this.data.abode)return;
    const place=this.data.abode.homes[Number(e.currentTarget.dataset.id)];
    if(!place)return;
    this.visitId=place.id;
    this.setData({place,scene:this.makeScene(this.data.summary,null,place)});
  },
  async useHome(){
    const {abode,place,tab}=this.data;
    if(tab!=='abode'||this.data.shop||!place||this.data.working||this.confirmingHome||place.id===abode.home)return;
    if(!place.owned){
      if(abode.dew<place.cost)return;
      this.confirmingHome=true;
      const before=this.state;
      try{
        const result=await new Promise((resolve,reject)=>wx.showModal({
          title:'入住'+place.name+'？',confirmText:'解锁入住',
          content:'消耗 '+place.cost+' 滴灵露，解锁后可随时免费切换。剩余 '+(abode.dew-place.cost)+' 滴。',
          success:resolve,fail:reject
        }));
        if(!result.confirm||!this.alive||!this.visible||this.state!==before||
          this.data.tab!=='abode'||this.data.shop||this.data.place.id!==place.id)return;
      }catch(e){
        if(this.alive)toast('未能确认，灵露未扣除');
        return;
      }finally{this.confirmingHome=false;}
    }
    return this.action({type:'home',id:place.id});
  },
  checkin(){
    this.refreshDay();
    if(this.data.tab==='abode'&&!this.data.abode.checked)return this.action({type:'checkin'});
  },
  claim(e){
    if(this.data.tab!=='abode')return;
    const id=e.currentTarget.dataset.id;
    const item=this.data.abode.achievements.find(v=>v.id===id);
    if(item&&item.met&&!item.claimed)return this.action({type:'claim',id});
  },
  async action(a){
    if(!this.state||this.data.working||this.data.loading)return false;
    this.setData({working:true,error:''});
    let changed=false;
    try{
      const r=await S.apply(this.state,a);
      changed=r.state.rev!==this.state.rev;
      const advanced=a.type==='breakthrough'&&r.state.id===this.state.id&&r.state.realm===this.state.realm+1;
      if(advanced)this.burstId=(this.burstId||0)+1;
      this.state=r.state;
      if(a.type==='home')this.visitId=null;
      if(a.type==='equip')this.tryId=null;
      if(a.type==='rename')this.setData({nameDraft:r.state.gear.name});
      this.refresh();
      const code=r.result.code;
      if(advanced&&this.visible&&this.data.tab==='fish'){
        // 挑战按钮可能在屏幕下方，避免居中提示遮住突破动画。
        this.setData({celebrating:true});
        clearTimeout(this.burstTimer);
        this.burstTimer=setTimeout(()=>this.setData({celebrating:false}),BURST_MS);
        if(wx.pageScrollTo)wx.pageScrollTo({scrollTop:0,duration:160});
      }else if(code==='encounter'){
        if(this.data.tab!=='history')toast('奇遇已记入历练');
      }else if(code==='checkin'||code==='claim'){
        toast((code==='checkin'?'签到成功':'领取成功')+' · 灵露 +'+r.result.dew);
      }else if(code==='rename'){
        toast('灵鱼名字已保存');
      }else if(code==='equip'){
        toast(this.data.worn?'已佩戴'+this.data.worn.name:'已卸下法宝');
      }else if(code==='home'){
        toast('已入住'+this.data.abode.homes[r.state.abode.home].name);
      }else{
        toast(code==='reward'?'修为 +'+r.result.reward:code==='duplicate'?'已结算，无重复奖励':code==='late'?'已记录逾期完成':code==='cap'?'已记录，本期奖励已满':advanced?'突破成功 · '+E.realms[r.state.realm]:'已保存');
      }
      return true;
    }catch(e){
      if(e.state){
        if(e.state.id!==this.state.id)this.openProfile(e.state);
        else{this.state=e.state;this.refresh();}
      }
      this.setData({error:e.message});
      toast(e.message);
      return false;
    }finally{
      this.setData({working:false});
      if(changed)this.queueSync();
    }
  },
  changeTab(e){
    this.visitId=null;
    this.tryId=this.purchase=null;
    const {tab,story}=e.currentTarget.dataset;
    const shop=tab==='abode'&&e.currentTarget.dataset.shop===true;
    if(tab==='history'&&story){
      this.resetJournal();
      this.setData({journalMode:'book'});
    }
    this.setData({tab,guide:null,shop,nameDraft:shop?this.data.treasury.name:''});
    if(this.state)this.refresh(e.currentTarget.dataset.today===true);
    if(wx.pageScrollTo)wx.pageScrollTo({scrollTop:0,duration:0});
  },
  refreshDay(){
    if(this.state&&this.data.today!==E.dateText(E.localDay(S.now(),this.state.offset)))this.refresh();
  },
  setDate(e){this.setData({date:e.detail.value});this.refresh();},
  setField(e){this.setData({['form.'+e.currentTarget.dataset.field]:e.detail.value});},
  setPick(e){this.setData({['form.'+e.currentTarget.dataset.field]:Number(e.detail.value)});},
  async create(){this.refreshDay();const f=this.data.form;const time=f.due.split(':').map(Number);const due=time[0]*60+time[1];if(await this.action({type:'create',title:f.title,criterion:f.criterion,category:f.category,kind:['normal','major'][f.kind],repeat:['once','daily','weekly'][f.repeat],start:f.start,due:due===1439?1440:due,project:f.project}))this.setData({form:emptyForm(this.data.today)});},
  complete(e){
    // 页面可能还没来得及重绘，旧行的点击不能结算另一日期。
    const {id,date}=e.currentTarget.dataset;
    this.refreshDay();
    if(date!==this.data.date)return toast('日期已更新，请确认任务后再完成');
    return this.action({type:'complete',taskId:id,date});
  },
  archive(e){const id=e.currentTarget.dataset.id;wx.showModal({title:'停用任务？',content:'保留既有历史，今天及之后不再生成未完成实例。',success:r=>{if(r.confirm)this.action({type:'archive',taskId:id});}});},
  selectPractice(e){
    const practice=Number(e.currentTarget.dataset.index);
    if(!this.data.guide&&this.state&&practice!==this.state.practice)return this.action({type:'practice',practice});
  },
  setProject(e){this.setData({projectName:e.detail.value});},
  chooseProject(){this.action({type:'project',project:this.data.projectName});},
  breakthrough(){if(!this.data.guide)return this.action({type:'breakthrough'});},
  setSecret(e){this.verified=false;clearTimeout(this.autoTimer);this.setData({secret:e.detail.value.trim(),syncText:'请手动同步以验证设备密钥'});},
  async scan(){try{if(!this.ble)throw Error('请使用微信真机');await this.ble.scan();}catch(e){toast(e.message);}},
  async connect(e){this.verified=false;try{await this.ble.connect(e.currentTarget.dataset.id);this.setData({syncText:'已连接，待认证同步'});}catch(e){toast(e.message);}},
  async disconnect(){this.verified=false;clearTimeout(this.autoTimer);if(this.ble&&!this.data.busy&&!this.data.syncing){await this.ble.disconnect();this.setData({syncText:'已断开'});}},
  queueSync(){
    if (!this.alive || !this.state) return;
    this.setData({syncText:'有新状态，待同步'});
    clearTimeout(this.autoTimer);
    const canSync = () => this.alive && this.visible && this.verified &&
      this.data.connected && this.lastSyncedRev !== this.state.rev;
    const attempt = () => {
      if (!canSync()) return;
      if (this.data.busy || this.data.working || this.syncing) {
        this.autoTimer = setTimeout(attempt, 300);
        return;
      }
      this.syncState(false, true);
    };
    if (canSync()) this.autoTimer = setTimeout(attempt, 300);
  },
  sync(){return this.syncState(true,false);},
  async syncState(reload,quiet){
    if(!this.alive||!this.state||!this.ble||this.data.working||this.data.busy||this.syncing||!this.data.connected)return;
    this.syncing=true;this.setData({syncing:true});let attempted=null,success=false;
    try{
      if(reload&&S.cloud){this.setData({working:true});try{this.state=await S.load();this.refresh();}finally{this.setData({working:false});}}
      const secret=this.data.secret;attempted=E.summary(this.state);
      const r=await this.ble.sync(attempted,secret);
      if(!this.alive)return;
      this.verified=this.data.connected&&this.data.secret===secret;
      this.lastSyncedRev=r.rev;success=true;
      let syncText='设备已确认版本 '+r.rev+(r.status===1?'（重复同步无写入）':'');
      try{S.noteSynced(attempted);}catch(e){syncText+='，本机未能记住设备绑定，请导出档案并保留当前档案 ID';}
      this.setData({canRestore:false,syncText});
      if(!quiet)toast('灵鱼同步成功');
    }catch(e){if(this.alive){this.setData({syncText:e.message+' · 修为已保存在档案，可手动重试'});if(!quiet)toast(e.message);}}
    finally{this.syncing=false;if(this.alive){this.setData({syncing:false});if(attempted&&this.state.rev!==attempted.rev&&this.verified&&success)this.queueSync();}}
  },
  async restoreData(){
    const blocked=()=>this.data.connected||this.data.busy||this.data.syncing||this.data.scanning;
    if(this.data.working||this.data.loading||blocked()||!this.data.canRestore)return;
    this.setData({working:true,error:''});
    try{
      const {data}=await new Promise((resolve,reject)=>wx.getClipboardData({
        success:resolve,fail:()=>reject(Error('读取失败，请允许访问剪贴板并复制完整备份'))
      }));
      if(!this.alive||!this.visible)return;
      const plan=S.prepareRestore(this.state,data);
      const {id,realmName,xp,rev}=plan.summary;
      const result=await new Promise((resolve,reject)=>wx.showModal({
        title:'确认恢复本地档案？',
        content:'档案 '+id+' · 版本 '+rev+'\n'+realmName+' · 修为 '+xp+' · '+plan.logCount+' 条记录\n将替换本机空档，不改变设备绑定。请确认这是你自己的本地备份。',
        confirmText:'恢复',success:resolve,fail:()=>reject(Error('未能显示确认窗口，已取消恢复'))
      }));
      if(!result.confirm||!this.alive||!this.visible)return;
      if(blocked())throw Error('请断开蓝牙后再恢复');
      this.openProfile(plan.restore(),true);
      toast('本地档案已恢复');
    }catch(e){
      if(!this.alive)return;
      if(e.state)this.openProfile(e.state);
      this.setData({error:e.message||'恢复失败，请检查备份'});
    }finally{
      if(this.alive)this.setData({working:false});
    }
  },
  exportData(){if(!this.state)return;wx.showModal({title:'导出私人档案',content:'档案包含灵鱼名字、任务标题及完成记录。请妥善保管剪贴板内容，不要公开上传。',success:r=>{if(r.confirm)wx.setClipboardData({data:JSON.stringify(this.state),success:()=>toast('档案已复制')});}});}
});
