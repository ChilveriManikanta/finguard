// Run with Node 18+ after building FinGuard.html. Uses the actual embedded trees.
import assert from "node:assert/strict";
import fs from "node:fs";
import {offlineScorer} from "../frontend/src/quick/offline.js";
import {samples, fraudForm, creditForm, results, empty} from "../frontend/src/quick/quick.js";

const html=fs.readFileSync(new URL('../FinGuard.html',import.meta.url),'utf8');
const data=JSON.parse(html.split('const packed=')[1].split(';\nmountChecks(')[0]);
const check=offlineScorer(data);
for(const [kind,list] of Object.entries(samples)){
  for(const [name,v] of list){
    const r=check(kind,v);
    const body=results(r,true,false,false);
    assert.ok(!/NaN|undefined|Infinity/.test(body));
    assert.ok(body.includes('Example result'));
    assert.equal(r.factors.length,3);
    assert.ok(body.includes('Save to history'));
    assert.ok(body.includes('See inputs and thresholds'));
    assert.ok(!empty(kind).includes('Save to history'));
    console.log(kind,name,r.decision,r.probability.toFixed(6),r.score??'');
  }
}
assert.equal(check('credit',samples.credit[0][1]).score,542);
assert.equal(check('credit',{income:4200,payments:2100,used_percent:62}).score,575);
assert.ok(Math.abs(check('fraud',samples.fraud[0][1]).probability-.610824009786088)<1e-8);
assert.throws(()=>check('credit',{income:0,payments:10,used_percent:20}),/income/);
assert.throws(()=>check('credit',{income:100,payments:10,used_percent:211}),/credit limit/);
assert.throws(()=>check('fraud',{...samples.fraud[0][1],posting:'custom'}),/balance after/);
assert.throws(()=>check('fraud',{...samples.fraud[0][1],posting:'posted',amount:98000}),/exceeds/);
const inputs=creditForm({}).match(/<input[^>]*required[^>]*>/g);
assert.equal(inputs.length,3);
assert.match(fraudForm({type:'TRANSFER'}),/id="closing" hidden/);
assert.doesNotMatch(fraudForm({type:'TRANSFER',posting:'custom'}),/id="closing" hidden/);
assert.doesNotMatch(html,/<script[^>]+src=|<link[^>]+stylesheet|fetch\(/i);
if(process.argv[2]){
  const cases=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
  for(const [kind,data,expected] of cases){
    const actual=check(kind,data);
    assert.ok(Math.abs(actual.probability-expected.probability)<1e-7);
    delete actual.probability;delete expected.probability;
    assert.deepEqual(actual,expected);
  }
  console.log(cases.length,'offline comparisons passed');
}
console.log('All offline checks passed');
