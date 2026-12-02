/* Genres, personal lists, TV seasons, history, year in review, random pick and recommendations. */
(()=>{
  const GENRES=[
    {id:'action',label:'Action',kitsu:'action',tv:'Action',ol:'action',keys:['action']},
    {id:'adventure',label:'Aventure',kitsu:'adventure',tv:'Adventure',ol:'adventure',keys:['adventure','aventure','actionadventure']},
    {id:'comedy',label:'Comédie',kitsu:'comedy',tv:'Comedy',ol:'humor',keys:['comedy','comedie','humor','humour','humorousstories']},
    {id:'drama',label:'Drame',kitsu:'drama',tv:'Drama',ol:'drama',keys:['drama','drame']},
    {id:'fantasy',label:'Fantasy',kitsu:'fantasy',tv:'Fantasy',ol:'fantasy',keys:['fantasy','fantasyfiction']},
    {id:'horror',label:'Horreur',kitsu:'horror',tv:'Horror',ol:'horror',keys:['horror','horreur','horrorfiction','horrortales']},
    {id:'mystery',label:'Mystère',kitsu:'mystery',tv:'Mystery',ol:'mystery',keys:['mystery','mystere','mysteryfiction','mysteryanddetectivestories']},
    {id:'crime',label:'Policier',kitsu:'police',tv:'Crime',ol:'crime',keys:['crime','police','detective','detectiveandmysterystories','crimefiction']},
    {id:'romance',label:'Romance',kitsu:'romance',tv:'Romance',ol:'romance',keys:['romance','romancefiction','lovestories']},
    {id:'scifi',label:'Science-fiction',kitsu:'science-fiction',tv:'Science-Fiction',ol:'science_fiction',keys:['sciencefiction','sf']},
    {id:'slice',label:'Tranche de vie',kitsu:'slice-of-life',tv:null,ol:null,keys:['sliceoflife','tranchedevie']},
    {id:'sports',label:'Sport',kitsu:'sports',tv:'Sports',ol:'sports',keys:['sports','sport']},
    {id:'thriller',label:'Thriller',kitsu:'thriller',tv:'Thriller',ol:'thriller',keys:['thriller','thrillers','suspense','suspensefiction']},
    {id:'supernatural',label:'Surnaturel',kitsu:'supernatural',tv:'Supernatural',ol:'supernatural',keys:['supernatural','surnaturel','paranormal']},
    {id:'psychological',label:'Psychologique',kitsu:'psychological',tv:null,ol:'psychological_fiction',keys:['psychological','psychologicalfiction']},
    {id:'history',label:'Historique',kitsu:'historical',tv:'History',ol:'historical_fiction',keys:['historical','history','historicalfiction']}
  ];
  const WHERE={
    manga:[['MANGA Plus','https://mangaplus.shueisha.co.jp/search_result?keyword={titre}'],['Mangas.io','https://www.mangas.io/recherche?q={titre}'],['Webtoon','https://www.webtoons.com/fr/search?keyword={titre}']],
    anime:[['Crunchyroll','https://www.crunchyroll.com/fr/search?q={titre}'],['JustWatch','https://www.justwatch.com/fr/recherche?q={titre}']],
    series:[['JustWatch','https://www.justwatch.com/fr/recherche?q={titre}']],
    book:[['Open Library','https://openlibrary.org/search?q={titre}']]
  };
  const UNITS={manga:['chapitre','chapitres'],anime:['épisode','épisodes'],series:['épisode','épisodes'],book:['page','pages']};
  const unit=(k,n)=>UNITS[k][n>1?1:0];
  const GENRE_KEY='tsugi-genres-v1';
  const state={genre:'',tag:'',randomId:null,recs:null,recKey:'',year:new Date().getFullYear()};
  let genreStore={};try{genreStore=JSON.parse(localStorage.getItem(GENRE_KEY)||'{}')||{};}catch{genreStore={};}
  const canon=v=>String(v||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
  const fmtMinutes=m=>{m=Math.round(m);if(m<60)return m+' min';const h=m/60;return (h<10?h.toFixed(1).replace('.',','):nf.format(Math.round(h)))+' h';};
  const shortDay=k=>{const [y,m,d]=k.split('-').map(Number);return new Date(y,m-1,d).toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long'});};

  /* ───────── Genres ───────── */
  function genreIds(meta,id){
    const raw=(meta?.genres?.length?meta.genres:genreStore[id||meta?.id])||[],out=new Set();
    for(const text of raw)for(const part of [text,...String(text).split(/[,/&;]| - /)]){const key=canon(part);const g=GENRES.find(g=>g.keys.includes(key));if(g)out.add(g.id);}
    return [...out];
  }
  const genreLabel=id=>GENRES.find(g=>g.id===id)?.label||id;
  // Logged-in searches go through the server, which may not send genres: fetch them from Kitsu once.
  let genreQueue=[],genreBusy=false;
  function queueGenres(){
    for(const e of library.entries){if(!/^(manga|anime):\d+$/.test(e.id)||genreStore[e.id]||metadata[e.id]?.genres?.length||genreQueue.includes(e.id))continue;genreQueue.push(e.id);}
    if(!genreBusy&&genreQueue.length)drainGenres();
  }
  async function drainGenres(){
    genreBusy=true;let changed=false;
    while(genreQueue.length){
      const id=genreQueue.shift(),[k,n]=id.split(':');
      try{const r=await fetch(`https://kitsu.app/api/edge/${k}/${n}/categories?page[limit]=20&fields[categories]=title`,{headers:{Accept:'application/vnd.api+json'},signal:AbortSignal.timeout(15000)});if(r.ok){genreStore[id]=(await r.json()).data.map(c=>c.attributes.title).filter(Boolean);changed=true;}}catch{}
      await new Promise(r=>setTimeout(r,350));
    }
    if(changed){try{localStorage.setItem(GENRE_KEY,JSON.stringify(genreStore));}catch{}render();}
    genreBusy=false;
  }

  /* ───────── Catalogue by genre ───────── */
  let tvIndex=null;
  async function tvByWeight(){
    if(tvIndex)return tvIndex;
    const pages=await Promise.all([0,1,2].map(p=>fetch(`https://api.tvmaze.com/shows?page=${p}`).then(r=>r.ok?r.json():[]).catch(()=>[])));
    tvIndex=pages.flat().filter(s=>s.weight>=80).sort((a,b)=>b.weight-a.weight);return tvIndex;
  }
  async function genreSearch(kind,text,genre,page=1,limit=24){
    const g=GENRES.find(x=>x.id===genre);if(!g)throw Error('Genre inconnu.');
    const has=m=>genreIds(m,m.id).includes(genre);
    if(kind==='manga'||kind==='anime'){
      const provider=await import('./catalog.mjs?v=2');
      if(text){const r=await provider.searchMedia({kind,query:text,page});return {data:r.data.filter(has).slice(0,limit),hasNext:r.hasNext,message:g.label+' · résultats de ta recherche.'};}
      if(!g.kitsu)throw Error('Ce genre n’existe pas pour ce format.');
      const r=await provider.searchMedia({kind,page,category:g.kitsu});return {data:r.data.slice(0,limit),hasNext:r.hasNext,message:g.label+' · les plus populaires.'};
    }
    if(kind==='series'){
      if(!g.tv)throw Error('Ce genre n’existe pas pour les séries TV.');
      if(text){const r=await fetch(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(text)}`);const raw=r.ok?await r.json():[];const shows=raw.map(x=>x.show).filter(s=>(s.genres||[]).includes(g.tv));return {data:await tvShowList(shows.slice(0,limit)),hasNext:false,message:g.label+' · résultats de ta recherche.'};}
      const all=(await tvByWeight()).filter(s=>(s.genres||[]).includes(g.tv)),slice=all.slice((page-1)*limit,page*limit);
      return {data:await tvShowList(slice),hasNext:all.length>page*limit,message:g.label+' · les séries les plus suivies.'};
    }
    if(!g.ol)throw Error('Ce genre n’existe pas pour les livres.');
    if(text){const r=await fetch(`https://openlibrary.org/search.json?q=${encodeURIComponent(text)}&subject=${g.ol}&page=${page}&limit=${limit}&fields=key,title,author_name,cover_i,number_of_pages_median,first_publish_year,subject`);if(!r.ok)throw Error('Recherche indisponible.');const raw=await r.json();return {data:raw.docs.map(bookMeta),hasNext:raw.numFound>page*limit,message:g.label+' · résultats de ta recherche.'};}
    const r=await fetch(`https://openlibrary.org/subjects/${g.ol}.json?limit=${limit}&offset=${(page-1)*limit}`);if(!r.ok)throw Error('Recherche indisponible.');
    const raw=await r.json();
    return {data:raw.works.map(w=>bookMeta({key:w.key,title:w.title,author_name:(w.authors||[]).map(a=>a.name),cover_i:w.cover_id,first_publish_year:w.first_publish_year,subject:[g.label,...(w.subject||[])]})),hasNext:raw.work_count>page*limit,message:g.label+' · les livres les plus lus.'};
  }

  /* ───────── Recommendations ───────── */
  function topGenres(k){
    const score={},weight={completed:3,reading:2,paused:1,planned:1,dropped:0};
    for(const e of library.entries.filter(e=>e.kind===k))for(const g of genreIds(metaFor(e),e.id))score[g]=(score[g]||0)+weight[e.status]+((e.tags||[]).length?1:0);
    return Object.entries(score).filter(([,s])=>s>0).sort((a,b)=>b[1]-a[1]).map(([g])=>g).filter(g=>{const x=GENRES.find(y=>y.id===g);return k==='series'?x.tv:k==='book'?x.ol:x.kitsu;}).slice(0,2);
  }
  async function recommend(){
    const box=$('#recommendations');if(!box)return;
    const k=$('#catalog-kind').value,text=$('#catalog-query').value.trim();
    if(view!=='discover'||text||$('#catalog-genre').value){box.hidden=true;return;}
    const top=topGenres(k);if(!top.length){box.hidden=true;return;}
    const key=k+':'+top.join(',');
    if(state.recKey!==key){
      state.recKey=key;state.recs=null;box.hidden=false;box.innerHTML=`<div class="rec-head"><p class="eyebrow">Pour toi</p><h3>On cherche des idées…</h3></div>`;
      try{
        const lists=await Promise.all(top.map(g=>genreSearch(k,'',g,1,k==='series'?12:20).then(r=>r.data).catch(()=>[])));
        if(state.recKey!==key)return;
        const seen=new Set(),items=[];
        for(let i=0;items.length<14&&i<20;i++)for(const list of lists){const m=list[i];if(m&&!seen.has(m.id)&&!entryFor(m.id)){seen.add(m.id);items.push(m);}}
        items.forEach(m=>{if(!metadata[m.id])cache(m);});
        state.recs={items,labels:top.map(genreLabel)};
      }catch{state.recs={items:[],labels:[]};}
    }
    drawRecs();
  }
  function drawRecs(){
    const box=$('#recommendations');if(!box||!state.recs)return;
    if(!state.recs.items.length){box.hidden=true;return;}
    box.hidden=false;box.innerHTML=`<div class="rec-head"><div><p class="eyebrow">Pour toi</p><h3>Parce que tu aimes ${state.recs.labels.map(l=>`<em>${esc(l)}</em>`).join(' et ')}</h3></div></div><div class="rec-row">${state.recs.items.map(m=>card(metadata[m.id]||m)).join('')}</div>`;
  }

  /* ───────── TV seasons ───────── */
  function seasonPosition(list,progress){
    let start=0;for(const s of list){if(progress<=start+s.count)return {season:s.number,episode:progress-start,start,end:start+s.count};start+=s.count;}
    const last=list[list.length-1];return {season:last.number,episode:last.count,start:start-last.count,end:start};
  }
  function progressLabel(e,meta,progress){
    if(e.kind==='series'&&meta.seasonList?.length&&progress>0){const p=seasonPosition(meta.seasonList,progress);return `<strong>S${p.season} É${p.episode}</strong> · ${nf.format(progress)}`;}
    return null;
  }
  function seasonPanel(meta,e){
    const list=meta.seasonList;if(!list?.length)return '';
    const pos=e.progress>0?seasonPosition(list,e.progress):null;let start=0;
    const rows=list.map(s=>{const end=start+s.count,row=`<div class="unit-row"><span>Saison ${s.number}</span><small>${s.count} épisodes · ép. ${start+1} à ${end}</small><button type="button" class="secondary" data-season-done="${end}">${e.progress>=end?'✓ Vue':'Saison vue'}</button></div>`;start=end;return row;}).join('');
    return `<details class="units-panel" open><summary>Saisons · ${list.length}</summary><p class="muted">${pos?`Tu en es à <strong>saison ${pos.season}, épisode ${pos.episode}</strong>.`:'Pas encore commencée.'} Le compteur reste en épisodes cumulés, toutes saisons confondues.</p><div class="unit-list">${rows}</div><form id="season-pos-form" class="season-pos"><label>Saison<select name="season">${list.map(s=>`<option value="${s.number}" ${pos?.season===s.number?'selected':''}>${s.number}</option>`).join('')}</select></label><label>Épisode vu<input name="episode" type="number" min="0" step="1" required value="${pos?.episode??0}"></label><button class="secondary">Enregistrer</button></form><p id="season-pos-message" class="muted" role="status"></p></details>`;
  }

  /* ───────── Lists (tags) ───────── */
  const allTags=()=>[...new Set(library.entries.flatMap(e=>e.tags||[]))].sort((a,b)=>a.localeCompare(b,'fr'));
  function tagPanel(e){
    const tags=e.tags||[],options=[...new Set(['Favoris','Coup de cœur','À relire','À regarder à plusieurs',...allTags()])].filter(t=>!tags.includes(t));
    return `<section class="side-panel"><h3>Mes listes</h3><div class="chip-row">${tags.map(t=>`<span class="chip">${esc(t)}<button type="button" data-untag="${esc(t)}" aria-label="Retirer de ${esc(t)}">×</button></span>`).join('')||'<span class="muted">Ce titre n’est dans aucune liste.</span>'}</div><form id="tag-form" class="inline-form"><input name="tag" list="tag-options" maxlength="40" required placeholder="Favoris, À regarder avec Léa…" aria-label="Nom de la liste"><datalist id="tag-options">${options.map(t=>`<option value="${esc(t)}">`).join('')}</datalist><button class="secondary">Ajouter</button></form></section>`;
  }

  /* ───────── Where to read ───────── */
  function wherePanel(meta){
    const k=meta.kind in WHERE?meta.kind:'manga',title=meta.title||'';
    const own=(library.readingLinks||[]).filter(l=>l.search).map(l=>[l.title,l.search]);
    const links=[...own,...WHERE[k]].map(([name,tpl])=>{const url=D.searchUrl(tpl,title);return url?`<a class="where-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(name)} ↗</a>`:'';}).join('');
    return `<section class="side-panel"><h3>${k==='manga'||k==='book'?'Où le lire':'Où le regarder'}</h3><div class="chip-row">${links}</div><p class="muted small">Recherche « ${esc(title)} » sur ces sites. Copie ensuite l’adresse trouvée dans « Lien de ${k==='manga'||k==='book'?'lecture':'visionnage'} ». Ajoute tes propres sites avec une adresse de recherche dans l’onglet Liens.</p></section>`;
  }

  function detailMarkup(meta,e){
    return `${e&&e.kind==='series'?seasonPanel(meta,e):''}<div class="side-panels">${e?tagPanel(e):''}${wherePanel(meta)}</div>`;
  }
  function bindDetail(meta){
    const header=$('#detail .detail-header > div'),genres=genreIds(meta,meta.id);
    if(header&&genres.length)header.insertAdjacentHTML('beforeend',`<div class="chip-row genre-row">${genres.map(g=>`<span class="chip genre">${esc(genreLabel(g))}</span>`).join('')}</div>`);
    if(state.randomId===meta.id)$('#detail-content').insertAdjacentHTML('afterbegin',`<div class="random-bar"><span>🎲 Le hasard a choisi ce titre.</span><button type="button" class="secondary" data-reroll>Un autre</button></div>`);
    $('#tag-form')?.addEventListener('submit',event=>{event.preventDefault();const tag=String(new FormData(event.target).get('tag')).trim().slice(0,40),e=entryFor(meta.id);if(!tag||!e)return;const tags=[...new Set([...(e.tags||[]),tag])];if(tags.length>20){toast('20 listes maximum par titre.');return;}if(change(meta.id,{tags}))drawDetail(meta);});
    $('#season-pos-form')?.addEventListener('submit',event=>{event.preventDefault();const f=new FormData(event.target),list=meta.seasonList,n=Number(f.get('season')),ep=Number(f.get('episode'));let start=0;for(const s of list){if(s.number===n)break;start+=s.count;}const s=list.find(x=>x.number===n);if(!s||!Number.isSafeInteger(ep)||ep<0||ep>s.count){$('#season-pos-message').textContent='Cette saison compte '+(s?.count??0)+' épisodes.';return;}setSeriesProgress(meta,start+ep);});
  }
  function setSeriesProgress(meta,progress){
    const e=entryFor(meta.id);if(!e)return;
    const total=D.total(e,meta),status=!meta.ongoing&&total!=null&&progress>=total?'completed':e.status==='completed'&&progress<total?'reading':e.status==='planned'&&progress>0?'reading':e.status;
    if(change(e.id,{progress,status})){drawDetail(meta);toast('Progression enregistrée.');}
  }

  /* ───────── Random pick ───────── */
  function pickRandom(){
    const pool=s=>library.entries.filter(e=>e.kind===kind&&!metaFor(e).blocked&&s.includes(e.status));
    let list=pool(['planned']);if(!list.length)list=pool(['reading','paused']);
    if(!list.length){toast(kind==='manga'||kind==='book'?'Ajoute des titres « À lire » et le hasard choisira pour toi.':'Ajoute des titres « À voir » et le hasard choisira pour toi.');return;}
    const others=list.length>1?list.filter(e=>e.id!==state.randomId):list,pick=others[Math.floor(Math.random()*others.length)];
    state.randomId=pick.id;openDetail(pick.id);
  }

  /* ───────── Year in review ───────── */
  function yearData(year){
    const rows=(library.history||[]).filter(h=>h.day.startsWith(year+'-'));
    const meta=id=>metadata[id]||{kind:entryFor(id)?.kind},mins=h=>D.minutes(h.kind,h.amount,meta(h.entry));
    const sum=k=>rows.filter(h=>k.includes(h.kind)).reduce((n,h)=>n+h.amount,0);
    const byDay={},byMonth=Array(12).fill(0),byTitle={},byGenre={};
    for(const h of rows){const m=mins(h);byDay[h.day]=(byDay[h.day]||0)+m;byMonth[Number(h.day.slice(5,7))-1]+=m;const t=byTitle[h.entry]||(byTitle[h.entry]={id:h.entry,kind:h.kind,amount:0,minutes:0});t.amount+=h.amount;t.minutes+=m;for(const g of genreIds(metadata[h.entry],h.entry))byGenre[g]=(byGenre[g]||0)+m;}
    const finished=library.entries.filter(e=>e.completedAt&&new Date(e.completedAt).getFullYear()===year).sort((a,b)=>b.completedAt-a.completedAt);
    return {rows,chapters:sum(['manga']),episodes:sum(['anime','series']),pages:sum(['book']),minutes:rows.reduce((n,h)=>n+mins(h),0),days:Object.keys(byDay).length,best:D.streak(rows,year+'-12-31').best,byDay,byMonth,top:Object.values(byTitle).sort((a,b)=>b.minutes-a.minutes).slice(0,5),genres:Object.entries(byGenre).sort((a,b)=>b[1]-a[1]).slice(0,6),finished};
  }
  function renderYear(){
    const root=$('#year-view');if(!root||root.hidden)return;
    const years=[...new Set([new Date().getFullYear(),...(library.history||[]).map(h=>Number(h.day.slice(0,4)))])].sort((a,b)=>b-a);
    if(!years.includes(state.year))state.year=years[0];
    $('#year-select').innerHTML=years.map(y=>`<option ${y===state.year?'selected':''}>${y}</option>`).join('');
    const y=yearData(state.year),s=D.streak(library.history);
    $('#year-label').textContent=state.year;
    $('#year-stats').innerHTML=[['Chapitres lus',nf.format(y.chapters),'Mangas'],['Épisodes vus',nf.format(y.episodes),'Animés et séries'],['Pages lues',nf.format(y.pages),'Livres'],['Temps estimé',fmtMinutes(y.minutes),'Estimation moyenne'],['Jours actifs',nf.format(y.days),'Au moins une avancée'],['Série record',y.best+' j','Jours d’affilée'],['Série en cours',s.current+' j',s.activeToday?'Déjà validée aujourd’hui':'Avance un titre aujourd’hui']].map(([a,b,c])=>`<div><span>${a.toUpperCase()}</span><strong>${b}</strong><small>${c}</small></div>`).join('');
    const empty=!y.rows.length;
    $('#year-empty').hidden=!empty;$('#year-grid').hidden=empty;
    if(empty)return;
    // Heatmap: one column per week, Monday first.
    const jan1=new Date(state.year,0,1),lead=(jan1.getDay()+6)%7,daysIn=(new Date(state.year+1,0,1)-jan1)/86400000;
    const level=m=>!m?0:m<30?1:m<60?2:m<120?3:4;let cells='';
    for(let i=0;i<lead;i++)cells+='<i class="blank"></i>';
    for(let i=0;i<Math.round(daysIn);i++){const k=D.dayKey(new Date(state.year,0,1+i,12).getTime()),m=y.byDay[k]||0;cells+=`<i class="l${level(m)}" title="${esc(shortDay(k))} · ${m?fmtMinutes(m):'rien'}"></i>`;}
    $('#heatmap').innerHTML=cells;
    const maxMonth=Math.max(1,...y.byMonth),months=['janv.','févr.','mars','avr.','mai','juin','juil.','août','sept.','oct.','nov.','déc.'];
    $('#months').innerHTML=y.byMonth.map((m,i)=>`<div class="month"><span class="value">${m?fmtMinutes(m):''}</span><div class="track"><b style="height:${Math.round(m/maxMonth*100)}%"></b></div><small>${months[i]}</small></div>`).join('');
    const title=id=>entryFor(id)?.title||metadata[id]?.title||'Titre retiré';
    $('#year-top').innerHTML=y.top.map(t=>{const img=safeImage(metadata[t.id]?.image);return `<li><button class="top-title" data-detail="${esc(t.id)}">${img?`<img src="${esc(img)}" alt="" loading="lazy" referrerpolicy="no-referrer">`:'<span class="thumb">次</span>'}<span><strong>${esc(title(t.id))}</strong><small>+${nf.format(t.amount)} ${unit(t.kind,t.amount)} · ${fmtMinutes(t.minutes)}</small></span></button></li>`;}).join('');
    const maxGenre=Math.max(1,...y.genres.map(g=>g[1]));
    $('#year-genres').innerHTML=y.genres.length?y.genres.map(([g,m])=>`<div class="genre-bar"><span>${esc(genreLabel(g))}</span><div class="track"><b style="width:${Math.round(m/maxGenre*100)}%"></b></div><small>${fmtMinutes(m)}</small></div>`).join(''):'<p class="muted">Les genres apparaissent dès que le catalogue les fournit.</p>';
    $('#year-done').innerHTML=y.finished.length?y.finished.map(e=>{const img=safeImage(metaFor(e).image);return `<button class="done-cover" data-detail="${esc(e.id)}" title="${esc(e.title)}">${img?`<img src="${esc(img)}" alt="${esc(e.title)}" loading="lazy" referrerpolicy="no-referrer">`:`<span>${esc(e.title)}</span>`}</button>`;}).join(''):'<p class="muted">Aucun titre terminé cette année pour l’instant.</p>';
    const days=[...new Set(y.rows.map(h=>h.day))].sort().reverse().slice(0,40);
    $('#journal').innerHTML=days.map(d=>`<div class="journal-day"><h4>${esc(shortDay(d))}</h4><ul>${y.rows.filter(h=>h.day===d).map(h=>`<li><button class="text-link" data-detail="${esc(h.entry)}">${esc(title(h.entry))}</button><span>+${nf.format(h.amount)} ${unit(h.kind,h.amount)}</span></li>`).join('')}</ul></div>`).join('');
  }

  /* ───────── Library chrome ───────── */
  function render(){
    // Genre filter: only genres present in the current format.
    const sel=$('#genre-filter');
    if(sel){
      const counts={};for(const e of library.entries.filter(e=>e.kind===kind))for(const g of genreIds(metaFor(e),e.id))counts[g]=(counts[g]||0)+1;
      if(state.genre&&!counts[state.genre])counts[state.genre]=0;
      const html='<option value="">Tous</option>'+GENRES.filter(g=>g.id in counts).map(g=>`<option value="${g.id}" ${state.genre===g.id?'selected':''}>${g.label} (${counts[g.id]})</option>`).join('');
      if(sel.innerHTML!==html)sel.innerHTML=html;
      sel.closest('label').hidden=!Object.keys(counts).length;
    }
    const tags=[...new Set(library.entries.filter(e=>e.kind===kind).flatMap(e=>e.tags||[]))].sort((a,b)=>a.localeCompare(b,'fr'));
    if(state.tag&&!tags.includes(state.tag))state.tag='';
    const box=$('#tag-filters');
    if(box){box.hidden=!tags.length;box.innerHTML=`<span class="tag-label">Mes listes</span>`+['',...tags].map(t=>`<button data-tag-filter="${esc(t)}" aria-pressed="${state.tag===t}">${t?esc(t):'Toutes'}</button>`).join('');}
    const s=D.streak(library.history),total=library.entries.reduce((n,e)=>n+D.minutes(e.kind,e.progress,metaFor(e)),0);
    const line=$('#streak-line');
    if(line)line.innerHTML=library.entries.length?`<span class="streak ${s.current?'on':''}">🔥 ${s.current?`${s.current} jour${s.current>1?'s':''} d’affilée${s.activeToday?'':' · avance un titre aujourd’hui pour continuer'}`:'Avance un titre aujourd’hui pour lancer ta série'}</span>${s.best>1?`<span>Record : ${s.best} jours</span>`:''}<span>⏱ ${fmtMinutes(total)} estimées au total</span>`:'';
    const r=$('#random');if(r)r.textContent=kind==='manga'||kind==='book'?'🎲 Je ne sais pas quoi lire':'🎲 Je ne sais pas quoi regarder';
    if(state.recs&&view==='discover')drawRecs();
    renderYear();
    queueGenres();
  }
  function matches(e){
    if(state.genre&&!genreIds(metaFor(e),e.id).includes(state.genre))return false;
    if(state.tag&&!(e.tags||[]).includes(state.tag))return false;
    return true;
  }

  /* ───────── Events ───────── */
  document.addEventListener('click',event=>{
    const b=event.target.closest('button');if(!b)return;
    if(b.id==='random')pickRandom();
    if(b.hasAttribute('data-reroll'))pickRandom();
    if(b.dataset.tagFilter!==undefined){state.tag=b.dataset.tagFilter;window.TsugiApp.render();}
    if(b.dataset.untag){const e=entryFor(activeId);if(e&&change(e.id,{tags:(e.tags||[]).filter(t=>t!==b.dataset.untag)}))drawDetail(activeMeta);}
    if(b.dataset.seasonDone){const meta=activeMeta,end=Number(b.dataset.seasonDone),e=entryFor(meta.id);if(e)setSeriesProgress(meta,Math.max(e.progress,end));}
  });
  $('#genre-filter')?.addEventListener('change',event=>{state.genre=event.target.value;window.TsugiApp.render();});
  $('#year-select')?.addEventListener('change',event=>{state.year=Number(event.target.value);renderYear();});
  $('#detail').addEventListener('close',()=>{state.randomId=null;});
  const genreSelect=$('#catalog-genre');
  if(genreSelect)genreSelect.innerHTML='<option value="">Tous les genres</option>'+GENRES.map(g=>`<option value="${g.id}">${g.label}</option>`).join('');
  genreSelect?.addEventListener('change',()=>{searchPage=1;search();});
  ['change','submit'].forEach(type=>$(type==='change'?'#catalog-kind':'#search-form').addEventListener(type,()=>setTimeout(recommend,0)));
  window.addEventListener('hashchange',()=>{renderYear();if(location.hash==='#discover')recommend();document.querySelector('nav a.active')?.scrollIntoView({inline:'center',block:'nearest'});});
  window.TsugiFeatures={render,matches,progressLabel,detailMarkup,bindDetail,genreSearch,genreIds,recommend};
  setTimeout(()=>{window.TsugiApp.render();if(location.hash==='#discover')recommend();},0);
})();
