'use strict';
const E=require('../../lib/engine'),S=require('../../lib/store'),{FishBLE}=require('../../lib/ble');
const labels={progress:'修炼中',bottleneck:'瓶颈期',ready:'可突破',max:'圆满'};
const kinds=['普通任务 +1','重大事件 +3'],repeats=['一次性','每天','每周'];
const palette=['#f87171','#38bdf8','#a78bfa','#34d399','#fbbf24'];
const emptyForm=date=>({title:'',criterion:'',category:1,kind:0,repeat:0,start:date,due:'23:59',project:''});
const toast=s=>wx.showToast({title:String(s).slice(0,48),icon:'none',duration:2500});
Page({
  data:{tabs:['fish','tasks','history','device'],tab:'fish',mode:S.cloud?'云端档案':'本地档案',ready:false,loading:true,working:false,summary:null,progress:0,phaseText:'',theme:'#38bdf8',realms:E.realms,practices:E.practices,kinds,repeats,rows:[],allTasks:[],logs:[],mastery:[],date:'',today:'',form:emptyForm(''),projectName:'',secret:'',devices:[],connected:false,scanning:false,busy:false,deviceName:'',syncText:'尚未同步',error:''},
  onLoad(){this.alive=true;try{this.ble=new FishBLE(p=>{if(this.alive)this.setData(p);});}catch(e){this.ble=null;this.setData({syncText:'蓝牙不可用，请使用微信真机'});}this.load();}
  onShow(){if(this.state&&!this.data.working)this.refresh();}
  onUnload(){this.alive=false;if(this.ble)this.ble.dispose().catch(()=>{});},
  async load(){if(this.data.working)return;this.setData({loading:true,error:''});try{this.state=await S.load();const today=E.dateText(E.localDay(Date.now(),this.state.offset));this.setData({ready:true,date:today,form:emptyForm(today)});this.refresh();}catch(e){this.setData({error:e.message});}finally{this.setData({loading:false});}},
  refresh(){if(!this.state||!this.alive)return;const s=this.state,summary=E.summary(s),today=E.dateText(E.localDay(Date.now(),s.offset)),date=this.data.date||today;const rows=E.occurrences(s,E.parseDay(date)).map(x=>({id:x.task.id,title:x.task.title,criterion:x.task.criterion,category:E.practices[x.task.category],kind:x.task.kind==='major'?'重大 +3':'普通 +1',deadline:x.task.due===1440?'24:00':String(Math.floor(x.task.due/60)).padStart(2,'0')+':'+String(x.task.due%60).padStart(2,'0'),done:!!x.done,result:x.done?(x.done.reward?'+'+x.done.reward:x.done.valid?'已记录 · 达上限':'逾期 · 无修为'):'',project:x.task.project}));
    const logs=s.log.slice(-80).reverse().map(x=>({id:x.id,title:x.title,date:E.dateText(x.day),reward:x.reward?'+'+x.reward:x.valid?'0 · 配额已满':'0 · 逾期',kind:x.kind==='major'?'重大':'普通'}));
    const allTasks=s.tasks.filter(x=>x.archived===null).map(t=>({id:t.id,title:t.title,start:E.dateText(t.start),repeat:repeats[['once','daily','weekly'].indexOf(t.repeat)],project:t.project}));
    this.setData({summary,phaseText:labels[summary.phase],progress:summary.next===null?100:Math.min(100,Math.floor(summary.xp/summary.next*100)),theme:palette[summary.practice],rows,logs,allTasks,mastery:s.mastery.map((v,i)=>({name:E.practices[i],value:v,index:i,active:i===s.practice})),today,date,projectName:summary.challenge?summary.challenge.project:''});},
  async action(a){if(!this.state||this.data.working)return false;this.setData({working:true,error:''});try{const r=await S.apply(this.state,a);this.state=r.state;this.refresh();const code=r.result.code;toast(code==='reward'?'修为 +'+r.result.reward:code==='duplicate'?'已结算，无重复奖励':code==='late'?'已记录逾期完成':code==='cap'?'已记录，本期奖励已满':a.type==='breakthrough'?'突破成功':'已保存');if(this.data.connected&&this.data.secret)this.setData({syncText:'有新状态，待同步'});return true;}catch(e){if(e.state){this.state=e.state;this.refresh();}this.setData({error:e.message});toast(e.message);return false;}finally{this.setData({working:false});}},
  changeTab(e){this.setData({tab:e.currentTarget.dataset.tab});if(this.state)this.refresh();},
  setDate(e){this.setData({date:e.detail.value});this.refresh();},
  setField(e){this.setData({['form.'+e.currentTarget.dataset.field]:e.detail.value});},
  setPick(e){this.setData({['form.'+e.currentTarget.dataset.field]:Number(e.detail.value)});},
  async create(){const f=this.data.form;const time=f.due.split(':').map(Number);const due=time[0]*60+time[1];if(await this.action({type:'create',title:f.title,criterion:f.criterion,category:f.category,kind:['normal','major'][f.kind],repeat:['once','daily','weekly'][f.repeat],start:f.start,due:due===1439?1440:due,project:f.project}))this.setData({form:emptyForm(this.data.today)});},
  complete(e){this.action({type:'complete',taskId:e.currentTarget.dataset.id,date:this.data.date});},
  archive(e){const id=e.currentTarget.dataset.id;wx.showModal({title:'停用任务？',content:'保留既有历史，今天及之后不再生成未完成实例。',success:r=>{if(r.confirm)this.action({type:'archive',taskId:id});}});},
  selectPractice(e){this.action({type:'practice',practice:Number(e.currentTarget.dataset.index)});},
  setProject(e){this.setData({projectName:e.detail.value});},
  chooseProject(){this.action({type:'project',project:this.data.projectName});},
  breakthrough(){this.action({type:'breakthrough'});},
  setSecret(e){this.setData({secret:e.detail.value.trim(),syncText:'请同步以验证设备密钥'});},
  async scan(){try{if(!this.ble)throw Error('请使用微信真机');await this.ble.scan();}catch(e){toast(e.message);}},
  async connect(e){try{await this.ble.connect(e.currentTarget.dataset.id);this.setData({syncText:'已连接，待认证同步'});}catch(e){toast(e.message);}},
  async disconnect(){if(this.ble&&!this.data.busy){await this.ble.disconnect();this.setData({syncText:'已断开'});}},
  async sync(){if(!this.state||!this.ble||this.data.working)return;try{if(S.cloud){this.setData({working:true});try{this.state=await S.load();this.refresh();}finally{this.setData({working:false});}}const r=await this.ble.sync(E.summary(this.state),this.data.secret);this.setData({syncText:'设备已确认版本 '+r.rev+(r.status===1?'（重复同步无写入）':'')});toast('灵鱼同步成功');}catch(e){this.setData({syncText:e.message});toast(e.message);}},
  exportData(){if(!this.state)return;wx.showModal({title:'导出私人档案',content:'档案包含现实任务标题及完成记录。请妥善保管剪贴板内容，不要公开上传。',success:r=>{if(r.confirm)wx.setClipboardData({data:JSON.stringify(this.state),success:()=>toast('档案已复制')});}});}
});
