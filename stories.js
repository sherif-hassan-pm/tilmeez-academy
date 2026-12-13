/* ===== Tilmeez reading stories module (library + animated reader + teacher assignment) ===== */
let STORYLIB=null,SFL={lg:"",lv:""},STCUR=null,STPG=0,STASG=[],STSUBS=[],STENROL=[],STTEACH=[];
let STLFOCUS=null;
let STMOTION=!matchMedia("(prefers-reduced-motion: reduce)").matches;
let STREAD={};try{STREAD=JSON.parse(localStorage.stRead||"{}")}catch(e){STREAD={}}
let STOWNER=null,STEPOCH=0,STPENDING=null,START=new Map(),STSTILL=new Map();
const stReset=()=>{STEPOCH++;STOWNER=null;STPENDING=null;STORYLIB=null;STCUR=null;STPG=0;STASG=[];STSUBS=[];STENROL=[];STTEACH=[];STLFOCUS=null;for(const u of [...START.values(),...STSTILL.values()])URL.revokeObjectURL(u);START.clear();STSTILL.clear();window.speechSynthesis?.cancel();document.getElementById("stov")?.remove();const app=document.getElementById("app");if(app?.querySelector(".stgrid"))app.replaceChildren();};
const stLoad=async()=>{const viewer=ME?.id;if(!viewer){stReset();return false}
 if(STOWNER!==viewer){stReset();STOWNER=viewer} else if(STORYLIB)return true;
 if(STPENDING)return STPENDING;
 const generation=STEPOCH;
 STPENDING=(async()=>{const [text,art]=await Promise.all([
  sb.from("reading_story_library").select("id,lg,lv,sc,t,mins,b,m").order("id"),
  sb.from("reading_story_art").select("key,svg").order("key")]);
  if(ME?.id!==viewer||generation!==STEPOCH)return false;
  if(text.error||art.error||!text.data?.length||!art.data?.length){stReset();throw Error(L==="ar"?"تعذّر تحميل مكتبة القصص الآن. حاول مرة أخرى.":"Could not load the story library. Please try again.")}
  for(const row of art.data){const blob=s=>URL.createObjectURL(new Blob([s],{type:"image/svg+xml"}));START.set(row.key,blob(row.svg));STSTILL.set(row.key,blob(row.svg.replace(/<style>[\s\S]*?<\/style>/g,"")))}STORYLIB=text.data;return true;
 })();
 try{return await STPENDING}finally{if(generation===STEPOCH)STPENDING=null}
};
const stArtwork=(x,p,motion=false)=>{const key=(/^[ea]001$/.test(x.id)?"ant":x.sc)+":"+Math.min(p,4),u=(motion&&STMOTION?START:STSTILL).get(key);return u?`<img class="st-private-art" src="${esc(u)}" alt="" aria-hidden="true" loading="lazy">`:""};
window.addEventListener("pagehide",stReset);
window.addEventListener("pageshow",e=>{if(e.persisted&&typeof tab!=="undefined"&&tab==="stories")render()});
const stAsgOf=id=>STASG.filter(a=>a.story_id===id);
const stMyAsg=id=>ME&&ME.role=="student"?stAsgOf(id).filter(a=>a.student_id===ME.id):[];
const stReadRow=aid=>STSUBS.find(r=>r.task_id===aid&&r.student_id===ME.id);
const stMarkLocal=id=>{if(ME){STREAD[ME.id+"|"+id]=Date.now();try{localStorage.stRead=JSON.stringify(STREAD)}catch(e){}}};
const stLocal=id=>ME&&STREAD[ME.id+"|"+id];

/* animated scenes */
/* library view */
async function vStories(){if(!await stLoad())return "";const viewer=ME?.id, generation=STEPOCH,st=ME.role=="student";const current=()=>ME?.id===viewer&&generation===STEPOCH;
 const load=async query=>{const {data,error}=await query;if(error)throw Error(L==="ar"?"تعذّر تحميل واجبات القراءة الآن. حاول مرة أخرى.":"Could not load reading assignments. Please try again.");return data||[]};
 if(!st){[STUS,STENROL,STTEACH]=await Promise.all([load(sb.from("profiles").select("id,full_name,username").eq("role","student").order("full_name")),load(sb.from("student_subjects").select("student_id,subj")),ME.role==="teacher"?load(sb.from("teacher_subjects").select("subj").eq("teacher_id",ME.id)):Promise.resolve([])]);}
 const {data:tasks,error}=await sb.from("reading_story_tasks").select("id,story_id,student_id,teacher_id,due").order("created_at",{ascending:false});
 if(error)return `<div class="card"><p>${L==="ar"?"واجبات القراءة غير متاحة الآن.":"Reading assignments are not available right now."}</p><button class="btn" onclick="render()">${L==="ar"?"حاول مرة أخرى":"Try again"}</button></div>`;
 if(!current())return "";
 STASG=tasks||[];
 STSUBS=STASG.length?await load(sb.from("reading_story_completions").select("task_id,student_id,completed_at")):[];
 if(!current()||!STORYLIB)return "";
 const lib=STORYLIB.filter(x=>(!SFL.lg||x.lg==SFL.lg)&&(!SFL.lv||x.lv==SFL.lv));
 const chip=(cur,v,lbl,fn)=>`<button class="chip ${cur==v?"on":""}" onclick="${fn}">${lbl}</button>`;
 let h=`<div class="ph"><h2>${t("stLib")}</h2><small>${lib.length}/${STORYLIB.length}</small></div><p class="small stlevelnote">${t("stSuggest")}</p>`;
 h+=`<div class="chips stfilters">${chip(SFL.lg,"",t("stAllL"),"SFL.lg='';render()")}${chip(SFL.lg,"en",t("stEn"),"SFL.lg='en';render()")}${chip(SFL.lg,"ar",t("stAr"),"SFL.lg='ar';render()")}</div>`;
 h+=`<div class="chips stfilters">${chip(SFL.lv,"",t("stAllV"),"SFL.lv='';render()")}${["b","i","a"].map(l=>chip(SFL.lv,l,t("lv"+l),"SFL.lv='"+l+"';render()")).join("")}</div>`;
 h+=`<input class="search" type="search" placeholder="🔍 ${t("search")}" oninput="qf(this.value)">`;
 const card=x=>{const asg=st?stMyAsg(x.id):stAsgOf(x.id);const read=st?(asg.length?asg.every(a=>stReadRow(a.id)):stLocal(x.id)):false;const due=asg.filter(a=>!stReadRow(a.id)&&a.due).map(a=>a.due).sort()[0];
  const taglg=`<span class="tag">${x.lg=="en"?t("stEn"):t("stAr")}</span>`;
  const mins=`<span class="tag">⏱ ${x.mins} ${t("stMin")}</span>`;
  let inner=`<div class="stc ${st&&asg.length&&!read?"stass":""}" data-t="${esc(x.t.toLowerCase())}" style="animation-delay:${(lib.indexOf(x)%8)*.05}s" ><button type="button" class="st-open" onclick="stOpen('${x.id}',this)"><div class="sc" style="position:relative">${stArtwork(x,/^[ea]001$/.test(x.id)?1:0)}</div><div class="bd"><b>${esc(x.t)}</b><div class="stf">${taglg}<span class="tag pending">${t("lv"+x.lv)}</span>${mins}${st&&asg.length?`<span class="st soon">📌 ${t("stAssigned")}${due?" · "+esc(due):""}</span>`:""}${st?`<span class="st ${read?"ok":"todo"}">${read?"✅ "+t("stMy"):"● "+t("stNew")}</span>`:""}</div></div></button></div>`;
  if(!st){const rows=stAsgOf(x.id).map(a=>{const rd=STSUBS.filter(r=>r.task_id===a.id);return `<div class="small" style="margin-top:6px">👥 ${esc(nm(STUS.find(p=>p.id===a.student_id)))}${a.due?" · 📆 "+esc(a.due):""} · ✅ ${t("stReadBy")}: ${rd.length?esc(nm(STUS.find(p=>p.id===a.student_id))):t("stNoRead")} <button class="btn sm red" onclick="event.stopPropagation();stUnAsg('${a.id}')">${t("unasBtn")}</button></div>`}).join("");
   inner=`<div class="stc" data-t="${esc(x.t.toLowerCase())}" style="animation-delay:${(lib.indexOf(x)%8)*.05}s"><button type="button" class="st-open" onclick="stOpen('${x.id}',this)"><div class="sc" style="position:relative">${stArtwork(x,/^[ea]001$/.test(x.id)?1:0)}</div><div class="bd"><b>${esc(x.t)}</b><div class="stf">${taglg}<span class="tag pending">${t("lv"+x.lv)}</span>${mins}</div></div></button><div class="bd" style="padding-top:0"><button class="btn sm y" onclick="ED='st${x.id}';render()">📌 ${t("stAss")}</button>${rows}${ED=="st"+x.id?`<div class="card" style="border:2px solid #25d366">${stStudentPicker(x)}<label class="small">${t("due")}</label><input id="sd${x.id}" type="date"><button class="btn" onclick="storyAssign('${x.id}')">${t("asgSave")}</button> ${edCancel()}</div>`:""}</div></div>`}
  return inner};
 if(st){const mine=lib.filter(x=>stMyAsg(x.id).length&&!stMyAsg(x.id).every(a=>stReadRow(a.id)));
  if(mine.length)h+=`<h2>📌 ${t("stFromT")}</h2><div class="stgrid">${mine.map(card).join("")}</div>`}
 h+=`<div class="stgrid">${lib.filter(x=>!st||!stMyAsg(x.id).length||stMyAsg(x.id).every(a=>stReadRow(a.id))).map(card).join("")}</div>`;
 return h+(lib.length?"":emptyBox("📖","stNone"))}

const stLanguageCodes=lg=>lg==="en"?["en","en_us","en_uk"]:["ar"];
const stEligible=x=>{const codes=stLanguageCodes(x.lg);return STUS.filter(p=>STENROL.some(z=>z.student_id===p.id&&codes.includes(z.subj)&&(ME.role==="admin"||STTEACH.some(r=>r.subj===z.subj)))&&!STASG.some(a=>a.story_id===x.id&&a.teacher_id===ME.id&&a.student_id===p.id))};
function stStudentPicker(x){const eligible=stEligible(x);return `<fieldset><legend>${t("pickStu")}</legend>${eligible.map(p=>`<label class="small" style="display:block"><input style="width:auto" type="checkbox" name="story-audience" value="${esc(p.id)}"> ${esc(nm(p))}</label>`).join("")||`<small>${t("noStu")}</small>`}</fieldset>`}
const storyAssign=id=>act(async()=>{const x=STORYLIB.find(z=>z.id==id);if(!x||!["teacher","admin"].includes(ME?.role))return;const allowed=new Set(stEligible(x).map(p=>p.id));const aud=[...document.querySelectorAll('[name="story-audience"]:checked')].map(p=>p.value).filter(p=>allowed.has(p));if(!aud.length)return alert(t("chooseStu"));
 const due=val("sd"+id)||null;const {error}=await sb.from("reading_story_tasks").insert(aud.map(student_id=>({story_id:id,student_id,due})));if(error)throw error;ED=null;alert(t("stAssDone"))});
const stUnAsg=aid=>act(async()=>{if(!["teacher","admin"].includes(ME?.role)||!STASG.some(a=>a.id===aid&&(a.teacher_id===ME.id||ME.role==="admin")))return;if(!confirm(t("del")+"?"))return;const {error}=await sb.from("reading_story_tasks").delete().eq("id",aid);if(error)throw error});

/* animated reader */
function stOpen(id,trigger){const x=STORYLIB?.find(z=>z.id==id);if(!x)return;STLFOCUS=trigger||null;STCUR=x;STPG=0;stDraw();document.getElementById("st-close")?.focus({preventScroll:true})}
function stPages(x){return x.b.concat(x.m?["@@moral@@"]:[])}
function stDraw(){const x=STCUR;if(!x)return;const pg=stPages(x),n=pg.length,i=STPG,moral=pg[i]=="@@moral@@";
 const dir=x.lg=="ar"?"rtl":"ltr";
 const ov=document.getElementById("stov")||(()=>{const d=document.createElement("div");d.id="stov";d.className="stov";d.setAttribute("role","dialog");d.setAttribute("aria-modal","true");d.setAttribute("aria-labelledby","st-read-title");d.addEventListener("keydown",e=>{if(e.key==="Escape"){e.preventDefault();stClose();return}if(e.key!=="Tab")return;const all=[...d.querySelectorAll("button:not(:disabled)")];if(!all.length)return;const i=all.indexOf(document.activeElement);if((e.shiftKey&&i<=0)||(!e.shiftKey&&i===all.length-1)){e.preventDefault();all[e.shiftKey?all.length-1:0].focus()}});document.body.appendChild(d);return d})();
 const asg=ME&&ME.role=="student"?stMyAsg(x.id):[];const unread=asg.find(a=>!stReadRow(a.id));
 const last=i==n-1;
 const walk=`<div class="stbar" style="margin:10px 16px 0;position:relative"><i style="display:block;height:100%;width:${Math.round((i+1)/n*100)}%;background:linear-gradient(90deg,#14b8a6,#fbbf24);border-radius:9px"></i></div>`;
 ov.classList.toggle("st-no-motion",!STMOTION);
 ov.innerHTML=`<div class="scn" dir="${dir}">${stArtwork(x,i,true)}<h2 class="ttl" id="st-read-title" lang="${x.lg}">${esc(x.t)}</h2>
  <button id="st-close" class="btn sm alt" style="position:absolute;top:10px;inset-inline-start:10px;z-index:2" onclick="stClose()">${t("stCls")}</button>
  <button class="btn sm y stlisten" onclick="stSpeak()">${t("stListen")}</button></div>
 ${walk}
 <div class="strd" dir="${dir}" lang="${x.lg}"><p id="st-speech-status" class="small" style="color:#f5ddb0" role="status"></p><button class="btn sm alt" aria-pressed="${!STMOTION}" onclick="stMotion(this)">${STMOTION?(L==="ar"?"أوقف الحركة":"Pause animation"):(L==="ar"?"شغّل الحركة":"Play animation")}</button><div class="stpg" aria-live="polite" style="${moral?"background:linear-gradient(135deg,#fffbeb,#fef3c7);border:2px solid #fbbf24":""}">
 ${moral?`<p style="text-align:center"><b>🌟 ${t("stMoral")}</b></p><p>${esc(x.m)}</p>`:`<p>${esc(pg[i])}</p>`}</div>
 ${last?`<div class="stmoral"><div style="font-size:34px">🎉</div><b>${t("stBravo")}</b><p class="small">${t("stKeep")}</p>
  ${(unread||ME?.role==="student"&&!stLocal(x.id)&&!asg.some(a=>stReadRow(a.id)))?`<button class="btn big y" onclick="stFinish()">${t("stFin")}</button>`:ME&&ME.role=="student"?`<span class="st ok">✅ ${t("stDone")}</span>`:""}</div>`:""}
 <div class="stnav">${i>0?`<button class="btn alt" onclick="stGo(-1)">${dir==="rtl"?"▶":"◀"} ${t("stPrev")}</button>`:""}${!last?`<button class="btn" onclick="stGo(1)">${t("stNext")} ${dir==="rtl"?"◀":"▶"}</button>`:""}</div>
 <div class="small" dir="ltr" style="text-align:center;margin-top:8px;color:#94a3b8">${i+1} / ${n}</div></div>`;
 ov.scrollTop=0}
function stMotion(b){STMOTION=!STMOTION;document.getElementById("stov").classList.toggle("st-no-motion",!STMOTION);b.setAttribute("aria-pressed",String(!STMOTION));b.textContent=STMOTION?(L==="ar"?"أوقف الحركة":"Pause animation"):(L==="ar"?"شغّل الحركة":"Play animation");const art=document.querySelector("#stov .st-private-art");if(art&&STCUR){const key=(/^[ea]001$/.test(STCUR.id)?"ant":STCUR.sc)+":"+Math.min(STPG,4),u=(STMOTION?START:STSTILL).get(key);if(u)art.src=u}}
function stGo(d){if(!STCUR)return;STPG=Math.max(0,Math.min(stPages(STCUR).length-1,STPG+d));stDraw();stSpeak(true);document.querySelector(d>0?'#stov button[onclick="stGo(1)"], #stov button[onclick="stFinish()"]':'#stov button[onclick="stGo(-1)"]')?.focus({preventScroll:true})}
function stSpeak(auto){const api=window.speechSynthesis;if(auto===true){api?.cancel();return}const x=STCUR;if(!x)return;
 const indicator=document.getElementById("st-speech-status"),voices=api?.getVoices()||[],voice=voices.find(v=>v.localService&&(v.lang.toLowerCase()===x.lg||v.lang.toLowerCase().startsWith(x.lg+"-")));
 if(!voice){if(indicator)indicator.textContent=L==="ar"?"لا يتوفر صوت محلي لهذه اللغة على هذا الجهاز.":"A local reading voice for this language is not available on this device.";return}
 api.cancel();const pg=stPages(x),sp=new SpeechSynthesisUtterance(pg[STPG]==="@@moral@@"?x.m:pg[STPG]);sp.voice=voice;sp.lang=voice.lang;sp.rate=.9;sp.onerror=()=>{if(indicator)indicator.textContent=L==="ar"?"تعذّر تشغيل الصوت.":"Could not play the reading voice."};if(indicator)indicator.textContent="";api.speak(sp)}
function stFinish(){const x=STCUR;if(ME?.role!=="student"||!x||STPG!==stPages(x).length-1)return;const ids=stMyAsg(x.id).filter(a=>!stReadRow(a.id)).map(a=>a.id);
 act(async()=>{if(ids.length){const rows=ids.map(task_id=>({task_id}));const {error}=await sb.from("reading_story_completions").upsert(rows,{onConflict:"task_id",ignoreDuplicates:true});if(error)throw error;STSUBS.push(...rows.map(r=>({...r,student_id:ME.id})))}stMarkLocal(x.id);stConfetti();stDraw()})}
function stConfetti(){if(!STMOTION||matchMedia("(prefers-reduced-motion: reduce)").matches)return;const em=["#fbbf24","#5eead4","#fdba74","#93c5fd"] ;for(let i=0;i<26;i++){const d=document.createElement("div");d.className="confetto";d.setAttribute("aria-hidden","true");d.style.background=em[i%em.length];d.style.left=(Math.random()*100)+"vw";d.style.animationDuration=(1.6+Math.random()*1.6)+"s";d.style.animationDelay=(Math.random()*.5)+"s";document.body.appendChild(d);setTimeout(()=>d.remove(),3600)}}
async function stClose(){window.speechSynthesis?.cancel();const ov=document.getElementById("stov");if(ov)ov.remove();const previous=STCUR?.id;STCUR=null;const trigger=STLFOCUS;STLFOCUS=null;await render();const equivalent=previous&&[...document.querySelectorAll('.st-open')].find(b=>b.getAttribute('onclick')===`stOpen('${previous}',this)`);(equivalent||trigger)?.focus({preventScroll:true})}
