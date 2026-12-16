'use strict';
function makeEngine(){
  const DAY=86400000, MAX=0xffffffff;
  const realms=["凡鱼","灵鱼","玄鱼","丹鱼","金鳞","灵蛟","天蛟","真龙"];
  const thresholds=[0,8,30,75,150,260,400,600];
  const practices=["炼体诀","悟道诀","历世诀","归元诀","结缘诀"];
  const challengeNames=["","初窥仙途","灵脉觉醒","聚灵凝丹","金鳞蜕变","鱼跃龙门","天地感悟","九天渡劫"];
  const challengeHints=["","新完成一次按时普通任务","新完成一次重大事件","7 天内有效修炼 3 天","指定项目：3 个里程碑，至少跨 3 个日期","指定项目：至少 3 个里程碑，跨至少 7 天，最终为重大事件","14 天内有效修炼 8 天","28 天内有效修炼 16 天并完成重大事件"];
  function requireOk(ok,msg){if(!ok)throw new Error(msg);}
  const copy=o=>JSON.parse(JSON.stringify(o));
  const int=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
  function localDay(now,offset){return Math.floor((now+offset*60000)/DAY);}
  function dateText(d){return new Date(d*DAY).toISOString().slice(0,10);}
  function parseDay(s){requireOk(typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s),"日期格式错误"); const t=Date.parse(s+"T00:00:00Z"); requireOk(Number.isFinite(t)&&dateText(t/DAY)===s,"无效日期");return t/DAY;}
  function week(d){return Math.floor((d-4)/7);}
  function tidy(s,max,required){requireOk(typeof s==="string","文本格式错误");s=s.trim();requireOk(s.length<=max&&(!required||s.length>0),"文本长度不合适");return s;}
  function init(id,offset,now){
    requireOk(typeof id==="string"&&/^[0-9a-f]{16}$/.test(id)&&id!=="0000000000000000","无效档案 ID");
    requireOk(int(offset,-720,840)&&int(now,0,8640000000000000-86400000),"无效时间");
    return {schema:1,ruleset:3,id,offset,rev:0,lastTime:now,xp:0,realm:0,practice:0,mastery:[0,0,0,0,0],tasks:[],log:[],challenge:null};
  }
  function phase(s){return s.realm===7?"max":s.challenge?(s.challenge.ready?"ready":"bottleneck"):"progress";}
  function taskOnDay(t,d){return d>=t.start&&(t.archived===null||d<t.archived)&&(t.repeat==="once"?d===t.start:t.repeat==="daily"||((d-t.start)%7===0));}
  function occurrences(s,d){
    const seen={};s.log.forEach(x=>seen[x.id]=x);
    return s.tasks.filter(t=>taskOnDay(t,d)).map(t=>({id:t.id+"@"+d,task:t,done:seen[t.id+"@"+d]||null}));
  }
  function activate(s){
    if(s.realm<7&&s.xp>=thresholds[s.realm+1]&&!s.challenge){s.challenge={target:s.realm+1,after:s.rev,project:"",ready:false};}
  }
  function projectProgress(rows){
    const distinct={};const dates={};let first=null,last=null;
    rows.forEach(e=>{if(!distinct[e.taskId]){distinct[e.taskId]=true;dates[e.day]=true;first=first===null?e.day:Math.min(first,e.day);last=last===null?e.day:Math.max(last,e.day);}});
    return {count:Object.keys(distinct).length,days:Object.keys(dates).length,span:first===null?0:last-first+1};
  }
  function metrics(s){
    const c=s.challenge;if(!c)return null;
    const rows=s.log.filter(e=>e.valid&&e.seq>c.after);
    let result={count:0,goal:1,days:0,span:0,major:false,ready:c.ready};
    if(c.target===1||c.target===2){result.count=rows.filter(e=>e.kind===(c.target===1?"normal":"major")).length;result.met=result.count>=1;}
    else if([3,6,7].includes(c.target)){
      const win=c.target===3?7:c.target===6?14:28;
      const goal=c.target===3?3:c.target===6?8:16;
      const end=rows.length?rows[rows.length-1].day:localDay(s.lastTime,s.offset);
      const inWindow=rows.filter(e=>e.day>=end-win+1&&e.day<=end);
      result.count=new Set(inWindow.map(e=>e.day)).size;result.goal=goal;result.major=inWindow.some(e=>e.kind==="major");result.met=result.count>=goal&&(c.target!==7||result.major);
    }else{
      const selected=c.project?rows.filter(e=>e.project===c.project&&e.once):[];
      const m=projectProgress(selected);result.count=m.count;result.goal=3;result.days=m.days;result.span=m.span;
      const last=selected[selected.length-1];
      result.major=!!last&&last.kind==="major";
      result.met=!!c.project&&m.count>=3&&(c.target===4?m.days>=3:m.span>=7&&result.major);
    }
    return result;
  }
  function updateChallenge(s){if(s.challenge&&!s.challenge.ready&&metrics(s).met)s.challenge.ready=true;}
  // 每八个自然日按档案 ID 洗一次牌。故事顺序固定，重开或补看均不会重抽。
  function encounterIndex(id,day){
    const key=parseInt(id.slice(0,8),16)^Math.imul(parseInt(id.slice(8),16),0x9e3779b1);
    function shuffle(block){
      let seed=(key^Math.imul(block,0x85ebca6b))||1;
      const deck=[0,1,2,3,4,5,6,7];
      for(let i=7;i>0;i--){
        seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
        const j=(seed>>>0)%(i+1);
        [deck[i],deck[j]]=[deck[j],deck[i]];
      }
      return deck;
    }
    const block=Math.floor(day/8),slot=day-block*8,deck=shuffle(block);
    // 若两轮首尾相同，仅互换本轮前两张，不影响下一轮边界。
    if(slot<2&&deck[0]===shuffle(block-1)[7])return deck[1-slot];
    return deck[slot];
  }
  function encounter(old,a,now){
    const {day,choice}=a;
    requireOk(int(day,localDay(0,old.offset),localDay(now,old.offset))&&int(choice,0,1),'奇遇选项无效');
    const rows=old.encounters||[];
    if(rows.some(e=>e.day===day))return {state:old,result:{code:'duplicate',reward:0}};
    requireOk(old.log.some(e=>e.day===day&&e.valid===true),'当天尚未按时完成任务');
    const seq=old.rev+1;
    const state={...old,rev:seq,lastTime:now,encounters:rows.concat({day,choice,seq,at:now})};
    return {state,result:{code:'encounter',reward:0}};
  }
  const residences=[
    {id:0,name:'月影潭',cost:0},
    {id:1,name:'桃花溪',cost:1},
    {id:2,name:'枫林渡',cost:4},
    {id:3,name:'凝雪峰',cost:8}
  ];
  function emptyAbode(){return {days:[],claimed:[],owned:[],home:0};}
  // 签到、成就和已购洞府都是一次性凭据。灵露余额由凭据计算，不接受客户端传入的金额。
  function abode(s,now){
    const a=s.abode||emptyAbode();
    const days=new Set();
    let major=0;
    for(const row of s.log){
      if(!row.valid)continue;
      days.add(row.day);
      if(row.kind==='major')major++;
    }
    const achievement=(id,name,hint,value,goal,reward)=>({
      id,name,hint,goal,reward,progress:Math.min(value,goal),
      met:value>=goal,claimed:a.claimed.includes(id)
    });
    const achievements=[
      achievement('first','初入仙途','按时完成任务',days.size,1,1),
      achievement('days','日积月累','按时完成任务的天数',days.size,3,2),
      achievement('major','迎难而上','按时完成重大事件',major,1,1),
      achievement('arts','五行兼修','获得过修为的功法',s.mastery.filter(n=>n>0).length,5,3),
      achievement('realm','鱼跃清波','突破至灵鱼',s.realm,1,3),
      achievement('visits','常来常往','累计签到天数',a.days.length,7,2)
    ];
    const homes=residences.map(h=>({...h,owned:h.id===0||a.owned.includes(h.id)}));
    let dew=a.days.length;
    for(const item of achievements)if(item.claimed)dew+=item.reward;
    for(const h of homes)if(h.owned)dew-=h.cost;
    return {home:a.home,dew,count:a.days.length,checked:a.days.includes(localDay(now,s.offset)),homes,achievements};
  }
  function visit(old,a,now){
    const view=abode(old,now);
    const next=copy(old.abode||emptyAbode());
    const duplicate={state:old,result:{code:'duplicate',reward:0}};
    let dew=0;
    if(a.type==='checkin'){
      if(view.checked)return duplicate;
      next.days.push(localDay(now,old.offset));
      dew=1;
    }else if(a.type==='claim'){
      const item=view.achievements.find(v=>v.id===a.id);
      requireOk(item&&item.met,'尚未达成该成就');
      if(item.claimed)return duplicate;
      next.claimed.push(item.id);
      dew=item.reward;
    }else{
      const home=view.homes.find(h=>h.id===a.id);
      requireOk(home,'未知洞府');
      if(home.id===view.home)return duplicate;
      if(!home.owned){
        requireOk(view.dew>=home.cost,'灵露不足');
        next.owned.push(home.id);
        dew=-home.cost;
      }
      next.home=home.id;
    }
    const state={...old,abode:next,rev:old.rev+1,lastTime:now};
    return {state,result:{code:a.type,reward:0,dew}};
  }
  // 旧档的累计修为同样计入灵石。已购法宝是唯一的扣款凭据，编号和价格须保持稳定。
  const artifacts=[
    {id:1,name:'环月佩',cost:1,hint:'弯月环绕'},
    {id:2,name:'祥云绶',cost:5,hint:'彩绶拖尾'},
    {id:3,name:'琉璃灯',cost:12,hint:'琉璃灯随行'},
    {id:4,name:'星罗盘',cost:24,hint:'星盘转动'},
    {id:5,name:'金莲法环',cost:50,hint:'金莲法阵'}
  ];
  function emptyGear(){return {name:'',owned:[],equipped:0};}
  function treasury(s){
    const {name,owned,equipped}=s.gear||emptyGear();
    const items=artifacts.map(item=>({...item,owned:owned.includes(item.id),equipped:equipped===item.id}));
    let stones=s.xp;
    for(const item of items)if(item.owned)stones-=item.cost;
    return {name,stones,earned:s.xp,equipped,items};
  }
  // 按码点计数，让手机和云端识别相同的扩展汉字，不依赖运行时的 Unicode 属性正则。
  const extraHan=[
    [0x20000,0x2a6df],[0x2a700,0x2b81d],[0x2b820,0x2cead],[0x2ceb0,0x2ebe0],
    [0x2ebf0,0x2ee5d],[0x30000,0x3134a],[0x31350,0x33479]
  ];
  function validName(name){
    if(typeof name!=='string'||!name||name.length>16||/^·+$/.test(name))return false;
    const chars=Array.from(name);
    return chars.length<=8&&chars.every(c=>{
      if(/^[A-Za-z0-9·〇\u3400-\u4dbf\u4e00-\u9fff]$/.test(c))return true;
      const n=c.codePointAt(0);
      return extraHan.some(([from,to])=>n>=from&&n<=to);
    });
  }
  function customize(old,a,now){
    const gear=old.gear?copy(old.gear):emptyGear();
    const duplicate={state:old,result:{code:'duplicate',reward:0}};
    let stones=0;
    if(a.type==='rename'){
      const name=typeof a.name==='string'?a.name.trim():'';
      requireOk(validName(name),'名字限 1–8 个汉字、字母、数字或间隔号，不能全是间隔号');
      if(name===gear.name)return duplicate;
      gear.name=name;
    }else{
      if(a.id===gear.equipped)return duplicate;
      if(a.id!==0){
        const view=treasury(old),item=view.items.find(v=>v.id===a.id);
        requireOk(item,'未知法宝');
        if(!item.owned){
          requireOk(view.stones>=item.cost,'灵石不足');
          gear.owned.push(item.id);
          stones=-item.cost;
        }
      }
      gear.equipped=a.id;
    }
    const state={...old,gear,rev:old.rev+1,lastTime:now};
    return {state,result:{code:a.type,reward:0,stones}};
  }
  function transition(old,a,now){
    requireOk(old&&old.schema===1&&old.ruleset===3,"档案版本不支持");
    requireOk(a&&typeof a.type==="string"&&int(now,0,8640000000000000-86400000),"操作错误");
    requireOk(now>=old.lastTime,"时钟回拨，请校准时间后重试");
    requireOk(old.rev<MAX,"档案版本已达上限");
    if(a.type==='encounter')return encounter(old,a,now);
    if(['checkin','claim','home'].includes(a.type))return visit(old,a,now);
    if(a.type==='rename'||a.type==='equip')return customize(old,a,now);
    const s=copy(old), today=localDay(now,s.offset);
    if(a.type==="complete"){
      const t=s.tasks.find(x=>x.id===a.taskId),d=parseDay(a.date);
      const id=a.taskId+"@"+d,previous=s.log.find(e=>e.id===id);
      if(previous)return {state:old,result:{code:"duplicate",reward:previous.reward}};
      requireOk(t&&d<=today&&taskOnDay(t,d),"任务实例不存在或尚未开始");
      const minute=Math.floor((now+s.offset*60000-d*DAY)/60000);
      const valid=d===today&&minute<t.due&&now>=t.createdAt;
      const earned=s.log.filter(e=>e.reward>0);
      const daily=earned.filter(e=>e.day===today);
      const majorWeek=earned.filter(e=>e.kind==="major"&&week(e.day)===week(today)).length;
      const allowed=valid&&daily.length<3&&(t.kind!=="major"||(!daily.some(e=>e.kind==="major")&&majorWeek<2));
      const reward=allowed?(t.kind==="major"?3:1):0;
      requireOk(s.log.length<10000,"记录已达原型容量上限，请先备份");
      s.rev++;s.lastTime=now;
      s.log.push({id,taskId:t.id,title:t.title,kind:t.kind,category:t.category,project:t.project,once:t.repeat==="once",date:d,day:today,at:now,valid,reward,seq:s.rev});
      requireOk(s.xp+reward<=MAX,"修为超出范围");s.xp+=reward;
      if(reward)s.mastery[t.category]++;
      updateChallenge(s);activate(s);
      return {state:s,result:{code:valid?(reward?"reward":"cap"):"late",reward}};
    }
    s.rev++;s.lastTime=now;
    if(a.type==="create"){
      requireOk(s.tasks.filter(t=>t.archived===null).length<250,"已有 250 个计划，请先停用不需要的计划");
      const start=parseDay(a.start);
      requireOk(start>=today&&start<=today+366,"开始日期须在未来一年内（含今天）");
      requireOk(["once","daily","weekly"].includes(a.repeat)&&["normal","major"].includes(a.kind)&&int(a.category,0,4)&&int(a.due,1,1440),"任务参数错误");
      const project=tidy(a.project||"",32,false);
      requireOk(!project||a.repeat==="once","项目里程碑须为一次性任务");
      s.tasks.push({id:"t"+s.rev,title:tidy(a.title,64,true),criterion:tidy(a.criterion||"",120,false),category:a.category,kind:a.kind,repeat:a.repeat,start,due:a.due,project,createdAt:now,archived:null});
    }else if(a.type==="archive"){
      const t=s.tasks.find(x=>x.id===a.taskId);
      requireOk(t&&t.archived===null,"任务不存在或已停用");t.archived=today;
    }else if(a.type==="practice"){
      requireOk(int(a.practice,0,4),"功法错误");s.practice=a.practice;
    }else if(a.type==="project"){
      requireOk(s.challenge&&!s.challenge.ready&&[4,5].includes(s.challenge.target),"当前没有待选择的项目挑战");
      const project=tidy(a.project,32,true);
      if(project!==s.challenge.project){s.challenge.project=project;s.challenge.after=s.rev;}
    }else if(a.type==="breakthrough"){
      requireOk(phase(s)==="ready","尚未满足突破条件");
      s.realm++;s.challenge=null;activate(s);
    }else throw new Error("未知操作");
    return {state:s,result:{code:"ok",reward:0}};
  }
  function summary(s){
    const count=s.mastery[s.practice];const tier=count>=30?3:count>=15?2:count>=5?1:0;
    return {id:s.id,rev:s.rev,xp:s.xp,realm:s.realm,realmName:realms[s.realm],phase:phase(s),practice:s.practice,tier,next:s.realm===7?null:thresholds[s.realm+1],challenge:s.challenge?{...s.challenge,name:challengeNames[s.challenge.target],hint:challengeHints[s.challenge.target],metrics:metrics(s)}:null};
  }
  return {init,transition,summary,abode,treasury,validName,encounterIndex,occurrences,localDay,dateText,parseDay,phase,realms,thresholds,practices,challengeNames,challengeHints};
}
module.exports=makeEngine();
