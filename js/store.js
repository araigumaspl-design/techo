// 端末内への保存。記録1件 = {id, v:中身(JSON), t:変更時刻, s:1なら送信ずみ}。消した記録は v:null の印として残し、同期で伝える。
// 画面は D を直接書きかえる。ここでは D を記録に並べ、保存ずみの記録と違うものだけを書く。
import{D,SUBS,blank,setYear,version}from"./model.js";

let db,wiped=false,recs=new Map,chain=Promise.resolve(),chan,onRemote=()=>{},onError=()=>{};
const done=r=>new Promise((ok,ng)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>ng(r.error)});
const J=JSON.stringify;
// 後の版で増えた教科。時刻1で足して、ほかの端末で直した内容が必ず勝つようにする
const LATE="自立活動",sameName=()=>Object.entries(D.subs).some(([k,u])=>k!=LATE&&u.n==LATE);

function flat(){
  const o=new Map,set=(k,v)=>o.set(k,J(v));
  for(const k in D.ch)set("ch|"+k,D.ch[k]);
  for(const d in D.notes)for(const s in D.notes[d])if(D.notes[d][s])set(`nt|${d}|${s}`,D.notes[d][s]);
  for(const k in D.nosp)set("ns|"+k,1);
  for(const k in D.ck)set("st|ck:"+k,D.ck[k]); // 締め切りのチェック
  for(const d in D.day)set("dy|"+d,D.day[d]);
  for(const e of D.events)set((e.local?"ev|":"gc|")+e.id,e); // gc はGoogleカレンダーの控え。送らず、バックアップにも入れない
  for(const t of D.tasks)set("tk|"+t.id,t);
  for(const t of D.urgent)set("ug|"+t.id,t);
  for(const c of D.cals)set("cl|"+c.id,c);
  for(const v of D.vac)set("vc|"+v[3],v);
  for(const p of D.plans)set("pl|"+p.from,p);
  for(const b of D.bases)set("bs|"+b.from,b);
  for(const n in D.subs)set("sb|"+n,D.subs[n]);
  for(const y in D.yr)set("yr|"+y,D.yr[y]);
  set("st|range",D.range);if(D.purge)set("st|purge",D.purge);
  return o;
}
// 記録1件を D に入れる。v が null なら消す
function put(id,json){
  const i=id.indexOf("|"),k=id.slice(0,i),r=id.slice(i+1),v=json==null?null:JSON.parse(json);
  const map=o=>{if(v==null)delete o[r];else o[r]=v},list=(a,same,by)=>{const n=a.findIndex(same);if(v==null){if(n>=0)a.splice(n,1)}else if(n>=0)a[n]=v;else{a.push(v);if(by)a.sort(by)}};
  const from=(a,b)=>a.from.localeCompare(b.from),byId=(a,b)=>a.id.localeCompare(b.id);
  ({ch:()=>map(D.ch),ns:()=>map(D.nosp),dy:()=>map(D.day),yr:()=>map(D.yr),
    nt(){const[d,s]=r.split("|");(D.notes[d]??={})[s]=v||""},
    ev:()=>list(D.events,x=>x.id==r,byId),gc:()=>list(D.events,x=>x.id==r,byId),tk:()=>list(D.tasks,x=>x.id==r,byId),ug:()=>list(D.urgent,x=>x.id==r,byId),cl:()=>list(D.cals,x=>x.id==r),
    vc:()=>list(D.vac,x=>x[3]==r,(a,b)=>a[1].localeCompare(b[1])),pl:()=>list(D.plans,x=>x.from==r,from),bs:()=>list(D.bases,x=>x.from==r,from),
    sb(){map(D.subs);const e=Object.entries(D.subs).sort((a,b)=>(a[1].o??99)-(b[1].o??99));for(const[n]of e)delete D.subs[n];Object.assign(D.subs,Object.fromEntries(e))},
    st(){if(r.startsWith("ck:")){const c=r.slice(3);if(v==null)delete D.ck[c];else D.ck[c]=v}else if(v!=null)D[r]=v}})[k]?.();
}
// 日付のある記録の日付。設定や、終わっていないタスクは "" で、年度の消去の対象にならない
function dateOf(id,json){
  const k=id.slice(0,2),r=id.slice(3);
  if("ch nt ns dy".includes(k))return r.slice(0,10);
  if(json==null)return"";
  const v=JSON.parse(json);
  return k=="ev"?v.date:k=="tk"&&v.done?v.due||"":k=="vc"?v[2]:"";
}
// keep: ほかのタブが先に新しいものを書いていたら、上書きしない
const tx=(rows,del=[],keep)=>new Promise((ok,ng)=>{
  const t=db.transaction("rec","readwrite"),st=t.objectStore("rec");
  rows.forEach(r=>{if(!keep)return st.put(r);const g=st.get(r.id);g.onsuccess=()=>{if(!g.result||g.result.t<=r.t)st.put(r)}});del.forEach(id=>st.delete(id));
  t.oncomplete=ok;t.onerror=t.onabort=()=>ng(t.error);
});
// 1つずつ順に行う。うまくいけば true
const queue=f=>chain=chain.then(f).then(()=>true,e=>{console.error(e);onError(e);return false});

// 変わった分だけを保存する
export const flush=()=>queue(async()=>{
  if(wiped)return;
  if(!db)throw Error("保存先が使えません");
  const now=flat(),rows=[],del=[],stamp=o=>Math.max(Date.now(),(o?.t||0)+1);
  for(const[id,v]of now){const o=recs.get(id);if(o?.v!==v)rows.push({id,v,t:stamp(o),s:id.startsWith("gc")?1:0})}
  for(const[id,o]of recs)if(o.v!=null&&!now.has(id))(id.startsWith("gc")?del:rows).push({id,v:null,t:stamp(o),s:0});
  if(!rows.length&&!del.length)return;
  await tx(rows,del.map(r=>r.id),true);rows.forEach(r=>recs.set(r.id,r));del.forEach(r=>recs.delete(r.id));onError(null);
  chan?.postMessage(rows.concat(del));
});
export const pending=()=>{let n=0;for(const r of recs.values())if(!r.s&&!r.id.startsWith("gc"))n++;return n};

// ほかから来た記録を、新しいものだけ入れる(別のタブ、バックアップ、同期)
const newer=rows=>rows.filter(r=>{const o=recs.get(r.id);return(!o||r.t>o.t)&&!gone(r.id,r.v)});
// 消した年度の記録か。境目の時点で使っている版は残す
function gone(id,v){
  const c=D.purge,k=id.slice(0,2),r=id.slice(3),d=dateOf(id,v);if(!c)return false;
  return!!d&&d<c||k=="yr"&&+r<+c.slice(0,4)||k=="pl"&&r<version(D.plans,c).from||k=="bs"&&r<version(D.bases,c).from;
}
// 記録を保存して画面のデータに入れる。まだ手をつけていない時間割とコマ割りの初期値は、受け取った側に譲る
async function take(rows){
  const l=newer(rows);if(!l.length)return 0;
  return apply(l);
}
async function apply(l){
  const del=[];for(const k of["pl|","bs|"])if(l.some(r=>r.v&&r.id.startsWith(k)))for(const[id,o]of recs)if(o.t==1&&!o.s&&id.startsWith(k)&&!l.some(r=>r.id==id))del.push(id);
  await tx(l,del);del.forEach(id=>recs.delete(id));l.forEach(r=>{recs.set(r.id,r);put(r.id,r.v)});
  // 最後の1件は残っていないと画面が作れないので、消すのは入れたあと
  del.forEach(id=>put(id,null));
  // 同じ名前の教科を自分で足した手帳を受け取ったら、手をつけていない初期値のほうは引っこめる
  const late=recs.get("sb|"+LATE);if(late?.t==1&&sameName()){await tx([],[late.id]);recs.delete(late.id);delete D.subs[LATE]}
  return l.length;
}
export async function merge(rows){
  if(!await flush())return-1;let n=0;const was=D.purge;
  // 消した年度の境目は戻さない
  rows=rows.filter(r=>r.id!="st|purge"||(r.v&&JSON.parse(r.v)>D.purge));
  if(!await queue(async()=>{n=await take(rows)}))return-1;
  if(D.purge!=was)await sweep();
  if(n)chan?.postMessage("reload");
  return n;
}
// 同期: まだ送っていない記録
export const outgoing=()=>[...recs.values()].filter(r=>!r.s&&!r.id.startsWith("gc"));
// 送っている間に書き足されたものは、まだ送っていないまま残す
export const sent=rows=>queue(async()=>{const l=rows.filter(r=>recs.get(r.id)===r).map(r=>({...r,s:1}));if(!l.length)return;await tx(l,[],true);l.forEach(r=>recs.set(r.id,r));chan?.postMessage({sent:l.map(r=>[r.id,r.t])})});
export const resend=()=>queue(async()=>{const l=[...recs.values()].filter(r=>r.s&&!r.id.startsWith("gc")).map(r=>({...r,s:0}));if(!l.length)return;await tx(l);l.forEach(r=>recs.set(r.id,r))});
// 原本から来た記録を入れる。送りずみの場所は原本に合わせ、まだ送っていない場所は新しいほうを残す
export async function receive(rows,ops=[],force){
  if(!await flush())throw Error("端末に保存できませんでした。");
  const was=D.purge,lost=[],mine=new Map(ops.map(r=>[r.id,r.v]));let n=0;
  if(!await queue(async()=>{
    const l=rows.filter(r=>valid(...r)).map(([id,v,t])=>({id,v:v=="null"?null:v,t,s:1})).filter(r=>{
      const o=recs.get(r.id);if(gone(r.id,r.v)||r.id=="st|purge"&&(!r.v||JSON.parse(r.v)<=D.purge))return false;
      if(!o)return r.v!=null;if(!o.s&&r.t<o.t&&!force)return false;
      // 送ったのに、原本に別の新しい中身があった
      if((!o.s||mine.has(o.id)&&mine.get(o.id)===o.v)&&o.t>1&&o.v!=null&&o.v!=r.v)lost.push(o);
      return o.v!=r.v||o.t!=r.t||!o.s});
    n=l.filter(r=>recs.get(r.id)?.v!=r.v).length;if(l.length)await apply(l)}))throw Error("端末に保存できませんでした。");
  if(D.purge!=was)await sweep();
  if(n)chan?.postMessage("reload");
  return{n,lost};
}
// この端末の中身と登録をすべて消す。原本のシートには触れない
export async function wipe(){
  if(!await queue(()=>new Promise((ok,ng)=>{const t=db.transaction(["rec","meta"],"readwrite");t.objectStore("rec").clear();t.objectStore("meta").clear();t.oncomplete=()=>{wiped=true;ok()};t.onerror=t.onabort=()=>ng(t.error)})))return false;
  chan?.postMessage("wiped");return true;
}
// 登録の情報など、送らない設定
export const meta=(k,v)=>{const s=db.transaction("meta",v===undefined?"readonly":"readwrite").objectStore("meta");return done(v===undefined?s.get(k):s.put(v,k))};
// 境目より前の記録を端末から消す
async function sweep(){
  const del=[...recs].filter(([id,o])=>gone(id,o.v)).map(([id])=>id);
  return await queue(async()=>{await tx([],del);for(const id of del){recs.delete(id);put(id,null)}for(const d in D.notes)if(d<D.purge)delete D.notes[d]})?del.length:-1;
}
export async function purge(before){
  if(before<=D.purge)return 0;
  // 引き継いでいる学年と学級は、残す最初の年度に写しておく
  const y=+before.slice(0,4);if(!D.yr[y])setYear(y,{});
  D.purge=before;if(!await flush()){D.purge="";return-1}const n=await sweep();chan?.postMessage("reload");return n;
}
// いちばん古い記録の日付
export const oldest=()=>{let m="";for(const[id,o]of recs){if(o.v==null||id.startsWith("vc"))continue;const d=dateOf(id,o.v);if(d&&(!m||d<m))m=d}return m};

export const backup=()=>J({app:"shuan",ver:1,at:new Date().toISOString(),recs:[...recs.values()].filter(r=>!r.id.startsWith("gc")).map(r=>[r.id,r.v,r.t])});
// 画面の部品になる値に、HTMLの記号が入っていないか。名前や題名など、文字として出すものは除く
const BAD=/[<>"'&]/;
const clean=(v,k,id)=>typeof v=="string"?!k||/^(n|name|title|klass|why)$/.test(k)||k=="0"&&id.startsWith("vc|")||v.startsWith("その他")||!BAD.test(v):!v||typeof v!="object"||Object.entries(v).every(([a,b])=>!BAD.test(a)&&clean(b,a,id));
const valid=(id,v,t)=>{if(typeof id!="string"||!/^(ch|nt|ns|dy|ev|tk|ug|cl|vc|pl|bs|sb|yr|st)\|./.test(id)||!(v===null||typeof v=="string")||!Number.isFinite(t))return false;if(BAD.test(id))return false;try{return v==null||clean(JSON.parse(v),"",id)}catch{return false}};
export function readBackup(text){
  const b=JSON.parse(text);
  if(b.app!="shuan"||b.ver!=1||!Array.isArray(b.recs))throw Error("この手帳のバックアップではありません");
  const rows=b.recs.map(([id,v,t])=>{if(!valid(id,v,t))throw Error("ファイルが壊れています");return{id,v,t:Math.min(t,Date.now()),s:0}}); // 時計が進んだ端末の記録が、ずっと勝ち続けないように
  return{at:b.at,rows,fresh:newer(rows).length};
}

// 開く。戻り値は、まだ使い始めていなければ true
export async function open(name,h){
  onRemote=h.remote;const reload=h.reload||(()=>location.reload());onError=h.error;
  Object.assign(D,blank());
  try{
    const r=indexedDB.open(name,1);
    r.onupgradeneeded=()=>{r.result.createObjectStore("rec",{keyPath:"id"});r.result.createObjectStore("meta")};
    db=await done(r);db.onversionchange=()=>db.close();
    const all=await done(db.transaction("rec").objectStore("rec").getAll());
    // 初期値は時刻1で入れる。バックアップやほかの端末の記録が、必ず勝つように
    if(!all.length){const l=[...flat()].map(([id,v])=>({id,v,t:1,s:0}));await tx(l);l.forEach(x=>recs.set(x.id,x));return true}
    Object.assign(D,{plans:[],bases:[],subs:{}});
    for(const x of all){recs.set(x.id,x);if(x.v!=null)put(x.id,x.v)}
    if(!D.plans.length||!D.bases.length||!Object.keys(D.subs).length){const b=blank();for(const k in b)if(!Object.keys(D[k]).length)D[k]=b[k]}
    if(!recs.has("sb|"+LATE)&&!sameName()){const r={id:"sb|"+LATE,v:J({...SUBS()[LATE],o:(D.subs["学活"]?.o??98)+.5}),t:1,s:0};await tx([r],[],true);recs.set(r.id,r);put(r.id,r.v)}
    return!Object.keys(D.yr).length;
  }finally{
    if(window.BroadcastChannel){chan=new BroadcastChannel(name);chan.onmessage=e=>{
      if(e.data=="wiped"){wiped=true;return location.reload()}
      if(e.data=="reload")return flush().then(reload);
      if(e.data.sent)return void queue(async()=>{for(const[id,t]of e.data.sent){const o=recs.get(id);if(o?.t==t)recs.set(id,{...o,s:1})}});
      // こちらの書きかけを先に保存してから入れる
      flush();queue(async()=>{const l=newer(e.data);l.forEach(x=>{if(x.v==null&&x.id.startsWith("gc"))recs.delete(x.id);else recs.set(x.id,x);put(x.id,x.v)});if(l.length)onRemote()})}}
  }
}
