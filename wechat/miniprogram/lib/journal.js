'use strict';
const E=require('./engine');
const DAY=86400000,PAGE_SIZE=50;

// 引擎的日编号已经包含档案时区，翻月和排星期都按 UTC 换算，避免再次偏移。
function monthStart(day,shift=0){
  const date=new Date(day*DAY);
  return Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+shift,1)/DAY;
}

function stats(rows,checkins){
  let xp=0,valid=0,major=0,best=0,run=0,previous=null;
  // 引擎和备份校验都保证日志按实际完成时间递增。同日多条只计一个修炼日。
  let activeDays=0;
  for(const row of rows){
    if(!row.valid)continue;
    xp+=row.reward;
    valid++;
    if(row.kind==='major')major++;
    if(row.day===previous)continue;
    run=previous!==null&&row.day===previous+1?run+1:1;
    best=Math.max(best,run);
    activeDays++;
    previous=row.day;
  }
  return {xp,valid,late:rows.length-valid,major,activeDays,checkins,best};
}

function detailRow(row,offset){
  return {
    id:row.id,title:row.title,kind:row.kind==='major'?'重大事件':'普通任务',
    practice:E.practices[row.category],planned:E.dateText(row.date),
    when:new Date(row.at+offset*60000).toISOString().slice(11,16),
    reward:row.reward?'+'+row.reward+' 修为':row.valid?'已达上限':'逾期'
  };
}

function buildJournal(s,today,selected=today,page=1){
  const visits=s.abode?s.abode.days:[];
  const first=Math.min(today,s.log.length?s.log[0].day:today,visits.length?visits[0]:today);
  if(!Number.isSafeInteger(selected))selected=today;
  selected=Math.max(monthStart(first),Math.min(selected,today));
  const from=monthStart(selected),to=monthStart(selected,1);
  const current=new Date(selected*DAY),number=current.getUTCDate();
  const prev=first<from?Math.min(monthStart(selected,-1)+number-1,from-1):null;
  const next=to<=today?Math.min(to+number-1,monthStart(to,1)-1,today):null;

  const start=from-(new Date(from*DAY).getUTCDay()+6)%7;
  const signed=new Set(visits),resolved=new Set((s.encounters||[]).map(item=>item.day));
  const days=Array.from({length:Math.ceil((to-start)/7)*7},(_,i)=>{
    const day=start+i,inside=day>=from&&day<to;
    return {
      id:day,day,label:inside?day-from+1:'',future:day>today,today:inside&&day===today,
      selected:day===selected,signed:inside&&signed.has(day),valid:0,late:0,xp:0,encounter:''
    };
  });

  // 补记归入实际记录日，原计划日期只在明细中展示。
  const rows=s.log.filter(row=>row.day>=from&&row.day<to);
  const total=stats(s.log,visits.length),month=stats(rows,days.filter(c=>c.signed).length);
  const practices=E.practices.map((name,id)=>({id,name,count:0,xp:0,percent:0}));
  for(const row of rows){
    const cell=days[row.day-start];
    if(!row.valid){cell.late++;continue;}
    cell.valid++;
    cell.xp+=row.reward;
    cell.encounter=resolved.has(row.day)?'done':'pending';
    const practice=practices[row.category];
    practice.count++;
    practice.xp+=row.reward;
  }
  if(month.valid)for(const p of practices)p.percent=Math.round(p.count*1000/month.valid)/10;

  const entries=rows.filter(row=>row.day===selected);
  const totalRows=entries.length,pages=Math.max(1,Math.ceil(totalRows/PAGE_SIZE));
  page=Number.isSafeInteger(page)?Math.max(1,Math.min(page,pages)):1;
  const end=totalRows-(page-1)*PAGE_SIZE;
  const {xp,valid,late,signed:checked,encounter}=days[selected-start];
  const detail={
    xp,valid,late,signed:checked,encounter,totalRows,page,pages,
    rows:entries.slice(Math.max(0,end-PAGE_SIZE),end).reverse().map(row=>detailRow(row,s.offset))
  };
  return {
    title:current.getUTCFullYear()+'年'+(current.getUTCMonth()+1)+'月',date:E.dateText(selected),
    firstMonth:E.dateText(first).slice(0,7),monthKey:E.dateText(selected).slice(0,7),
    selected,prev,next,days,month,total,practices,detail
  };
}

module.exports={buildJournal};
