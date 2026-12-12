/* 0–9 随机选号器 · 逻辑层
   规则：
   1) 点一次出 5 个号码，逐个现场随机、按 0.5 秒间隔依次亮出（先出第 1 个，再抽第 2 个…）；
   2) 5 个号码来自 5 个不同因子（顺序随机）；
   3) 默认 5 个数字各不相同；只有约 1/4 的组允许出现一对重复；
      任何数字在任何组里都不会超过 2 次；
   4) 一组出完后大圆球回到问号。 */
(function(){
'use strict';
var $=function(id){return document.getElementById(id)};
var reduce=!!(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches);
var G=5, MAX_SAME=2, STEP=500, PAIR_CHANCE=0.25;
var startAt=performance.now(), trail=[], busy=false, lastTap=0, cx=null;
var st={round:[],pos:0,group:[],hist:[],counts:[0,0,0,0,0,0,0,0,0,0],
        total:0,lastId:null,prev:null,pt:null,last:null,allowPair:false,pairUsed:false};

function rnd(max){
  if(max<=0)return 0;
  var c=window.crypto||window.msCrypto;
  if(c&&c.getRandomValues){
    var lim=Math.floor(4294967296/max)*max,b=new Uint32Array(1),v=lim;
    while(v>=lim){c.getRandomValues(b);v=b[0]}
    return v%max;
  }
  return Math.floor(Math.random()*max);
}
function fmix(h){h=h>>>0;h^=h>>>16;h=Math.imul(h,0x85ebca6b);h^=h>>>13;h=Math.imul(h,0xc2b2ae35);h^=h>>>16;return h>>>0}
function mix(h,v){return Math.imul((h^(v>>>0))>>>0,0x01000193)>>>0}
function bucket(v){return Math.min(9,Math.floor((v>>>0)/4294967296*10))}
function pad(n,w){var s=''+n;while(s.length<w)s='0'+s;return s}
function hexa(h,a){var n=parseInt(h.slice(1),16);return 'rgba('+((n>>16)&255)+','+((n>>8)&255)+','+(n&255)+','+a+')'}
function shuffle(a){var o=a.slice(),i,j,t;for(i=o.length-1;i>0;i--){j=rnd(i+1);t=o[i];o[i]=o[j];o[j]=t}return o}
function isDigit(d){return typeof d==='number'&&d>=0&&d<=9&&d===Math.floor(d)}

function initChaos(){
  var a=(Date.now()>>>0)/4294967296,b=performance.now(),c=(b-Math.floor(b))*0.61803398875;
  cx=0.08+((a+c+0.173)%1)*0.84;
  if(!isFinite(cx)||cx<=0.001||cx>=0.999)cx=0.3141592653589793;
}
initChaos();

var FACTORS=[
 {n:'加密熵池',t:'CSPRNG',c:'#58e6ff',d:'浏览器加密随机数，取 32 位整数后映射到 0–9。',
  run:function(){
    var c=window.crypto||window.msCrypto,v;
    if(c&&c.getRandomValues){var b=new Uint32Array(1);c.getRandomValues(b);v=b[0]}
    else{v=Math.floor(Math.random()*4294967296)}
    return {d:bucket(v),r:'0x'+('00000000'+(v>>>0).toString(16).toUpperCase()).slice(-8)};
  }},
 {n:'时间晶振',t:'HR-TIME',c:'#ffcf6b',d:'这一格落地那一刻的高精度时钟，毫秒与微秒抖动一起混合。',
  run:function(x){
    var p=performance.now(),w=Math.floor(p)>>>0,m=Math.floor((p%1)*1000000)>>>0,n=Date.now()>>>0;
    var s=fmix((w^Math.imul(m,0x9e3779b1)^n^Math.imul(x.count,0x85ebca6b))>>>0);
    return {d:bucket(s),r:p.toFixed(3)+' ms'};
  }},
 {n:'指针星图',t:'POINTER',c:'#b99cff',d:'把最近的滑动轨迹压成指纹，再混淆取位。',
  run:function(x){
    var i,h=0x811c9dc5,c=0,pt=0,s=trail.slice(-40);
    for(i=0;i<s.length;i++){
      h=mix(h,(s[i].x+0x9e37)>>>0);
      h=mix(h,(s[i].y+0x85eb)>>>0);
      h=mix(h,((s[i].t-pt)+0x1000)>>>0);
      pt=s[i].t;c++;
    }
    if(x.pt){h=mix(h,(x.pt.x+0x9e37)>>>0);h=mix(h,(x.pt.y+0x85eb)>>>0);c++}
    if(!c){h=mix(h,Math.floor(x.start*1000)>>>0);h=mix(h,x.count);
      return {d:bucket(fmix(h)),r:'键盘触发 · 时钟补位'}}
    return {d:bucket(fmix(h)),r:c+' 个轨迹点'};
  }},
 {n:'点击节拍',t:'TEMPO',c:'#ff8fa8',d:'与上一个号码之间的微秒间隔，参与决定这一格的落点。',
  run:function(x){
    var iv=(x.prev==null)?(x.start-startAt):(x.start-x.prev);
    var us=Math.max(0,Math.round(iv*1000));
    var s=fmix((us^Math.imul(x.count,0x9e3779b9)^Math.floor(x.start*1000))>>>0);
    return {d:bucket(s),r:iv.toFixed(2)+' ms 间隔'};
  }},
 {n:'混沌涡流',t:'LOGISTIC',c:'#ffa46b',d:'内部状态走 logistic 混沌映射，避免可预测的重复。',
  run:function(x){
    if(cx==null)initChaos();
    cx=3.99991*cx*(1-cx);
    if(!isFinite(cx)||cx<=0.000001||cx>=0.999999){cx=0.3141592653589793;cx=3.99991*cx*(1-cx)}
    var sc=Math.floor(cx*4294967296)>>>0,h=fmix((sc^Math.imul(x.count+1,0x9e3779b9))>>>0);
    return {d:bucket(h),r:'x = '+cx.toFixed(8)};
  }}
];

function setAccent(c){
  var r=document.documentElement.style;
  r.setProperty('--accent',c);
  r.setProperty('--soft',hexa(c,0.14));
  r.setProperty('--edge',hexa(c,0.38));
}

/* ---- 环形 0-9 ---- */
(function(){
  var h='',i,a,x,y;
  for(i=0;i<10;i++){
    a=(i*36-90)*Math.PI/180;
    x=(50+Math.cos(a)*44).toFixed(3);
    y=(50+Math.sin(a)*44).toFixed(3);
    h+='<span class="od" data-d="'+i+'" style="left:'+x+'%;top:'+y+'%;transform:translate(-50%,-50%)">'+i+'</span>';
  }
  $('ring').innerHTML=h;
})();

function paintOrbit(d){
  var els=$('ring').getElementsByTagName('span'),i;
  for(i=0;i<els.length;i++){
    if(+els[i].getAttribute('data-d')===d) els[i].className='od on';
    else els[i].className='od';
  }
}

/* ---- 组内计数 ---- */
function countIn(d,list){
  var n=0,i,arr=list||st.group;
  for(i=0;i<arr.length;i++) if(arr[i].d===d) n++;
  return n;
}

/* ---- 渲染 ---- */
function renderFactor(f,mode,reading){
  setAccent(f.c);
  $('fname').textContent=f.n;
  $('ftag').textContent=f.t;
  $('fdesc').textContent=f.d;
  $('fidx').textContent=pad(Math.min(st.pos+1,st.round.length),2)+' / '+pad(st.round.length,2);
  $('kick').textContent=mode==='done'?'本次因子':(mode==='sampling'?'正在采样':'下一位因子');
  $('fread').textContent=mode==='done'?(reading||'完成'):(mode==='sampling'?'读取中…':'等待抽取');
}

function renderSlots(){
  var h='',i,it,n;
  for(i=0;i<G;i++){
    it=st.group[i];
    if(it){
      n=countIn(it.d);
      h+='<div class="slot on'+(n>=MAX_SAME?' full':'')+'"><b>'+it.d+'</b><i>'+it.f.n+'</i></div>';
    }else{
      h+='<div class="slot'+(i===st.group.length?' next':'')+'"><b>—</b><i>'+(i===st.group.length?'待抽取':'空位')+'</i></div>';
    }
  }
  $('slots').innerHTML=h;

  var txt;
  if(st.group.length>=G) txt='本组已满 · 再点一次出新一组';
  else if(st.group.length===0) txt='0 / 5 · 点一下出 5 个';
  else txt=st.group.length+' / '+G+' · '+(st.allowPair?'本组可出现一对重复':'本组数字各不相同');
  $('gstat').textContent=txt;
}

function renderHist(){
  if(!st.hist.length){$('hist').innerHTML='<span class="empty">点击抽取后记录会出现在这里</span>';$('htotal').textContent='0 次';return}
  var h='',i,it;
  for(i=0;i<st.hist.length;i++){
    it=st.hist[i];
    h+='<span class="chip"><b style="color:'+it.f.c+';background:'+hexa(it.f.c,0.14)+'">'+it.d+'</b><i>'+it.f.n+'</i></span>';
  }
  $('hist').innerHTML=h;
  $('htotal').textContent=st.total+' 次';
}

function renderStats(){
  var h='',i,v,mx=1;
  for(i=0;i<10;i++) if(st.counts[i]>mx)mx=st.counts[i];
  for(i=0;i<10;i++){
    v=st.counts[i];
    h+='<div class="col'+(st.last===i?' hot':'')+'"><em>'+(v||'')+'</em><div class="track"><div class="bar" style="height:'+(v?Math.max(8,Math.round(v/mx*100)):3)+'%"></div></div><span>'+i+'</span></div>';
  }
  $('stats').innerHTML=h;
  $('dcount').textContent=st.total+' 次';
}

function renderAll(){renderSlots();renderHist();renderStats()}

/* ---- 现场生成一个号码：调用这个因子的那一刻才算 ----
   默认要求「本组数字各不相同」；若本组抽中了「允许一对重复」的名额，
   第一次撞车就接受它，之后仍然要求不重复。任何数字最多 2 次。 */
function pickOne(f){
  var payload;
  var ctx={count:st.total+1,start:performance.now(),prev:st.prev,pt:st.pt};
  st.prev=ctx.start;
  st.pt=null;
  try{payload=f.run(ctx)}catch(e){payload=null}
  if(!payload||!isDigit(payload.d)) payload={d:rnd(10),r:'安全回退'};

  var d=payload.d, note='';
  var same=countIn(d);

  if(same>0){
    var canPair=st.allowPair&&!st.pairUsed&&same<MAX_SAME;
    if(canPair){
      st.pairUsed=true;                  /* 用掉本组唯一的一对名额 */
    }else{
      var pool=[],x;
      for(x=0;x<10;x++) if(countIn(x)===0) pool.push(x);
      if(pool.length){d=pool[rnd(pool.length)];note=' · 已换成未出现的数字';}
    }
  }

  return {d:d,f:f,r:(payload.r||'')+note,limited:!!note};
}

/* ---- 抽一组：一格一格来 ---- */
function draw(){
  if(busy)return;
  if(st.group.length>=G) doReset(true);   /* 上一组已满：清空，开新的一组 */
  if(st.pos>=st.round.length){st.round=shuffle(FACTORS);st.pos=0}

  /* 本组是否允许出现一对重复（约 1/4 的组） */
  st.allowPair=rnd(1000)<Math.round(PAIR_CHANCE*1000);
  st.pairUsed=false;

  var queue=shuffle(FACTORS);   /* 本组用哪五个因子、什么顺序 */
  var idx=0;

  busy=true;
  var orb=$('orb'),num=$('num'),stage=$('stage');
  orb.setAttribute('aria-busy','true');
  stage.className='stage on';
  num.className='num roll';
  num.textContent='';
  $('hint').textContent='正在选号…';
  $('meta').className='meta on';
  renderFactor(queue[0],'sampling');
  renderSlots();

  var spinTimer=reduce?0:setInterval(function(){num.textContent=''+rnd(10)},50);

  function next(){
    if(spinTimer){clearInterval(spinTimer);spinTimer=0}
    if(idx>=queue.length){finish();return}

    var item=pickOne(queue[idx]);   /* ← 先随机好这一个，才轮到下一个 */

    num.className='num land';
    num.textContent=''+item.d;
    paintOrbit(item.d);

    st.total++;st.pos++;
    st.group.push({d:item.d,f:item.f});
    st.hist.unshift({d:item.d,f:item.f});
    if(st.hist.length>12)st.hist.length=12;
    st.counts[item.d]++;st.last=item.d;st.lastId=item.f.n;
    $('no').textContent='NO. '+pad(st.total,3);
    $('used').textContent='本次因子 · '+item.f.n+(item.limited?'（已换号）':'');
    renderFactor(item.f,'done',item.r);
    renderAll();

    var cells=$('slots').getElementsByTagName('div');
    var cell=cells[st.group.length-1];
    if(cell&&cell.className.indexOf('new')<0) cell.className+=' new';

    idx++;
    if(idx>=queue.length) finish();
    else{
      $('hint').textContent='抽第 '+(idx+1)+' 个…';
      setTimeout(next,STEP);          /* 隔 0.5 秒再去随机下一个 */
    }
  }

  function finish(){
    busy=false;
    orb.removeAttribute('aria-busy');
    stage.className='stage';
    $('hint').textContent='再抽一组';
    $('gstat').textContent='本组已满 · 再点一次出新一组';
    /* 一组出完后，大圆球回到问号（5 个号码留在下方） */
    setTimeout(function(){
      if(busy) return;
      num.className='num idle';
      num.textContent='?';
      paintOrbit(-1);
    },520);
  }

  setTimeout(next,STEP*0.9);   /* 第一个号码也在约 0.5 秒后出现 */
}

function doReset(keepDigit){
  st.group=[];st.hist=[];st.counts=[0,0,0,0,0,0,0,0,0,0];st.total=0;st.pos=0;st.last=null;
  st.round=shuffle(FACTORS);st.prev=null;st.allowPair=false;st.pairUsed=false;
  if(!keepDigit){
    $('no').textContent='NO. 000';
    $('used').textContent='等待第一次抽取';
    $('meta').className='meta';
    $('num').className='num idle';
    $('num').textContent='?';
    $('hint').textContent='点一下出 5 个号码';
    paintOrbit(-1);
  }
  renderFactor(st.round[0],'ready');
  renderAll();
}

/* ---- 事件：touchend 优先，click 兜底，去重 ---- */
function bind(el,fn){
  if(!el)return;
  if(el.addEventListener){
    el.addEventListener('touchend',function(e){
      var now=Date.now();
      if(now-lastTap<400)return;
      lastTap=now;
      if(e.cancelable)e.preventDefault();
      fn(e);
    },false);
    el.addEventListener('click',function(e){
      var now=Date.now();
      if(now-lastTap<700)return;
      lastTap=now;
      fn(e);
    },false);
  }else if(el.attachEvent){
    el.attachEvent('onclick',function(){fn(window.event)});
  }
}

bind($('orb'),function(e){
  var t=(e&&e.changedTouches&&e.changedTouches[0]);
  st.pt=t?{x:Math.round(t.clientX),y:Math.round(t.clientY)}:null;
  draw();
});

if(window.addEventListener){
  window.addEventListener('touchmove',function(e){
    var t=e.touches&&e.touches[0];
    if(!t)return;
    trail.push({x:Math.round(t.clientX),y:Math.round(t.clientY),t:Math.round(e.timeStamp)});
    if(trail.length>80)trail.shift();
  },{passive:true});
  window.addEventListener('pointermove',function(e){
    trail.push({x:Math.round(e.clientX),y:Math.round(e.clientY),t:Math.round(e.timeStamp)});
    if(trail.length>80)trail.shift();
  },{passive:true});
}

st.round=shuffle(FACTORS);
st.pos=0;
renderFactor(st.round[0],'ready');
renderAll();
paintOrbit(-1);
})();
