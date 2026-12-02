(function(root){
  'use strict';
  const statuses=['reading','completed','planned','paused','dropped'];
  function total(entry,meta){return entry.manualTotal ?? meta?.total ?? null;}
  function available(entry,meta,mu){return entry.manualTotal ?? ((entry.kind==='anime'||entry.kind==='series')&&meta?.ongoing ? meta.available : meta?.total) ?? mu?.latest ?? meta?.latest ?? null;}
  function safeReadingUrl(value){try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}}
  // A search address is a user link where {titre} is replaced by the title.
  function safeSearchTemplate(value){return typeof value==='string'&&value.length<=2048&&value.includes('{titre}')&&!!safeReadingUrl(value.replaceAll('{titre}','test'));}
  function searchUrl(template,title){return safeSearchTemplate(template)?safeReadingUrl(template.replaceAll('{titre}',encodeURIComponent(title))):null;}
  const dayKey=(time=Date.now())=>{const d=new Date(time);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
  // Log daily progress per title and remember when a title was finished.
  // Only existing titles count: imports and new additions are not activity.
  function recordActivity(prev,next,now=Date.now()){
    const before=new Map((prev?.entries||[]).map(e=>[e.id,e])),day=dayKey(now);
    let history=next.history||prev?.history||[],changed=false;
    const entries=next.entries.map(e=>{
      const old=before.get(e.id);if(!old)return e;
      let out=e;
      if(e.status==='completed'&&old.status!=='completed'&&e.completedAt==null)out={...out,completedAt:now};
      if(e.status!=='completed'&&old.status==='completed'&&e.completedAt!=null){out={...out};delete out.completedAt;}
      const delta=e.progress-old.progress;
      if(delta){
        const id=day+'|'+e.id,row=history.find(h=>h.id===id);
        if(row||delta>0){
          if(!changed){history=[...history];changed=true;}
          const amount=Math.max(0,(row?.amount||0)+delta);
          history=history.filter(h=>h.id!==id);
          if(amount>0)history.push({id,day,entry:e.id,kind:e.kind,amount});
        }
      }
      return out;
    });
    const result={...next,entries};
    if(changed||next.history||prev?.history)result.history=history;
    return result;
  }
  function streak(history,today=dayKey()){
    const days=new Set((history||[]).filter(h=>h.amount>0).map(h=>h.day));
    const prevDay=k=>{const [y,m,d]=k.split('-').map(Number);return dayKey(new Date(y,m-1,d-1,12).getTime());};
    let current=0,cursor=days.has(today)?today:prevDay(today);
    while(days.has(cursor)){current++;cursor=prevDay(cursor);}
    let best=0,run=0,last=null;
    for(const k of [...days].sort()){run=last&&prevDay(k)===last?run+1:1;best=Math.max(best,run);last=k;}
    return {current,best,activeToday:days.has(today)};
  }
  // Average minutes per unit when the catalogue gives no duration.
  const MINUTES={manga:5,anime:24,series:40,book:1.5};
  function minutes(kind,amount,meta){const per=kind==='anime'?meta?.episodeLength||MINUTES.anime:kind==='series'?meta?.runtime||MINUTES.series:MINUTES[kind]||0;return amount*per;}
  function validateSegments(segments){
    if(!Array.isArray(segments)||segments.length>2000)throw Error('Découpage invalide.');
    let lastNumber=0,lastEnd=0;const ids=new Set();
    for(const s of segments){if(!s||typeof s.id!=='string'||ids.has(s.id)||!Number.isSafeInteger(s.number)||s.number<=lastNumber||!Number.isSafeInteger(s.end)||s.end<=lastEnd)throw Error('Les numéros et fins de tomes/saisons doivent être strictement croissants.');ids.add(s.id);lastNumber=s.number;lastEnd=s.end;}
  }
  function setSegment(segments,number,end){const next=(segments||[]).filter(s=>s.number!==number);next.push({id:'unit:'+number,number,end});next.sort((a,b)=>a.number-b.number);validateSegments(next);return next;}
  function moveEntries(doc,ids,status,now=Date.now()){if(!statuses.includes(status))throw Error('Catégorie invalide.');const selected=new Set(ids);return {...doc,entries:doc.entries.map(e=>selected.has(e.id)?{...e,status,updated:now}:e)};}
  function compareSize(a,b,getTotal,direction=1){const x=getTotal(a),y=getTotal(b);if(x==null)return y==null?a.title.localeCompare(b.title,'fr'):1;if(y==null)return -1;return direction*(x-y)||a.title.localeCompare(b.title,'fr');}
  function validate(doc){
    if(!doc||!Array.isArray(doc.entries)||doc.entries.length>10000)throw Error('Sauvegarde invalide.');
    const ids=new Set();
    for(const e of doc.entries){
      if(!e||typeof e.id!=='string'||!/^(manga|anime):[1-9][0-9]*$|^manual:[a-zA-Z0-9-]+$/.test(e.id)||ids.has(e.id)||!['manga','anime','book','series'].includes(e.kind)||(!e.id.startsWith('manual:')&&!e.id.startsWith(e.kind+':'))||typeof e.title!=='string'||!e.title.trim()||e.title.length>300||!Number.isSafeInteger(e.progress)||e.progress<0||!statuses.includes(e.status)||!Number.isFinite(e.updated)||e.manualTotal!=null&&(!Number.isSafeInteger(e.manualTotal)||e.manualTotal<1)||e.muId!=null&&!/^mu:[1-9][0-9]*$/.test(e.muId))throw Error('Une entrée de la sauvegarde est invalide.');
      ids.add(e.id);
      if(e.readingUrl!==undefined&&(typeof e.readingUrl!=='string'||e.readingUrl.length>2048||e.readingUrl!==''&&!safeReadingUrl(e.readingUrl)))throw Error('Lien de lecture invalide.');
      if(e.segments!==undefined)validateSegments(e.segments);
      if(e.edition!==undefined&&(typeof e.edition!=='string'||e.edition.length>200))throw Error('Édition invalide.');
      if(e.tags!==undefined&&(!Array.isArray(e.tags)||e.tags.length>20||new Set(e.tags).size!==e.tags.length||e.tags.some(t=>typeof t!=='string'||!t.trim()||t!==t.trim()||t.length>40)))throw Error('Listes invalides.');
      if(e.completedAt!==undefined&&!Number.isFinite(e.completedAt))throw Error('Date de fin invalide.');
    }
    if(doc.history!==undefined){
      if(!Array.isArray(doc.history)||doc.history.length>100000)throw Error('Historique invalide.');
      const rows=new Set();
      for(const h of doc.history){if(!h||typeof h.id!=='string'||rows.has(h.id)||!/^\d{4}-\d{2}-\d{2}$/.test(h.day)||typeof h.entry!=='string'||h.id!==h.day+'|'+h.entry||!['manga','anime','book','series'].includes(h.kind)||!Number.isSafeInteger(h.amount)||h.amount<0)throw Error('Historique invalide.');rows.add(h.id);}
    }
    if(doc.readingLinks!==undefined){if(!Array.isArray(doc.readingLinks)||doc.readingLinks.length>1000)throw Error('Liens invalides.');const linkIds=new Set();for(const l of doc.readingLinks){if(!l||typeof l.id!=='string'||linkIds.has(l.id)||typeof l.title!=='string'||!l.title.trim()||l.title.length>200||typeof l.url!=='string'||l.url.length>2048||!safeReadingUrl(l.url)||l.search!==undefined&&!safeSearchTemplate(l.search))throw Error('Lien de lecture invalide.');linkIds.add(l.id);}}
  }
  const trophies=[
    {id:'first',icon:'芽',name:'Le premier pas',description:'Ajouter ton premier manga à la bibliothèque.',goal:1,value:es=>es.filter(e=>e.kind==='manga').length},
    {id:'hundred',icon:'百',name:'Encore un petit chapitre',description:'Lire 100 chapitres. On connaît la chanson.',goal:100,value:es=>es.filter(e=>e.kind==='manga').reduce((s,e)=>s+e.progress,0)},
    {id:'thousand',icon:'千',name:'Les nuits sont courtes',description:'Atteindre 1 000 chapitres lus.',goal:1000,value:es=>es.filter(e=>e.kind==='manga').reduce((s,e)=>s+e.progress,0)},
    {id:'five',icon:'五',name:'Générique de fin',description:'Terminer 5 mangas. Et en commencer 12 autres.',goal:5,value:es=>es.filter(e=>e.kind==='manga'&&e.status==='completed').length},
    {id:'library',icon:'庫',name:'Une étagère ne suffit plus',description:'Avoir 25 mangas dans ta bibliothèque.',goal:25,value:es=>es.filter(e=>e.kind==='manga').length},
    {id:'dragon',icon:'龍',name:'Les sept boules sont réunies',description:'Terminer le manga Dragon Ball. Shenron approuve.',goal:1,value:es=>es.some(e=>e.id==='manga:111'&&e.status==='completed')?1:0},
    {id:'pirate',icon:'海',name:'Cap sur Grand Line',description:'Lire 100 chapitres de One Piece. Le voyage commence.',goal:100,value:es=>es.find(e=>e.id==='manga:38')?.progress||0},
    {id:'anime',icon:'映',name:'Passer le générique ? Jamais.',description:'Regarder 100 épisodes d’animé.',goal:100,value:es=>es.filter(e=>e.kind==='anime').reduce((s,e)=>s+e.progress,0)}
  ];
  root.TsugiDomain={statuses,total,available,validate,trophies,safeReadingUrl,safeSearchTemplate,searchUrl,dayKey,recordActivity,streak,minutes,MINUTES,validateSegments,setSegment,moveEntries,compareSize};
  if(typeof module!=='undefined')module.exports=root.TsugiDomain;
})(typeof window!=='undefined'?window:globalThis);
