'use strict';
const E=require('./engine');

// 日编号已包含档案时区。周一是纪元后的第 4 天，与引擎重大事件的每周限额同界。
function periodStart(day,period){
  if(period==='week')return Math.floor((day-4)/7)*7+4;
  if(period==='month')return day-new Date(day*86400000).getUTCDate()+1;
  return day;
}

function records(s,today,period='day'){
  const groups=new Map(),now=periodStart(today,period);
  for(const row of s.log){
    if(!row.valid)continue;
    const start=periodStart(row.day,period);
    if(!groups.has(start))groups.set(start,{start,xp:0,count:0});
    const group=groups.get(start);
    group.xp+=row.reward;
    group.count++;
  }
  const sorted=Array.from(groups.values()).sort((a,b)=>b.xp-a.xp||b.count-a.count||b.start-a.start);
  const rows=[];
  let current=null;
  for(let i=0;i<sorted.length;i++){
    const {start,xp,count}=sorted[i];
    if(i>=10&&start!==now)continue;
    const date=E.dateText(start).replace(/-/g,'.');
    const label=period==='month'?date.slice(0,7):period==='week'?date+' 起':date;
    const item={rank:i+1,label,xp,count,current:start===now};
    if(i<10)rows.push(item);
    if(item.current)current=item;
  }
  return {rows,current,total:sorted.length};
}

module.exports={records};
