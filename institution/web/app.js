const el=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const names={oldbalanceDest:"Recipient starting balance",hour_of_day:"Transaction hour",newbalanceOrig:"Sender closing balance",
 newbalanceDest:"Recipient closing balance",real_estate_loans:"Property loans",open_lines:"Open accounts",late_90:"90+ days late",
 late_30_59:"30–59 days late",late_60_89:"60–89 days late",debt_ratio:"Debt ratio",missing_fields:"Some inputs use default values",
 derived_closing:"Closing balances were inferred from the selected outcome",sender_mismatch:"Sender debit differs from transaction amount",
 recipient_mismatch:"Recipient credit differs from transaction amount",no_movement:"No recorded balance change",
 above_start:"Amount exceeds starting balance",balance_emptied:"Sender balance fell to zero",
 over_limit:"Balance exceeds reported limit",payments_exceed_income:"Payments exceed income",
 accounts_inconsistent:"Property loan count exceeds open accounts",usage_without_account:"Positive usage with no open accounts",
 late_events:"One or more late payments"};
const words=s=>esc(Object.hasOwn(names,s)?names[s]:s).replaceAll('_',' ');
const pct=p=>p<.0001?'<0.01%':p>.9999?'>99.99%':(100*p).toFixed(2)+'%';
const when=s=>new Date(s).toLocaleString();
let key='',user=null,offset=0,selected='',pending=[],revision=0,epoch=0;
const limit=10;
function notify(text=''){
  el('message').textContent=text;el('message').hidden=!text;
}
function logout(){
  key=''; user=null; pending=[]; offset=0; selected=''; revision++;epoch++;
  el('upload').close();
  for(const name of ['key','file','kind','state'])el(name).value='';
  for(const name of ['identity','metrics','rows','detail','preview','count','upload-error'])el(name).replaceChildren();
  el('signin').hidden=false;
  el('workspace').hidden=el('exit').hidden=true;
  notify();
}
async function request(path,body){
  const session=epoch;
  const options={headers:{Authorization:'Bearer '+key},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(25000)};
  if(body){options.method='POST';options.headers['Content-Type']='application/json';options.body=JSON.stringify(body)}
  const response=await fetch('/v1/'+path,options);
  const data=await response.json();
  if(session!==epoch)throw Error('Session changed.');
  if(!response.ok){
    if(response.status===401)logout();
    throw Error(data.detail||'Request failed. Refresh the queue.');
  }
  return data;
}
const score=r=>r.score==null?esc(pct(r.probability)):String(r.score);
const badge=r=>`<span class="band ${esc(r.band)}">${r.band==='review'?'Review':r.band==='higher'?'Higher risk':'Lower risk'}</span>`;
function view(data){
  const r=data.report,x=r.explanation;
  const flags=r.flags.length?r.flags.map(f=>`<li>${words(f)}</li>`).join(''):'<li>No rule flags. Source verification still required.</li>';
  const factors=x.items.map(it=>`<div class="pair"><span>${esc(it.name)}${it.assumed?' (assumed)':''}</span>
    <b class="${it.impact>0?'pos':it.impact<0?'neg':''}">${it.impact>0?'+':''}${it.impact.toFixed(3)}</b></div>`).join('');
  el('detail').innerHTML=`<div class="eyebrow">${esc(data.kind)} · ${words(data.state)}</div>
  <div class="pair"><span class="title">${score(r)} ${r.score==null?'fraud risk':'FinGuard score'}</span>${badge(r)}</div>
  <small>Reference ${esc(data.ref)}</small>
  <p>${data.kind==='credit'?esc(pct(r.probability))+' estimated risk of being 90+ days late within two years. Review age-related model limitations.':'Simulated training data. Only assess a recorded transaction with its final balances.'}</p>
  <h3>Evidence to verify</h3><ul>${flags}</ul>
  <p>Assumptions · ${r.assumptions.map(words).join(', ')||'None'}</p>
  <p>Derived fields · ${r.derived.map(words).join(', ')||'None'}</p>
  <h3>Strongest influences</h3>
  ${x.items.slice(0,3).map(i=>`<div class="pair"><span>${esc(i.name)}${i.assumed?' (assumed)':''}</span><b>${i.impact>0?'Raises risk':i.impact<0?'Lowers risk':'Neutral'}</b></div>`).join('')}
  <details><summary>View full TreeSHAP explanation</summary>
  <p>Positive values raise model risk. Values are in raw log-odds before calibration. They do not establish cause.</p>${factors}
  <p>Baseline ${x.baseline.toFixed(4)} · Final ${x.margin.toFixed(4)}</p>
  <small>Model ${esc(r.model_version)} · ${esc(r.policy)} · ${esc(r.calibration)} calibration<br>Bundle ${esc(r.bundle_sha256)}</small></details>
  ${user.role==='reviewer'&&data.state!=='reviewed'?`<form id="review">
    <label for="to">Record review</label><select id="to">${Object.keys(user.reasons).filter(s=>s!==data.state).map(s=>`<option value="${esc(s)}">${words(s)}</option>`).join('')}</select>
    <label for="reason">Reason</label><select id="reason" required></select>
    <button class="primary">Save review</button></form>`:''}
  <h3>Case history</h3>${data.events.map(e=>`<div class="pair"><span>${words(e.action)} · ${words(e.reason)}<small>${esc(when(e.ts))}</small></span><b>${esc(e.actor)}</b></div>`).join('')}`;
  if(el('review')){
    const reasons=()=>{el('reason').innerHTML='<option value="">Choose a reason</option>'+user.reasons[el('to').value].map(s=>`<option value="${esc(s)}">${words(s)}</option>`).join('')};
    el('to').onchange=reasons; reasons();
    el('review').onsubmit=async e=>{
      e.preventDefault();
      const button=e.target.querySelector('button');
      button.disabled=true;
      try{
        await request('cases/'+data.id+'/review',{version:data.version,state:el('to').value,reason:el('reason').value});
        notify('Review saved.');await refresh();
      }catch(err){notify(err.message)}finally{button.disabled=false}
    };
  }
}
async function open(id,scroll=false){
  selected=id;
  const rev=revision;
  el('detail').textContent='Loading case…';
  document.querySelectorAll('[data-id]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.id===id)));
  try{
    const data=await request('cases/'+id);
    if(rev!==revision||id!==selected)return;
    view(data);
    if(scroll&&matchMedia('(max-width:850px)').matches)el('detail').scrollIntoView();
  }catch(err){if(rev===revision)el('detail').textContent=err.message}
}
async function refresh(){
  const rev=++revision, query=new URLSearchParams({limit,offset});
  for(const field of ['kind','state'])if(el(field).value)query.set(field,el(field).value);
  try{
    const [s,q]=await Promise.all([request('summary'),request('cases?'+query)]);
    if(rev!==revision)return;
    if(q.total&&offset>=q.total){offset=0;return refresh()}
    el('metrics').innerHTML=[['All cases',s.total],['Queued',s.by_state.queued],['Needs evidence',s.by_state.needs_evidence],['Escalated',s.by_state.escalated]].map(([k,n])=>`<div class="metric"><span>${k}</span><b>${n}</b></div>`).join('');
    el('rows').innerHTML=q.items.map(item=>`<button class="row" data-id="${esc(item.id)}">
      <span>${item.kind==='fraud'?'Fraud':'Credit'} · ${esc(item.ref.slice(0,8))}<small>${words(item.state)} · ${item.report.assumptions.length} assumed</small></span>
      ${badge(item.report)}<b>${score(item.report)}</b></button>`).join('')||'<p class="empty">No cases match this view.</p>';
    el('count').textContent=q.total?`${offset+1}–${offset+q.items.length} of ${q.total}`:'0 cases';
    el('prev').disabled=offset===0;el('next').disabled=offset+limit>=q.total;
    if(q.items.length)await open(q.items.some(r=>r.id===selected)?selected:q.items[0].id);
    else{selected='';el('detail').textContent=user.role==='analyst'?'Use Add cases to import a check or try the sample batch.':'New cases will appear here when an analyst submits them.'}
  }catch(err){if(rev===revision)notify(err.message)}
}
el('login').onsubmit=async e=>{
  e.preventDefault();notify();epoch++;
  key=el('key').value.trim();el('key').value='';
  const btn=e.target.querySelector('button');btn.disabled=true;
  try{
    user=await request('me');
    el('identity').textContent=[user.org,user.actor,user.role].join(' · ');
    el('signin').hidden=true;el('workspace').hidden=el('exit').hidden=false;
    el('new').hidden=user.role!=='analyst';
    await refresh();
  }catch(err){logout();notify(err.message)}finally{btn.disabled=false}
};
el('exit').onclick=logout;
el('rows').onclick=e=>{const b=e.target.closest('[data-id]');if(b)open(b.dataset.id,true)};
el('prev').onclick=()=>{offset=Math.max(0,offset-limit);refresh()};
el('next').onclick=()=>{offset+=limit;refresh()};
el('refresh').onclick=()=>{notify();refresh()};
el('state').onchange=el('kind').onchange=()=>{offset=0;refresh()};
function preview(cases){
  pending=cases;
  el('send').disabled=!cases.length;
  el('upload-error').textContent='';
  el('preview').innerHTML=cases.map(c=>`<div class="pair"><b>${esc(c.kind)}</b><small>${esc(c.reference)}</small></div>`).join('');
}
el('new').onclick=()=>{preview([]);el('file').value='';el('upload').showModal()};
el('close').onclick=()=>el('upload').close();
el('upload').onclose=()=>{preview([]);el('file').value=''};
el('examples').onclick=()=>{
  el('file').value='';
  preview([{reference:crypto.randomUUID(),kind:'fraud',inputs:{type:'TRANSFER',amount:95064,oldbalanceOrg:95064,posting:'unchanged',hour_of_day:2}},
           {reference:crypto.randomUUID(),kind:'credit',inputs:{income:4200,payments:2100,used_percent:62,age:38,late_30_59:1}}]);
};
el('file').onchange=async e=>{
  preview([]);
  const file=e.target.files[0]; if(!file)return;
  try{
    if(file.size>65536)throw Error();
    const data=JSON.parse(await file.text());
    const cases=data.cases||[data];
    if(!Array.isArray(cases)||!cases.length||cases.length>10||cases.some(c=>!['credit','fraud'].includes(c.kind)||!c.inputs||typeof c.reference!=='string'))throw Error();
    if(el('upload').open&&el('file').files[0]===file)preview(cases);
  }catch{el('upload-error').textContent='Choose a valid FinGuard JSON file with 1–10 cases, up to 64 KiB.'}
};
el('send').onclick=async()=>{
  if(!pending.length)return;
  el('send').disabled=true;
  try{
    const result=await request('batch',{cases:pending});
    selected=result.items[0].id;
    el('upload').close();
    el('kind').value=el('state').value='';offset=0;
    const repeated=result.items.filter(i=>i.replayed).length;
    notify(`${result.items.length-repeated} added · ${repeated} already in the queue`);await refresh();
  }catch(err){el('upload-error').textContent=err.message;el('send').disabled=false}
};
