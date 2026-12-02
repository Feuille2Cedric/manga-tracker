const {test}=require('node:test');
const assert=require('node:assert/strict');
const D=require('../site/domain.js');
const S=require('../site/library-sync.js');
const e={id:'manga:13',kind:'manga',title:'One Piece',progress:10,status:'reading',manualTotal:null,muId:null,updated:1};
const at=(y,m,d)=>new Date(y,m-1,d,15).getTime();
test('progress increases are logged per day and title',()=>{
  let doc={entries:[e]};
  doc=D.recordActivity(doc,{entries:[{...e,progress:13}]},at(2026,12,2));
  doc=D.recordActivity(doc,{...doc,entries:[{...e,progress:15}]},at(2026,12,2));
  assert.deepEqual(doc.history,[{id:'2026-12-02|manga:13',day:'2026-12-02',entry:'manga:13',kind:'manga',amount:5}]);
  D.validate(doc);
});
test('corrections lower today only; new titles and imports are not activity',()=>{
  let doc=D.recordActivity({entries:[e]},{entries:[{...e,progress:14}]},at(2026,12,2));
  doc=D.recordActivity(doc,{...doc,entries:[{...e,progress:12}]},at(2026,12,2));
  assert.equal(doc.history[0].amount,2);
  const imported=D.recordActivity(doc,{...doc,entries:[...doc.entries,{...e,id:'manga:1',progress:500}]},at(2026,12,2));
  assert.equal(imported.history.length,1);
  const corrected=D.recordActivity({entries:[e]},{entries:[{...e,progress:5}]},at(2026,12,3));
  assert.equal(corrected.history,undefined);
});
test('completion date is set once and cleared when reopened',()=>{
  const done=D.recordActivity({entries:[e]},{entries:[{...e,status:'completed'}]},500);
  assert.equal(done.entries[0].completedAt,500);
  const again=D.recordActivity(done,{entries:[{...done.entries[0],progress:11}]},900);
  assert.equal(again.entries[0].completedAt,500);
  const reopened=D.recordActivity(done,{entries:[{...done.entries[0],status:'reading'}]},900);
  assert.equal(reopened.entries[0].completedAt,undefined);
});
test('streaks count consecutive active days, today optional',()=>{
  const h=['2026-11-20','2026-11-21','2026-11-22','2026-11-30','2026-12-01'].map(day=>({id:day+'|manga:13',day,entry:'manga:13',kind:'manga',amount:1}));
  assert.deepEqual(D.streak(h,'2026-12-02'),{current:2,best:3,activeToday:false});
  assert.deepEqual(D.streak(h,'2026-12-01'),{current:2,best:3,activeToday:true});
  assert.equal(D.streak(h,'2026-12-04').current,0);
});
test('time estimates use catalogue durations when known',()=>{
  assert.equal(D.minutes('manga',10),50);
  assert.equal(D.minutes('series',2,{runtime:22}),44);
  assert.equal(D.minutes('anime',1),24);
});
test('tags and search addresses are validated',()=>{
  D.validate({entries:[{...e,tags:['Favoris','Été 2027']}]});
  for(const tags of [['a','a'],[''],[' x'],'Favoris',Array(21).fill(0).map((_,i)=>'t'+i)])assert.throws(()=>D.validate({entries:[{...e,tags}]}));
  assert.equal(D.searchUrl('https://site.test/?s={titre}','One Piece'),'https://site.test/?s=One%20Piece');
  assert.equal(D.searchUrl('javascript:alert(1)//{titre}','x'),null);
  assert.throws(()=>D.validate({entries:[],readingLinks:[{id:'1',title:'X',url:'https://a.test',search:'https://a.test/no-placeholder'}]}));
});
test('history rows from two devices merge instead of overwriting',()=>{
  const base={entries:[e],history:[]};
  const local={entries:[e],history:[{id:'2026-12-02|manga:13',day:'2026-12-02',entry:'manga:13',kind:'manga',amount:2}]};
  const remote={entries:[e],history:[{id:'2026-12-01|manga:13',day:'2026-12-01',entry:'manga:13',kind:'manga',amount:4}]};
  const merged=S.reconcile(base,local,remote).document;
  assert.equal(merged.history.length,2);
  assert.equal(S.pending(base,local),1);
});
