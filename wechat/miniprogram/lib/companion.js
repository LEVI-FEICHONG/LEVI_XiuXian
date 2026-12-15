'use strict';
const E=require('./engine');

const traits=['活泼','好奇','沉稳','悠然','亲人'];
const moods={calm:'平静',glad:'愉快',excited:'雀跃',proud:'神采奕奕'};
// 故事与信物的序号写入了展示约定。保留顺序，旧的选择才能重现原来的结局。
const option=(label,trait,ending)=>({label,trait,traitName:traits[trait],ending});
const stories=[
  {name:'流萤引路',charm:'流萤',mark:'萤',color:'#cce69a',
    intro:'一只流萤飞得很低，灯火在芦苇丛前忽明忽暗。灵鱼回头等你。',
    choices:[
      option('跟着萤光走',1,'芦苇尽头藏着一汪小泉。鱼尾一摆，满塘的萤火都亮了。'),
      option('拨开芦苇',4,'迷路的流萤穿过缝隙，回到同伴身边。它们送来一盏小灯。')
    ]},
  {name:'一溪桃花',charm:'桃花',mark:'桃',color:'#ffbacc',
    intro:'桃花铺满溪面，灵鱼顶着一片花瓣，悄悄凑到你身旁。',
    choices:[
      option('跃出花雨',0,'水花把落英送回半空，灵鱼在花雨里打了个漂亮的转。'),
      option('顺水漂游',3,'一人一鱼随花影漂到下游。岸边第一颗青桃刚刚结成。')
    ]},
  {name:'无字纸船',charm:'纸船',mark:'舟',color:'#ffe2a4',
    intro:'一只纸船在石缝里打转。船舱空空，船尾却留着细小的墨迹。',
    choices:[
      option('细看墨迹',1,'墨点遇水连成一幅小地图，标出了岸边最适合看月亮的位置。'),
      option('稳稳护送',2,'灵鱼绕到船尾，一点点把它推过浅滩。纸船在静水里张开了帆。')
    ]},
  {name:'初雪落潭',charm:'雪晶',mark:'雪',color:'#cde6ff',
    intro:'一枚六角雪晶落在水面，灵鱼屏住了气，连尾鳍也不动了。',
    choices:[
      option('静候雪融',2,'雪晶化成一圈极细的波纹。灵鱼等它消失，才轻轻吐出一串泡泡。'),
      option('接住新雪',0,'灵鱼连跃三次，第三回鼻尖上真的停了一片雪。')
    ]},
  {name:'莲叶听雨',charm:'青莲',mark:'莲',color:'#91e2c5',
    intro:'阵雨来得突然，荷叶下只余一小片干处。又一只小青蛙跳了过来。',
    choices:[
      option('让出荷伞',4,'小青蛙挪开半片叶子，把灵鱼也请进来。雨声中多了两声蛙鸣。'),
      option('听雨打莲',3,'雨滴在大小不一的叶子上敲出高低音。灵鱼摇着尾巴，替它们打拍子。')
    ]},
  {name:'星落浅湾',charm:'星砂',mark:'星',color:'#ffdb85',
    intro:'天上一颗流星闪过，浅湾里竟也亮起了一道细细的银线。',
    choices:[
      option('潜入水底',1,'原来是细砂藏了星光。灵鱼掀起一阵银色的浪，像在水底点亮银河。'),
      option('守着星光',2,'风停后，银线连上了天边的星座。灵鱼记住了这条夜里的归途。')
    ]},
  {name:'枫叶传书',charm:'红枫',mark:'枫',color:'#ffa37c',
    intro:'一片枫叶从上游漂来，叶背写着小小的两个字，安好。',
    choices:[
      option('捎去回信',4,'灵鱼衔着写满祝福的枫叶逆流而上，回来时，身后跟着两只小鱼。'),
      option('追风竞渡',0,'枫叶抢先一步，灵鱼却在最后一个弯道追上了它。一起抵达也很好。')
    ]},
  {name:'檐下风铃',charm:'风铃',mark:'铃',color:'#cdb8ff',
    intro:'廊下的旧风铃沉默了许久。灵鱼发现一根水草缠住了铃舌。',
    choices:[
      option('解开水草',2,'铃声清亮，远山又回了一声。灵鱼循着回声游了好远。'),
      option('借风奏曲',3,'一阵晚风把水草吹松，铃声一长一短，正好配上轻轻的水声。')
    ]}
];

function storyFor(s,day){
  if(!s.log.some(row=>row.day===day&&row.valid))return null;
  const id=E.encounterIndex(s.id,day),story=stories[id];
  const record=(s.encounters||[]).find(item=>item.day===day);
  const picked=record&&story.choices[record.choice];
  return {...story,id,day,date:E.dateText(day),done:!!record,
    ending:picked?picked.ending:'',picked:picked?picked.label:'',traitName:picked?picked.traitName:''};
}

function companion(s,today){
  const scores=s.mastery.slice();
  let charm=-1;
  for(const record of s.encounters||[]){
    const id=E.encounterIndex(s.id,record.day);
    scores[stories[id].choices[record.choice].trait]++;
    if(record.day===today)charm=id;
  }
  // 同分时从档案固定的初始性格开始，切换功法和刷新都不会重抽。
  let trait=parseInt(s.id.slice(-4),16)%traits.length;
  for(let step=1,first=trait;step<traits.length;step++){
    const i=(first+step)%traits.length;
    if(scores[i]>scores[trait])trait=i;
  }
  const valid=s.log.filter(row=>row.day===today&&row.valid);
  let mood='calm';
  if(valid.length>=3)mood='proud';
  else if(valid.length>=2||valid.some(row=>row.kind==='major')||charm>=0)mood='excited';
  else if(valid.length||(s.abode&&s.abode.days.includes(today)))mood='glad';
  return {trait,traitName:traits[trait],mood,moodName:moods[mood],charm,
    scores:scores.map((total,id)=>({id,total,name:traits[id],practice:E.practices[id],
      mastery:s.mastery[id],decisions:total-s.mastery[id]})),
    charmName:charm<0?'':stories[charm].charm,active:valid.length>0};
}

function collection(s,page=1){
  const items=stories.map(({mark,charm,color},id)=>({id,mark,charm,color,count:0,unlocked:false}));
  const pending=new Set();
  for(const row of s.log)if(row.valid)pending.add(row.day);
  for(const {day} of s.encounters||[]){
    pending.delete(day);
    const item=items[E.encounterIndex(s.id,day)];
    item.count++;
    if(!item.unlocked||day>item.day)item.day=day;
    item.unlocked=true;
  }
  // 日志按结算时间递增，待办从最近的日期开始列出。
  const size=6,pages=Math.max(1,Math.ceil(pending.size/size));
  page=Math.max(1,Math.min(page,pages));
  const rows=Array.from(pending).reverse().slice((page-1)*size,page*size);
  return {count:items.filter(item=>item.unlocked).length,items,page,pages,pendingCount:pending.size,
    pending:rows.map(day=>({day,date:E.dateText(day),name:stories[E.encounterIndex(s.id,day)].name}))};
}

module.exports={companion,storyFor,collection};
