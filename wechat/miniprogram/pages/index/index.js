'use strict';
const E=require('../../lib/engine'),S=require('../../lib/store'),{FishBLE}=require('../../lib/ble');
const labels={progress:'修炼中',bottleneck:'瓶颈期',ready:'可突破',max:'圆满'};
const kinds=['普通任务 +1','重大事件 +3'],repeats=['一次性','每天','每周'];
const palette=['#f87171','#38bdf8','#a78bfa','#34d399','#fbbf24'];
const emptyForm=date=>({title:'',criterion:'',category:1,kind:0,repeat:0,start:date,due:'23:59',project:''});
const toast=s=>wx.showToast({title:String(s).slice(0,48),icon:'none',duration:2500});
Page({
  data:{tabs:['fish','tasks','history','device'],tab:'fish',mode:S.cloud?'云端档案':'本地档案',ready:false,loading:true,working:false,syncing:false,summary:null,progress:0,phaseText:'',theme:'#38bdf8',realms:E.realms,practices:E.practices,kinds,repeats,rows:[],allTasks:[],logs:[],mastery:[],date:'',today:'',form:emptyForm(''),projectName:'',secret:'',devices:[],connected:false,scanning:false,busy:false,deviceName:'',scanText:'',syncText:'尚未同步',error:''},
  onLoad(){this.alive=true;this.visible=true;this.verified=false;try{this.ble=new FishBLE(p=>{if(this.alive){if(!p.connected){this.verified=false;clearTimeout(this.autoTimer);if(this.data.connected)this.setData({syncText:'已断开，修为仍保存在档案中'});}this.setData(p);}});}catch(e){this.ble=null;this.setData({syncText:'蓝牙不可用，请使用微信真机'});}this.load();},
  onShow(){this.visible=true;if(this.state&&!this.data.working){this.refresh();if(this.verified&&this.lastSyncedRev!==this.state.rev)this.queueSync();}},
  onHide(){this.visible=false;clearTimeout(this.autoTimer);},
  onUnload(){this.alive=false;this.visible=false;clearTimeout(this.autoTimer);if(this.ble)this.ble.dispose().catch(()=>{});},
  async load(){if(this.data.working)return;this.setData({loading:true,error:''});try{this.state=await S.load();const today=E.dateText(E.localDay(Date.now(),this.state.offset));this.setData({ready:true,date:today,form:emptyForm(today)});this.refresh();}catch(e){this.setData({error:e.message});}finally{this.setData({loading:false});}},
  refresh(){if(!this.state||!this.alive)return;const s=this.state,summary=E.summary(s),today=E.dateText(E.localDay(Date.now(),s.offset)),date=this.data.date||today;const rows=E.occurrences(s,E.parseDay(date)).map(x=>({id:x.task.id,title:x.task.title,criterion:x.task.criterion,category:E.practices[x.task.category],kind:x.task.kind==='major'?'重大 +3':'普通 +1',deadline:x.task.due===1440?'24:00':String(Math.floor(x.task.due/60)).padStart(2,'0')+':'+String(x.task.due%60).padStart(2,'0'),done:!!x.done,result:x.done?(x.done.reward?'+'+x.done.reward:x.done.valid?'已记录 · 达上限':'逾期 · 无修为'):'',project:x.task.project}));
    const logs=s.log.slice(-80).reverse().map(x=>({id:x.id,title:x.title,date:E.dateText(x.day),reward:x.reward?'+'+x.reward:x.valid?'0 · 配额已满':'0 · 逾期',kind:x.kind==='major'?'重大':'普通'}));
    const allTasks=s.tasks.filter(x=>x.archived===null).map(t=>({id:t.id,title:t.title,start:E.dateText(t.start),repeat:repeats[['once','daily','weekly'].indexOf(t.repeat)],project:t.project}));
    this.setData({summary,phaseText:labels[summary.phase],progress:summary.next===null?100:Math.min(100,Math.floor(summary.xp/summary.next*100)),theme:palette[summary.practice],rows,logs,allTasks,mastery:s.mastery.map((v,i)=>({name:E.practices[i],value:v,index:i,active:i===s.practice})),today,date,projectName:summary.challenge?summary.challenge.project:''});},
  async action(a){if(!this.state||this.data.working)return false;this.setData({working:true,error:''});let changed=false;try{const r=await S.apply(this.state,a);changed=r.state.rev!==this.state.rev;this.state=r.state;this.refresh();const code=r.result.code;toast(code==='reward'?'修为 +'+r.result.reward:code==='duplicate'?'已结算，无重复奖励':code==='late'?'已记录逾期完成':code==='cap'?'已记录，本期奖励已满':a.type==='breakthrough'?'突破成功':'已保存');return true;}catch(e){if(e.state){this.state=e.state;this.refresh();}this.setData({error:e.message});toast(e.message);return false;}finally{this.setData({working:false});if(changed)this.queueSync();}},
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
      this.setData({syncText:'设备已确认版本 '+r.rev+(r.status===1?'（重复同步无写入）':'')});
      if(!quiet)toast('灵鱼同步成功');
    }catch(e){if(this.alive){this.setData({syncText:e.message+' · 修为已保存在档案，可手动重试'});if(!quiet)toast(e.message);}}
    finally{this.syncing=false;if(this.alive){this.setData({syncing:false});if(attempted&&this.state.rev!==attempted.rev&&this.verified&&success)this.queueSync();}}
  },
  exportData(){if(!this.state)return;wx.showModal({title:'导出私人档案',content:'档案包含现实任务标题及完成记录。请妥善保管剪贴板内容，不要公开上传。',success:r=>{if(r.confirm)wx.setClipboardData({data:JSON.stringify(this.state),success:()=>toast('档案已复制')});}});}
});
