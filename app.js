/* 0–9 随机选号器 · 逻辑层
   规则：每组 5 位；因子不重复；同一组里同一个数字最多出现 2 次。 */
(function(){
'use strict';
var $=function(id){return document.getElementById(id)};
var reduce=!!(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches);
var G=5, MAX_SAME=2, startAt=performance.now(), trail=[], busy=false, lastTap=0, cx=null, resetTimer=0;
var st={round:[],pos:0,group:[],hist:[],counts:[0,0,0,0,0,0,0,0,0,0],total:0,lastId:null,prev:null,pt:null,last:null};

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

/* ---- 组内同一数字的计数 / 可选数字 ---- */
function countIn(d){
  var n=0,i;
  for(i=0;i<st.group.length;i++) if(st.group[i].d===d) n++;
  return n;
}
function allowedDigits(){
  var out=[],d;
  for(d=0;d<10;d++) if(countIn(d)<MAX_SAME) out.push(d);
  return out;
}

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
 {n:'时间晶振',t:'HR-TIME',c:'#ffcf6b',d:'点击瞬间的高精度时钟，毫秒与微秒抖动一起混合。',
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
 {n:'点击节拍',t:'TEMPO',c:'#ff8fa8',d:'两次点击之间的微秒间隔，参与决定落点。',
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
  var others=allowedDigits().length;
  $('gstat').textContent=st.group.length>=G
    ? '本组已满 · 自动复位中'
    : (st.group.length+' / '+G+' · 可抽 '+others+' 个数字');
}

function renderHist(){
  if(!st.hist.length){$('hist').innerHTML='<span class="empty">每一次抽取会记录在这里</span>';$('htotal').textContent='0 次';return}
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

function newRound(exId){
  var order=shuffle(FACTORS);
  if(order.length>1&&order[0].n===exId){
    var k=1+rnd(order.length-1),t=order[0];
    order[0]=order[k];order[k]=t;
  }
  return order;
}

/* ---- 抽一次 ---- */
function draw(){
  if(busy)return;
  if(resetTimer){clearTimeout(resetTimer);resetTimer=0}
  if(st.group.length>=G){doReset(true)}

  if(st.pos>=st.round.length){st.round=newRound(st.lastId);st.pos=0}
  var f=st.round[st.pos];

  busy=true;
  var orb=$('orb'),num=$('num'),stage=$('stage');
  orb.setAttribute('aria-busy','true');
  stage.className='stage on';
  num.className='num roll';
  $('hint').textContent='正在采样…';
  $('meta').className='meta on';
  renderFactor(f,'sampling');

  var t0=performance.now();
  var ctx={count:st.total+1,start:t0,prev:st.prev,pt:st.pt};
  st.prev=t0;
  st.pt=null;

  var spinTimer=reduce?0:setInterval(function(){
    var ds=allowedDigits();
    num.textContent=''+(ds.length?ds[rnd(ds.length)]:rnd(10));
  },50);

  var payload;
  try{payload=f.run(ctx)}catch(e){payload={d:rnd(10),r:'安全回退'}}
  if(!payload||typeof payload.d!=='number'||payload.d<0||payload.d>9||payload.d!==Math.floor(payload.d)){
    payload={d:rnd(10),r:payload&&payload.r?payload.r:'安全回退'};
  }

  /* 约束：同一组里同一个数字最多 2 次；撞上了就在还允许的数字里换一个 */
  var limited=false;
  if(st.group.length<G&&countIn(payload.d)>=MAX_SAME){
    var pool=allowedDigits();
    if(pool.length){
      payload={d:pool[rnd(pool.length)],r:(payload.r?payload.r+' · ':'')+'已避开第 3 个重复'};
      limited=true;
    }
  }

  setTimeout(function(){
    if(spinTimer)clearInterval(spinTimer);
    var d=payload.d,reading=payload.r||'完成';
    num.className='num';
    num.textContent=''+d;
    stage.className='stage';
    orb.removeAttribute('aria-busy');
    $('hint').textContent='再抽一次';
    $('used').textContent='本次因子 · '+f.n+(limited?'（限重）':'');
    paintOrbit(d);

    st.total++;st.pos++;
    st.group.push({d:d,f:f});
    st.hist.unshift({d:d,f:f});
    if(st.hist.length>12)st.hist.length=12;
    st.counts[d]++;st.last=d;st.lastId=f.n;
    $('no').textContent='NO. '+pad(st.total,3);

    renderFactor(f,'done',reading);
    renderAll();
    busy=false;

    if(st.group.length>=G){
      $('gstat').textContent='本组已满 · 自动复位中';
      resetTimer=setTimeout(function(){resetTimer=0;doReset(false)},1500);
    }
  },reduce?120:680);
}

function doReset(keepDigit){
  st.group=[];st.hist=[];st.counts=[0,0,0,0,0,0,0,0,0,0];st.total=0;st.pos=0;st.last=null;
  st.round=newRound(st.lastId);st.prev=null;
  if(!keepDigit){
    $('no').textContent='NO. 000';
    $('used').textContent='等待第一次抽取';
    $('meta').className='meta';
    $('num').className='num idle';
    $('num').textContent='?';
    $('hint').textContent='点击抽取';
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

st.round=newRound(null);
st.pos=0;
renderFactor(st.round[0],'ready');
renderAll();
paintOrbit(-1);
})();
