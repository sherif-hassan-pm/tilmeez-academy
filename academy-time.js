/* Cairo is the scheduling zone; students see the same instants in their device zone. */
const AcademyTime=(()=>{
 const BASE='Africa/Cairo', caches=new Map(), failure={gap:'academy_time_gap',overlap:'academy_time_overlap',invalid:'academy_time_invalid'};
 const deviceZone=()=>{try{return Intl.DateTimeFormat().resolvedOptions().timeZone||BASE}catch{return BASE}};
 const viewerZone=role=>role==='student'?deviceZone():BASE;
 const locale=lang=>lang==='ar'?'ar-EG':'en-GB';
 function clock(z){if(!caches.has(z))caches.set(z,new Intl.DateTimeFormat('en-GB-u-ca-iso8601-nu-latn',{timeZone:z,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}));return caches.get(z)}
 function fields(instant,z){const d=new Date(instant);if(!Number.isFinite(d.valueOf()))return null;return Object.fromEntries(clock(z).formatToParts(d).map(p=>[p.type,p.value]));}
 function wall(instant,z=BASE){const f=fields(instant,z);return f?`${f.year.padStart(4,'0')}-${f.month}-${f.day}T${f.hour}:${f.minute}`:''}
 const day=(instant,z=BASE)=>wall(instant,z).slice(0,10);
 function fromWall(value,z=BASE,unchanged){
  if(unchanged&&wall(unchanged,z)===value)return new Date(unchanged).toISOString();
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))throw new Error(failure.invalid);
  const candidate=Date.parse(value+':00Z');
  if(!Number.isFinite(candidate)||new Date(candidate).toISOString().slice(0,16)!==value)throw new Error(failure.invalid);
  const offsets=new Set();
  for(const delta of [-172800000,0,172800000]){
   const stamp=candidate+delta, f=fields(stamp,z);
   offsets.add(Date.parse(`${f.year.padStart(4,'0')}-${f.month}-${f.day}T${f.hour}:${f.minute}:${f.second}Z`)-stamp);
  }
  const valid=[...offsets].map(delta=>candidate-delta).filter(instant=>wall(instant,z)===value);
  if(valid.length!==1)throw new Error(valid.length?failure.overlap:failure.gap);
  return new Date(valid[0]).toISOString();
 }
 function label(instant,z=BASE,lang='en'){
  if(z===BASE)return lang==='ar'?'بتوقيت مصر':'Egypt time';
  try{return new Intl.DateTimeFormat(locale(lang),{timeZone:z,timeZoneName:'shortGeneric'}).formatToParts(new Date(instant)).find(p=>p.type==='timeZoneName')?.value||z}catch{return z}
 }
 function format(instant,{z=BASE,lang='en',date=true,seconds=false,showZone=true}={}){
  if(!instant||!Number.isFinite(new Date(instant).valueOf()))return '';
  const value=new Intl.DateTimeFormat(locale(lang),{timeZone:z,...(date?{year:'numeric',month:'short',day:'numeric'}:{}),hour:'2-digit',minute:'2-digit',...(seconds?{second:'2-digit'}:{})}).format(new Date(instant));
  return showZone?`${value} (${label(instant,z,lang)})`:value;
 }
 return {BASE,day,format,fromWall,label,viewerZone,wall,failure};
})();
if(typeof module!=='undefined')module.exports=AcademyTime;
