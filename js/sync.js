// 自分のGoogleのスプレッドシートとの同期。ボタンを押したときだけ動く。
// 通信は、登録のときに受け取った鍵で署名する。鍵は取り出せない形で端末に置く。考え方は docs/06_同期のしくみ.md
import{D,TODAY,add,mon,fyOf,uid,mdw,slotAt,per,parse,sname,TK,taskKind}from"./model.js";
import{flush,outgoing,sent,receive,resend,meta}from"./store.js";

const enc=new TextEncoder,ALG={name:"HMAC",hash:"SHA-256"};
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const unb64=s=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
const load=k=>crypto.subtle.importKey("raw",unb64(k),ALG,false,["sign"]);
const WHY={auth:"この端末は登録されていません。スプレッドシートで失効させたか、登録コードの期限(10分)が切れています。新しい登録コードで登録し直してください。",time:"端末の時計がずれています。日付と時刻を自動の設定にしてください。",replay:"通信が重なりました。もう一度押してください。",busy:"混み合っています。少し待って、もう一度押してください。",perm:"この端末は閲覧のみです。",bad:"通信の形が正しくありません。アプリとスプレッドシートのコードを新しいものにしてください。",server:"スプレッドシート側でエラーが起きました。"};

export let cfg=null;
const save=async o=>{cfg={...cfg,...o};await meta("sync",cfg)};
export const ready=async()=>cfg=await meta("sync")||null;

async function call(c,a,payload){
  // 時刻は必ず前回より大きくする。同じ通信の使い回しを、相手が見分けられるように
  c.lastT=Math.max(Date.now(),(c.lastT||0)+1);if(cfg)await save({lastT:c.lastT});
  const p=JSON.stringify(payload),s=b64(await crypto.subtle.sign("HMAC",c.key,enc.encode(["v1",c.id,c.lastT,a,p].join("\n"))));
  let r;
  try{
    // text/plain なら事前の確認(preflight)が起きない。GASはそれに答えられない
    r=await(await fetch(c.url,{method:"POST",headers:{"Content-Type":"text/plain;charset=utf-8"},body:JSON.stringify({v:1,d:c.id,t:c.lastT,a,p,s}),redirect:"follow",credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(12e4)})).json();
  }catch(e){console.warn(e);throw Error(navigator.onLine?"スプレッドシートにつながりませんでした。少し待って、もう一度押してください。続くときは、ウェブアプリのデプロイを確かめてください。":"通信がありません。つながる所で、もう一度押してください。")}
  if(!r.ok){
    // 時計が進んでいたときの時刻を残すと、直したあとも断られ続ける
    if(r.error=="time"&&cfg)await save({lastT:0});
    if(r.error=="perm"&&cfg)await save({role:r.role});
  }
  if(!r.ok)throw Object.assign(Error((WHY[r.error]||"同期できませんでした。")+(r.detail?`(${r.detail})`:"")),{code:r.error});
  return r;
}

export async function register(code){
  const m=/^SB1\.([\w-]+)$/.exec(code.replace(/\s+/g,""));let o;
  try{o=JSON.parse(new TextDecoder().decode(unb64(m[1])));if(!/^[0-9a-f]{16}$/.test(o.d)||unb64(o.k).length!=32)throw 0}catch{throw Error("登録コードの形が違います。最初の SB1. から最後まで貼ってください。")}
  if(!/^https:\/\/script\.google\.com\/[^?#]+\/exec$/.test(o.u))throw Error("接続先がGoogleのスクリプトではありません。");
  const c={url:o.u,id:o.d,key:await load(o.k),lastT:0},old=cfg;cfg=null;let r;
  try{r=await call(c,"register",{})}catch(e){cfg=old;throw e}
  // 新しいシートかもしれないので、持っている記録をすべて送り直す
  await resend();await save({...c,key:await load(r.key),role:r.role,since:0,at:0,boot:false,full:null});
}
export const forget=async()=>{cfg=null;await meta("sync",null)};

// カレンダーの期間。年間は、過ぎた分も含めた今年度
const year=()=>{const y=fyOf(TODAY),e=y+1+"-03-31",n=add(TODAY,31);return{from:y+"-04-01",to:e>n?e:n}};
const span=()=>D.range=="年間"?year():{from:mon(TODAY),to:add(TODAY,D.range=="1週間"?7:31)};

function setCals(c){
  const ids=c.list.map(x=>x.id),got=c.list.filter(x=>!x.skip&&!x.error).map(x=>x.id);
  // 読むのをやめたか、共有が解除されたカレンダーは、端末の控えも消す
  D.cals=D.cals.filter(x=>ids.includes(x.id));
  const H={行事:250,予定:158,期限:18,祝日:338,学級締切:182,分掌締切:42};
  for(const x of c.list){const o=D.cals.find(k=>k.id==x.id),tk=taskKind(x.name);
    if(o){o.name=x.name;
      // 前の版で「予定」などになっていた学級・分掌は、一度だけ締め切り扱いに直す。あとで設定で変えられる
      if(tk&&!o.tk){o.kind=tk;o.h=H[tk];o.tk=1}
    }else{
      const kind=tk||(/祝日|holiday/i.test(x.name)?"祝日":/期限|締|〆|提出/.test(x.name)?"期限":x.own&&!/行事|学校/.test(x.name)?"予定":"行事");
      D.cals.push({id:x.id,name:x.name,kind,h:H[kind],sync:true,show:true,...(tk?{tk:1}:{})})}}
  const n={},range=Object.fromEntries(c.list.map(x=>[x.id,[x.from||c.from,x.to||c.to]])),out=e=>e.date<range[e.cal][0]||e.date>range[e.cal][1];
  D.events=D.events.filter(e=>e.local||ids.includes(e.cal)&&(!got.includes(e.cal)||out(e))).concat(c.events.map(([cal,date,time,title,uid,memo])=>{const k=cal+"_"+date;n[k]=(n[k]||0)+1;return{id:k+"_"+n[k],date,time,title,cal,...(uid?{uid}:{}),...(memo?{memo}:{})}}));
  return got;
}

// 負けた記録の場所と、消えた中身
const say=({id,v})=>{
  const[k,a,b]=id.split("|"),x=v&&JSON.parse(v),at=()=>mdw(a)+(slotAt(a,b)?" "+per(slotAt(a,b)):"");
  return k=="nt"?`${at()}の備考「${String(x).slice(0,60)}」`:k=="ns"?(([d,s])=>`${mdw(d)}${slotAt(d,s)?" "+per(slotAt(d,s)):""}の「特」の印`)([a,b]):k=="ch"?`${at()}の教科(${parse(x).map(p=>p.n||sname(p.s)).join("・")})`:k=="tk"||k=="ug"||k=="ev"?`「${x?x.title:"消したもの"}」`:k=="dy"?`${mdw(a)}の授業日と休み`:k=="st"&&a.startsWith("ck:")?"締め切りのチェック":({pl:"コマ割り",bs:"基本時間割",sb:"教科の設定",yr:"学年と時数の設定",vc:"休みの期間",cl:"カレンダーの設定"})[k]||"設定";
};

// 1回の通信に入るだけ取り出す。中身は2回JSONにするので、記号の分だけ長くなる
const LONG=45e3,size=o=>JSON.stringify(JSON.stringify(o.v??"null")).length*1.2+150;
function pack(l){const a=[];let n=0;while(l.length&&a.length<2000&&(!a.length||n+size(l[0])<2e5)){n+=size(l[0]);a.push(l.shift())}return a}

export let busy="";
export async function sync(step=()=>{}){
  if(busy)throw Error("同期している途中です。");busy="同期しています…";
  const run=async lock=>{
    if(!lock)throw Error("ほかのタブで同期している途中です。");
    // ほかのタブで同期したあとかもしれないので、読み直す
    await ready();if(!cfg)throw Error(WHY.auth);
    if(!await flush())throw Error("端末に保存できないので、同期を止めました。");
    let up=0,down=0,lost=[],cal,calError="",more=false;
    const ask=async(ops,since,q)=>{
      // 締め切りのカレンダーは、期間の選び方に関係なく年度ぜんぶを読み、備考も受け取る
      const tk=D.cals.filter(c=>c.sync&&TK[c.kind]).map(c=>c.id);
      const b={since,ops:ops.map(o=>[o.id,o.v??"null",o.t]),...(q?{cal:{...q,skip:D.cals.filter(c=>!c.sync).map(c=>c.id),...(tk.length?{wide:{...year(),ids:tk},memo:tk}:{})}}:{})};
      const r=await call(cfg,"sync",b);cal=r.cal;if(r.calError)calError=r.calError;return r};
    const add_=async(rows,ops,o)=>{await sent(ops);const g=await receive(rows,ops,cfg.role!="rw");up+=ops.length;down+=g.n;lost.push(...g.lost);await save(o);busy=`同期しています… 送った${up}件、受け取った${down}件`;step(busy)};
    const go=async(ops,q)=>{const r=await ask(ops,cfg.since,q);await add_(r.rows,ops,{since:r.next,role:r.role});return more=r.more};
    // 初めてのときは、全部そろってから入れる。この端末の初期値で、ほかの端末の記録をじゃましないように
    if(!cfg.boot){const all=[];let s=0,r;do{r=await ask([],s);all.push(...r.rows);s=r.next}while(r.more);await add_(all,[],{since:s,role:r.role,boot:true})}
    const mine=()=>cfg.role=="rw"?outgoing().filter(o=>(o.v||"").length<=LONG):[];
    // 年度の全部を読んだことのあるカレンダーは、選んだ期間だけでよい
    const fy=fyOf(TODAY),done=()=>cfg.full?.fy==fy?cfg.full.ids:[];
    let l=mine();do{const ops=pack(l);await go(ops,l.length||!done().length?null:span())}while(l.length);
    while(more)await go([]);
    const use=async()=>{const c=cal;cal=null;if(!c)return[];const got=setCals(c);if(c.list.some(x=>x.error))calError||=c.list.filter(x=>x.error).map(x=>x.name).join("、");n=c.events.length;return got};
    let n=0;const got=await use();
    if(!done().length||got.some(i=>!done().includes(i))){await go([],year());if(cal){const g=await use();await save({full:{fy,ids:g}})}}
    else await save({full:{fy,ids:done().filter(i=>D.cals.some(c=>c.id==i&&c.sync))}});
    await flush();
    // 受け取ったカレンダーの設定も、続けて送っておく
    for(l=mine();l.length;)await go(pack(l));
    await save({at:Date.now()});
    return{up,down,lost:lost.map(say),events:n,calError,cals:D.cals.length,long:cfg.role=="rw"?outgoing().filter(o=>(o.v||"").length>LONG).map(say):[]};
  };
  try{
    const once=()=>navigator.locks?navigator.locks.request("shuan-sync",{ifAvailable:true},run):run(true);
    // 権限が「閲覧のみ」に変わっていたら、受け取るだけでやり直す
    try{return await once()}catch(e){if(e.code!="perm")throw e;return await once()}
  }finally{busy=""}
}
