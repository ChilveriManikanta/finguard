// Offline scoring for the single-file edition. All learned parameters and
// feature metadata are embedded by build_offline.py from the Python exports.
export function offlineScorer({models,labels,limits,defaults,cap}){
  const f=Math.fround;
  const fail=(field,message)=>{throw Object.assign(new Error(message),{field})};
  const bounded=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
  const money=x=>Math.round(x*100)/100;
  const roundEven=x=>x%1===.5 ? 2*Math.round((x-.5)/2) : Math.round(x);
  function normalize(kind,v){
    const source={}, max=1e12;
    function n(k,lo=0,hi=max,asInteger=false,def,asMoney=false){
      const x=v[k]??def;
      if(typeof x!=='number'||!Number.isFinite(x)||x<lo||x>hi||(asInteger&&!Number.isInteger(x)))
        fail(k,`Check ${labels[k].toLowerCase()}. Enter a value between ${lo} and ${hi}.`);
      if(asMoney && String(x).includes('.') && String(x).split('.')[1].length>2)
        fail(k,labels[k]+' can have up to two decimal places.');
      return x;
    }
    const amount=(key,min=0,def)=>n(key,min,max,false,def,true);
    if(kind==='credit'){
      const income=amount('income',.01),debt=amount('payments')/income;
      if(debt>cap)fail('payments','Payments exceed the model’s supported ratio. Check the amounts and units.');
      const values={income,debt_ratio:debt,utilization:n('used_percent',0,200)/100};
      Object.assign(source,{debt_ratio:'calculated',utilization:'converted'});
      for(const [k,[lo,hi]] of Object.entries(limits)){
        values[k]=n(k,lo,hi,true,defaults[k]);
        if(v[k]==null)source[k]='training median';
      }
      return [values,source];
    }
    if(!['TRANSFER','CASH_OUT'].includes(v.type))fail('type','Choose transfer or cash withdrawal.');
    const posting=v.posting;
    if(!['posted','unchanged','sender_only','custom'].includes(posting))fail('posting','Choose how the balances changed.');
    const a=amount('amount',.01),o=amount('oldbalanceOrg'),d=amount('oldbalanceDest',0,0);
    let after,received;
    if(posting==='custom'){
      after=amount('newbalanceOrig');received=amount('newbalanceDest');
    }else{
      if(v.newbalanceOrig!=null||v.newbalanceDest!=null)fail('posting','Choose actual balances to enter closing balances.');
      if(a>o&&posting!=='unchanged')fail('amount','This exceeds the starting balance. Check the amount or enter actual closing balances.');
      after=posting==='unchanged'?o:money(o-a);
      received=posting==='posted'?money(d+a):d;
      if(received>max)fail('oldbalanceDest','The recipient’s balance would exceed the supported maximum.');
      source.newbalanceOrig=source.newbalanceDest='calculated';
    }
    if(v.oldbalanceDest==null)source.oldbalanceDest='assumed';
    if(v.hour_of_day==null)source.hour_of_day='assumed';
    return [{type:v.type,amount:a,oldbalanceOrg:o,newbalanceOrig:after,oldbalanceDest:d,
      newbalanceDest:received,hour_of_day:n('hour_of_day',0,23,true,12)},source];
  }
  function features(kind,values){
    const row={};
    for(const [key,num] of Object.entries(values))if(key!=='type')row[key]=f(num);
    if(kind==='fraud'){
      const {amount:a,oldbalanceOrg:o,newbalanceOrig:n,oldbalanceDest:d,newbalanceDest:w}=row;
      Object.assign(row,{type_transfer:Number(values.type==='TRANSFER'),
        amount_to_balance_orig:Math.min(1000,f(a/f(o+1))),orig_balance_delta:f(n-o),dest_balance_delta:f(w-d),
        orig_balance_error:f(f(o-a)-n),dest_balance_error:f(f(d+a)-w)});
    }
    return row;
  }
  // Path-dependent TreeSHAP. Integrate the path polynomial exactly for these
  // depth-five trees. Repeated splits on one input share a path coefficient.
  const h=Math.sqrt(.6)/2,quad=[[.5-h,5/18],[.5,8/18],[.5+h,5/18]];
  function evaluate(m,x){
    const phi=x.map(()=>0);
    let base=m.base, margin=m.base;
    for(const tree of m.trees){
      const path=new Map();
      function visit(index,active){
        const [left,right,key,cut,weight]=tree[index];
        if(left<0){
          if(active)margin=f(margin+cut);
          if(!cut)return;
          let expectation=cut;
          for(const [q] of path.values())expectation*=q;
          base+=expectation;
          for(const [z,w] of quad){
            let value=cut*w;
            for(const [q,known] of path.values())value*=q+z*(known-q);
            if(value)for(const [k,[q,known]] of path)phi[k]+=value*(known-q)/(q+z*(known-q));
          }
          return;
        }
        const old=path.get(key);
        const [q,known]=old||[1,1];
        const goesLeft=x[key]<cut;
        path.set(key,[q*tree[left][4]/weight,known*Number(goesLeft)]);
        visit(left,active&&goesLeft);
        path.set(key,[q*tree[right][4]/weight,known*Number(!goesLeft)]);
        visit(right,active&&!goesLeft);
        if(old)path.set(key,old);else path.delete(key);
      }
      visit(0,true);
    }
    if(Math.abs(base+phi.reduce((a,b)=>a+b,0)-margin)>.001)fail('','Model explanation failed its consistency check.');
    const raw=f(1/f(1+f(Math.exp(-margin))));
    const p=bounded(raw,1e-6,1-1e-6);
    const [slope,intercept]=m.calibration;
    return [1/(1+Math.exp(-slope*Math.log(p/(1-p))-intercept)),phi,base];
  }
  return (kind,data)=>{
    const [values,source]=normalize(kind,data);
    const m=models[kind], thresholds=m.thresholds;
    const row=features(kind,values), x=m.names.map(k=>row[k]);
    const [p,phi,base]=evaluate(m,x);
    const fraud=kind==='fraud';
    const decision=fraud?(p>=thresholds.block?'BLOCK':p>=thresholds.review?'REVIEW':'ALLOW'):
       (p>=thresholds.decline?'DECLINE':p>=thresholds.approve?'REFER':'APPROVE');
    const risk_level=fraud?({ALLOW:'Low',REVIEW:'Medium',BLOCK:'High'})[decision]:
      p<.05?'Low':p<.12?'Moderate':p<.25?'High':'Very high';
    const pd=bounded(p,.0001,.9999);
    const score=fraud?null:roundEven(bounded(600+20*Math.log2((1-pd)/(pd*50)),300,850));
    const assumed=new Set(Object.keys(source).filter(k=>['assumed','training median'].includes(source[k])));
    if(assumed.has('oldbalanceDest')){
      assumed.add('dest_balance_delta');assumed.add('dest_balance_error');
      if(source.newbalanceDest==='calculated')assumed.add('newbalanceDest');
    }
    const round=(x,n=7)=>Number(x.toFixed(n));
    const items=m.names.map((key,i)=>({key,i})).sort((a,b)=>Math.abs(phi[b.i])-Math.abs(phi[a.i]))
      .map(({key,i})=>({feature:key,value:x[i],name:labels[key],impact:round(phi[i]),
            direction:phi[i]>0?'up':phi[i]<0?'down':'neutral',assumed:assumed.has(key)}));
    const factors=items.filter(item=>item.impact).slice(0,3);
    const explanation={baseline:round(base),margin:round(base+phi.reduce((a,b)=>a+b,0)),
                       method:'TreeSHAP',unit:'raw_log_odds',items};
    const inputs=Object.entries(values).map(([key,value])=>({key,label:labels[key],value,source:source[key]||'entered'}));
    const missing=inputs.filter(i=>['assumed','training median'].includes(i.source)).map(i=>i.key);
    const calculated=inputs.filter(i=>i.source==='calculated').map(i=>i.key);
    const flags=missing.length?['missing_fields']:[];
    let observations;
    if(fraud){
      const cents=x=>Math.round(x*100);
      const a=cents(values.amount);
      const sender=cents(values.oldbalanceOrg)-cents(values.newbalanceOrig);
      const recipient=cents(values.newbalanceDest)-cents(values.oldbalanceDest);
      if(calculated.length)flags.push('derived_closing');
      if(sender!==a)flags.push('sender_mismatch');
      if(recipient!==a)flags.push('recipient_mismatch');
      if(!sender&&!recipient)flags.push('no_movement');
      if(a>cents(values.oldbalanceOrg))flags.push('above_start');
      if(sender>0 && !values.newbalanceOrig)flags.push('balance_emptied');
      observations={sender_debit:sender/100,recipient_credit:recipient/100,sender_gap:(sender-a)/100,recipient_gap:(recipient-a)/100};
    }else{
      if(values.utilization>1)flags.push('over_limit');
      if(values.debt_ratio>1)flags.push('payments_exceed_income');
      if(values.real_estate_loans>values.open_lines)flags.push('accounts_inconsistent');
      if(values.open_lines===0&&values.utilization>0)flags.push('usage_without_account');
      const late=values.late_30_59+values.late_60_89+values.late_90;
      if(late)flags.push('late_events');
      observations={late_count:late,used_percent:round(values.utilization*100,6),debt_percent:round(values.debt_ratio*100,6)};
    }
    const review={assumed:missing,calculated,flags,observations,required_review:true,purpose:fraud?'retrospective':'research'};
    return {kind,probability:p,score,risk_level,decision,thresholds,model_version:m.version,factors,inputs,review,explanation};
  };
}
