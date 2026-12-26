// データと決まりごと。画面には触れない
export const ALL=[1,2,3,4,5];
// コマ割りの初期値
export const SLOTS=()=>[
    ["asa","朝の時間",0,"08:10","08:25"],["1","",1,"08:35","09:20"],["2","",1,"09:25","10:10"],["naka","中間タイム",0,"10:10","10:20"],
    ["3","",1,"10:20","11:05"],["4","",1,"11:05","11:50"],["manabi","学び直し",0,"11:50","12:10"],["kyushoku","給食",0,"12:10","12:50"],["hiru","昼休み",0,"12:50","13:30"],
    ["5","",1,"13:35","14:20"],["6","",1,"14:25","15:10"],["houkago","放課後",0,"15:10","16:45"]
  ].map(([id,name,l,start,end])=>({id,name,lesson:!!l,start,end,days:[...ALL]}));
// 教科の初期値。キーは変わらないid。n名前 h色相 c彩度 to時数の数え先(""=自分 "-"=数えない) tm交換/T2 sp特別支援学級の子が入る off使わない o並び順
export const SUBS=()=>Object.fromEntries([["国語",18,1.1],["書写",18,.75,"国語"],["図書",18,.75,"国語"],["社会",62,1.1],["算数",250,1.1],["理科",158,1.1],["生活",88,1.15],["音楽",338,1.1],["図工",300,1.1],["家庭",42,1.1],["体育",112,1.3],["外国語",205,1],["道徳",138,1.15],["外国語活動",205,.6],["総合",182,1],["学活",278,.65],["自立活動",125,1.15],["クラブ",225,.8,"-"],["委員会",322,.6,"-"],["代表委",322,.6,"-"],["行事",352,.55],["校外学習",352,.55,"-"],["自習",255,.12],["その他",80,.3]].map(([n,h,c,to],i)=>[n,{h,c,to:to||"",tm:"",n,o:i}]));
// 標準授業時数(学校教育法施行規則 別表第一)。1年〜6年
export const STD={国語:[306,315,245,245,175,175],社会:[0,0,70,90,100,105],算数:[136,175,175,175,175,175],理科:[0,0,90,105,105,105],生活:[102,105,0,0,0,0],音楽:[68,70,60,60,50,50],図工:[68,70,60,60,50,50],家庭:[0,0,0,0,60,55],体育:[102,105,105,105,90,90],外国語:[0,0,0,0,70,70],道徳:[34,35,35,35,35,35],外国語活動:[0,0,35,35,0,0],総合:[0,0,70,70,70,70],学活:[34,35,35,35,35,35]};

// 専科の受け持ちは教科の1つとして持ち、sen={b:もとの教科,g:学年(0は特支),k:組} をつける。T2は tm。
// 削除した教科は del=1 と off を立てて残す。入力ずみの週案と時数はそのまま読める。前の版には「使わない」教科に見える
export const COURSE=id=>!!STD[id]||["書写","図書","自立活動"].includes(id);
export const senkaOf=fy=>{const e=yearOf(fy);return!!(e.toku&&e.senka)};
// その年度の選ぶ画面に出す教科。専科は、学級の教科の代わりに受け持ちを出す
export const usable=(id,fy)=>{const u=D.subs[id];return!u.off&&(senkaOf(fy)?!COURSE(id):!u.sen)};
export function senName({b,g,k}){
  const t=String(k).trim().replace(/組$/,""),num=/^\d+$/.test(t),head=g?(t?(num?`${g}-${t}`:`${g}年${t}`):`${g}年`):`特支${t}`;
  return`${head} ${D.subs[b]?.n||b}`;
}
export const WD="日月火水木金土",copy=o=>JSON.parse(JSON.stringify(o));
export const esc=t=>String(t).replace(/[&<>"']/g,c=>"&#"+c.charCodeAt(0)+";");

// 日付
export const toD=k=>{const[a,b,c]=k.split("-").map(Number);return new Date(a,b-1,c)};
export const key=d=>d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,0)+"-"+String(d.getDate()).padStart(2,0);
export const add=(k,n)=>{const d=toD(k);d.setDate(d.getDate()+n);return key(d)};
export const dow=k=>toD(k).getDay(),md=k=>{const d=toD(k);return d.getMonth()+1+"/"+d.getDate()},mdw=k=>`${md(k)}(${WD[dow(k)]})`;
export const mon=k=>add(k,-((dow(k)+6)%7)),diff=(a,b)=>Math.round((toD(a)-toD(b))/864e5);
export const t0=t=>t.replace(/^0/,"");
export const fyOf=d=>+d.slice(0,4)-(d.slice(5)<"04"?1:0),uid=p=>p+Date.now().toString(36)+Math.random().toString(36).slice(2,6);

// いまの日時。見本では止めておく
export let TODAY,CLOCK;
let fixed="";
export const freeze=t=>{fixed=t;tick()};
export function tick(){const n=new Date;[TODAY,CLOCK]=fixed?fixed.split("T"):[key(n),String(n.getHours()).padStart(2,0)+":"+String(n.getMinutes()).padStart(2,0)]}
tick();

// 全データ。保存は store.js が、この中身と保存ずみの記録を比べて行う
export const D={plans:[],bases:[],ch:{},notes:{},nosp:{},day:{},vac:[],events:[],tasks:[],urgent:[],cals:[],ck:{},subs:{},yr:{},range:"1か月",purge:""};
export const blank=()=>{const f=mon(fyOf(TODAY)+"-04-01");return{plans:[{from:f,slots:SLOTS()}],bases:[{from:f,t:{}}],subs:SUBS()}};
// 学年と学級は年度ごと。未設定の年度は、前の年度の値を使う
// 特別支援学級は toku=1。grade は前の版が読むので数字のまま残す。goal は目標時数 {教科id:時数} で、年度ごとに入れ直す
// 専科は toku=1 と senka=1。時数の扱いは特支と同じで、呼び名だけが違う
export const yearOf=fy=>D.yr[fy]||{grade:1,klass:"",...D.yr[Object.keys(D.yr).filter(y=>y<fy).pop()],start:"",init:{},goal:{}};
export const setYear=(fy,o)=>{D.yr[fy]={...yearOf(fy),...o}};
export const S={mode:"week",date:TODAY,edit:false,memo:null,from:null,held:null,f:"",undo:[],pane:"koma"};

// いま見ている年度。1週間の表示では、週のまん中(木曜)で決める
export const yearSeen=()=>fyOf(S.mode=="month"?S.month+"-01":["week","pdf"].includes(S.mode)?add(mon(S.date),3):S.date);
// 教科の並べ替え
export function moveSub(id,n){
  const l=Object.keys(D.subs),i=l.indexOf(id),j=i+n;if(j<0||j>=l.length)return;[l[i],l[j]]=[l[j],l[i]];
  D.subs=Object.fromEntries(l.map((k,o)=>[k,{...D.subs[k],o}]));
}

// コマ割り: 授業は時刻順に自動で番号をふる
export const number=sl=>{let n=0;return sl.sort((a,b)=>a.start.localeCompare(b.start)).map(s=>({...s,label:s.lesson?String(++n):s.name||"名前なし"}))};
export const version=(list,d)=>{const m=mon(d);return[...list].sort((a,b)=>a.from.localeCompare(b.from)).filter(v=>v.from<=m).pop()||list[0]};
export const slotsOf=d=>number(copy(version(D.plans,d).slots));
export const slotAt=(d,id)=>slotsOf(d).find(s=>s.id==id);
export const full=s=>s.lesson?s.label+"時間目":s.label,per=s=>s.lesson?s.label+"限":s.label;

// 締め切りのカレンダー。予定の日付が締め切りで、行事・連絡には出さず「やること」に並べる
export const TK={学級締切:"学級",分掌締切:"校務分掌"};
export const taskKind=name=>/分掌/.test(name)?"分掌締切":/学級/.test(name)&&!/行事|学校/.test(name)?"学級締切":null;
// GASが番号を送らない間は、日付と題名から作る
const sig=e=>{let h=5381;for(const c of e.cal+"|"+e.date+"|"+e.title)h=(h*33^c.codePointAt(0))>>>0;return"h"+h.toString(36)};
export const tasksAll=()=>D.tasks.concat(D.events.filter(e=>!e.local&&TK[cal(e).kind]&&cal(e).sync&&cal(e).show).map(e=>{
  const ks=e.uid?[e.uid,sig(e)]:[sig(e)];
  return{id:"cal:"+ks[0],ks,group:TK[cal(e).kind],title:e.title,due:e.date,time:e.time,memo:e.memo||"",...ckOf(ks)}}));
// チェックの印の値は完了した日。前の版の印(1)は、日付なしの完了として扱う
const ckOf=ks=>{const v=ks.map(k=>D.ck[k]).find(Boolean);return{done:!!v,doneAt:typeof v=="string"?v:""}};
// 完了した当日は一覧に二重線で残し、翌日から「済み」にしまう
export const past=t=>t.done&&t.doneAt!=TODAY;
export const byDue=(a,b)=>(a.due||"9").localeCompare(b.due||"9")||(a.time||"").localeCompare(b.time||"");
export const findTask=id=>tasksAll().find(t=>t.id==id);
// 完了の切り替え。カレンダーの予定は書きかえず、手帳側に印を残す
export function toggleTask(id){
  const t=findTask(id);if(!t)return null;const done=!t.done;
  const set=v=>{if(!t.ks){const o=D.tasks.find(x=>x.id==id);if(o){o.done=v;if(v)o.doneAt=TODAY;else delete o.doneAt}}else{for(const k of t.ks)delete D.ck[k];if(v)D.ck[t.ks[0]]=TODAY}};
  set(done);return{done,undo:()=>set(!done)};
}

// 長期休業の欄。年度ごとに、名前、はじめの日の範囲、終わりの日の限り、時期の目安
export const LONG=y=>[["夏休み",`${y}-06-01`,`${y}-09-30`,`${y}-10-31`,`${y}年の夏`],["冬休み",`${y}-11-01`,`${y+1}-01-31`,`${y+1}-02-28`,`${y}年の冬`],["春休み",`${y+1}-02-01`,`${y+1}-04-30`,`${y+1}-05-31`,`${y+1}年の3月〜4月`]];
// 欄に入る期間が、何番目に登録されているか。なければ -1
export const longAt=([n,from,to])=>D.vac.findIndex(v=>v[0]==n&&v[1]>=from&&v[1]<=to);

// その日の状態: on授業日 / off休み / we ふつうの土日
export const APP={kind:"予定",h:158,sync:true,show:true},cal=e=>D.cals.find(c=>c.id==e.cal)||APP;
export const raw=d=>D.events.filter(e=>e.date==d&&cal(e).sync).map(e=>({...e,type:cal(e).kind,h:cal(e).h}));
export const evs=d=>raw(d).filter(e=>cal(e).show&&!TK[e.type]).sort((a,b)=>(a.time||"").localeCompare(b.time||""));
export const offEv=d=>raw(d).find(e=>e.type=="祝日"||(e.type!="予定"&&!TK[e.type]&&/振替休(日|業)/.test(e.title)));
export function status(d){
  const o=D.day[d],w=dow(d),we=w==0||w==6;
  if(o)return o.t=="on"?{t:"on",like:o.like||(we?0:w)}:{t:"off",why:o.why};
  if(we)return{t:"we"};
  const v=D.vac.find(v=>v[1]<=d&&d<=v[2]);if(v)return{t:"off",why:v[0],auto:"休みの期間"};
  const e=offEv(d);if(e)return{t:"off",why:e.title,auto:"カレンダー"};
  return{t:"on",like:w};
}
export const has=(s,d)=>{const x=status(d);return x.t=="on"&&(!x.like||s.days.includes(x.like))};

// 教科
export const parse=v=>Array.isArray(v)?v:String(v).startsWith("その他:")?[{s:"その他",r:"1",n:v.slice(4)}]:[{s:v,r:"1"}];
export const EMP=()=>[{s:"空き",r:"1"}];
export const baseOf=(d,id)=>{const x=status(d);return parse(version(D.bases,d).t[x.like]?.[id]||"空き")};
export const get=(d,id)=>D.ch[d+"|"+id]?parse(D.ch[d+"|"+id]):baseOf(d,id);
export const note=(d,s)=>D.notes[d]?.[s]||"",setNote=(d,s,t)=>{(D.notes[d]??={})[s]=t};
export const homeAt=(d,sl)=>sl.findIndex(s=>s.lesson&&has(s,d)&&get(d,s.id)[0].s=="下校");
// 下校より後ろか。最後の授業より後ろのコマ(放課後など)は残す
export const gone=(d,sl,i,h=homeAt(d,sl))=>h>=0&&i>h&&sl.some((s,j)=>j>=i&&s.lesson&&has(s,d));
export const slotNow=()=>{const sl=slotsOf(TODAY);return status(TODAY).t=="on"?sl.find((s,i)=>has(s,TODAY)&&s.start<=CLOCK&&CLOCK<s.end&&!gone(TODAY,sl,i)&&!(s.lesson&&get(TODAY,s.id)[0].s=="下校"))?.id:null};
export const slotNext=()=>{const sl=slotsOf(TODAY);return status(TODAY).t=="on"?sl.find((s,i)=>s.lesson&&has(s,TODAY)&&s.start>CLOCK&&!gone(TODAY,sl,i)&&get(TODAY,s.id)[0].s!="下校")?.id:null};
export const sname=id=>D.subs[id]?.n||id;
export const hue=p=>D.subs[p]||{h:0,c:0};
// 教科交換。年度の記録に ex={on,w:[{id,n:相手,give:任せる教科,take:教えに行く教科}]} を持つ。
// コマごとの行き先の指定は、時間割の1つ目の x(教科id / 空き / -=出さない)。無ければ決まるものは自動
export function exFor(fy,ps){
  const e=yearOf(fy).ex;if(!e?.on||ps[0].s=="下校")return null;
  const ts=e.w.filter(t=>ps.some(p=>t.give.includes(p.s))),x=ps[0].x,set=x=="-"||x=="空き"||!!D.subs[x];
  if(!ts.length&&!set)return null; // 設定にない教科でも、その日だけ指定できる
  const opts=[...new Set(ts.flatMap(t=>t.take))].filter(id=>D.subs[id]),to=set?x:opts.length==1?opts[0]:"空き";
  return{to,opts,who:ts.map(t=>t.n).filter(Boolean).join("・")};
}
export const exAt=(d,s)=>{const m=s.lesson&&exFor(fyOf(d),get(d,s.id));return m&&m.to!="-"?m:null};
export const exText=m=>"⇔"+(m.to=="空き"?m.to:sname(m.to));
// 教科の印。新しい教科交換を使い始めた年度は、前の「交換」の印を出さない
export const tmOf=(id,fy=yearSeen())=>{const t=D.subs[id]?.tm||"";return t=="交換"&&yearOf(fy).ex?"":t};
// 特別支援学級の子が入る授業か
export const spSub=(d,s)=>s.lesson&&get(d,s.id).some(p=>D.subs[p.s]?.sp),isSp=(d,s)=>spSub(d,s)&&!D.nosp[d+"|"+s.id];
export const hot=n=>tasksAll().filter(t=>t.group==n&&!t.done&&t.due&&t.due<=TODAY).length;
// 月の表示。m は "2027-01"
export const addMonth=(m,n)=>{const d=toD(m+"-01");d.setMonth(d.getMonth()+n);return key(d).slice(0,7)};
export const monthDays=m=>{const o=[];for(let d=m+"-01";d.startsWith(m);d=add(d,1))o.push(d);return o};
// 締め切りは週の表示の「締切」と同じく、済んでいないものを日付で数える。行事は行事・連絡の欄に出るもののうち、祝日を除く
export const dayItems=(d,all=tasksAll())=>({events:evs(d).filter(e=>e.type!="祝日"),dues:all.filter(t=>t.due==d&&!t.done).sort(byDue)});
export const holidays=d=>raw(d).filter(e=>e.type=="祝日").map(e=>e.title);
// 長期休業などの期間の名前。期間中でも授業日にした日は出さない
export const vacName=d=>status(d).t=="on"?"":D.vac.find(v=>v[1]<=d&&d<=v[2])?.[0]||"";
// 備考がどの教科のことか。交換で教えに行く時間は行き先の教科、ほかはクラスの授業
export function noteSubs(d,q){
  const m=exAt(d,q);if(m&&D.subs[m.to])return[m.to];
  return get(d,q.id).map(p=>p.s=="その他"?p.s+(p.n||""):p.s);
}
export function history(k){
  const[d,s]=k.split("|"),me=slotAt(d,s),out=[],name=noteSubs(d,me)[0];
  for(const dd of Object.keys(D.notes).sort().reverse()){if(dd>d)continue;
    const sl=slotsOf(dd);for(const q of [...sl].reverse()){const t=note(dd,q.id);if(!t||!has(q,dd)||gone(dd,sl,sl.indexOf(q))||(dd==d&&q.start>=me.start))continue;
      if(me.lesson?q.lesson&&noteSubs(dd,q).includes(name):q.id==s)out.push({d:dd,l:full(q),t})}}
  return out;
}
// 年間時数
export function hours(y){
  const a={},end=`${y+1}-03-31`,{start,init}=yearOf(y);
  // 使い始める前の時数は、手で入れた数を足す
  for(const k in init||{})if(init[k]>0){const v=init[k]*6,to=D.subs[k]?.to;if(to=="-")continue;const q=to||k,r=a[q]??={done:0,all:0,in:{}};r.done+=v;r.all+=v;if(to)r.in[k]=(r.in[k]||0)+v}
  for(let d=start||`${y}-04-01`;d<=end;d=add(d,1)){
    if(status(d).t!="on")continue;
    const sl=slotsOf(d),h=homeAt(d,sl);
    sl.forEach((s,i)=>{if(!s.lesson||!has(s,d)||(h>=0&&i>=h))return;
      const done=d<TODAY||(d==TODAY&&s.end<=CLOCK);
      for(const p of get(d,s.id)){if(p.s=="空き"||p.s=="下校")continue;
        const u=D.subs[p.s]||{};if(u.to=="-")continue;const k=p.s=="その他"?"その他:"+(p.n||"その他"):u.to||p.s,v={"1/2":3,"1/3":2,"2/3":4}[p.r]||6;
        const r=a[k]??={done:0,all:0,in:{}};r.all+=v;if(done)r.done+=v;if(done&&u.to)r.in[p.s]=(r.in[p.s]||0)+v}})}
  return a;
}
export const f1=n=>{const v=Math.round(n/6*10)/10;return Number.isInteger(v)?v:v.toFixed(1)};
// 時刻の逆転と重なり
export function badTimes(slots){
  const s=[...slots].sort((a,b)=>a.start.localeCompare(b.start)),bad=new Set;
  s.forEach((x,i)=>{if(!x.start||!x.end||x.start>=x.end)bad.add(x.id);for(const n of s.slice(i+1))if(x.end>n.start&&x.days.some(d=>n.days.includes(d))){bad.add(x.id);bad.add(n.id)}});
  return bad;
}

// PDFの1ページ分
export function weekData(m,fy=fyOf(add(m,3))){
  const sl=slotsOf(m),ds=[0,1,2,3,4,5,6].map(i=>add(m,i));
  return{title:`週案 ${toD(m).getFullYear()}年 ${md(m)} – ${md(ds[6])}`,klass:yearOf(fy).klass,rows:sl.map(s=>({label:s.label,time:s.lesson?t0(s.start):"",lesson:s.lesson})),
    days:ds.map(d=>{const x=status(d),we=[0,6].includes(dow(d));
      return{date:md(d),dow:WD[dow(d)],narrow:x.t!="on"&&we,off:x.t=="off"?x.why||"":null,events:evs(d).map(e=>({text:(e.time?t0(e.time)+" ":"")+e.title,own:e.type=="予定"})),
        cells:sl.map((s,i)=>{if(!has(s,d))return null;if(gone(d,sl,i))return{gone:true};const c={note:note(d,s.id)};if(!s.lesson)return c;const m=exAt(d,s);if(m)c.ex={text:exText(m),dash:m.to=="空き"};
          const ps=get(d,s.id);c.sp=isSp(d,s);if(ps.length==1&&ps[0].s=="空き")c.free=true;else if(ps[0].s=="下校")c.home=true;else c.parts=ps.map(p=>({name:p.n||sname(p.s),r:p.r,mark:tmOf(p.s,fy)}));return c})}})};
}
// 年度の週(月曜の一覧)
export const weeksOf=fy=>{const o=[];for(let m=mon(fy+"-04-01");m<=fy+1+"-03-31";m=add(m,7))o.push(m);return o};
