'use strict';
const E=require('../../lib/engine');
const S=require('../../lib/store');
const {records}=require('../../lib/records');
const {buildJournal}=require('../../lib/journal');
const {storyFor,collection}=require('../../lib/companion');
const {colors}=require('../../lib/art');

const modes=[
  {id:'calendar',name:'成长日历'},{id:'stats',name:'修炼统计'},
  {id:'ranks',name:'个人榜'},{id:'book',name:'奇遇簿'},{id:'logs',name:'最近记录'}
];
const historyData={
  modes,period:'day',ranking:null,
  periods:[{id:'day',name:'日榜'},{id:'week',name:'周榜'},{id:'month',name:'月榜'}],
  weekdays:['一','二','三','四','五','六','日'],
  journalMode:'calendar',journal:null,story:null,book:null,storyScene:null
};

const historyMethods={
  resetJournal(){
    this.journalDay=undefined;
    this.detailPage=1;
    this.bookPage=1;
  },
  // 独立于修炼任务的日期选择。未指定日期时自动跟随档案时区跨日。
  journalView(today,scene=this.data.scene){
    if(this.data.tab!=='history')return {};
    const journal=buildJournal(this.state,today,this.journalDay,this.detailPage);
    journal.practices.forEach(item=>{item.color=colors[item.id];});
    const story=journal.detail.valid?storyFor(this.state,journal.selected):null;
    const book=this.data.journalMode==='book'?collection(this.state,this.bookPage):null;
    // 往日信物只在奇遇簿中回看，不替换灵鱼主页的今日信物。
    const storyScene=book&&story&&story.done?{...scene,charm:story.id,burstId:0}:null;
    const ranking=this.data.journalMode==='ranks'?records(this.state,today,this.data.period):null;
    return {journal,story,book,storyScene,ranking};
  },
  updateJournal(){
    if(this.state&&this.data.tab==='history'){
      this.setData(this.journalView(E.localDay(S.now(),this.state.offset)));
    }
  },
  journalTab(e){
    const mode=e.currentTarget.dataset.mode;
    if(!modes.some(m=>m.id===mode))return;
    if(mode==='book'&&!this.data.story)this.resetJournal();
    this.setData({journalMode:mode});
    this.updateJournal();
  },
  rankPeriod(e){
    const {period}=e.currentTarget.dataset;
    if(this.data.tab!=='history'||this.data.journalMode!=='ranks'||!this.data.periods.some(p=>p.id===period))return;
    this.setData({period});
    this.updateJournal();
  },
  pickMonth(e){
    const value=e.detail.value;
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(value))return;
    this.journalDay=value===this.data.today.slice(0,7)?undefined:E.parseDay(value+'-01');
    this.detailPage=1;
    this.updateJournal();
  },
  selectDay(e){
    const {day,reset}=e.currentTarget.dataset;
    const journal=this.data.journal;
    if(!journal)return;
    if(reset)this.journalDay=undefined;
    else{
      const d=Number(day);
      if(!Number.isSafeInteger(d)||day===null||day==='')return;
      const visible=journal.days.some(c=>c.day===d&&c.label&&!c.future);
      if(!visible&&d!==journal.prev&&d!==journal.next)return;
      this.journalDay=d;
    }
    this.detailPage=1;
    this.updateJournal();
  },
  turnPage(e){
    const {list,step}=e.currentTarget.dataset;
    const {tab,journalMode,book,journal}=this.data;
    if(tab!=='history'||!journal)return;
    const detail=list==='book'&&journalMode==='book'?book:
      list==='records'&&journalMode==='calendar'?journal.detail:null;
    if(!detail)return;
    const next=detail.page+Number(step);
    if(!Number.isInteger(next)||next<1||next>detail.pages)return;
    if(list==='book')this.bookPage=next;
    else this.detailPage=next;
    this.updateJournal();
  },
  openStory(e){
    const day=Number(e.currentTarget.dataset.day);
    if(!this.state||!Number.isSafeInteger(day)||!storyFor(this.state,day))return;
    this.journalDay=day;
    this.detailPage=1;
    this.setData({journalMode:'book'});
    this.updateJournal();
    if(wx.pageScrollTo)wx.pageScrollTo({scrollTop:0,duration:160});
  },
  chooseStory(e){
    this.refreshDay();
    const {tab,story,journalMode}=this.data;
    const {day,choice}=e.currentTarget.dataset;
    if(tab!=='history'||!['calendar','book'].includes(journalMode)||!story||story.done||
      Number(day)!==story.day||![0,1].includes(Number(choice)))return;
    return this.action({type:'encounter',day:story.day,choice:Number(choice)});
  }
};
module.exports={historyData,historyMethods};
