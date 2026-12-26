// 画面の組み立て
import{ALL,CLOCK,D,S,STD,SUBS,TODAY,WD,add,badTimes,copy,diff,dow,esc,evs,f1,full,fyOf,get,gone,has,history,homeAt,hot,hours,hue,isSp,LONG,longAt,md,mdw,mon,note,number,parse,per,setNote,slotAt,slotNext,slotNow,slotsOf,sname,spSub,status,TK,tasksAll,findTask,past,addMonth,monthDays,dayItems,holidays,vacName,byDue,t0,toD,uid,version,weekData,yearOf,yearSeen,COURSE,senkaOf,usable,senName,exAt,exFor,exText,tmOf}from"./model.js";
import{flush,oldest,pending}from"./store.js";
import{cfg,busy}from"./sync.js";
import{PAGE,drawWeek}from"./pdf.js";

export const $=id=>document.getElementById(id);
// 指で使う端末は共有メニュー、PCはファイルとして保存
export const SHARE=matchMedia("(pointer:coarse)").matches&&!!navigator.canShare?.({files:[new File([""],"a.pdf",{type:"application/pdf"})]});
export const I=p=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${p}"/></svg>`;
export const ic={l:I("M15 5l-7 7 7 7"),r:I("M9 5l7 7-7 7"),plus:I("M12 5v14M5 12h14"),chk:I("M5 12.5l4.5 4.5L19 7.5"),swap:I("M4 8h14l-4-4M20 16H6l4 4"),sync:I("M20 11a8 8 0 0 0-14.5-4L4 9M4 4v5h5M4 13a8 8 0 0 0 14.5 4L20 15M20 20v-5h-5"),more:I("M5 12h.01M12 12h.01M19 12h.01"),undo:I("M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"),sun:I("M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6L19 19M5 19l1.4-1.4M17.6 6.4L19 5"),moon:I("M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"),x:I("M6 6l12 12M18 6L6 18")};
export function chip(ps){
  if(ps[0].s=="空き"&&ps.length==1)return`<div class="chip free"><span>空き</span></div>`;
  if(ps[0].s=="下校")return`<div class="chip home"><span>下校</span></div>`;
  return`<div class="chip">${ps.map(p=>{const u=hue(p.s),tm=tmOf(p.s);
    return`<span class="${u.to&&u.to!="-"?"fam":""}${tm?" tm":""}" style="--h:${+u.h};--c:${+u.c};flex:${p.r=="2/3"?2:1} 1 0">${tm&&ps.length==1?`<em>${esc(tm)}</em>`:""}${esc(p.n||sname(p.s))}${p.r!="1"?`<small>${p.r}</small>`:""}</span>`}).join("")}</div>`;
}
// 交換の見出し。色は行き先の教科。空きと未選択は色なしの点線
export const exArrow='<svg class="xa" viewBox="0 0 24 18" aria-hidden="true"><path d="M7 2L1.5 9 7 16M17 2l5.5 7-5.5 7M4 6h16M4 12h16"/></svg>';
export const exTag=m=>{const u=hue(m.to),free=m.to=="空き";
  return`<span class="exb${free?" dash":""}"${free?"":` style="--h:${+u.h};--c:${+u.c}"`}><span>${exArrow}${esc(exText(m).slice(1))}</span></span>`};
export function cell(d,sl,i,pos="",paper){
  const s=sl[i],k=d+"|"+s.id,wk=S.mode=="week"&&d==TODAY&&!S.edit,isN=wk&&s.id==slotNow(),nx=wk&&s.id==slotNext();
  const c=(S.memo==k?" sel":"")+(isN?" now":"")+(nx?" nxt":"")+(d==TODAY&&S.mode=="week"?" today":"");
  if(!has(s,d))return`<div class="none" style="${pos}"></div>`;
  if(gone(d,sl,i))return`<div class="none goneCell" style="${pos}" ${s.lesson?`data-gone="1"`:""}></div>`;
  const tg=isN?'<span class="tag">いま</span>':nx?'<span class="tag">つぎ</span>':"";
  const sp=isSp(d,s),m=exAt(d,s),nb=`<button class="note${sp&&!m?" hs":""}" data-note="${k}" aria-label="${md(d)} ${esc(full(s))} 備考${sp?" 特別支援学級の子が入る":""}${m?" 交換 "+esc(exText(m)):""}">${sp&&!m?"<i>特</i>":""}<span>${esc(note(d,s.id))}</span></button>`;
  if(!s.lesson)return`<div class="brk${c}" style="${pos}">${nb}${tg}</div>`;
  const ex=m?exTag(m)+(sp?'<i class="spx">特</i>':""):"";
  return`<div class="les${m?" ex"+(m.to=="空き"?" free":""):""}${c}${S.held==k?" held":""}" style="${pos}" data-cell="${k}" ${S.edit?'role="button" tabindex="0"':""}>${chip(get(d,s.id))}${ex}${nb}${tg}</div>`;
}
export const rl=(s,pos,range)=>`<div class="rl num ${s.lesson?"":"b"}" style="${pos}">${esc(s.label)}${s.lesson?`<small>${t0(s.start)}${range?"–"+t0(s.end):""}</small>`:""}</div>`;

export function week(){
  const m=mon(S.date),ds=[0,1,2,3,4,5,6].map(i=>add(m,i)),sl=slotsOf(m),P=(c,r)=>`grid-column:${c};grid-row:${r}`;
  // 土日はふだん細く、授業日にすると平日と同じ幅になる
  const cols=ds.map(d=>status(d).t=="on"||![0,6].includes(dow(d))?"minmax(0,1fr)":"minmax(0,.52fr)").join(" ");
  let h=`<div style="${P(1,1)}"></div><div class="rl b" style="${P(1,2)}">行事<br>連絡</div>`+sl.map((s,i)=>rl(s,P(1,i+3))).join("");
  const all=tasksAll();
  ds.forEach((d,j)=>{
    const c=j+2,x=status(d),w=dow(d),nar=x.t!="on"&&(w==0||w==6),q=all.filter(t=>t.due==d&&!t.done).length;
    h+=`<button class="dh num ${d==TODAY?"today":""} ${nar?"we":""} ${w==6?"sat":w==0?"sun":""}" style="${P(c,1)}" data-menu="${d}" aria-label="${mdw(d)} 授業日と休みの切り替え">${md(d)}<i>${WD[w]}</i>${q?`<span class="due ${d<TODAY?"late":""}">${nar?"締":"締切"}${q}</span>`:""}</button>`;
    h+=`<button class="ev num ${d==TODAY?"today":""}" style="${P(c,2)}" data-day="${d}" aria-label="${mdw(d)}の1日表示を開く">${evs(d).map(e=>`<div class="${e.type=="予定"?"own":""}" style="--h:${+e.h}"><span>${e.time?t0(e.time)+" ":""}${esc(e.title)}</span></div>`).join("")}</button>`;
    if(x.t!="on")h+=`<button class="offCell ${x.t=="we"?"plain":""}" style="grid-column:${c};grid-row:3 / span ${sl.length}" data-day="${d}" aria-label="${mdw(d)} ${x.t=="off"?"休み":"授業なし"} 1日表示を開く">${x.t=="off"?`休み<small>${esc(x.why)}</small>`:""}</button>`;
    else sl.forEach((s,i)=>h+=cell(d,sl,i,P(c,i+3)));
  });
  return`<div class="week" data-l="${sl.filter(s=>s.lesson).length}" data-o="${sl.map(s=>+s.lesson).join("")}" style="grid-template-columns:58px ${cols}">${h}</div>`;
}
// 長い教科名は枠に合わせて小さくする。11pxでも入らなければ2行にする
export function shrink(root=document){
  const l=[...root.querySelectorAll(".chip>span,.exb>span")];
  shrinkLabels(root);
  l.forEach(e=>{e.style.removeProperty("font-size");e.classList.remove("two")});
  const over=e=>e.scrollWidth>e.clientWidth||[...e.childNodes].some(n=>{if(n.nodeType!=3)return false;const r=document.createRange();r.selectNodeContents(n);return r.getBoundingClientRect().width>e.clientWidth-4});
  for(const e of l){if(!e.clientWidth||!over(e))continue;let px=parseFloat(getComputedStyle(e).fontSize);
    while(px>11&&over(e))e.style.setProperty("font-size",--px+"px","important");
    if(over(e)){e.classList.add("two");px=Math.min(13,Math.max(10,Math.floor(e.clientHeight/2.1)));e.style.setProperty("font-size",px+"px","important")}}
}
// 左の列の名前(中間タイムなど)と日付の見出しは、欄の幅に入るまで小さくする
function shrinkLabels(root){
  for(const e of root.querySelectorAll(".rl.b,.week .dh")){e.style.fontSize=e.style.whiteSpace="";if(!e.clientWidth)continue;
    const wide=()=>e.scrollWidth>e.clientWidth||[...e.childNodes].some(n=>{if(n.nodeType!=3)return false;const r=document.createRange();r.selectNodeContents(n);return r.getBoundingClientRect().width>e.clientWidth-4});
    let px=parseFloat(getComputedStyle(e).fontSize);while(px>9&&wide())e.style.fontSize=--px+"px";if(wide())e.style.whiteSpace="normal"}
}
// 上の帯に入りきらないときは、日付の文字を少し小さくし、次にボタンの間を詰める。幅の狭い画面は帯を横に流せるので触らない
export function fitHead(){
  const h=$("hd"),t=h.querySelector("h1");h.classList.remove("tight");if(!t)return;t.style.fontSize="";
  if(getComputedStyle(h).overflowX!="visible")return;
  let px=parseFloat(getComputedStyle(t).fontSize);const over=()=>h.scrollWidth>h.clientWidth,down=min=>{while(px>min&&over())t.style.fontSize=--px+"px"};
  down(17);if(over())h.classList.add("tight");down(13);
}
// コマ数に合わせて、上下を縮めたり伸ばしたりして1画面に収める
export function fit(){
  document.querySelectorAll(".week").forEach(e=>{
    const o=[...e.dataset.o].map(Number),n=o.filter(x=>x).length||1,b=o.length-n,H=e.clientHeight,tall=H>760;
    let ev=tall?104:62,B=tall?30:26,L=(H-50-ev-b*B)/n;
    if(L<66){ev=50;B=22;L=(H-50-ev-b*B)/n}
    L=Math.max(L,34);e.classList.toggle("t1",L<56);e.classList.toggle("t2",L>=56&&L<68);
    e.style.gridTemplateRows=`50px ${ev}px ${o.map(x=>x?L+"px":B+"px").join(" ")}`;
    e.style.setProperty("--cs",Math.max(1,Math.floor((L-(L<68?27:31)-15)/(tall?21:L<56?16:L<68?17:18))));
    // 行事が入りきらない日は「ほか○件」にまとめる
    e.querySelectorAll(".ev").forEach(v=>{v.querySelector(".mr")?.remove();const l=[...v.children];l.forEach(x=>x.hidden=false);let n=0;
      while(v.scrollHeight>v.clientHeight+1&&n<l.length){l[l.length-1-n++].hidden=true;v.querySelector(".mr")?.remove();const m=document.createElement("b");m.className="mr";m.textContent=`ほか${n}件`;v.append(m)}});
    e.style.setProperty("--cl",Math.max(1,Math.floor((L-(L<68?27:31))/(tall?21:L<56?16:L<68?17:18))));
  });
  const c=document.querySelector(".col");
  if(c){const o=[...c.dataset.o].map(Number),n=o.filter(x=>x).length||1,b=o.length-n;let B=34,L=(c.clientHeight-b*B)/n;if(L<66){B=27;L=(c.clientHeight-b*B)/n}
    L=Math.max(L,40);c.classList.toggle("t1",L<74);c.classList.toggle("sx",L<64);c.style.gridTemplateRows=o.map(x=>x?L+"px":B+"px").join(" ");c.style.setProperty("--cl",Math.max(1,Math.floor((L-44)/25)));c.style.setProperty("--cs",Math.max(1,Math.floor((L-55)/22)))}
  fitMonth();
  fitHead();
  shrink();
}
// 月間のマス。全部入れば全部出す。入らないときは最後の1行を「他○件」にして、行事と締切に半分ずつ割り当てる(余りは締切が先)
function fitMonth(){
  document.querySelectorAll(".mo-n").forEach(v=>{
    v.querySelector(".mo-r")?.remove();const e=[...v.querySelectorAll(".mo-e")],t=[...v.querySelectorAll(".mo-t")],all=e.length+t.length;
    [...e,...t].forEach(x=>x.hidden=false);const n=Math.max(1,Math.floor((v.clientHeight+1)/17));if(!v.clientHeight||all<=n)return;
    const s=n-1,nt=Math.min(t.length,Math.max(Math.ceil(s/2),s-e.length)),ne=Math.min(e.length,s-nt);
    e.slice(ne).concat(t.slice(nt)).forEach(x=>x.hidden=true);const r=document.createElement("b");r.className="mo-r";r.textContent=`他${all-ne-nt}件`;v.append(r)});
}
export function dayCol(){
  const d=S.date,x=status(d),sl=slotsOf(d);
  if(x.t!="on")return`<div class="dayoff">${x.t=="off"?"休み":"授業のない日"}<small>${x.t=="off"?esc(x.why):""}</small><small>授業日にするときは、上の日付を押します</small></div>`;
  const now=d==TODAY&&slotNow(),nx=d==TODAY&&slotNext();
  return`<div class="col" data-o="${sl.map(s=>+s.lesson).join("")}">${sl.map((s,i)=>`<div class="row ${s.id==now&&!S.memo?"now":""}">${rl(s,"",1)}${cell(d,sl,i)}${s.id==now?'<span class="tag">いま</span>':s.id==nx?'<span class="tag">つぎ</span>':""}</div>`).join("")}</div>`;
}
// 月間カレンダー。月曜始まりで、その月の週の数だけ段を作る
const ym=m=>`${+m.slice(0,4)}年${+m.slice(5)}月`;
export function month(){
  const days=monthDays(S.month),lead=(dow(days[0])+6)%7,weeks=Math.ceil((lead+days.length)/7),all=tasksAll(),blank=n=>'<div class="mo-x"></div>'.repeat(n);
  const cells=days.map(d=>{const{events:e,dues:q}=dayItems(d,all),w=dow(d),x=status(d),h=holidays(d),v=vacName(d),late=d<TODAY;
    const c=h.length?"hol":v||x.t=="off"?"off":"",why=h.join("、")||v||(x.t=="off"?x.why:"");
    // 名前は全部並べておき、入る行数は fit() で決める。幅の狭い画面では件数だけを出す
    const names=e.map(a=>`<i class="mo-e">${esc(a.title)}</i>`).join("")+q.map(t=>`<i class="mo-t${late?" late":""}">${esc(t.title)}</i>`).join("");
    return`<button class="mo-d num ${c} ${w==6?"sat":w==0?"sun":""}${d==TODAY?" today":""}" data-md="${d}" aria-label="${mdw(d)}${d==TODAY?" 今日":""}${why?" "+esc(why):""}${e.length?` 行事${e.length}件`:""}${q.length?` 締切${q.length}件${late?" 期限超過":""}`:""}"><b>${+d.slice(8)}</b><span class="mo-n">${names}</span><span class="mo-c mo-e">${e.length?`<i>行事${e.length}</i>`:""}</span><span class="mo-c mo-t${late?" late":""}">${q.length?`<i>締切${q.length}</i>`:""}</span></button>`}).join("");
  return`<div class="month" data-m="${S.month}"><div class="mo-g" style="grid-template-rows:28px repeat(${weeks},minmax(68px,1fr))">${[1,2,3,4,5,6,0].map(w=>`<div class="mo-w ${w==6?"sat":w==0?"sun":""}">${WD[w]}</div>`).join("")}${blank(lead)}${cells}${blank(weeks*7-lead-days.length)}</div>
    <p class="mo-k"><span class="k-hol">祝日</span><span class="k-off">長期休業・休み</span></p></div>`;
}
// 日付を押したときの内訳。見るだけで、直すのは1日の画面で
export function monthDay(d){
  const{events:e,dues:q}=dayItems(d),x=status(d),h=holidays(d),v=vacName(d),why=h.length?h:v?[v]:x.t=="off"&&x.why?[x.why]:[];
  const ev=e.map(a=>`<li><time class="num">${a.time?t0(a.time):"終日"}</time><span>${esc(a.title)}</span>${a.type=="予定"?"<em>自分</em>":""}</li>`).join("");
  const du=q.map(t=>`<li class="${d<TODAY?"late":""}"><time class="num">${t.time?t0(t.time):"終日"}</time><span>${gm(t)}${esc(t.title)}</span><em>${t.group=="校務分掌"?"校務":t.group}</em></li>`).join("");
  sheet(top_(`${toD(d).getFullYear()}年 ${mdw(d)}`)+`<div class="mo-l">${why.length?`<p class="lead">${esc(why.join("、"))}</p>`:""}
    ${e.length?`<h3 class="mo-e num">行事 ${e.length}件</h3><ul>${ev}</ul>`:""}${q.length?`<h3 class="mo-t num ${d<TODAY?"late":""}">締切 ${q.length}件${d<TODAY?"(期限超過)":""}</h3><ul>${du}</ul>`:""}${e.length||q.length?"":'<p class="lead">行事も締切もありません。</p>'}</div>
    <button class="btn main" data-open="${d}">この日を開く</button>`);
}
export function dl(t){
  if(t.done)return"";if(!t.due)return`<span class="dl">期限なし</span>`;
  const n=diff(t.due,TODAY);
  const h=t.time?" "+t0(t.time):"";
  return`<span class="dl num ${n<0?"late":n<2?"soon":""}">${n<0?-n+"日超過":n==0?"今日"+h+"まで":md(t.due)+h+" あと"+n+"日"}</span>`;
}
// Googleカレンダーから来たものの印
const gm=t=>t.ks?'<i class="gm" role="img" aria-label="Googleカレンダー">G</i>':"";
// 丸の所で完了(二重線)、文字の所で日時や題名を直す
export const task=t=>`<div class="tk split ${t.done?"done":""}"><button class="tick" data-task="${esc(t.id)}" aria-pressed="${t.done}" aria-label="${esc(t.title)}を完了にする"><span class="box">${ic.chk}</span></button><button class="go" data-edit="${esc(t.id)}"><span>${gm(t)}${esc(t.title)}</span>${dl(t)}</button></div>`;
export function agenda(){
  let h="";
  for(let i=0;i<8;i++){const d=add(S.date,i),e=evs(d);if(!e.length&&i)continue;
    h+=`<div class="agd num ${d==TODAY?"today":""}"><b class="${dow(d)==6?"sat":dow(d)==0?"sun":""}">${d==TODAY?"今日":md(d)+`<i>${WD[dow(d)]}</i>`}</b><div>${e.map(x=>`<p><time>${x.time?t0(x.time):"終日"}</time>${x.local?`<button data-ev="${x.id}">${esc(x.title)}</button>`:`<span>${esc(x.title)}</span>`}<em class="${x.type=="予定"?"own":""}" style="--h:${+x.h}">${x.type=="予定"?"自分":x.type}</em></p>`).join("")||'<p style="display:block;color:var(--sub)">予定はありません</p>'}</div></div>`}
  return`<section class="pan"><div class="ph"><h2>行事・予定</h2><small>この日から1週間</small><span class="grow"></span><button class="btn" data-a="addEv">${ic.plus}追加</button></div><div class="sc">${h}</div></section>`;
}
export function tasks(){
  const all=tasksAll(),g=n=>all.filter(t=>t.group==n),shown=["学級","校務分掌"].filter(n=>!S.f||S.f==n);
  const open=n=>g(n).filter(t=>!past(t)).sort((a,b)=>a.done-b.done||byDue(a,b)),old=n=>g(n).filter(past).sort((a,b)=>(b.doneAt||"").localeCompare(a.doneAt||"")||byDue(b,a));
  const m=shown.reduce((n,x)=>n+old(x).length,0);
  return`<section class="pan"><div class="ph"><h2>やること</h2><span class="grow"></span><div class="seg tabs">${[["すべて",""],["学級","学級"],["校務","校務分掌"]].map(([n,v])=>`<button data-f="${v}" aria-pressed="${S.f==v}">${n}${v&&hot(v)?`<em class="num" aria-label="今日までか期限切れ${hot(v)}件">${hot(v)}</em>`:""}</button>`).join("")}</div><button class="btn" data-a="addTask">${ic.plus}追加</button></div><div class="sc"><div class="tks">${shown.map(n=>`<div><h3>${n} <span class="num">残り${g(n).filter(t=>!t.done).length}件</span></h3>${open(n).concat(S.doneT?old(n):[]).map(task).join("")}</div>`).join("")}${m?`<button class="btn" data-a="doneTTog" aria-expanded="${!!S.doneT}">${S.doneT?"済みを隠す":`済み ${m}件を見る`}</button>`:""}</div></div></section>`;
}
export const openDuty=()=>tasksAll().filter(t=>t.group=="校務分掌"&&!t.done).sort(byDue);
export function duties(){
  const all=tasksAll().filter(t=>t.group=="校務分掌"),open=all.filter(t=>!past(t)).sort((a,b)=>a.done-b.done||byDue(a,b)),done=all.filter(past).sort((a,b)=>byDue(b,a));
  const card=t=>`<article class="card ${t.done?"done":""}" data-id="${esc(t.id)}"><button class="tick" data-task="${esc(t.id)}" aria-pressed="${t.done}" aria-label="${esc(t.title)}を完了にする"><span class="box">${ic.chk}</span></button>
    <div><h3><button class="ed" data-edit="${esc(t.id)}"><time class="num">${t.due?mdw(t.due):"期限なし"}${t.time?" "+t0(t.time):""}</time><span>${gm(t)}${esc(t.title)}</span>${dl(t)}</button></h3>${t.memo?`<p>${esc(t.memo)}</p>`:""}</div></article>`;
  return`<div class="pane duty"><h2>校務分掌の締め切り <small class="num">残り${open.filter(t=>!t.done).length}件</small></h2>${open.map(card).join("")||'<p>残っている締め切りはありません。分掌のカレンダーに予定を入れて同期すると、ここに並びます。</p>'}
    ${done.length?`<button class="btn" data-a="doneTog" aria-expanded="${!!S.done}">${S.done?"済みを隠す":`済み ${done.length}件を見る`}</button>${S.done?done.map(card).join(""):""}`:""}</div>`;
}
export function memo(){
  const[d,s]=S.memo.split("|"),q=slotAt(d,s),h=history(S.memo),p=h[0],m=exAt(d,q),p0=get(d,s)[0],nm=!q.lesson?q.label:m&&D.subs[m.to]?sname(m.to):p0.n||sname(p0.s);
  return`<section class="pan memo"><div class="mh num"><span>${esc(full(q))}</span>${q.lesson?chip(get(d,s)):""}${m?exTag(m)+(m.who?`<small>${esc(m.who)}</small>`:""):""}<span class="grow"></span>
    <button class="btn icon" data-a="mPrev" aria-label="前のコマ">${ic.l}</button><button class="btn icon" data-a="mNext" aria-label="次のコマ">${ic.r}</button></div>
    <div class="prev"><span>${p?`<b>前回 ${md(p.d)}</b>${esc(p.t)}`:"<b>前回の備考はありません</b>"}</span>${p?`<button class="btn" data-a="copy">写す</button>`:""}</div>
    ${spSub(d,q)?`<div class="spl">${isSp(d,q)?"<i>特</i>特別支援学級の子が入る授業":"このコマは「特」を消しています"}<span class="grow"></span><button class="btn" data-a="spTog">${isSp(d,q)?"特を消す":"特をつける"}</button></div>`:""}<textarea id="memoText" maxlength="10000" aria-label="備考" placeholder="進度や予定を書く">${esc(note(d,s))}</textarea>
    <div class="acts"><button class="btn main" data-a="memoEnd" style="flex:1">書き終わる</button>${S.from=="week"?`<button class="btn" data-a="toWeek">1週間に戻る</button>`:""}</div></section>
  <section class="pan"><h2>${esc(nm)}のこれまで</h2><div class="sc hist">${h.map(x=>`<p><time class="num">${mdw(x.d)} ${esc(x.l)}</time><span>${esc(x.t)}</span></p>`).join("")||'<p style="display:block">まだ記録がありません</p>'}</div></section>`;
}
export function here(){
  const sl=slotsOf(TODAY),c=sl.find(s=>s.id==slotNow()),x=sl.find(s=>s.id==slotNext());
  if(status(TODAY).t!="on")return`<button class="here num" data-a="here"><b>今日は休み</b></button>`;
  const nm=s=>s.lesson?`${per(s)} ${esc(get(TODAY,s.id).map(q=>q.n||sname(q.s)).join("・"))}`:esc(s.label);
  return`<button class="here num" data-a="here" aria-label="今日の1日表示を開く"><span>${t0(CLOCK)}</span><b>${c?nm(c):(h=>h>=0&&sl[h].start<=CLOCK)(homeAt(TODAY,sl))?"下校":CLOCK<sl[0]?.start||CLOCK>=sl.at(-1)?.end?"時間外":"休み時間"}</b><i>→${S.mode=="week"?"":" つぎ"}</i><b>${x?nm(x):"授業なし"}</b></button>`;
}
// 学年の選択。0 は特別支援学級、-1 は専科
export const grades=(at,on,cls)=>[1,2,3,4,5,6,0,-1].map(g=>`<button class="${cls} num" ${at}="${g}" aria-pressed="${g==on}">${g>0?g+"年":g?"専科":"特支"}</button>`).join("");
const gradeOn=({grade,toku,senka})=>toku?senka?-1:0:grade;
export const gradeSet=g=>g>0?{grade:g,toku:0,senka:0}:{toku:1,senka:g<0?1:0};
export function hoursView(){
  const y=yearSeen(),a=hours(y),sk=senkaOf(y),e=yearOf(y),{grade,start,toku,goal={}}=e,who=e.senka?"専科":"特支",std=n=>toku?+goal[n]||0:STD[n]?.[grade-1]||0;
  // 特支と専科は目標を入れられるように、数える教科を全部並べる
  const names=[...Object.keys(D.subs).filter(n=>n!="その他"&&!D.subs[n].to&&(a[n]||std(n)||toku&&usable(n,y)&&(!sk||D.subs[n].sen))),...Object.keys(a).filter(k=>k.startsWith("その他:")||!D.subs[k])];
  const max=Math.max(...names.map(n=>Math.max((a[n]?.all||0)/6,std(n))),1),sum=k=>f1(names.reduce((t,n)=>t+(a[n]?.[k]||0),0)),cls=toku?"hr toku num":"hr num";
  return`<div class="pane" style="flex:1"><div class="acts" style="align-items:center"><h2 class="num" style="flex:1">年間時数 ${y}年度</h2><button class="btn" data-a="init">使い始める前の時数</button></div><div class="pre" style="align-items:center"><b>${toku?"学年":"標準と比べる学年"}</b>${grades("data-grade",gradeOn(e),"btn on").replaceAll('class="btn on','style="flex:none" class="btn on')}</div>${start?`<p class="num">${mdw(start)}から数えています。それより前は「使い始める前の時数」に入れた数を足します。</p>`:""}
  <div class="key"><span>済み</span><span>この先の予定</span><span>${toku?"目標":"標準時数"}</span></div>
  <div><div class="${cls} h"><span>教科</span><span></span><span>見込み</span><span>${toku?"目標":"標準"}</span><span>差</span></div>${names.map(n=>{const r=a[n]||{done:0,all:0,in:{}},s=std(n),df=Math.round((r.all/6-s)*10)/10,o=n.startsWith("その他:");
    // その他の名前は記号が入りうるので、目標の欄は出さない
    return`<div class="${cls}" data-row="${esc(n)}">${chip([o?{s:"その他",n:n.slice(4),r:"1"}:{s:n,r:"1"}])}<div><div class="bar"><i style="width:${r.all/6/max*100}%"></i><i style="width:${r.done/6/max*100}%"></i>${s?`<u style="left:calc(${s/max*100}% - 3px)"></u>`:""}</div><small>済み ${f1(r.done)}${Object.entries(r.in).map(([k,v])=>` / うち${esc(sname(k))} ${f1(v)}`).join("")}</small></div><b>${f1(r.all)}</b>${toku&&D.subs[n]?`<input type="number" inputmode="decimal" min="0" step="any" data-goal="${esc(n)}" aria-label="${esc(sname(n))}の目標の時数" value="${goal[n]||""}">`:`<span>${s||"–"}</span>`}<span class="${s&&df<0?"low":""}">${s?(df<0?f1(-df*6)+" 不足":"+"+f1(df*6)):"–"}</span></div>`}).join("")}${toku?`<div class="${cls} sum"><b>合計</b><small>済み ${sum("done")}</small><b>${sum("all")}</b><span></span><span></span></div>`:""}</div>
  <p>授業日が過ぎると自動で「済み」になります。休みの日、空き、下校、学び直しは数えません。${toku?who+"は、学校の教育課程に合わせて目標の欄に時数を入れてください。入れた教科だけ差を出します。":"学活は標準の「特別活動」と比べています。"}${sk?"目標の欄には、受け持ちが並びます。":""}クラブ、委員会、代表委、校外学習は${toku?"":"国の標準時数がないので"}数えません。「設定」の「教科」で変えられます。</p></div>`;
}
// 目標を打っている間は描き直さず、棒と差だけ直す
export function goalPaint(){
  const t=document.createElement("div");t.innerHTML=hoursView();
  for(const r of $("mn").querySelectorAll("[data-row]")){const n=t.querySelector(`[data-row="${CSS.escape(r.dataset.row)}"]`);if(!n)continue;r.querySelector(".bar").innerHTML=n.querySelector(".bar").innerHTML;r.lastElementChild.replaceWith(n.lastElementChild)}
}

// 教科交換の設定。年度は、上の「担任の学年と学級」で選んだもの
function exPane(y){
  const e=yearOf(y).ex,on=!!e?.on,old=!e&&Object.keys(D.subs).some(k=>D.subs[k].tm=="交換");
  const pick=(t,i,f)=>`<div class="pick">${Object.keys(D.subs).filter(s=>s!="その他"&&(!D.subs[s].off||t[f].includes(s))).map(s=>`<button class="btn on" data-exs="${f}" data-i="${i}" data-tn="${esc(s)}" aria-pressed="${t[f].includes(s)}">${esc(sname(s))}</button>`).join("")}</div>`;
  return`<h3>教科交換(${y}年度)</h3><div class="pre"><button class="btn on" data-exon="1" aria-pressed="${on}">あり</button><button class="btn on" data-exon="0" aria-pressed="${!on}">なし</button></div>
    <p>ありにすると、相手に任せる授業の備考欄に「⇔行き先」が出ます。年間時数は、クラスの授業のまま数えます。${old?"前に選んだ「交換」の教科は、「自分が教えに行く教科」に引き継ぎます。":""}</p>
    ${on?e.w.map((t,i)=>`<div class="exw"><div class="acts"><input data-exn="${i}" aria-label="相手の先生の名前" placeholder="相手の先生の名前" maxlength="20" value="${esc(t.n)}"><button class="btn icon danger" data-exdel="${i}" aria-label="この相手を削除">${ic.x}</button></div>
      <b>相手に任せる教科</b>${pick(t,i,"give")}<b>自分が教えに行く教科(選ばなければ「空き」)</b>${pick(t,i,"take")}</div>`).join("")+`<div class="acts"><button class="btn" data-a="exAdd">${ic.plus}相手を足す</button></div>`:""}`;
}

// 専科の受け持ち
function senPane(l){
  return`<h2>受け持ち</h2><p>受け持つ学年と教科を追加すると、教科を選ぶ画面に並びます。年間時数は、受け持ちごとに数えます。</p>
    <div>${l.map(([n,u])=>`<div class="kr sen">${chip([{s:n,r:"1"}])}<span class="grow"></span><button class="btn" data-sen="${esc(n)}" aria-label="${esc(sname(n))}を変える">変える</button><button class="btn icon danger" data-sendel="${esc(n)}" aria-label="${esc(sname(n))}を削除">${ic.x}</button></div>`).join("")||'<p class="lead">まだ受け持ちはありません。</p>'}</div>
    <div class="acts"><button class="btn main" data-a="senNew">${ic.plus}追加</button></div>`;
}
export let N;
export function senSheet(id){
  const u=D.subs[id],s=u?.sen;N={id,b:s?.b||"",g:s?s.g:null,k:s?.k||"",t2:u?.tm=="T2"};
  const subs=Object.keys(D.subs).filter(n=>{const x=D.subs[n];return!x.sen&&!x.del&&(n==N.b||!x.off&&(COURSE(n)||!(n in SUBS())))});
  sheet(top_(id?"受け持ちを変える":"受け持ちを追加")+`<p class="lab">教科</p><div class="subs">${subs.map(n=>`<button data-nb="${esc(n)}" aria-pressed="${n==N.b}" aria-label="${esc(sname(n))}">${chip([{s:n,r:"1"}])}</button>`).join("")}</div>
    <p class="lab">学年</p><div class="pre">${[1,2,3,4,5,6,0].map(g=>`<button class="btn num" data-ng="${g}" aria-pressed="${g===N.g}">${g?g+"年":"特支"}</button>`).join("")}</div>
    <div class="pre"><button class="btn" data-nt="1" aria-pressed="${N.t2}">T2で入る</button></div>
    ${id?'<p class="lead">変えると、入力ずみの週案の表示も変わります。</p>':""}<p class="lead num" id="senN" role="status"></p><div class="senf"><input id="senK" aria-label="組" maxlength="10" value="${esc(N.k)}"><label for="senK">組</label><button class="btn main" id="senB" data-a="senOk">${id?"決定":"追加"}</button></div>`);
  senPaint();
}
export function senPaint(){
  const ok=N.b&&N.g!=null;$("senB").disabled=!ok;$("senN").textContent=ok?senName(N)+(N.t2?"(T2)":""):"教科と学年を選んでください";
}

// 設定
export const PANES={koma:"コマ割り",kyoka:"教科",kihon:"基本時間割",yasumi:"長期休業・休みの日",cal:"カレンダー",hoka:"そのほか",data:"データ",help:"ヘルプ",lic:"この手帳について"};
export let K,B;
export const FROM=()=>[["今週から",mon(TODAY)],["来週から",add(mon(TODAY),7)],["4月から",add(mon(fyOf(TODAY)+1+"-03-31"),7)]].filter((x,i,a)=>a.findIndex(y=>y[1]==x[1])==i);
export const openSet=()=>{S.vy=fyOf(TODAY);S.vd={};K={from:mon(TODAY),slots:copy(version(D.plans,TODAY).slots)};B={from:mon(TODAY),t:copy(version(D.bases,TODAY).t)}};
export const fromRow=x=>`<b>いつから</b>${FROM().map(([n,v])=>`<button class="btn on num" data-from="${v}" aria-pressed="${x.from==v}">${n}(${md(v)})</button>`).join("")}`;
export function komaCheck(){ // 入力中は描き直さず、番号と注意だけ直す
  const lab=Object.fromEntries(number(copy(K.slots)).map(s=>[s.id,s.label])),bad=badTimes(K.slots);
  document.querySelectorAll("[data-k]").forEach(r=>{r.classList.toggle("bad",bad.has(r.dataset.k));const n=r.querySelector("[data-num]");if(n)n.textContent=lab[r.dataset.k]+"時間目"});
  $("kWarn").textContent=!K.slots.some(s=>s.lesson)?"授業のコマが1つ以上いります":K.slots.some(s=>!s.days.length)?"曜日が1つも選ばれていないコマがあります":bad.size?"赤いところの時刻が、逆か重なっています":"";
  $("kSave").disabled=!!$("kWarn").textContent;
}
// 夏休み、冬休み、春休みは欄を先に並べる。入れかけの日付は、描き直しても残す
function vacPane(){
  const y=S.vy,now=fyOf(TODAY),slots=LONG(y),used=slots.map(longAt);
  const inp=(id,v,label)=>`<input id="${id}" data-vd="${id}|${y}" type="date" aria-label="${label}" style="width:160px" value="${esc(S.vd[id+"|"+y]??v)}">`;
  const span=v=>`${toD(v[1]).getFullYear()}年${mdw(v[1])} – ${mdw(v[2])}`,del=i=>`<button class="btn icon danger" data-vdel="${i}" aria-label="${esc(D.vac[i][0])}を削除">${ic.x}</button>`;
  const rest=D.vac.map((v,i)=>[v,i]).filter(([,i])=>!used.includes(i));
  return`<h2>長期休業・休みの日</h2><p>日付を入れて「反映する」を押すと、その期間の平日が「休み」になり、時数に数えません。あとから日付を直すときも同じです。</p>
    <div class="pre">${[now-1,now,now+1].map(n=>`<button class="btn on num" data-vy="${n}" aria-pressed="${n==y}">${n}年度</button>`).join("")}</div>
    <div>${slots.map(([n,,,,when],k)=>{const i=used[k],v=D.vac[i];return`<div class="kr num"><b class="nm">${n}<small class="when">${when}</small></b>${inp(`vs${k}a`,v?.[1]||"",n+"のはじめの日")}<span>–</span>${inp(`vs${k}b`,v?.[2]||"",n+"の終わりの日")}${v?del(i):'<span class="gap"></span>'}</div>`}).join("")}</div>
    <p class="warn" id="vsWarn" role="alert"></p><div class="acts"><button class="btn main" data-a="vApply">反映する</button></div>
    <h3>ほかの休み</h3>${rest.length?`<div>${rest.map(([v,i])=>`<div class="kr num"><b class="nm">${esc(v[0])}</b><span>${span(v)}</span>${del(i)}</div>`).join("")}</div>`:""}
    <div class="kr"><input id="vN" data-vd="vN|" class="nm" aria-label="名前" placeholder="名前(例: 秋休み)" value="${esc(S.vd["vN|"]??"")}"><input id="vA" data-vd="vA|" type="date" aria-label="はじめの日" style="width:160px" value="${esc(S.vd["vA|"]??"")}"><span>–</span><input id="vB" data-vd="vB|" type="date" aria-label="終わりの日" style="width:160px" value="${esc(S.vd["vB|"]??"")}"><button class="btn main" data-a="vAdd">足す</button></div><p class="warn" id="vWarn" role="alert"></p>
    <p>1日だけの休みや、休みの中の出校日は、1週間表示の日付を押して変えます。カレンダーに祝日や「振替休日」「振替休業日」があれば、その平日は自動で休みになります。</p>`;
}
export function settings(){
  let h="";
  if(S.pane=="koma")h=`<h2>コマ割り</h2><p>時刻の順に自動で並びます。授業の番号も自動でつきます。</p><div>${number(copy(K.slots)).map(s=>`<div class="kr" data-k="${s.id}">
    <div class="seg"><button data-kind="1" aria-pressed="${s.lesson}">授業</button><button data-kind="0" aria-pressed="${!s.lesson}">授業以外</button></div>
    ${s.lesson?`<span class="nm num" data-num>${s.label}時間目</span>`:`<input class="nm" data-kf="name" aria-label="名前" placeholder="名前" value="${esc(s.name)}">`}
    <input type="time" data-kf="start" aria-label="開始" value="${s.start}"><span>–</span><input type="time" data-kf="end" aria-label="終了" value="${s.end}">
    <div class="days">${ALL.map(d=>`<button data-kd="${d}" aria-pressed="${s.days.includes(d)}" aria-label="${WD[d]}曜にある">${WD[d]}</button>`).join("")}</div>
    <button class="btn icon danger" data-a="kDel" aria-label="${esc(full(s))}を削除">${ic.x}</button></div>`).join("")}</div>
    <div class="acts"><button class="btn" data-a="kAdd1">${ic.plus}授業を足す</button><button class="btn" data-a="kAdd0">${ic.plus}授業以外を足す</button></div>
    <div class="foot">${fromRow(K)}<span class="warn" id="kWarn" role="alert"></span><span class="grow"></span><button class="btn main" id="kSave" data-a="kSave">このコマ割りを使う</button></div>`;
  const fy=S.hy||fyOf(TODAY),sk=senkaOf(fy),live=Object.entries(D.subs).filter(([,u])=>!u.del);
  if(S.pane=="kyoka")h=(sk||senkaOf(fyOf(TODAY)+1)?senPane(live.filter(([,u])=>u.sen)):"")+`<h2>${sk?"そのほかの教科":"教科"}</h2><p>色のところを押すと、色と名前を変えられます。自分で足した教科は、そこから削除もできます。使わない教科は選ぶ画面に出ません。</p><div>${live.filter(([n,u])=>!u.sen&&!(sk&&COURSE(n))).map(([n,u])=>`<div class="sr ${u.off?"off":""} ${n in SUBS()?"":"own"}"><button data-hue="${esc(n)}" aria-label="${esc(sname(n))}の色と名前を変える">${chip([{s:n,r:"1"}])}</button>
    ${n=="その他"?`<p>書いた名前ごとに数えます</p>`:`<select data-to="${esc(n)}" aria-label="${esc(sname(n))}の時数の数え先"><option value="">${esc(sname(n))}として数える</option><option value="-" ${u.to=="-"?"selected":""}>時数に数えない</option>${Object.keys(D.subs).filter(x=>x!=n&&x!="その他"&&!D.subs[x].to&&(usable(x,fy)||u.to==x)).map(x=>`<option value="${esc(x)}" ${u.to==x?"selected":""}>${esc(sname(x))}に数える</option>`).join("")}</select>`}
    ${n in SUBS()?"":`<button class="btn" data-hue="${esc(n)}" aria-label="${esc(sname(n))}の名前を変える、削除する">名前・削除</button>`}<button class="btn on" data-use="${esc(n)}" aria-pressed="${!u.off}">${u.off?"使わない":"使う"}</button></div>`).join("")}</div>
    <div class="acts"><input id="newSub" aria-label="足す教科の名前" placeholder="足す教科の名前"><button class="btn main" data-a="subAdd">足す</button></div>`;
  if(S.pane=="kihon"){const sl=number(copy(version(D.plans,B.from).slots)).filter(s=>s.lesson);
    h=`<h2>基本時間割</h2><p>押して教科を選びます。日課変更で直した日は、そのまま残ります。</p><div class="bt num"><span></span>${ALL.map(d=>`<b>${WD[d]}</b>`).join("")}${sl.map(s=>`<b>${s.label}</b>${ALL.map(d=>s.days.includes(d)?`<button data-bt="${d}|${s.id}" aria-label="${WD[d]}曜 ${s.label}時間目">${chip(parse(B.t[d]?.[s.id]||"空き"))}</button>`:'<div class="none"></div>').join("")}`).join("")}</div>
    <div class="foot">${fromRow(B)}<span class="grow"></span><button class="btn main" data-a="bSave">この時間割を使う</button></div>`}
  if(S.pane=="yasumi")h=vacPane();
  if(S.pane=="cal")h=`<h2>カレンダー</h2><p>${D.cals.length?"":"同期すると、スプレッドシートで「読む」に印をつけたGoogleカレンダーが、ここに並びます。"}共有してもらったカレンダーも並びます。アプリからGoogleカレンダーは書き換えません。</p><div>${D.cals.map(c=>`<div class="kr" data-c="${c.id}"><button class="dot" data-chue="${c.id}" style="--h:${+c.h}" aria-label="${esc(c.name)}の色を変える"></button><b class="nm">${esc(c.name)}</b>
    <select data-ck="${c.id}" aria-label="${esc(c.name)}の種類" style="width:116px">${["行事","予定","期限","祝日",...Object.keys(TK)].map(k=>`<option ${c.kind==k?"selected":""}>${k}</option>`).join("")}</select>
    <button class="btn on" data-cs="sync" aria-pressed="${c.sync}">${c.sync?"同期する":"同期しない"}</button><button class="btn on" data-cs="show" aria-pressed="${c.sync&&c.show}" ${c.sync?"":"disabled"}>${c.show?"表示する":"表示しない"}</button></div>`).join("")}</div>
    <p>「祝日」のカレンダーにある平日は、自動で休みになります。「学級締切」「分掌締切」の予定は、日付を締め切りとして「やること」に並びます。行事・連絡の欄とPDFには出ません。</p><p>「表示しない」は画面から隠すだけです。「同期しない」にすると、受け取った予定も使わなくなります。</p>`;
  if(S.pane=="hoka"){const y=S.hy||fyOf(TODAY),e=yearOf(y),{klass}=e,ns=Object.keys(D.subs).filter(s=>s!="その他"&&!D.subs[s].del&&(usable(s,y)||D.subs[s].tm||D.subs[s].sp)),pick=(at,on)=>`<div class="pick">${ns.map(s=>`<button class="btn on" ${at} data-tn="${esc(s)}" aria-pressed="${!!on(D.subs[s])}">${esc(sname(s))}</button>`).join("")}</div>`;
    h=`<h2>そのほか</h2><h3>担任の学年と学級</h3><div class="pre">${[0,1].map(i=>fyOf(TODAY)+i).map(n=>`<button class="btn on num" data-hy="${n}" aria-pressed="${n==y}">${n}年度</button>`).join("")}</div><div class="pre">${grades("data-grade",gradeOn(e),"btn on")}</div><input id="klass" aria-label="学級の名前" placeholder="PDFの右上にのせる名前(例: 2年1組)" value="${esc(klass)}">
    <h3>T2で入る</h3><p>T2として入る教科を押して選びます。時間割で太い枠と「T2」の印がつきます。</p>${pick('data-tm="T2"',u=>u.tm=="T2")}
    ${exPane(y)}
    <h3>特別支援学級の子が入る</h3><p>入る教科を押して選びます。備考欄の1行目に「特」が出て、書いた文字はその下に並びます。入らない日は、備考を開いて消せます。</p>${pick('data-sp="1"',u=>u.sp)}
    <h3>テーマ</h3><div class="acts"><button class="btn" data-a="theme">ライトとダークを切り替える</button></div>`}
  if(S.pane=="data"){const y=fyOf(TODAY),o=oldest(),old=o&&fyOf(o)<y-1?fyOf(o):0,ok=old&&S.saved.includes(old);
    h=`<h2>データ</h2><p>入力した内容は、この端末の中に保存しています。</p><h3>バックアップ</h3><p>すべての記録を1つのファイルにします。読み込むと、同じ場所は新しいほうを残して合わせます。ファイルには書いた備考がそのまま入るので、置き場所に気をつけてください。</p>
    <div class="acts"><button class="btn" data-a="bkOut">書き出す</button><button class="btn" data-a="bkIn">読み込む</button></div>
    ${cfg?`<h3>同期</h3><p>この端末は、自分のスプレッドシートに登録してあります(${cfg.role=="rw"?"読み書き":"閲覧のみ"})。</p><div class="acts"><button class="btn" data-a="leave">この端末の登録をやめる</button></div>`:""}
    <h3>古い年度の記録</h3><p class="num">${y}年度と${y-1}年度の記録は残します。${old?`${old}年度の記録があります。PDFを保存してから消せます。`:"それより前の記録はありません。"}</p>
    ${old?`<div class="acts num"><button class="btn" data-a="oldPdf">${old}年度のPDFを作る</button><button class="btn danger" data-a="purge" ${ok?"":"disabled"}>${old}年度の記録を消す</button></div>`:""}
    <h3>この端末から手帳を消す</h3><p>PCを返すときや、買いかえるときに使います。消えるのはこの端末の中だけで、スプレッドシートの記録と、ほかの端末は変わりません。</p><div class="acts"><button class="btn danger" data-a="wipe">この端末から全部消す</button></div>`}
  if(S.pane=="help")h=`<h2>ヘルプ</h2><p>同期で次の表示が出たときは、こうしてください。書いた内容はこの端末に残っているので、そのままで大丈夫です。</p>
    <h3>「混み合っています」</h3><p>6分ほど待ってから、1台の端末だけで同期してください。前の同期が、Google側でまだ終わっていないことがあるようです。</p>
    <h3>「通信がありません」「スプレッドシートにつながりませんでした」</h3><p>電波のある所で、少し待ってからもう一度押してください。続くときは、ウェブアプリのデプロイを確かめてください。</p>
    <h3>「通信が重なりました」</h3><p>そのまま、もう一度押してください。</p>
    <h3>「端末の時計がずれています」</h3><p>端末の設定で、日付と時刻を自動にしてください。</p>
    <h3>「この端末は登録されていません」</h3><p>スプレッドシートの「週案手帳」メニューから端末を追加して、新しい登録コードで登録し直してください。コードは10分で切れます。</p>
    <h3>直らないとき</h3><p>出た文をそのまま控えて、作者に声をかけてください。</p>`;
  if(S.pane=="lic")h=`<h2>この手帳について</h2><p>この手帳は、AIの力を借りて制作したものです。</p><h3>ご利用にあたって</h3><p>どうぞご自由にお使いください。<br>ご自身が使いやすいように手を加えることも歓迎です。<br>ただし、ほかの方に配布する際は、トラブル防止のため、事前に作者までお声かけください。</p><h3>お願い</h3><p>作者は、ソフトウェア開発の専門家ではありません。<br>ときどきアプリが機嫌を損ねることもあるかもしれませんので、大切な記録は別途控えを残しておくことをおすすめします。</p><p>なお、不具合やデータの消失など、本アプリの利用によって生じた損害については、作者は責任を負いかねます。あらかじめご了承ください。</p><h3>おわりに</h3><p>日々の仕事を、少しでも楽に、少しでも快適に。</p><p>この手帳が、先生方の毎日の小さな助けになれば幸いです。</p>`;
  return`<div class="set"><nav aria-label="設定">${Object.entries(PANES).map(([k,n])=>`<button data-pane="${k}" aria-current="${S.pane==k}">${n}</button>`).join("")}</nav><div class="pane">${h}</div></div>`;
}
export function pdf(){
  return`<div class="pdf"><div class="tools"><button class="btn main" data-a="pdfWeek">この週を${SHARE?"共有する":"保存する"}</button><button class="btn" data-a="pdfYear">年度をまとめて</button><p>A4縦。タスクと緊急欄は載りません。</p></div><div class="stage"><canvas id="paper" role="img" aria-label="PDFの見本"></canvas></div></div>`;
}
// 見本。画面の細かさに合わせて描く
export function paint(){
  const c=$("paper");if(!c)return;const b=c.parentNode,k=Math.min(b.clientWidth/PAGE.w,b.clientHeight/PAGE.h),z=k*(devicePixelRatio||1);
  c.width=PAGE.w*z;c.height=PAGE.h*z;c.style.width=PAGE.w*k+"px";c.style.height=PAGE.h*k+"px";
  const x=c.getContext("2d");x.setTransform(z,0,0,z,0,0);drawWeek(x,weekData(mon(S.date)));
}

export function head(){
  $("here").innerHTML=S.edit?"":here();$("here").classList.toggle("off",S.edit||!["week","day"].includes(S.mode));
  const M=S.mode,w=M=="week"||M=="pdf",m=mon(S.date),dk=document.body.dataset.appTheme=="dark",main=M=="week"||M=="day";
  $("hd").className=S.edit?"edit":M=="month"?"mon":"";
  const mo=M=="month";
  const nav=`<button class="btn icon" data-a="prev" aria-label="${mo?"前の月":"前へ"}">${ic.l}</button><h1 class="num">${!mo&&yearSeen()!=fyOf(TODAY)?`<small>${yearSeen()}年度</small>`:""}${mo?ym(S.month):w?`${md(m)} – ${md(add(m,6))}`:S.edit?mdw(S.date):`<button data-menu="${S.date}" aria-label="${mdw(S.date)} 授業日と休みの切り替え">${mdw(S.date)}</button>`}</h1><button class="btn icon" data-a="next" aria-label="${mo?"次の月":"次へ"}">${ic.r}</button>${mo?`<button class="btn" data-a="thisMonth">今月</button>`:""}`;
  $("hd").innerHTML=S.edit?`${nav}<div><p><b>日課を変更中</b></p><p>${S.held?"入れ替え先のコマを押してください":"短く押す:教科を変える 長く押す:入れ替え"}</p></div><span class="grow"></span>
    ${S.held?`<button class="btn" data-a="unhold">選ぶのをやめる</button>`:""}<button class="btn" data-a="undo" ${S.undo.length?"":"disabled"} aria-label="元に戻す">${ic.undo}<span class="wide">元に戻す</span></button><button class="btn" data-a="reset">基本に戻す</button><button class="btn main" data-a="editEnd">終わる</button>`
  :`<div class="seg"><button data-a="week" aria-pressed="${M=="week"}">1週間</button><button data-a="day" aria-pressed="${M=="day"}">1日</button></div>${main||M=="pdf"||mo?nav:`<h1>${M=="set"?"設定":M=="duty"?"分掌":"年間時数"}</h1>`}${main?`<button class="btn" data-a="today">今日</button><span class="grow wide">${here()}</span><span class="grow slim"></span><button class="btn" data-a="edit">${ic.swap}日課変更</button>`:`<span class="grow"></span>`}
    ${mo?"":`<button class="btn" data-a="pdf" aria-label="週案をPDFにする">PDF</button>`}<button class="btn" data-a="sync" aria-label="同期">${ic.sync}<span class="wide">同期</span></button>
    <button class="btn icon" data-a="theme" aria-label="${dk?"ライト":"ダーク"}にする">${dk?ic.sun:ic.moon}</button><button class="btn icon" data-a="more" aria-label="メニュー${S.update?" 新しい版があります":""}">${ic.more}${S.update?"<u class=\"new\"></u>":""}</button>`;
  fitHead();
}
export function urgent(){
  const u=D.urgent,f=$("ur");f.hidden=!["week","day"].includes(S.mode);f.style.display=f.hidden?"none":"";f.className=u.length?"on":"";
  f.innerHTML=`<b class="num">緊急${u.length?" "+u.length:""}</b><div>${u.map(t=>`<button class="tk" data-urg="${t.id}"><span class="box">${ic.chk}</span><span>${esc(t.title)}</span></button>`).join("")||'<p class="none">急ぎの用件はありません</p>'}</div><button class="btn icon add" data-a="addUrg" aria-label="緊急タスクを追加">${ic.plus}</button>`;
  const n=f.querySelector("p.none");if(n)n.style.background="none";
}
// 開いていた備考のコマが、ほかのタブでなくなっていたら閉じる
const memoLost=()=>{const[d,s]=S.memo.split("|"),q=slotAt(d,s);return!q||!has(q,d)};
let last;
export function draw(){
  if(S.memo&&memoLost())S.memo=S.from=null;
  const v=S.mode+S.pane+!!S.memo,sc=v==last?[...document.querySelectorAll(".week,.col,.sc,.pane")].map(e=>e.scrollTop):[];last=v;
  document.body.classList.toggle("editing",S.edit);
  document.body.style.paddingBottom=["week","day"].includes(S.mode)?"":"10px";
  head();urgent();
  $("mn").innerHTML=S.mode=="week"?week():S.mode=="day"?`<div class="day">${dayCol()}<div class="right">${S.memo?memo():agenda()+tasks()}</div></div>`:S.mode=="month"?month():S.mode=="hours"?hoursView():S.mode=="duty"?duties():S.mode=="pdf"?pdf():settings();
  fit();if(S.mode=="pdf")paint();if(S.mode=="set"&&S.pane=="koma")komaCheck();
  document.querySelectorAll(".week,.col,.sc,.pane").forEach((e,i)=>e.scrollTop=sc[i]||0);
}

let tt;
export function toast(t,undo,label="取り消す"){
  clearTimeout(tt);const e=$("toast");e.innerHTML=`<span>${esc(t)}</span>${undo?`<button>${label}</button>`:""}`;e.hidden=false;
  if(undo)e.lastChild.onclick=()=>{e.hidden=true;undo();flush();draw()};
  tt=setTimeout(()=>e.hidden=true,undo?6000:3000);
}
export const close=()=>{$("ov").hidden=true;$("ov").innerHTML="";behind(false);queueMicrotask(()=>S.beat?.())};
// シートの裏は、キーボードでも触れないようにする
const behind=v=>["hd","here","mn","ur"].forEach(i=>$(i).inert=v);
export function sheet(h){$("toast").hidden=true;behind(true);$("ov").innerHTML=`<div class="sheet" role="dialog" aria-modal="true">${h}</div>`;$("ov").hidden=false;shrink($("ov"))}
export const top_=t=>`<h2><span>${t}</span><button class="btn icon" data-a="close" aria-label="閉じる">${ic.x}</button></h2>`;

// 日付を押したとき: 授業日と休みの切り替え
export const WHY=["振替休業","祝日","休校(台風など)","学級閉鎖","そのほか"];
export function dayMenu(d){
  const x=status(d),we=[0,6].includes(dow(d)),on=x.t=="on",o=D.day[d];
  sheet(top_(mdw(d))+`<button class="btn main" data-open="${d}">この日の1日表示を開く</button>
  <div class="pre"><button class="btn" data-st="on" aria-pressed="${on}">授業日</button><button class="btn" data-st="off" aria-pressed="${!on}">${we?"授業なし":"休み"}</button></div>
  ${on&&we?`<p class="lab">使う時間割</p><div class="pre"><button class="btn" data-like="0" aria-pressed="${!x.like}">空き</button>${ALL.map(i=>`<button class="btn" data-like="${i}" aria-pressed="${x.like==i}">${WD[i]}曜</button>`).join("")}</div>`:""}
  ${x.t=="off"?`<p class="lab">理由</p><div class="pre">${WHY.map(w=>`<button class="btn" data-why="${w}" aria-pressed="${x.why==w}">${w}</button>`).join("")}</div>`:""}
  <p class="lead">${x.auto?`${x.auto}の「${esc(x.why)}」から自動で休みにしています。`:""}${on?"":"休みの日は時数に数えません。書いた備考は消えずに残ります。"}</p>`);
  $("ov").dataset.d=d;
}
export function setDay(d,v){
  const we=[0,6].includes(dow(d));
  // ふだんどおりの状態なら上書きを消す。自動の休みを授業日にするときは残す
  delete D.day[d];
  if(!(v.t=="off"&&we)&&(v.why||status(d).t!=v.t))D.day[d]=v.t=="off"&&!v.why?{...v,why:WHY[0]}:v;
  if(status(d).t!="on"&&S.memo?.startsWith(d+"|"))S.memo=S.from=null;
  flush();draw();dayMenu(d);
}

// 日課変更
export const snap=()=>{S.undo.push(JSON.stringify([D.ch,D.notes,D.nosp]));if(S.undo.length>50)S.undo.shift()};
export const undo=()=>{const u=S.undo.pop();if(u)[D.ch,D.notes,D.nosp]=JSON.parse(u);S.held=null;flush()};
export function swap(a,b){
  const[d1,s1]=a.split("|"),[d2,s2]=b.split("|"),x=get(d1,s1),y=get(d2,s2),n1=note(d1,s1),n2=note(d2,s2),z1=D.nosp[a],z2=D.nosp[b];
  snap();delete D.nosp[a];delete D.nosp[b];if(z2)D.nosp[a]=1;if(z1)D.nosp[b]=1;D.ch[a]=y;D.ch[b]=x;setNote(d1,s1,n2);setNote(d2,s2,n1);S.held=null;flush();draw();toast("備考ごと入れ替えました",undo);
}
export const PRE={"1":["1"],"1/2 + 1/2":["1/2","1/2"],"1/3 + 2/3":["1/3","2/3"],"2/3 + 1/3":["2/3","1/3"],"1/3 ずつ":["1/3","1/3","1/3"]};
export let P;
export function picker(k,base){P={k,base,i:0,ps:copy(base?parse(B.t[k.split("|")[0]]?.[k.split("|")[1]]||"空き"):get(...k.split("|")))};drawP()}
export function drawP(){
  const[d,s]=P.k.split("|"),rs=P.ps.map(p=>p.r).join(),one=P.ps.length==1,oth=P.ps[P.i].s=="その他";
  const fy=P.base?fyOf(add(B.from,3)):fyOf(d),m=exFor(fy,P.ps),on=!!yearOf(fy).ex?.on&&P.ps[0].s!="下校";
  const q=P.base?number(copy(version(D.plans,B.from).slots)).find(x=>x.id==s):slotAt(d,s);
  // 交換のあり/なしは見出しの所に置く(横向きは横、縦向きは下の段)
  const title=`${P.base?WD[d]+"曜":mdw(d)} ${q.label}時間目`,with_=!!m&&m.to!="-",tb=(v,t)=>`<button class="btn on" data-tmp="${v}" aria-pressed="${with_==!!v}">${t}</button>`;
  sheet((on?top_(title).replace("<h2>",'<h2 class="exh">').replace("<button",`<div class="extg"><b>${exArrow}${P.base?"交換":"臨時交換"}</b>${tb(1,"あり")}${tb(0,"なし")}</div><button`):top_(title))+
  `<div class="pre">${Object.entries(PRE).map(([n,r])=>`<button class="btn num" data-pre="${n}" aria-pressed="${r.join()==rs}">${n=="1"?"分けない":n}</button>`).join("")}</div>
  ${one?"":`<div class="parts">${P.ps.map((p,i)=>`<button data-part="${i}" aria-pressed="${i==P.i}" style="flex:${p.r=="2/3"?2:1} 1 0">${chip([p])}</button>`).join("")}</div><p class="lead">枠を選んでから教科を押します。合計はいつも1コマです。</p>`}
  ${oth?`<input id="other" aria-label="その他の名前" placeholder="名前を書く(例: 集会)" value="${esc(P.ps[P.i].n||"")}">`:""}
  ${on&&with_?exPick(m,P.base):""}
  ${!one||oth||m?`<button class="btn main" data-a="pOk">決定</button>`:""}
  ${senkaOf(fy)&&!Object.keys(D.subs).some(n=>D.subs[n].sen&&!D.subs[n].off)?'<p class="lead">受け持ちは、設定の「教科」で追加すると、ここに並びます。</p>':""}
  <div class="subs">${[...Object.keys(D.subs).filter(n=>usable(n,fy)).sort((a,b)=>!!D.subs[b].sen-!!D.subs[a].sen),"空き",...(one?["下校"]:[])].map(n=>`<button data-sub="${esc(n)}" aria-label="${esc(sname(n))}">${chip([{s:n,r:"1"}])}</button>`).join("")}</div>`);
}
// 交換のコマの「この時間の自分」。設定の行き先のほか、どの教科も選べる
function exPick(m,base){
  const main=[...m.opts,"空き"],rest=Object.keys(D.subs).filter(n=>n!="その他"&&!main.includes(n)&&(!D.subs[n].off||n==m.to)),other=rest.includes(m.to);
  const b=(v,t)=>`<button class="btn on" data-exx="${esc(v)}" aria-pressed="${m.to==v}">${t}</button>`;
  return`<div class="exp"><p>${exArrow}<b>この時間の自分</b><small>${base?"毎週":"この日だけ"}${m.who?`・相手: ${esc(m.who)}`:""}</small></p><div class="pre">${main.map(v=>b(v,esc(sname(v)))).join("")}
    <select id="exsel" class="${other?"on":""}" aria-label="ほかの教科"><option value="">ほかの教科…</option>${rest.map(n=>`<option value="${esc(n)}" ${n==m.to?"selected":""}>${esc(sname(n))}</option>`).join("")}</select></div></div>`;
}
export function commit(){
  const v=P.ps.map(p=>p.s=="その他"?{...p,n:(p.n||"").trim()||"その他"}:p),[d,s]=P.k.split("|");
  $("toast").hidden=true;
  if(P.base){(B.t[d]??={})[s]=v;B.ed=true}else{snap();D.ch[P.k]=v;delete D.nosp[P.k];flush()}
  close();draw();
}

// 追加
export let A;
export const chips=(at,list,cur)=>`<div class="pre">${list.map(([n,v])=>`<button class="btn" data-${at}="${v}" aria-pressed="${v==cur}">${n}</button>`).join("")}</div>`;
export function addSheet(g,t){
  A={g,due:t?t.due||"":TODAY,id:t?.id};
  sheet(top_(t?"やることを直す":g=="緊急"?"緊急タスクを追加":"やることを追加")+`<input id="newT" aria-label="内容" placeholder="${g=="緊急"?"例: 保護者へ電話":"例: プリントを印刷"}" enterkeyhint="done" value="${esc(t?.title||"")}">
  ${g=="緊急"?"":chips("grp",[["学級","学級"],["校務分掌","校務分掌"]],g)+chips("due",[["今日まで",TODAY],["明日まで",add(TODAY,1)],[dow(TODAY)%6>4||!(dow(TODAY)%6)?"次の金曜まで":"金曜まで",add(mon(TODAY),[0,5,6].includes(dow(TODAY))?11:4)],["1週間後",add(TODAY,7)],["期限なし",""]],A.due)+`<div class="acts"><input id="dueD" type="date" aria-label="期限の日付" value="${A.due}">${t?`<button class="btn danger" data-a="taskDel">削除</button>`:""}</div>`}
  ${t&&g=="校務分掌"&&S.mode!="duty"?`<button class="btn" data-card="${esc(t.id)}">カードを見る</button>`:""}<button class="btn main" data-a="saveT">${t?"保存":"追加する"}</button>`);
  if(!t)$("newT").focus();
}
export function saveT(){
  const v=$("newT").value.trim();if(!v){$("newT").focus();return}
  if(A.g=="緊急")D.urgent.push({id:uid("u"),title:v});
  else{let t=D.tasks.find(x=>x.id==A.id);
    if(!t)D.tasks.push(t={id:uid("t"),done:false});
    Object.assign(t,{group:A.g,title:v,due:A.due||null})}
  flush();close();draw();
}
// カレンダーから来た締め切りは、手帳では書き換えない。Googleカレンダーのその日を開く
export function taskSheet(id){
  const t=findTask(id);if(!t)return;
  if(!t.ks)return addSheet(t.group,t);
  const[y,m,d]=t.due.split("-").map(Number);
  sheet(top_("締め切りの予定")+`<p><b>${esc(t.title)}</b><br><span class="num">${mdw(t.due)}${t.time?" "+t0(t.time):""} ・ ${t.group}</span></p>
  <p class="lead">Googleカレンダーの予定です。日時や題名を直すとき、消すときは、カレンダーで行ってから、手帳の「同期」を押してください。</p>
  <a class="btn main" href="https://calendar.google.com/calendar/r/day/${y}/${m}/${d}" target="_blank" rel="noopener">Googleカレンダーでこの日を開く</a>${t.group=="校務分掌"&&S.mode!="duty"?`<button class="btn" data-card="${esc(t.id)}">カードを見る</button>`:""}`);
}
export function evSheet(e){
  A={ev:e?.id};e??={title:"",date:S.date,time:""};
  sheet(top_(A.ev?"予定を直す":"予定を追加")+`<input id="evT" aria-label="予定の内容" placeholder="例: 歯医者" value="${esc(e.title)}"><div class="acts"><input id="evD" type="date" aria-label="日付" value="${e.date}"><input id="evH" type="time" aria-label="時刻(なくてもよい)" value="${e.time}"></div>
  <p class="lead">時刻は空のままでもかまいません。この予定はアプリの中だけに残り、Googleカレンダーには登録しません。</p><div class="acts">${A.ev?`<button class="btn danger" data-a="evDel">削除</button>`:""}<button class="btn main" style="flex:1" data-a="evSave">${A.ev?"保存":"追加する"}</button></div>`);
  if(!A.ev)$("evT").focus();
}
export function syncSheet(){
  if(S.demo)return sheet(top_("同期")+`<p>見本では同期できません。</p>`);
  if(busy)return sheet(top_("同期")+`<button class="btn main" id="syB" data-a="syncGo" disabled>同期する</button><p id="syN" class="num" role="status">${busy}</p>`);
  if(!cfg)return joinSheet();
  const n=pending(),at=cfg.at&&new Date(cfg.at).toLocaleString("ja-JP",{month:"numeric",day:"numeric",hour:"numeric",minute:"2-digit"});
  sheet(top_("同期")+`<p class="num">${cfg.role=="rw"?`まだ送っていない変更 <b>${n}件</b>`:"この端末は閲覧のみです。受け取るだけで、ここで書いた内容は送りません。"}<br>最後の同期 ${at||"まだ"}</p><p class="lab">カレンダーを受け取る期間</p><div class="pre">${["1週間","1か月","年間"].map(r=>`<button class="btn on" data-rg="${r}" aria-pressed="${D.range==r}">${r}</button>`).join("")}</div>
    <button class="btn main" id="syB" data-a="syncGo">同期する</button><p id="syN" class="num" role="status"></p>`);
}

// この端末を、自分のスプレッドシートに登録する
export function joinSheet(){
  sheet(top_("同期をはじめる")+`<p>自分のスプレッドシートのメニュー「週案手帳」→「3. 端末を追加」で出る登録コードを、貼り付けてください。</p><textarea id="syC" rows="4" aria-label="登録コード" placeholder="SB1.…" autocapitalize="off" autocorrect="off" spellcheck="false"></textarea><button class="btn main" id="syB" data-a="joinGo">登録して同期する</button><p id="syN" role="status"></p><p class="lead">入力した内容は、同期しなくても、この端末の中に残ります。</p>`);
}
export function openMemo(k){
  const[d,s]=k.split("|"),sl=slotsOf(d);if(!has(sl.find(x=>x.id==s),d))return;
  if(S.mode=="week")S.from="week";S.mode="day";S.date=d;S.memo=k;$("toast").hidden=true;draw();
  const t=$("memoText");t.focus({preventScroll:true});t.setSelectionRange(t.value.length,t.value.length);
}
export function step(n){
  const[d,s]=S.memo.split("|"),sl=slotsOf(d),l=sl.filter((q,i)=>has(q,d)&&!gone(d,sl,i)),q=l[l.findIndex(x=>x.id==s)+n];if(q)openMemo(d+"|"+q.id);
}
export const go=n=>{if(S.mode=="month")S.month=addMonth(S.month,n);else S.date=add(S.date,S.mode=="day"?n:n*7);S.memo=S.held=null;draw()};
export const mode=m=>{S.mode=m;S.memo=S.from=S.held=null;draw()};
