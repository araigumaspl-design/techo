// 操作と起動
import{ALL,TODAY,D,S,SUBS,uid,copy,esc,add,dow,md,mon,fyOf,WD,tick,freeze,past,slotsOf,slotNow,slotNext,badTimes,toggleTask,findTask,has,gone,get,note,setNote,history,status,LONG,longAt,sname,yearOf,setYear,version,weekData,weeksOf,yearSeen,moveSub,senkaOf,senName,exFor,exText,hot}from"./model.js";
import{open,flush,merge,purge,oldest,backup,readBackup,pending,wipe}from"./store.js";
import{cfg,busy,ready as syncReady,register,sync,forget}from"./sync.js";
import{$,SHARE,K,B,P,A,openSet,komaCheck,head,here,grades,gradeSet,goalPaint,draw,fit,paint,chip,toast,close,sheet,top_,dayMenu,setDay,snap,undo,swap,PRE,picker,drawP,commit,addSheet,saveT,taskSheet,evSheet,syncSheet,joinSheet,openMemo,step,go,mode,monthDay,N,senSheet,senPaint}from"./view.js";
import{buildPdf}from"./pdf.js";

let typing,ready,job,bk,mine=false;
const taken=n=>["空き","下校"].includes(n)||n.startsWith("その他")||Object.keys(D.subs).some(k=>!D.subs[k].del&&sname(k)==n);
// 削除。記録から参照されるので、中身は残して隠す
function drop(id){const before={...D.subs[id]};Object.assign(D.subs[id],{off:true,del:1});flush();close();draw();toast("削除しました。入力ずみの週案は残ります",()=>D.subs[id]=before)}
// 教科の名前の欄を読む。idは変えないので、過去の週案もそのままつながる
function rename(){
  const e=$("ren");if(!e)return;const id=e.dataset.id,n=e.value.trim();
  if(!n||n==sname(id))return;if(taken(n)){toast("その名前はもう使われています");return false}
  D.subs[id].n=n;
}
// 選べる年度: 記録のある年度から、来年度まで
const years=()=>{const y=fyOf(TODAY),o=oldest(),a=Math.min(o?fyOf(o):y,y);return Array.from({length:y+2-a},(_,i)=>a+i)};

// ファイルを渡す。共有は押した直後でないと開けないので、作るのと渡すのを分ける
async function give({blob,name,fy,save}){
  const f=new File([blob],name,{type:blob.type});
  if(SHARE&&navigator.canShare({files:[f]})){try{await navigator.share({files:[f]})}catch(e){
    // 作るのに時間がかかると、押した直後とみなされず開けない。もう一度押してもらう
    if(e.name=="NotAllowedError"){ready={blob,name,fy,save};sheet(top_("できました")+`<button class="btn main" data-a="pdfGo">共有する</button>`)}else if(e.name!="AbortError")toast("共有できませんでした");return}}
  else{const a=document.createElement("a");a.href=URL.createObjectURL(f);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),6e4)}
  if(fy&&!S.saved.includes(fy)){S.saved.push(fy);try{localStorage.setItem(SAVED,JSON.stringify(S.saved))}catch{}}
  if(!save||!SHARE)toast(SHARE?"共有しました":"保存しました");
  if(!$("ov").hidden)close();if(fy)draw();
}
async function makePdf(weeks,name,fy){
  const me=job={},many=weeks.length>1;ready=null;
  if(many)sheet(top_("PDFを作っています")+`<div class="bar2"><i id="pB"></i></div><p id="pN" class="num" role="status">0 / ${weeks.length}枚</p><button class="btn main" id="pG" data-a="pdfGo" disabled>${SHARE?"共有する":"保存する"}</button><button class="btn" data-a="pdfStop">やめる</button>`);
  try{
    const blob=await buildPdf(weeks.length,i=>{if(job!=me)throw Error("stop");return weekData(weeks[i],fy)},(n,all)=>{if(many&&job==me&&$("pB")){$("pB").style.width=n/all*100+"%";$("pN").textContent=`${n} / ${all}枚`}});
    if(job!=me)return;
    if(!many)return give({blob,name});
    ready={blob,name,fy};$("pN").textContent=`できました(${weeks.length}枚、${(blob.size/1e6).toFixed(1)}MB)`;$("pG").disabled=false;
  }catch(e){if(job==me){console.error(e);close();toast("PDFを作れませんでした")}}
}
const yearPdf=y=>makePdf(weeksOf(y),`週案_${y}年度.pdf`,y);

// 教科交換の設定を書きかえる。前の年度と同じ中身を共有しないよう、写してから
const exYear=()=>S.hy||fyOf(TODAY),exEdit=f=>{const y=exYear(),e=copy(yearOf(y).ex||{on:false,w:[]});f(e);setYear(y,{ex:e})};
const newEx=take=>({id:uid("x"),n:"",give:[],take});
const useFrom=(list,v)=>{const i=list.findIndex(x=>x.from==v.from);if(i>=0)list[i]=v;else list.push(v);list.sort((a,b)=>a.from.localeCompare(b.from))};
const kAdd=l=>{const last=[...K.slots].sort((a,b)=>a.end.localeCompare(b.end)).pop(),t=(h,m)=>{const x=Math.min(h*60+m,1439);return String(x/60|0).padStart(2,0)+":"+String(x%60).padStart(2,0)},[h,m]=(last?.end||"08:00").split(":").map(Number);
  K.ed=true;K.slots.push({id:uid("s"),name:l?"":"新しい時間",lesson:l,start:t(h,m+5),end:t(h,m+(l?50:20)),days:[...ALL]});draw();const p=document.querySelector(".pane");p.scrollTop=p.scrollHeight};
const ACT={
  week(){mode("week")},day(){mode("day")},prev(){go(-1)},next(){go(1)},today(){S.date=TODAY;S.memo=S.held=null;draw()},here(){S.date=TODAY;mode("day")},
  duty(){close();mode("duty")},doneTog(){S.done=!S.done;draw()},doneTTog(){S.doneT=!S.doneT;draw()},
  taskDel(){const i=D.tasks.findIndex(x=>x.id==A.id);if(i<0)return close();const[t]=D.tasks.splice(i,1);flush();close();draw();toast("やることを削除しました",()=>D.tasks.splice(i,0,t))},
  theme(){const v=document.body.dataset.appTheme=="dark"?"light":"dark";document.body.dataset.appTheme=v;try{localStorage.setItem("planner-theme",v)}catch{}head()},
  edit(){S.edit=true;S.memo=null;S.undo=[];draw()},editEnd(){clearDrag();$("toast").hidden=true;S.edit=false;S.held=null;draw()},undo(){undo();draw()},
  reset(){sheet(top_("基本時間割に戻す")+`<p class="lead">教科だけが戻ります。備考は残ります。</p><div class="acts">${S.mode=="day"?`<button class="btn" style="flex:1" data-reset="day">${md(S.date)}だけ</button>`:""}<button class="btn main" style="flex:1" data-reset="week">${md(mon(S.date))}の週ぜんぶ</button></div>`)},
  sync(){syncSheet()},syncGo(){return doSync()},join(){joinSheet()},
  joinGo(){const c=$("syC").value.trim();if(!c)return $("syC").focus();return doSync(()=>register(c))},
  leave(){sheet(top_("この端末の登録をやめる")+`<p class="lead">この端末から同期できなくなります。入力した内容は残ります。スプレッドシートの「端末を失効させる」も行ってください。</p><button class="btn danger" data-a="leaveGo">登録をやめる</button>`)},
  async wipe(){await flush();const n=pending(),un=!cfg;sheet(top_("この端末から手帳を消す")+`${un?'<p class="warn">この端末は同期につないでいません。消すと元に戻せません。残したいものがあるときは、先に「書き出す」で控えを作ってください。</p>':cfg.role!="rw"&&n?`<p class="warn num">この端末は閲覧のみなので、ここで書いた${n}件は送られていません。消すと元に戻せません。</p>`:n?`<p class="warn num">まだ送っていない変更が${n}件あります。先に同期しないと、その分は元に戻せません。</p>`:"<p>この端末で書いた分は、すべて送りずみです。</p>"}<p class="lead">時間割、備考、予定、やること、同期の登録を、この端末から消します。スプレッドシートの記録は残ります。もう使わない端末は、スプレッドシートの「端末を失効させる」も行ってください。</p>
    ${n&&cfg?.role=="rw"?'<button class="btn main" data-a="sync">先に同期する</button>':""}<label for="wT">消してよければ「消す」と入れてください</label><input id="wT" autocomplete="off"><button class="btn danger" id="wB" data-a="wipeGo" disabled>この端末から全部消す</button>`)},
  async wipeGo(){if($("wT").value.trim()!="消す")return;if(busy)return toast("同期している途中です。終わってから、もう一度押してください");
    if(!await wipe())return toast("消せませんでした。もう一度押してください");try{localStorage.removeItem(SAVED)}catch{}location.reload()},
  async leaveGo(){await forget();close();draw()},
  pdf(){S.edit=false;mode("pdf")},pdfWeek(){const m=mon(S.date);return makePdf([m],`週案_${m}.pdf`)},
  pdfYear(){sheet(top_("年度をまとめてPDFにする")+`<p class="lead">1週間を1枚にして、4月から3月までを1つのファイルにします。</p><div class="pre">${years().map(y=>`<button class="btn main num" data-ypdf="${y}">${y}年度</button>`).join("")}</div>`)},
  pdfGo(){if(ready)give(ready)},pdfStop(){job=null;close()},
  more(){const y=yearSeen(),n=hot("校務分掌");sheet(top_("メニュー")+(S.update?`<button class="btn main" data-a="renew">新しい版に更新する</button>`:"")+`<div class="menu"><button class="btn" data-a="hours">年間時数</button><button class="btn" data-a="set">設定</button><button class="btn" data-a="month">月間カレンダー</button><button class="btn" data-a="duty" aria-label="分掌の締め切り${n?` 今日までか期限切れ${n}件`:""}">分掌${n?`<em class="cnt num">${n}</em>`:""}</button></div><p class="lab">見る年度</p><div class="pre">${years().map(n=>`<button class="btn num" data-fy="${n}" aria-pressed="${n==y}">${n}年度</button>`).join("")}</div>`)},
  async renew(){if(await flush()){mine=true;S.update.postMessage("go")}},
  async bkOut(){if(await flush())give({blob:new Blob([backup()],{type:"application/json"}),name:`週案手帳_${TODAY}.json`,save:true})},
  bkIn(){const f=document.createElement("input");f.type="file";f.accept=".json,application/json";f.onchange=async()=>{try{bk=readBackup(await f.files[0].text());
    sheet(top_("バックアップを読み込む")+`<p>${esc(new Date(bk.at).toLocaleString("ja-JP"))}に書き出したファイルです。</p><p>記録 ${bk.rows.length}件のうち、この端末にないか、この端末より新しいもの <b>${bk.fresh}件</b> を入れます。</p><button class="btn main" data-a="bkGo" ${bk.fresh?"":"disabled"}>読み込む</button>`)}catch(e){sheet(top_("読み込めませんでした")+`<p>${esc(e instanceof SyntaxError?"ファイルの形が違います":e.message)}</p>`)}};f.click()},
  async bkGo(){const n=await merge(bk.rows);bk=null;if(Object.keys(D.yr).length)first=false;S.undo=[];openSet();close();draw();if(n>=0)toast(`${n}件を読み込みました`)},
  oldPdf(){yearPdf(fyOf(oldest()))},
  purge(){const y=fyOf(oldest());sheet(top_(`${y}年度の記録を消す`)+`<p class="lead num">${y}年度までの時間割、備考、休みの日、予定、終わったタスクを、この端末から消します。元に戻せません。保存したPDFを開いて、中身を確かめてから進めてください。</p><button class="btn danger" data-a="purgeGo">${y}年度の記録を消す</button>`)},
  async purgeGo(){const y=fyOf(oldest()),n=await purge(`${y+1}-04-01`);S.undo=[];openSet();close();draw();if(n>=0)toast(`${y}年度の記録を消しました(${n}件)`)},
  init(){const y=yearSeen(),{start,init}=yearOf(y);sheet(top_(`使い始める前の時数(${y}年度)`)+`<p class="lead">年度の途中から使うときに、それまでに終わった時数を入れます。空のままなら0です。</p><div class="kr"><b class="nm">時間割から数え始める日</b><input id="iD" type="date" style="width:170px" min="${y}-04-01" max="${y+1}-03-31" value="${start||y+"-04-01"}"></div>
    <div class="ini">${Object.keys(D.subs).filter(n=>!D.subs[n].off&&n!="その他"&&D.subs[n].to!="-").map(n=>`<label>${esc(sname(n))}<input type="number" inputmode="decimal" min="0" step="any" data-ini="${esc(n)}" value="${(init||{})[n]||""}"></label>`).join("")}</div><button class="btn main" data-a="initGo">決定</button>`)},
  initGo(){const y=yearSeen(),o={...yearOf(y).init};document.querySelectorAll("[data-ini]").forEach(e=>{if(+e.value>0)o[e.dataset.ini]=+e.value;else delete o[e.dataset.ini]});const s=$("iD").value;setYear(y,{start:s>`${y}-04-01`&&s<=`${y+1}-03-31`?s:"",init:o});flush();close();draw()},
  start(){const y=fyOf(TODAY),g=+document.querySelector("[data-sg][aria-pressed=true]").dataset.sg;setYear(y,{grade:1,...gradeSet(g),goal:{},klass:$("sK").value.trim(),start:TODAY.slice(5)>"04-14"||TODAY.slice(5)<"04"?TODAY:"",init:{}});flush();first=false;close();openSet();const sk=senkaOf(y);S.pane=sk?"kyoka":"kihon";mode("set");toast(sk?"まず、受け持ちを追加してください":"まず、基本時間割を入れてください")},
  month(){close();if(S.mode!="month")S.month=S.date.slice(0,7);mode("month")},thisMonth(){S.month=TODAY.slice(0,7);draw()},
  hours(){close();const y=yearSeen();if(fyOf(S.date)!=y)S.date=S.date.slice(5)<"04"?y+"-04-01":y+1+"-03-31";mode("hours")},set(){close();openSet();mode("set")},spTog(){const k=S.memo;if(D.nosp[k])delete D.nosp[k];else D.nosp[k]=1;flush();draw()},unhold(){S.held=null;draw()},close(){if(first)return hello();ACT.pdfStop()},hello(){hello()},subUp(){ACT.subMove(-1)},subDown(){ACT.subMove(1)},subMove(n){moveSub($("ren").dataset.id,n);flush();draw()},pOk(){commit()},saveT,
  exAdd(){exEdit(e=>e.w.push(newEx([])));flush();draw()},
  addTask(){addSheet(S.f||"学級")},addUrg(){addSheet("緊急")},addEv(){evSheet()},
  evSave(){const t=$("evT").value.trim(),d=$("evD").value;if(!t)return $("evT").focus();if(!d)return $("evD").focus();const v={title:t,date:d,time:$("evH").value},e=D.events.find(x=>x.id==A.ev);if(e)Object.assign(e,v);else D.events.push({id:uid("m"),local:true,...v});flush();close();draw()},
  evDel(){const i=D.events.findIndex(x=>x.id==A.ev),[e]=D.events.splice(i,1);flush();close();draw();toast("予定を削除しました",()=>D.events.splice(i,0,e))},
  memoEnd(){S.memo=S.from=null;draw()},toWeek(){mode("week")},mPrev(){step(-1)},mNext(){step(1)},
  copy(){const t=$("memoText"),p=history(S.memo)[0].t;t.value=t.value?t.value+"\n"+p:p;t.dispatchEvent(new Event("input",{bubbles:true}));t.focus()},
  kAdd1(){kAdd(true)},kAdd0(){kAdd(false)},
  kSave(){if(badTimes(K.slots).size||!K.slots.some(s=>s.lesson))return;const old=copy(D.plans);useFrom(D.plans,copy({from:K.from,slots:K.slots}));flush();S.date=K.from>TODAY?K.from:TODAY;mode("week");toast(`${md(K.from)}の週からこのコマ割りを使います`,()=>D.plans=old)},
  bSave(){const old=copy(D.bases);useFrom(D.bases,copy({from:B.from,t:B.t}));flush();S.date=B.from>TODAY?B.from:TODAY;mode("week");toast(`${md(B.from)}の週からこの時間割を使います`,()=>D.bases=old)},
  renOk(){if(rename()!==false){flush();close();draw()}},
  subDel(){drop($("ren").dataset.id)},senNew(){senSheet()},
  senOk(){if(!N.b||N.g==null)return;const sen={b:N.b,g:N.g,k:N.k.trim().replace(/[<>"'&]/g,"")},tm=N.t2?"T2":"",n=senName(sen);
    const twin=Object.keys(D.subs).find(k=>{const u=D.subs[k];return k!=N.id&&u.sen&&u.n==n&&(u.tm=="T2")==N.t2});
    if(twin&&(N.id||!D.subs[twin].del))return toast("その受け持ちは、もうあります");
    const id=N.id||twin||uid("k"),b=D.subs[sen.b],l=Object.keys(D.subs).length;
    D.subs[id]={to:"",o:l,...D.subs[id],n,h:b.h,c:b.c,tm,sen,off:false,del:0};flush();close();draw()},
  subAdd(){const n=$("newSub").value.trim();if(!n)return $("newSub").focus();if(taken(n))return toast("その名前はもう使われています");const l=Object.keys(D.subs).length,old=Object.keys(D.subs).find(k=>D.subs[k].del&&!D.subs[k].sen&&D.subs[k].n==n);
    if(old)Object.assign(D.subs[old],{off:false,del:0});else D.subs[uid("k")]={n,h:l*47%360,c:1,to:"",tm:"",o:l};flush();draw();const p=document.querySelector(".pane");p.scrollTop=p.scrollHeight},
  vAdd(){const n=$("vN").value.trim(),a=$("vA").value,b=$("vB").value;if(!n||!a||!b||a>b){$("vWarn").textContent="名前と、正しい順の日付を入れてください";return}D.vac.push([n,a,b,uid("v")]);D.vac.sort((x,y)=>x[1].localeCompare(y[1]));for(const k of["vN|","vA|","vB|"])delete S.vd[k];flush();draw()},
  // 長期休業の欄をまとめて反映する。1か所でもおかしければ、何も変えない
  vApply(){const jobs=[],say=t=>{$("vsWarn").textContent=t};
    for(const[k,slot]of LONG(S.vy).entries()){const[n,from,to,last]=slot,a=$(`vs${k}a`).value,b=$(`vs${k}b`).value,old=D.vac[longAt(slot)];
      if(!a&&!b){if(old)jobs.push([old,null]);continue}
      if(!a||!b)return say(`${n}は、はじめと終わりの両方の日付を入れてください`);
      if(old&&old[1]==a&&old[2]==b)continue;
      if(a>b)return say(`${n}の終わりの日が、はじめの日より前になっています`);
      if(a<from||a>to||b>last)return say(`${n}の年か月が違うようです。${S.vy}年度の${n}は、${md(from)}〜${md(last)}の間で入れてください`);
      jobs.push([old,[n,a,b,old?old[3]:uid("v")]])}
    say("");if(!jobs.length)return toast("変わったところはありません");
    const before=copy(D.vac);
    for(const[old,v]of jobs){const i=old?D.vac.indexOf(old):D.vac.length;if(v)D.vac[i]=v;else D.vac.splice(i,1)}
    D.vac.sort((x,y)=>x[1].localeCompare(y[1]));S.vd={};flush();draw();toast("休みに反映しました",()=>{D.vac=before;S.vd={}})}
};

// 同期して、結果をシートに出す。途中で閉じても、同期は続く
async function doSync(before){
  const b=$("syB"),say=(t,bad)=>{const n=$("syN");if(n){n.textContent=t;n.className=bad?"num warn":"num"}};
  b.disabled=true;say(before?"登録しています…":"同期しています…");
  try{
    if(before){await before();if($("syC")){b.dataset.a="syncGo";b.textContent="同期する"}}
    const r=await sync(say);
    S.undo=[];openSet();const again=first&&!Object.keys(D.yr).length;if(!again)first=false;
    const done=!!$("syN");if(!first&&$("sK"))close();draw();
    const line=`送った${r.up}件、受け取った${r.down}件、カレンダーの予定${r.events}件`;
    const show=()=>sheet(top_("同期しました")+`<p class="num">${line}</p>${r.calError?`<p class="warn">読めなかったカレンダーがあります。(${esc(r.calError)})</p>`:r.cals?"":'<p class="lead">カレンダーは、スプレッドシートの「カレンダー」で「読む」に印をつけると届きます。</p>'}
      ${r.long.length?`<p class="warn">長すぎて送れなかったものがあります。短くしてから、もう一度同期してください。</p><ul class="lost">${r.long.map(x=>`<li>${esc(x)}</li>`).join("")}</ul>`:""}${r.lost.length?`<p>ほかの端末と同じ場所が変わっていたので、新しいほうを残しました。この端末の、次の内容は消えています。</p><ul class="lost">${r.lost.slice(0,20).map(x=>`<li>${esc(x)}</li>`).join("")}${r.lost.length>20?`<li>ほか${r.lost.length-20}件</li>`:""}</ul>`:""}<button class="btn main" data-a="${again?"hello":"close"}">${again?"次へ":"閉じる"}</button>`);
    // 途中で閉じていたら、知らせるだけにする
    if(done)show();else if(r.lost.length||r.calError||r.long.length)toast("同期しました。確かめてほしいことがあります",show,"見る");else toast("同期しました。"+line);
  }catch(e){console.warn(e);if($("syN")){b.disabled=false;say(e.message,true)}else toast(e.message)}
}
let lifted=false,eat=false,timer,st,ghost;
document.addEventListener("click",e=>{
  if(eat){eat=false;return}
  if(e.target.id=="ov"){if(!$("sK")&&!first)ACT.pdfStop();return}
  const q=n=>e.target.closest(`[data-${n}]`)?.dataset[n],press=(n,v)=>document.querySelectorAll(`[data-${n}]`).forEach(b=>b.setAttribute("aria-pressed",b.dataset[n]==v));let v;
  if(v=q("a")){
    if(v=="kDel"){const id=q("k");K.slots=K.slots.filter(s=>s.id!=id);K.ed=true;return draw()}
    return ACT[v]();
  }
  // シートの中
  const md_=$("ov").dataset.d;
  if(v=q("open")){close();S.date=v;return mode("day")}
  if(v=q("st")){const w=dow(md_),we=w==0||w==6,cur=status(md_).t=="on";if((v=="on")==cur)return;return setDay(md_,v=="on"?{t:"on",like:we?0:w}:{t:"off"})}
  if(v=q("like"))return setDay(md_,{t:"on",like:+v});
  if(v=q("why"))return setDay(md_,{t:"off",why:v});
  if(v=q("reset")){snap();const m=mon(S.date),ds=v=="week"?[0,1,2,3,4,5,6].map(i=>add(m,i)):[S.date];
    for(const o of[D.ch,D.nosp])for(const k in o)if(ds.includes(k.split("|")[0]))delete o[k];flush();close();draw();return toast("基本時間割に戻しました",undo)}
  if(v=q("pre")){P.ps=PRE[v].map((r,i)=>({...(P.ps[i]&&(PRE[v].length==1||P.ps[i].s!="下校")?P.ps[i]:{s:"空き"}),r}));P.i=Math.min(P.i,P.ps.length-1);return drawP()}
  if(v=q("part")){P.i=+v;return drawP()}
  if(v=q("sub")){const keep=P.man&&!P.i?P.ps[0].x:null;P.ps[P.i]={s:v,r:P.ps[P.i].r,...(keep?{x:keep}:{})};if(v=="その他"){drawP();$("other").focus();return}
    if(P.ps.length>1){P.i=(P.i+1)%P.ps.length;return drawP()}
    // 行き先が2つ以上あるときは閉じずに選んでもらう。1つなら押すだけで決まり、あとから変えられる
    const{k,base}=P,m=exFor(base?fyOf(add(B.from,3)):fyOf(k.split("|")[0]),P.ps);
    if(v!="下校"&&(P.man||m?.opts.length>1))return drawP();
    commit();if(m&&v!="下校")toast(`${exText(m)} にしました`,()=>picker(k,base),"行き先を変える");return}
  if(v=q("tmp")){const{x,...p}=P.ps[0],reg=!!exFor(P.base?fyOf(add(B.from,3)):fyOf(P.k.split("|")[0]),[p,...P.ps.slice(1)]); // reg: 設定の「任せる教科」
    P.man=v=="1";P.ps[0]=v=="1"?(reg?p:{...p,x:"空き"}):reg?{...p,x:"-"}:p;return drawP()}
  if(v=q("exx")){P.ps[0]={...P.ps[0],x:v};return drawP()}
  if(v=q("grp")){A.g=v;return press("grp",v)}
  if((v=q("due"))!=null){A.due=v;$("dueD").value=v;return press("due",v)}
  if(v=q("sg"))return press("sg",v);
  if(v=q("rg")){D.range=v;flush();return press("rg",v)}
  if(v=q("ypdf"))return yearPdf(+v);
  if(v=q("fy")){const y=+v;close();S.date=y==fyOf(TODAY)?TODAY:y<fyOf(TODAY)?`${y+1}-03-15`:`${y}-04-08`;S.memo=null;S.month=S.date.slice(0,7);return S.mode=="set"?mode("week"):draw()}
  if(v=q("sethue")){const i=v.lastIndexOf("|"),n=v.slice(0,i);D.subs[n].h=+v.slice(i+1);D.subs[n].c=Math.max(D.subs[n].c,.75);if(rename()===false)return;flush();close();return draw()}
  if(v=q("card")){close();mode("duty");const t=findTask(v);if(t&&past(t)){S.done=true;draw()}const c=document.querySelector(`.card[data-id="${CSS.escape(v)}"]`);c?.scrollIntoView({block:"center"});c?.classList.add("flash");return}
  if(v=q("nb")){N.b=v;press("nb",v);return senPaint()}
  if((v=q("ng"))!=null){N.g=+v;press("ng",v);return senPaint()}
  if(q("nt")){N.t2=!N.t2;e.target.closest("[data-nt]").setAttribute("aria-pressed",N.t2);return senPaint()}
  if(e.target.closest("#ov"))return;
  // 画面
  if(v=q("sen"))return senSheet(v);
  if(v=q("sendel"))return drop(v);
  if(v=q("pane")){S.pane=v;return draw()}
  if(v=q("grade")){setYear(S.mode=="hours"?yearSeen():S.hy||fyOf(TODAY),gradeSet(+v));flush();return draw()}
  if(v=q("hy")){S.hy=+v;return draw()}
  if(v=q("kind")){const s=K.slots.find(s=>s.id==q("k"));s.lesson=v=="1";K.ed=true;if(!s.lesson&&!s.name)s.name="新しい時間";return draw()}
  if(v=q("kd")){const s=K.slots.find(s=>s.id==q("k")),n=+v;K.ed=true;s.days=s.days.includes(n)?s.days.filter(x=>x!=n):[...s.days,n].sort();return draw()}
  if(v=q("from")){const ko=S.pane=="koma",x=ko?K:B,L=ko?D.plans:D.bases;x.from=v;
    if(!x.ed){if(ko)K.slots=copy(version(L,v).slots);else B.t=copy(version(L,v).t)}
    else if(L.some(p=>p.from==v))toast(`${md(v)}の週には保存ずみの設定があります。保存すると置き換わります`);
    return draw()}
  if(v=q("bt"))return picker(v,true);
  if(v=q("use")){D.subs[v].off=!D.subs[v].off;flush();return draw()}
  if(v=q("hue"))return sheet(top_("教科の色と名前")+(v=="その他"?"":`<div class="acts"><input id="ren" data-id="${esc(v)}" aria-label="教科の名前" value="${esc(sname(v))}"><button class="btn main" data-a="renOk">決定</button></div><div class="acts"><button class="btn" style="flex:1" data-a="subUp">並びを前へ</button><button class="btn" style="flex:1" data-a="subDown">並びを後ろへ</button></div><p class="lead">名前を変えると、これまでの週案の名前も変わります。</p>${v in SUBS()?"":`<button class="btn danger" data-a="subDel">この教科を削除</button>`}`)+`<div class="hues">${[0,18,42,62,88,112,138,158,182,205,250,278,300,338].map(h=>`<button data-sethue="${esc(v)}|${h}" aria-label="色 ${h}"><div class="chip"><span style="--h:${h};--c:1.1;flex:1">${esc(sname(v))}</span></div></button>`).join("")}</div>`);
  if(v=q("chue")){D.cals.find(c=>c.id==v).h=[250,205,158,112,88,62,42,18,338,300][([250,205,158,112,88,62,42,18,338,300].indexOf(D.cals.find(c=>c.id==v).h)+1)%10];flush();return draw()}
  if(v=q("cs")){const c=D.cals.find(c=>c.id==q("c"));c[v]=!c[v];flush();return draw()}
  if(v=q("exon")){const on=v=="1";exEdit(e=>{e.on=on;if(on&&!e.w.length)e.w.push(newEx(yearOf(exYear()).ex?[]:Object.keys(D.subs).filter(k=>D.subs[k].tm=="交換")))});flush();return draw()}
  if(v=q("exs")){const i=+q("i"),id=q("tn");exEdit(e=>{const l=e.w[i][v];e.w[i][v]=l.includes(id)?l.filter(x=>x!=id):[...l,id]});flush();return draw()}
  if(v=q("exdel")){const before=copy(yearOf(exYear()).ex),y=exYear();exEdit(e=>e.w.splice(+v,1));flush();draw();return toast("相手を削除しました",()=>setYear(y,{ex:before}))}
  if(q("sp")){v=q("tn");D.subs[v].sp=!D.subs[v].sp;flush();return draw()}
  if(v=q("tm")){const u=D.subs[q("tn")];u.tm=u.tm==v?"":v;flush();return draw()}
  if(v=q("vy")){S.vy=+v;return draw()}
  if(v=q("vdel")){const[x]=D.vac.splice(+v,1);S.vd={};flush();draw();return toast("休みの期間を削除しました",()=>{D.vac.push(x);D.vac.sort((a,b)=>a[1].localeCompare(b[1]))})}
  if(v=q("ev"))return evSheet(D.events.find(x=>x.id==v));
  if((v=q("f"))!=null){S.f=v;draw();document.querySelector(".tks").parentNode.scrollTop=0;return}
  if(v=q("task")){const r=toggleTask(v);if(!r)return;flush();draw();if(r.done)toast("完了にしました",r.undo);return}
  if(v=q("edit"))return taskSheet(v);
  if(v=q("urg")){const i=D.urgent.findIndex(t=>t.id==v),[t]=D.urgent.splice(i,1);flush();draw();return toast("完了にしました",()=>D.urgent.splice(i,0,t))}
  if(S.held&&!q("cell")&&e.target.closest("main")){S.held=null;return draw()}
  if(v=q("menu"))return dayMenu(v);
  if(v=q("md"))return monthDay(v);
  if(S.edit){
    if(v=q("cell")){if(S.held){if(S.held==v){S.held=null;draw()}else swap(S.held,v);return}return picker(v)}
    if(q("gone"))return toast("上の「下校」を別の教科に変えると、ここも使えます");
    return;
  }
  if(v=q("note"))return openMemo(v);
  if(v=q("day")){S.date=v;return mode("day")}
  if(v=q("cell"))return openMemo(v);
});
document.addEventListener("input",e=>{
  const t=e.target;
  if(t.id=="memoText"){const[d,s]=S.memo.split("|");setNote(d,s,t.value);clearTimeout(typing);typing=setTimeout(flush,300);const n=document.querySelector(`[data-note="${S.memo}"]>span`);if(n)n.textContent=t.value}
  if(t.id=="senK"){N.k=t.value;senPaint()}
  if(t.id=="klass"){setYear(S.hy||fyOf(TODAY),{klass:t.value.trim()});clearTimeout(typing);typing=setTimeout(flush,300)}
  if(t.dataset.exn!=null){exEdit(e=>e.w[+t.dataset.exn].n=t.value.trim());clearTimeout(typing);typing=setTimeout(flush,300)}
  if(t.dataset.goal){const y=yearSeen(),goal={...yearOf(y).goal},n=+t.value;if(n>0)goal[t.dataset.goal]=n;else delete goal[t.dataset.goal];setYear(y,{goal});goalPaint();clearTimeout(typing);typing=setTimeout(flush,300)}
  if(t.id=="wT")$("wB").disabled=t.value.trim()!="消す";
  if(t.dataset.vd)S.vd[t.dataset.vd]=t.value;
  if(t.id=="other")P.ps[P.i].n=t.value;
  if(t.id=="dueD"){A.due=t.value;document.querySelectorAll("[data-due]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.due==A.due))}
  if(t.dataset.kf){K.slots.find(s=>s.id==t.closest("[data-k]").dataset.k)[t.dataset.kf]=t.value;K.ed=true;komaCheck()}
});
document.addEventListener("change",e=>{if(e.target.id=="exsel"){if(e.target.value){P.ps[0]={...P.ps[0],x:e.target.value};drawP()}return}
  const ck=e.target.dataset?.ck;if(ck){D.cals.find(c=>c.id==ck).kind=e.target.value;flush();return draw()}
  const n=e.target.dataset?.to;if(n!=null){
  // 数え先が二重にならないよう、この教科に数えていたものは自分に戻す
  if(e.target.value)for(const k in D.subs)if(D.subs[k].to==n)D.subs[k].to="";
  D.subs[n].to=e.target.value;flush();draw()}});
document.addEventListener("keydown",e=>{
  if(e.isComposing||e.keyCode==229)return; // 229はSafariの変換中
  if(e.key=="Enter"&&e.target.id=="newT")saveT();
  if(e.key=="Enter"&&e.target.id=="evT")ACT.evSave();
  if(e.key=="Enter"&&e.target.id=="other")commit();
  if(e.key=="Enter"&&e.target.id=="newSub")ACT.subAdd();
  if(e.key=="Enter"&&e.target.id=="ren")ACT.renOk();
  if(e.key=="Enter"&&e.target.id=="senK")ACT.senOk();
  if(e.key=="Enter"&&e.target.id=="sK")ACT.start();
  if(e.key=="Enter"&&(e.ctrlKey||e.metaKey)&&e.target.id=="memoText")return ACT.memoEnd();
  if(e.key=="Escape"){if(!$("ov").hidden){const t=e.target;if($("sK")||first)return;
    // 書きかけの欄では、まず欄から出るだけ
    if(t.matches?.("input")&&t.type!="date"&&t.value&&t.value!=t.defaultValue)t.blur();else ACT.pdfStop()}else if(st)clearDrag();else if(S.held)ACT.unhold();else if(S.memo)ACT[S.from=="week"?"toWeek":"memoEnd"]();else if(S.edit)ACT.editEnd();return}
  // ここから下は、文字の入力中とシートを開いている間は効かない
  if(!$("ov").hidden||e.target.closest?.("input,textarea,select")||st)return;
  const c=e.target.closest?.("[data-cell]"),k=c?.dataset.cell,mod=e.ctrlKey||e.metaKey;
  if(S.edit&&mod&&!e.shiftKey&&e.key.toLowerCase()=="z"){e.preventDefault();ACT.undo();return k&&focusCell(k)}
  if(mod||e.altKey)return;
  if(S.edit&&k&&(e.key==" "||e.key=="Enter")){e.preventDefault();
    if(S.held&&S.held!=k)swap(S.held,k);else if(e.key=="Enter"&&!S.held)return c.click();else{S.held=S.held?null:k;draw()}
    return focusCell(k)}
  const dx={ArrowLeft:-1,ArrowRight:1}[e.key]||0,dy={ArrowUp:-1,ArrowDown:1}[e.key]||0;
  if(S.edit&&(dy||dx&&S.mode=="week")){e.preventDefault();return moveCell(k,dx,dy)}
  if(S.memo||!["week","day","pdf","month"].includes(S.mode))return;
  if(dx)go(dx);else if(e.key=="t"||e.key=="T")ACT[S.mode=="month"?"thisMonth":"today"]();
});
const focusCell=k=>document.querySelector(`[data-cell="${CSS.escape(k)}"]`)?.focus();
// 矢印で隣のコマへ。まだどこも選んでいなければ、今日か週のはじめから
function moveCell(k,dx,dy){
  const all=[...document.querySelectorAll("main [data-cell]")];if(!all.length)return;
  if(!k)return(all.find(c=>c.dataset.cell.startsWith(TODAY+"|"))||all[0]).focus();
  const a=document.activeElement.getBoundingClientRect(),x=a.x+a.width/2,y=a.y+a.height/2;let best,m=1e9;
  for(const c of all){const b=c.getBoundingClientRect(),X=b.x+b.width/2-x,Y=b.y+b.height/2-y,f=dx?X*dx:Y*dy,s=Math.abs(dx?Y:X);if(f<5||s>(dx?a.height/2:a.width/2))continue;if(f+s*3<m){m=f+s*3;best=c}}
  best?.focus();
}
// 指は長押し、マウスは押したまま動かしてつかむ
const lift=()=>{lifted=true;st.el.classList.add("held");ghost=document.createElement("div");ghost.id="ghost";
  ghost.innerHTML=chip(get(...st.k.split("|")));ghost.style.left=st.x+"px";ghost.style.top=st.y+"px";document.body.append(ghost);navigator.vibrate?.(15)};
const at=(x,y)=>document.elementFromPoint(x,y)?.closest("[data-cell]");
const clearDrag=()=>{clearTimeout(timer);if(st&&st.k!=S.held)st.el.classList.remove("held");ghost?.remove();ghost=null;document.querySelector(".over")?.classList.remove("over");st=null;lifted=false};
document.addEventListener("pointerdown",e=>{
  if(st||!e.isPrimary||e.button>0)return;eat=false;if(!S.edit||!$("ov").hidden||S.held)return;
  const c=e.target.closest("[data-cell]");if(!c)return;
  st={id:e.pointerId,k:c.dataset.cell,x:e.clientX,y:e.clientY,el:c,moved:false};
  if(e.pointerType=="mouse")e.preventDefault();else timer=setTimeout(lift,380);
});
document.addEventListener("pointermove",e=>{
  if(!st||e.pointerId!=st.id)return;const ms=e.pointerType=="mouse",far=Math.hypot(e.clientX-st.x,e.clientY-st.y)>(ms?6:12);
  if(!lifted){if(!far)return;if(!ms)return clearDrag();lift()}
  if(far)st.moved=true;ghost.style.left=e.clientX+"px";ghost.style.top=e.clientY+"px";
  document.querySelector(".over")?.classList.remove("over");const c=at(e.clientX,e.clientY);if(c&&c.dataset.cell!=st.k)c.classList.add("over");
});
document.addEventListener("pointerup",e=>{
  if(!st||e.pointerId!=st.id)return;if(!lifted)return clearDrag();
  eat=true;setTimeout(()=>eat=false,350);
  const c=at(e.clientX,e.clientY),k=st.k,mv=st.moved;clearDrag();
  if(c&&c.dataset.cell!=k)swap(k,c.dataset.cell);else{S.held=mv?null:k;draw()}
});
document.addEventListener("pointercancel",e=>{if(st&&e.pointerId!=st.id)return;const l=lifted;clearDrag();if(l)draw()});
document.addEventListener("contextmenu",e=>{if(S.edit)e.preventDefault()});
// 日課変更をしていないとき、左右に流すと隣の週(1日の画面では隣の日)へ
let sw=null;
const swEnd=()=>{if(sw?.on){$("mn").style.transform="";document.body.classList.remove("swiping")}sw=null};
document.addEventListener("pointerdown",e=>{
  if(!e.isPrimary)return swEnd();sw=null;
  if(e.button>0||S.edit||S.memo||!$("ov").hidden||!["week","day","pdf","month"].includes(S.mode)||!e.target.closest("main")||e.target.closest("input,textarea,select"))return;
  // スクロールバーをつかんだときは動かさない
  if(e.pointerType=="mouse"&&(e.offsetX>e.target.clientWidth&&e.target.scrollHeight>e.target.clientHeight))return;
  sw={id:e.pointerId,x:e.clientX,y:e.clientY,on:false};
});
document.addEventListener("pointermove",e=>{
  if(!sw||e.pointerId!=sw.id)return;const x=e.clientX-sw.x,y=e.clientY-sw.y;
  if(!sw.on){if(Math.abs(y)>14&&Math.abs(y)>Math.abs(x))return void(sw=null);if(Math.abs(x)<14||Math.abs(x)<Math.abs(y)*1.5)return;sw.on=true;document.body.classList.add("swiping")}
  $("mn").style.transform=`translateX(${Math.max(-90,Math.min(90,x*.4))}px)`;
});
document.addEventListener("pointerup",e=>{
  if(!sw||e.pointerId!=sw.id)return;const on=sw.on,x=e.clientX-sw.x;swEnd();if(!on)return;
  eat=true;setTimeout(()=>eat=false,350); // 流し終わりに、下のコマを開かない
  if(Math.abs(x)<60)return;const n=x<0?1:-1,m=$("mn");go(n);
  if(!matchMedia("(prefers-reduced-motion:reduce)").matches)m.animate?.([{transform:`translateX(${n*48}px)`,opacity:.4},{transform:"none",opacity:1}],{duration:170,easing:"ease-out"});
});
document.addEventListener("pointercancel",swEnd);addEventListener("blur",swEnd);
document.addEventListener("dragstart",e=>{if(e.target.closest?.("main"))e.preventDefault()});
addEventListener("resize",()=>{fit();if(S.mode=="pdf")paint()});
addEventListener("blur",clearDrag);

let th=null;try{th=localStorage.getItem("planner-theme")}catch{}
document.body.dataset.appTheme=th||(matchMedia("(prefers-color-scheme:dark)").matches?"dark":"light");

// 入力や操作の途中では描き直さない
const idle=()=>$("ov").hidden&&!st&&!S.held&&!document.activeElement?.matches("input,textarea,select");
let stale=false,mark="";
function beat(){
  const was=TODAY;tick();if(was!=TODAY){if(S.date==was&&!S.memo)S.date=TODAY;stale=true;for(const x of[K,B])if(x.from<mon(TODAY))x.from=mon(TODAY)}
  const m=TODAY+slotNow()+slotNext();if(m!=mark){mark=m;stale=true}
  if(stale&&idle()){stale=false;draw()}
  else if(["week","day"].includes(S.mode)&&!S.edit)document.querySelectorAll(".here").forEach(e=>{const h=here();if(e.dataset.h!=h){const n=document.createElement("div");n.innerHTML=h;e.innerHTML=n.firstChild.innerHTML;e.dataset.h=h}});
}
const fail=e=>{if(!e)return $("err").hidden=true;$("err").textContent="保存できませんでした。端末の空き容量と、プライベートブラウズでないかを確かめてください。";$("err").hidden=false};
document.addEventListener("visibilitychange",()=>{if(document.hidden)flush();else beat()});
addEventListener("pagehide",flush);

// 見本は別の入れ物に保存し、日時を止める
const Q=new URLSearchParams(location.search),DEMO=Q.has("demo");
const SAVED="planner-pdf"+(DEMO?"-demo":"");
S.saved=[];S.update=null;S.beat=beat;try{S.saved=JSON.parse(localStorage.getItem(SAVED))||[]}catch{}
let first;
if(DEMO){const m=await import("./demo.js");freeze(Q.get("now")||m.NOW);S.date=TODAY}
try{first=await open(DEMO?"shuan-demo":"shuan",{remote(){
  S.undo=[];$("toast").hidden=true;stale=true;const a=[K,B];openSet();if(a[0]?.ed)Object.assign(K,a[0]);if(a[1]?.ed)Object.assign(B,a[1]);
  const m=$("memoText");if(m&&S.memo){const v=note(...S.memo.split("|"));if(m.value!=v)m.value=v}
  beat()},reload(){if(idle()&&!K.ed&&!B.ed&&!S.edit)location.reload();else toast("ほかのタブで内容が変わりました",()=>location.reload(),"読み直す")},error:fail})}catch(e){console.error(e);fail(e)}
if(first&&DEMO){const{DEMO:x}=await import("./demo.js");Object.assign(D,x);await flush();first=false}
S.demo=DEMO;try{await syncReady()}catch(e){console.warn(e)}
openSet();draw();beat();setInterval(beat,15e3);
document.documentElement.dataset.ready=1;
function hello(){sheet(`<h2>週案手帳をはじめる</h2><p class="lab">担任の学年</p><div class="pre">${grades("data-sg",1,"btn")}</div><input id="sK" aria-label="学級の名前" placeholder="学級の名前(例: 2年1組)。あとからでも入れられます"><button class="btn main" data-a="start">はじめる</button><button class="btn" data-a="join">ほかの端末の手帳とつなぐ</button><button class="btn" data-a="bkIn">バックアップを読み込んで始める</button>`)}
if(first)hello();
navigator.storage?.persist?.().catch(()=>{});

// オフライン用の控え。新しい版は、本人が押したときだけ切り替える
if("serviceWorker"in navigator&&location.protocol!="file:"){
  let had=!!navigator.serviceWorker.controller;
  // 別のタブで更新したときは、書きかけがなければ読み直す
  navigator.serviceWorker.addEventListener("controllerchange",async()=>{
    if(!had){had=true;return}
    if(!await flush())return;
    if(mine||idle()&&!K.ed&&!B.ed&&!S.edit)location.reload();else toast("新しい版になりました",()=>location.reload(),"読み直す");
  });
  const start=()=>navigator.serviceWorker.register("sw.js",{updateViaCache:"none"}).then(r=>{
    const see=()=>{if(r.waiting&&navigator.serviceWorker.controller){S.update=r.waiting;head();if($("toast").hidden&&$("ov").hidden)toast("新しい版があります",()=>ACT.renew(),"更新する")}};
    see();r.installing?.addEventListener("statechange",see);r.addEventListener("updatefound",()=>r.installing?.addEventListener("statechange",see));
    document.addEventListener("visibilitychange",()=>{if(!document.hidden)r.update().catch(()=>{})});
  }).catch(e=>{console.warn("オフラインの準備ができませんでした",e);addEventListener("online",start,{once:true})});
  start();
}
