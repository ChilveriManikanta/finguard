// Common interface for the local Python app and the React analyst workspace.
const icons = {
  checks:'M12 3 3.8 6v6c0 5 3.1 7.6 8.2 10 5.1-2.4 8.2-5 8.2-10V6Z M8.5 12l2.4 2.4 4.8-5',
  clock:'M3 11a9 9 0 1 1 2.4 7.1 M3 5v6h6 M12 7v5l3.5 2',
  help:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M9.4 9a2.6 2.6 0 1 1 4.3 2c-1 .8-1.7 1.2-1.7 2.3 M12 17v.1',
  card:'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2 M2 10h20M6 15h3',
  transfer:'M3 7h17l-4-4M21 17H4l4 4',
  cash:'M3 6h18v12H3z M3 10q4 0 4-4m10 0q0 4 4 4m0 4q-4 0-4 4M7 18q0-4-4-4M14.6 12a2.6 2.6 0 1 1-5.2 0 2.6 2.6 0 0 1 5.2 0',
  chevron:'m6 9 6 6 6-6',right:'M4 12h16m-6-6 6 6-6 6', close:'M6 6l12 12M18 6 6 18',
  sparkle:'M10 4c.7 6 2.4 7.5 8 8-5.6.6-7.4 2-8 8-.7-6-2.3-7.4-8-8 5.7-.5 7.3-2 8-8Z M19 2v5M16.5 4.5h5M19 17v4M17 19h4',
  up:'M5 18 18 5M7 5h11v11',down:'M5 6l13 13M7 19h11V8',
  save:'M6 4q0-1 1-1h10q1 0 1 1v17l-6-4-6 4Z',
  tick:'m5 12 4 4 10-10', equal:'M5 9h14M5 15h14',reset:'M3 10a9 9 0 1 1 2 8M3 4v6h6',
  lock:'M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2ZM8 10V7a4 4 0 1 1 8 0v3M12 14v3',
  sliders:'M4 7h5m4 0h7M4 17h10m4 0h2M13 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0M18 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  info:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 11v5M12 8v.1',
  activity:'M2 12h5l3-8 4 16 3-8h5', circle:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  flag:'M12 9v4m0 3v.3M3.5 20h17a1 1 0 0 0 1-1.5l-8.4-15a1.3 1.3 0 0 0-2.2 0l-8.4 15a1 1 0 0 0 1 1.5Z',
  chart:'M4 20V4m0 16h17M9 15v-4m5 4V7m5 8V5',
};
const icon=(key,n=18)=>`<svg width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[key]}"/></svg>`;
const logo=`<svg width="35" height="37" viewBox="0 0 36 38" aria-hidden="true"><path fill="#5846E9" d="M18 1 34 7v10c0 10-7.7 16.3-16 20C9.7 33.3 2 27 2 17V7Z"/><path fill="#3929BC" d="M18 1 34 7v10c0 10-7.7 16.3-16 20V24.1l10-10L25 11 18 18Z"/><path fill="white" d="m9 18 3-3 4 4 9-9 3 3-12 12Z"/></svg>`;
const esc=v=>String(v??"").replace(/[&<>"']/g,s=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[s]));
const fmt=n=>Number(n).toLocaleString('en-US',{maximumFractionDigits:2});
const pct=n=>n<.001?'&lt;0.1%':n>.999?'&gt;99.9%':(n*100).toFixed(1)+'%';
const pretty=(k,v)=>k==='type'||k==='type_transfer'?(v==='TRANSFER'||v===1?'Transfer':'Cash withdrawal'):
  k==='hour_of_day'?String(v).padStart(2,'0')+':00': ['debt_ratio','utilization'].includes(k)?fmt(v*100)+'%':
  k==='amount_to_balance_orig'?fmt(v)+'×':fmt(v);

const samples={
  fraud:[
    ['Unchanged balances',{type:'TRANSFER',amount:95064,oldbalanceOrg:95064,posting:'unchanged',hour_of_day:2,oldbalanceDest:0}],
    ['Everyday withdrawal',{type:'CASH_OUT',amount:2400,oldbalanceOrg:18500,posting:'posted',hour_of_day:14,oldbalanceDest:41000}],
    ['Full balance transfer',{type:'TRANSFER',amount:181000,oldbalanceOrg:181000,posting:'sender_only',hour_of_day:3,oldbalanceDest:0}]],
  credit:[
    ['One late payment',{income:4200,payments:2100,used_percent:62,age:38,open_lines:7,real_estate_loans:1,dependents:2,late_30_59:1,late_60_89:0,late_90:0}],
    ['Low credit use',{income:8200,payments:1476,used_percent:8,age:54,open_lines:9,real_estate_loans:1,dependents:1,late_30_59:0,late_60_89:0,late_90:0}],
    ['High credit use',{income:2600,payments:2340,used_percent:105,age:27,open_lines:11,real_estate_loans:0,dependents:3,late_30_59:2,late_60_89:1,late_90:1}]]
};
const bands={
 ALLOW:['Lower risk','The model found few warning signs. The transaction still needs independent verification.'],
 REVIEW:['Review suggested','Compare the balance changes with the receipt before drawing a conclusion.'],
 BLOCK:['Higher risk','Verify the transaction details with the account holder.'],
 APPROVE:['Lower risk','The model places this profile in its lowest review band.'],
 REFER:['Review suggested','Check the payment history and debt amounts for this profile.'],
 DECLINE:['Higher risk','Check the underlying account details with a qualified reviewer.']
};
const themes={ALLOW:'low',APPROVE:'low',REFER:'mid',REVIEW:'mid',DECLINE:'high',BLOCK:'high'};

function meter(result,kind='fraud'){
  const fraud=(result?.kind??kind)==='fraud', t=result?.thresholds;
  const point=a=>[135-108*Math.cos(Math.PI*a),128-108*Math.sin(Math.PI*a)];
  const arc=(a,b)=>`M${point(a).join(' ')} A108 108 0 0 1 ${point(b).join(' ')}`;
  const scale=p=>Math.min(1,Math.max(0,(600+20*Math.log2((1-p)/(p*50))-300)/550));
  const [a,b]=!result?[.42,.83]:fraud?[t.review,t.block]:[scale(t.decline),scale(t.approve)];
  const pos=!result?0:fraud?result.probability:(result.score-300)/550;
  const [px,py]=point(pos);
  const palette=fraud?['#58dfbd','#ffc669','#ff809a']:['#ff809a','#ffc669','#58dfbd'];
  const val=!result?'—':fraud?pct(result.probability):result.score;
  return `<div class="meter"><svg viewBox="0 0 270 155" aria-hidden="true">
    ${[0,a,b].map((start,i)=>`<path d="${arc(start,[a,b,1][i])}" stroke="${result?palette[i]:'#686491'}" stroke-width="13" fill="none"/>`).join('')}
    ${[a,b].map(z=>`<path d="M135 128 L${point(z).join(' ')}" stroke="#222052" stroke-width="3" transform="translate(135 128) scale(1.07) translate(-135 -128)" stroke-dasharray="0 94 20"/>`).join('')}
    ${Array.from({length:25},(_,i)=>`<path d="M43 128h${i%4===0?7:4}" transform="rotate(${7.5*i} 135 128)" stroke="#e5e6ff" opacity=".55" stroke-width="1.2"/>`).join('')}
    ${result?`<circle cx="${px}" cy="${py}" r="10" fill="#fff"/><circle cx="${px}" cy="${py}" r="6.2" fill="#23204d"/>`:''}
  </svg><div class="val ${String(val).length>6?'tiny':''}">${val}</div><div class="vlabel">${fraud?'Fraud risk':'FinGuard score'}</div>
    <span class="min">${fraud?'0%':'300'}</span><span class="max">${fraud?'100%':'850'}</span></div>`;
}
function waves(){
  return `<svg class="waves" viewBox="0 0 500 260" preserveAspectRatio="none" aria-hidden="true">${Array.from({length:24},(_,i)=>`<path d="M-10 ${80+i*6} Q55 ${86+i*2}, 108 ${222+i*4} T365 ${221-i*1.2} Q454 ${115+i*3} 512 ${104-i*2}" fill="none" stroke="#a594ff" stroke-width=".7" opacity=".23"/>`).join('')}</svg>`;
}
function heading(embedded){
 return `<header><div class="bar"><div class="wordmark">${logo}FinGuard</div>
 <nav><button data-act="checks" aria-current="page">${icon('checks')}Risk checks</button>
 <button data-act="history">${icon('clock')}History</button>
 ${embedded?`<button data-act="dashboard">${icon('chart')}Dashboard</button>`:''}</nav>
 <div class="tools"><span class="online"><i></i>${embedded?'Live API':'Local models'}</span>
 <button class="round" data-act="help" aria-label="How it works" title="How it works">${icon('help',21)}</button>
 ${embedded?`<button class="quiet" data-act="logout">Sign out</button>`:''}</div></div></header>`;
}
const extras=[
 ['age','Age in years',19,110,52],['open_lines','Open credit accounts',0,80,8],
 ['real_estate_loans','Property loans',0,60,1],['dependents','Dependents',0,20,0],
 ['late_30_59','30–59 days late',0,19,0],['late_60_89','60–89 days late',0,19,0],['late_90','90+ days late',0,19,0]
];
const option=(v,label,value)=>`<option value="${v}" ${v===value?'selected':''}>${label}</option>`;
function field(values,key,title,{min=0,max=1e12,step=.01,hint='',def,tail='',placeholder='0.00',required=true}={}){
  return `<div class="field"><label for="q-${key}">${title}</label><div class="input"><input type="number" inputmode="${step===1?'numeric':'decimal'}" name="${key}" id="q-${key}" min="${min}" max="${max}" step="${step}" value="${esc(values[key])}" placeholder="${def??placeholder}" ${required?'required':''} aria-describedby="hint-${key}">${tail?`<span>${tail}</span>`:''}</div>
  <small id="hint-${key}">${hint}</small></div>`;
}
function fraudForm(v){
 const f=(k,t,opt)=>field(v,k,t,opt);
 return `<fieldset><legend>Transaction type</legend><div class="types">
 ${[['TRANSFER','Transfer','transfer'],['CASH_OUT','Cash withdrawal','cash']].map(([key,name,ico])=>`<label><input type="radio" name="type" value="${key}" ${key===v.type?'checked':''} required><span>${icon(ico,19)}${name}</span></label>`).join('')}</div></fieldset>
 <div class="cols">${f('amount','Amount',{min:.01})}${f('oldbalanceOrg','Sender balance before')}</div>
 <div class="field"><label for="q-posting">How did the balances change?</label><div class="select"><select required name="posting" id="q-posting">
 ${[['','Select what happened'],['posted','Sender paid and recipient received'],['unchanged','Neither balance changed'],['sender_only','Only the sender was debited'],['custom','Enter the actual closing balances']].map(([val,t])=>option(val,t,v.posting||'')).join('')}</select>${icon('chevron')}</div>
 <small>Use the recorded outcome of a past transaction.</small></div>
 <div class="cols" id="closing" ${v.posting==='custom'?'':'hidden'}>${f('newbalanceOrig','Sender balance after')}${f('newbalanceDest','Recipient balance after')}</div>
 <details class="more"><summary>${icon('sliders',17)}More details <span>Optional</span>${icon('chevron',16)}</summary>
 <div class="cols">${f('oldbalanceDest','Recipient balance before',{def:0,required:false})}${f('hour_of_day','Transaction hour',{min:0,max:23,step:1,def:12,required:false,hint:'0–23 in local time'})}</div></details>
 <small class="assumptions" id="assume"></small>`;
}
function creditForm(v){
 return `<div class="cols">${field(v,'income','Monthly income',{min:.01})}${field(v,'payments','Monthly debt payments')}</div>
 <div class="ratio">Debt payments as a share of income <b id="ratio">—</b></div>
 ${field(v,'used_percent','Credit limit used',{max:200,tail:'%',hint:'For example, using 2,000 of a 10,000 limit means 20%.',placeholder:'Enter a percentage'})}
 <details class="more"><summary>${icon('sliders',17)}Profile & payment history <span>Optional</span>${icon('chevron',16)}</summary>
 <div class="cols">${extras.map(([k,t,min,max,def],i)=>`${i===4?'<div class="wide"><b>Late payments in the last two years</b><small>Enter the number of payments in each range.</small></div>':''}${field(v,k,t,{min,max,def,required:false,step:1})}`).join('')}</div></details>
 <small class="assumptions" id="assume"></small>`;
}
const reviewInstructions={
 missing_fields:'Check the assumed inputs below. Filling them in can change the result.',
 derived_closing:'Closing balances were calculated from the selected outcome. For independent reconciliation, enter the actual balances.',
 sender_mismatch:'The sender’s debit differs from the amount. Check the posting, fees and reversals.',
 recipient_mismatch:'The recipient’s credit differs from the amount. Check the recipient ledger.',
 no_movement:'Neither balance moved. Verify whether the transaction was pending, rejected or reversed.',
 above_start:'Amount exceeds the starting balance. Check available funds and any overdraft.',
 balance_emptied:'The sender’s recorded balance fell to zero. Confirm the amount and account activity.',
 over_limit:'Reported usage exceeds the credit limit. Check the balance and current limit.',
 payments_exceed_income:'Reported monthly payments exceed monthly income. Verify periods and units.',
 accounts_inconsistent:'Property loan count exceeds open accounts. Verify both fields.',
 usage_without_account:'Credit usage is positive with no open credit accounts. Verify the account count.',
 late_events:'Confirm late-payment counts and check for duplicate events.'
};
const signed=(n,d=2)=>(n>0?'+':'')+n.toFixed(d);
function evidence(r){
 const fraud=r.kind==='fraud', audit=r.review, xai=r.explanation;
 if(!audit||!xai)return '';
 const obs=audit.observations;
 const values=fraud?[['Sender debit',fmt(obs.sender_debit)],['Recipient credit',fmt(obs.recipient_credit)],['Debit minus amount',fmt(obs.sender_gap)],['Credit minus amount',fmt(obs.recipient_gap)]]:
    [['Payments / income',fmt(obs.debt_percent)+'%'],['Credit limit used',fmt(obs.used_percent)+'%'],['Late payments',fmt(obs.late_count)]];
 const max=Math.max(.000001,...xai.items.map(item=>Math.abs(item.impact)));
 const missing=audit.assumed.map(k=>r.inputs.find(item=>item.key===k)?.label).join(', ');
 const flagged=audit.flags.filter(s=>!['derived_closing','missing_fields'].includes(s)).length;
 return `<div class="review-strip">${icon('flag',16)}<span>${flagged?flagged+' item'+(flagged===1?'':'s')+' to verify':'Review the source records'} · ${audit.assumed.length} assumed</span></div>
 <details class="more expl"><summary>${fraud?'Balance reconciliation':'Profile checks'} ${icon('chevron',16)}</summary>
   <div class="facts">${values.map(([k,v])=>`<div><span>${k}</span><b>${v}</b></div>`).join('')}</div>
   ${missing?`<p><b>Assumed fields</b><br>${esc(missing)}</p>`:''}
   ${audit.flags.length?`<ul class="findings">${audit.flags.map(k=>`<li>${esc(reviewInstructions[k]||k)}</li>`).join('')}</ul>`:''}
   <p>${fraud?'PaySim is simulated. Reconciliation is retrospective and cannot confirm authorization.':'Age affects this model. The training evaluation found age-group differences. This estimate cannot determine credit eligibility.'}</p>
 </details>
 <details class="more expl"><summary>Explore all ${xai.items.length} factors · TreeSHAP ${icon('chevron',16)}</summary>
 <p>Each bar shows how a feature moved the model from its baseline. Larger bars had a greater effect on this check.</p>
 <div class="shap-legend"><span>← Lower risk</span><span>Higher risk →</span></div>
 ${xai.items.map(f=>`<div class="impact"><div><span>${esc(f.name)} ${f.assumed?'(assumed)':''}</span><b>${signed(f.impact,3)}</b></div>
 <div class="track"><i class="${f.direction}" style="width:${50*Math.abs(f.impact)/max}%"></i></div></div>`).join('')}
 <p class="formula">Baseline ${xai.baseline.toFixed(3)} · Total change ${signed(xai.margin-xai.baseline,3)} · Final ${xai.margin.toFixed(3)}</p>
 <p>These are raw model log-odds. Calibration converts the model output to the displayed probability. The factors explain this estimate and cannot establish cause. Model ${esc(r.model_version)}.</p></details>`;
}

function comparison(r,base){
 if(!base)return '';
 const difference=100*(r.probability-base.probability);
 const previous=Object.fromEntries(base.inputs.map(i=>[i.key,i.value]));
 const changed=r.inputs.filter(i=>i.value!==previous[i.key]);
 return `<div class="compare-box"><b>Compared with your baseline</b>
 <p>Risk ${pct(base.probability)} → ${pct(r.probability)} (${signed(difference)} percentage points)${r.kind==='credit'?`<br>Score ${base.score} → ${r.score} (${signed(r.score-base.score,0)} points)`:''}</p>
 <small>${changed.length?'Changed model inputs · '+changed.map(i=>esc(i.label)).join(', '):'Edit a field and run the check again to compare both results.'}</small>
 <button type="button" class="link" data-act="unpin">Remove baseline</button></div>`;
}

function results(r,sample,embedded,saved,baseline){
 const fraud=r.kind==='fraud',status=bands[r.decision],tone=themes[r.decision];
 const t=r.thresholds;
 const text=fraud?status[1]:`Estimated ${pct(r.probability)} chance of falling 90+ days behind within two years.`;
 const explanation=fraud?`The review band starts at ${(100*t.review).toFixed(2)}% and the high-risk band at ${(100*t.block).toFixed(2)}%. The model uses simulated transactions and balances recorded after the event.`:
 `Higher scores indicate lower estimated risk. The review band starts at ${(100*t.approve).toFixed(2)}% risk and the high-risk band at ${(100*t.decline).toFixed(2)}%. This 300–850 scale is internal to FinGuard.`;
 return `<div class="outtop">${waves()}<div class="result-h"><b>${icon('activity')}Assessment</b><span>${sample?'Example result':'Model result'}</span></div>
 ${meter(r)}<div class="verdict ${tone}">${icon(tone==='low'?'tick':tone==='mid'?'info':'flag',16)}${status[0]}</div><p>${text}</p></div>
 <div class="outbody"><div class="factor-heading"><h3>What influenced this result?</h3><button type="button" class="info" data-act="help" aria-label="Explain the factors">${icon('info',16)}</button></div>
 ${r.factors.map(f=>`<div class="factor"><span class="direction ${f.direction}">${icon(f.direction,15)}</span><div><b>${esc(f.name)}</b>${f.assumed?' <small>(assumed)</small>':''}<span class="value"> · ${pretty(f.feature,f.value)}</span></div><small class="sign ${f.direction}">${f.direction==='up'?'Raises':'Lowers'} risk</small></div>`).join('')}
 ${evidence(r)}
 <details class="more expl"><summary>See inputs and thresholds ${icon('chevron',16)}</summary><p>${explanation}</p>
 ${r.inputs.map(f=>`<div class="used"><span>${esc(f.label)} <small>${esc(f.source)}</small></span><b>${pretty(f.key,f.value)}</b></div>`).join('')}</details>
 ${comparison(r,baseline)}
 <div class="out-actions"><button class="link" data-act="save" ${saved?'disabled':''}>${icon(saved?'tick':'save',16)}${saved?'Saved to history':'Save to history'}</button>
 ${!baseline?'<button class="link" data-act="pin">Compare changes</button>':''}
 <button class="link" data-act="print">Print report</button>
 <button class="link" data-act="export">Export case</button>
 ${embedded&&r.id?`<button class="link" data-act="explain">Explore SHAP & LIME ${icon('right',16)}</button>`:''}</div></div>`;
}
function empty(kind,pending=false){
 const fraud=kind==='fraud';
 return `<div class="outtop">${waves()}<div class="result-h"><b>${icon('activity')}Assessment</b></div>
 ${meter(null,kind)}
 <div class="verdict idle">${pending?'Calculating…':'Ready to check'}</div>
 <p>${pending?'Running the trained model.':'Submit your details to see a new estimate.'}</p></div>
 <div class="outbody guide"><h3>${fraud?'How to read the result':'How the score works'}</h3>
 <p>${fraud?'A higher percentage means the model sees more signs of fraud. You’ll see the three strongest factors and whether they raise or lower the estimate.':'Scores range from 300 to 850. A higher score indicates lower estimated risk of falling 90 or more days behind on payments within two years.'}</p>
 <p>${fraud?'For a completed transaction, use the actual balance changes.':'Use the same currency for both monthly amounts. Expand the optional section to enter past payment details.'}</p></div>`;
}

// Nothing is saved to disk by the local UI. Drafts and history live in this tab.
export function mountChecks(root,{score,kind:initial='fraud',embedded=false,nav,logout,retry}){
 const $=s=>root.querySelector(s);
 let kind=initial, seq=0, history=[], drafts={}, current;
 const baselines={};
 const abort=new AbortController();
 const on=(name,fn,capture=false)=>root.addEventListener(name,fn,{capture,signal:abort.signal});
 root.innerHTML=`${heading(embedded)}<div class="wrap">
 <section class="intro"><div><h1>Risk checks</h1><p>Review a past transaction or estimate a credit score.</p></div>
 <div class="examples">${icon('sparkle',18)}<span>Load example</span>${icon('chevron',16)}<select aria-label="Load example" id="examples"></select></div></section>
 <div class="panels"><section class="card entry">
 <div class="tabs" role="group" aria-label="Choose a check">
 <button data-kind="fraud">${icon('checks',20)}Fraud detection</button>
 <button data-kind="credit">${icon('card',20)}Credit scoring</button></div>
 <form autocomplete="off"></form></section>
 <section class="card output" aria-label="Assessment" aria-live="polite" aria-atomic="true" tabindex="-1"></section></div>
 <footer>${icon('lock',15)}<span>${embedded?'Save a check to add it to your history.':'Checks run on this computer.'} Research only. Results cannot verify a payment or replace an official credit score.</span>
 ${embedded?'<button class="link" data-act="advanced">Detailed form →</button>':retry?'<button class="link" data-act="retry">Connect API</button><button class="link" data-act="dashboard">Demo dashboard</button>':''}</footer>
 </div><dialog aria-labelledby="dialog-title"></dialog>`;
 const form=$('form'), out=$('.output'), dialog=$('dialog');
 const getValues=()=>{
    const v={};
    for (const [key,value] of new FormData(form)) {
      if(value!=='') v[key]=['type','posting'].includes(key)?value:Number(value);
    }
    return v;
 };
 function sync(){
    if(kind==='fraud'){
      const custom=$('#q-posting').value==='custom';
      $('#closing').hidden=!custom;
      $('#closing').querySelectorAll('input').forEach(field=>field.disabled=!custom);
    }
    const v=getValues();
    const example=current.fromSample;
    let note;
    if(kind==='fraud'){
      const hour=pretty('hour_of_day',v.hour_of_day??12);
      note=`Recipient starts at ${fmt(v.oldbalanceDest??0)}${v.oldbalanceDest==null?' (assumed)':''} · Time ${hour}${v.hour_of_day==null?' (assumed)':''}`;
    }else{
      $('#ratio').textContent=v.income>0 && v.payments>=0 ? fmt(100*v.payments/v.income)+'%':'—';
      const [age,lines,loans,deps,...late]=extras.map(([k,,,,def])=>v[k]??def);
      const n=late.reduce((a,b)=>a+b,0);
      note=`Age ${age} · ${lines} accounts · ${loans} property loan${loans===1?'':'s'} · ${deps} dependents · ${n} late payment${n===1?'':'s'}`;
      if(extras.some(([k])=>v[k]==null)) note+=' · Blank fields use typical values from the training data.';
    }
    $('#assume').textContent=(example && !current.sample?'Editing an example. Clear to start fresh. ':'')+note;
    $('.example-tag').hidden=!example;
    $('.example-tag').textContent=current.sample?'Example':'Edited example';
    current.v=v;
 }
 function updateOut(pending=false){
   out.innerHTML=current.result?results(current.result,current.sample,embedded,current.saved,baselines[kind]):empty(kind,pending);
   out.setAttribute('aria-busy',String(pending));
   $('.primary').disabled=pending;
 }
 function show(which,record){
   ++seq;
   kind=which;
   const fraud=kind==='fraud';
   current=drafts[kind]=record||drafts[kind]||{v:{...samples[kind][0][1]},sample:true,fromSample:true};
   const v=current.v;
   root.querySelectorAll('[data-kind]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.kind===kind)));
   $('#examples').innerHTML='<option value="" disabled selected>Load example</option>'+samples[kind].map(([title],i)=>option(i,title)).join('');
   form.innerHTML=`<div class="form-h"><h2>${fraud?'Transaction details':'Credit profile'}</h2>
    <span class="example-tag">Example</span>
    <button type="button" class="clear" data-act="clear">${icon('reset',15)}Clear</button></div>
    ${fraud?fraudForm(v):creditForm(v)}
    <div role="alert" class="error" hidden></div>
    <button class="primary" type="submit">${fraud?'Check transaction':'Estimate credit score'} ${icon('right',19)}</button>`;
   sync(); updateOut();
   if(current.sample && !current.result) run();
 }
 async function run(save=false,manual=false){
   const id=++seq;
   const data=getValues();
   const alert=$('.error');
   alert.hidden=true;
   if(!save) {current.result=null;current.saved=false;updateOut(true)}
   else $('[data-act=save]').disabled=true;
   try{
     const res=save&&!embedded ? current.result : await score(kind,data,save);
     if(seq!==id)return;
     current.result=res;
     if(save){
       current.saved=true;
       if(!embedded)history.unshift({kind,record:{...current,v:{...data}},time:new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})});
     }
     updateOut();
     if(manual&&window.matchMedia('(max-width: 800px)').matches){
       out.focus({preventScroll:true});out.scrollIntoView({block:'start'});
     }
   }catch(e){
     if(seq!==id)return;
     updateOut();
     alert.hidden=false; alert.textContent=e.message||'Check failed. Try again.';
     const field=e.field && form.elements.namedItem(e.field);
     if(field?.focus){
       const details=field.closest('details');if(details)details.open=true;
       field.setAttribute('aria-invalid','true');field.focus();
     }
     alert.scrollIntoView({block:'nearest'});
   }
 }
 function edit(){
    ++seq;delete current.reference;current.sample=false;current.result=null;current.saved=false;
    form.querySelectorAll('[aria-invalid]').forEach(el=>el.removeAttribute('aria-invalid'));
    $('.error').hidden=true;
    sync();updateOut();
 }
 function modal(title,body){
   dialog.innerHTML=`<div class="dialog-h"><h2 id="dialog-title">${title}</h2>
    <button class="round" data-act="close" aria-label="Close">${icon('close')}</button></div>${body}`;
   if(!dialog.open)dialog.showModal();
 }
 function historyList(){
    modal('Saved checks',`<p>History stays here until you leave or reload this page.</p>
    ${history.length?history.map(({kind:k,record:r,time},i)=>`<button class="history-row" data-record="${i}">
    ${icon(k==='fraud'?'checks':'card',21)}<span>${k==='fraud'?'Fraud risk':'Credit score'}${r.sample?' · Example':''}<small>${time} · ${bands[r.result.decision][0]}</small></span>
    <b>${k==='fraud'?pct(r.result.probability):r.result.score}</b>${icon('right',17)}</button>`).join('')+
     '<button class="clear-history" data-act="clear-history">Clear history</button>':
    '<p>Choose “Save to history” under a result to review it here.</p>'}`);
 }
 on('invalid',e=>{const details=e.target.closest('details');if(details)details.open=true},true);
 on('submit',e=>{e.preventDefault();run(false,true)});
 on('input',e=>{if(form.contains(e.target))edit()});
 on('change',e=>{
    if(e.target.id==='examples'){
      delete baselines[kind];
      show(kind,{v:{...samples[kind][Number(e.target.value)][1]},sample:true,fromSample:true});
    }else if(form.contains(e.target))sync();
 });
 on('click',e=>{
   const b=e.target.closest('button');if(!b)return;
   if(b.dataset.kind && b.dataset.kind!==kind){
      if(embedded)nav(b.dataset.kind);
      else show(b.dataset.kind);
   }
   if(b.dataset.record!=null){
      const row=history[Number(b.dataset.record)];delete baselines[row.kind];dialog.close();show(row.kind,{...row.record});
   }
   switch(b.dataset.act){
    case 'checks': $('.intro').scrollIntoView({block:'nearest'});break;
    case 'history': if(embedded)nav('history');else historyList();break;
    case 'clear-history':
      history=[];delete baselines.credit;delete baselines.fraud;Object.values(drafts).forEach(d=>d.saved=false);updateOut();historyList();break;
    case 'dashboard':nav('dashboard');break;
    case 'advanced':nav(kind,{advanced:1});break;
    case 'explain':nav('explain',{id:current.result.id});break;
    case 'logout':logout();break;
    case 'retry':retry();break;
    case 'clear':
      delete baselines[kind];
      show(kind,{v:kind==='fraud'?{type:'TRANSFER'}:{}});
      $('input[type=number]').focus();break;
    case 'pin':baselines[kind]=current.result;updateOut();$('.compare-box').scrollIntoView({block:'nearest'});break;
    case 'unpin':delete baselines[kind];updateOut();break;
    case 'export':
      modal('Export a review case','<p>The JSON file contains the values you entered, including any financial details. Use fictional or de-identified data only. Keep this file private.</p><p>Import it into the institution review queue to run an independent server check. No data is uploaded here.</p><button type="button" class="primary" data-act="download-case">Download JSON</button>');
      break;
    case 'download-case':{
      if(!current.result)break;
      current.reference??=crypto.randomUUID();
      const payload={kind,reference:current.reference,inputs:getValues()};
      const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));
      const a=document.createElement('a');a.href=url;a.download='FinGuard-'+kind+'-'+current.reference.slice(0,8)+'.json';
      dialog.appendChild(a);a.click();a.remove();dialog.close();setTimeout(()=>URL.revokeObjectURL(url),30000);
      break;
    }
    case 'print':{
      const closed=Array.from(out.querySelectorAll('details:not([open])'));
      closed.forEach(d=>d.open=true);
      window.addEventListener('afterprint',()=>closed.forEach(d=>d.open=false),{once:true});
      window.print();break;
    }
    case 'save':run(true);break;
    case 'close':dialog.close();break;
    case 'help':modal('How to read a check',`<p>Start with an example or choose <b>Clear</b> to enter your own figures. Use the same currency throughout. FinGuard does no currency conversion.</p>
       <h3>Fraud detection</h3><p>Use a past transfer or withdrawal. Enter the amount and the sender’s starting balance, then select what actually happened. Choose actual closing balances when there are fees or partial payments. More details lets you correct the time and the recipient’s starting balance.</p>
       <p>A higher percentage means the transaction looks more like fraud in simulated PaySim data. This check cannot verify a payment or assess it before it happens.</p>
       <h3>Credit scoring</h3><p>Enter monthly income, monthly debt payments and the percentage of your credit limit already used. Optional details change the estimate. Blank profile fields use typical values from the training data.</p>
       <p>A higher score means a lower estimated chance of falling 90 or more days behind within two years. This experimental FinGuard score has no official credit bureau status.</p>
       <h3>Compare two checks</h3><p>Choose Compare changes, edit the inputs and submit again. The baseline stays in this page until you remove it, clear the form or load an example. The difference shows model sensitivity. Always verify the actual records.</p>
       <h3>What influences the result?</h3><p>The three strongest factors show how the model moved risk up or down from its baseline. These model contributions do not prove cause. Expand the inputs below the result to review the assumptions and thresholds.</p>
       <p>FinGuard uses two trained models. Checking a record does not train them.${embedded?' Saving adds the record to the analyst database.':' Local history clears when you leave or reload this page.'}</p>`);break;
   }
 });
 show(kind);
 return ()=>{++seq;abort.abort();if(dialog.open)dialog.close();root.replaceChildren()};
}

export {samples, fraudForm, creditForm, results, empty};
