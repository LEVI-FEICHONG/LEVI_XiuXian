'use strict';
function runEngineTests(E){
  let count=0;const assert=(x,m)=>{if(!x)throw Error(m||"assert failed");};const test=(name,f)=>{f();count++;};
  const start=Date.parse("2026-01-05T00:00:00Z"), day=86400000;
  const fresh=()=>E.init("0123456789abcdef",0,start);
  const call=(s,a,t=start)=>E.transition(s,a,t).state;
  function add(s,t,kind="normal",repeat="once",project="",due=1440){
    const date=E.dateText(E.localDay(t,s.offset));
    s=call(s,{type:"create",title:"task",criterion:"done",category:1,kind,repeat,start:date,due,project},t);
    return [s,s.tasks[s.tasks.length-1].id,date];
  }
  function complete(s,t,kind="normal",project=""){const [st,id,date]=add(s,t,kind,"once",project);return call(st,{type:"complete",taskId:id,date},t);}
  function expectError(f){let ok=false;try{f();}catch(e){ok=true;}assert(ok);}
  test("normal reward + duplicate",()=>{let [s,id,date]=add(fresh(),start);s=call(s,{type:"complete",taskId:id,date});let r=E.transition(s,{type:"complete",taskId:id,date},start);assert(s.xp===1&&r.state===s&&r.result.code==="duplicate");});
  test("daily caps and major caps",()=>{let s=fresh();s=complete(s,start,"major");s=complete(s,start,"major");s=complete(s,start);s=complete(s,start);s=complete(s,start);assert(s.xp===5&&s.log.filter(x=>x.reward>0).length===3);s=complete(s,start+day,"major");s=complete(s,start+2*day,"major");assert(s.xp===8);s=complete(s,start+7*day,"major");assert(s.xp===11);});
  test("deadline boundary",()=>{let [s,id,date]=add(fresh(),start,"normal","once","",60);s=call(s,{type:"complete",taskId:id,date},start+3600000);assert(s.xp===0&&!s.log[0].valid);});
  test("late past occurrence",()=>{let [s,id,date]=add(fresh(),start);s=call(s,{type:"complete",taskId:id,date},start+day);assert(s.xp===0&&!s.log[0].valid);});
  test("weekly recurrence",()=>{let [s,id]=add(fresh(),start,"normal","weekly");let d=E.localDay(start,0);assert(E.occurrences(s,d).length===1&&E.occurrences(s,d+1).length===0&&E.occurrences(s,d+7)[0].task.id===id);});
  test("clock rollback",()=>expectError(()=>call(fresh(),{type:"practice",practice:1},start-1)));
  test("future occurrence rejected",()=>{let [s,id]=add(fresh(),start,"normal","daily");expectError(()=>call(s,{type:"complete",taskId:id,date:"2026-01-06"}));});
  test("first challenge crossing exclusion",()=>{let s=fresh();for(let i=0;i<8;i++)s=complete(s,start+Math.floor(i/3)*day);assert(s.xp===8&&E.phase(s)==="bottleneck");s=complete(s,start+2*day);assert(s.xp===9&&E.phase(s)==="ready");s=call(s,{type:"breakthrough"},start+2*day);assert(s.realm===1&&s.xp===9);});
  test("major after threshold",()=>{let s=fresh();s.realm=1;s.xp=29;s=complete(s,start,"major");assert(s.xp===32&&E.phase(s)==="bottleneck");s=complete(s,start+day,"major");assert(E.phase(s)==="ready");s=call(s,{type:"breakthrough"},start+day);assert(s.realm===2&&s.xp===35);});
  test("rolling window counts distinct days",()=>{let s=fresh();s.realm=2;s.xp=75;s.challenge={target:3,after:0,project:"",ready:false};s=complete(s,start);s=complete(s,start);s=complete(s,start+7*day);s=complete(s,start+8*day);assert(E.phase(s)==="bottleneck");s=complete(s,start+9*day);assert(E.phase(s)==="ready");s=call(s,{type:"practice",practice:2},start+30*day);assert(E.phase(s)==="ready");});
  test("project selection and distinct dates",()=>{let s=fresh();s.realm=3;s.xp=150;s.challenge={target:4,after:0,project:"",ready:false};s=call(s,{type:"project",project:"A"});s=complete(s,start,"normal","A");s=complete(s,start,"normal","A");s=complete(s,start+day,"normal","A");assert(E.phase(s)==="bottleneck");s=complete(s,start+2*day,"normal","A");assert(E.phase(s)==="ready");});
  test("major project span and final kind",()=>{let s=fresh();s.realm=4;s.xp=260;s.challenge={target:5,after:0,project:"",ready:false};s=call(s,{type:"project",project:"A"});s=complete(s,start,"normal","A");s=complete(s,start+day,"normal","A");s=complete(s,start+5*day,"major","A");assert(E.phase(s)==="bottleneck");s=complete(s,start+6*day,"major","A");assert(E.phase(s)==="ready");});
  test("eight days in fourteen",()=>{let s=fresh();s.realm=5;s.xp=400;s.challenge={target:6,after:0,project:"",ready:false};for(let i=0;i<8;i++)s=complete(s,start+i*day);assert(E.phase(s)==="ready");});
  test("final challenge",()=>{let s=fresh();s.realm=6;s.xp=600;s.challenge={target:7,after:0,project:"",ready:false};for(let i=0;i<16;i++)s=complete(s,start+i*day);assert(E.phase(s)==="bottleneck");s=complete(s,start+15*day,"major");assert(E.phase(s)==="ready");s=call(s,{type:"breakthrough"},start+15*day);assert(s.realm===7&&E.phase(s)==="max");});
  test("extra XP cannot skip challenges",()=>{let s=fresh();s.xp=600;s.challenge={target:1,after:0,project:"",ready:true};s=call(s,{type:"breakthrough"});assert(s.realm===1&&s.challenge.target===2&&!s.challenge.ready);});
  test("mastery independent of XP",()=>{let s=fresh();s=complete(s,start,"major");assert(s.mastery[1]===1&&s.xp===3);});
  test("archive preserves history",()=>{let [s,id,date]=add(fresh(),start,"normal","daily");s=call(s,{type:"complete",taskId:id,date});s=call(s,{type:"archive",taskId:id},start+day);assert(s.log.length===1&&E.occurrences(s,E.localDay(start,0)+1).length===0);});
  test("a full plan list frees exactly one slot without losing the original reward",()=>{
    let [s,id,date]=add(fresh(),start,"normal","daily");
    const action={type:"complete",taskId:id,date};
    s=call(s,action);
    for(let i=1;i<250;i++) [s]=add(s,start);
    expectError(()=>add(s,start));
    s=call(s,{type:"archive",taskId:id},start+day);
    const [next,newId,newDate]=add(s,start+day);
    expectError(()=>add(next,start+day));
    assert(new Set(next.tasks.map(t=>t.id)).size===251);
    assert(E.occurrences(next,E.parseDay(date)).find(x=>x.task.id===id).done.reward===1);
    const retry=E.transition(next,action,start+day);
    assert(retry.result.code==="duplicate"&&retry.state===next&&next.xp===1);
    const earned=call(next,{type:"complete",taskId:newId,date:newDate},start+day);
    assert(earned.xp===2&&earned.log.length===2);
  });
  test("a profile with 250 stopped tasks can create new project milestones",()=>{
    let s=fresh();
    for(let i=0;i<250;i++){
      const [next,id]=add(s,start);
      s=call(next,{type:"archive",taskId:id});
    }
    const [next,id,date]=add(s,start,"normal","once","A");
    const rows=E.occurrences(next,E.parseDay(date));
    assert(rows.length===1&&rows[0].task.id===id&&rows[0].task.project==="A");
  });
  test("input validation and no state mutation",()=>{let s=fresh();expectError(()=>call(s,{type:"create",title:"x",category:5,kind:"normal",repeat:"daily",start:"2026-01-05",due:1440}));assert(s.rev===0&&s.tasks.length===0);});
  test("fixed local date",()=>{assert(E.localDay(Date.parse("2026-01-04T16:00:00Z"),480)===E.parseDay("2026-01-05"));});
  return count;
}
console.log(runEngineTests(require('../miniprogram/lib/engine'))+' engine tests passed');
