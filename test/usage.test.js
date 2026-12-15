import test from 'node:test';
import assert from 'node:assert/strict';
import { observe, estimate, usageKind } from '../lib/usage.js';

test('alleen geldige acties in productie, zonder inhoud of identiteit', async () => {
  const env = { VERCEL_ENV:'production', BLOB_READ_WRITE_TOKEN:'dummy' };
  const req = {method:'POST', headers:{origin:'https://carbo-app.vercel.app','x-scanner-action':'camera'}};
  const calls = [];
  const save = async (...args) => calls.push(args);
  for (const change of [{'x-scanner-action':undefined},{origin:'http://localhost'},{'x-scanner-action':'speech'},{}]) {
    const res = {};
    observe({...req,headers:{...req.headers,...change}},res,'analysis',env,save,()=>{});
    res.recordUsage?.(200,{analysis:{meal_detected:true,description:'privé'}});
  }
  assert.equal(calls.length,1);
  assert.match(calls[0][0],/^usage\/v1\/\d+_camera_ok_\d+_na\.txt$/);
  assert.equal(calls[0][1],'1');
  assert.equal(calls[0][2].access,'private');
  const res = {};
  observe(req,res,'analysis',{...env,VERCEL_ENV:'preview'},save);
  assert.equal(res.recordUsage,undefined);
  let done;
  observe(req,res,'analysis',env,async()=>{throw Error()},p=>{done=p});
  res.recordUsage(504,{});
  await done;
});
test('ontbrekende kosten blijven onbekend',()=>{
  assert.equal(estimate('speech',{}),'na');
  assert.equal(estimate('file',{input_tokens:100,output_tokens:10},{}),21000);
});

test('mobiele aanvragen zonder actie tellen mee, uitgesloten toestellen en lokale proeven nooit',()=>{
  const env = { VERCEL_ENV:'production' };
  for (const origin of ['https://fredje4711.github.io','https://carbo-app.vercel.app']) {
    for (const ua of ['Android','iPhone','Macintosh Mobile/15E148']) {
      const headers = {origin,'user-agent':ua};
      const req = {method:'POST',headers};
      assert.equal(usageKind(req,'analysis',env),'unknown');
      assert.equal(usageKind(req,'transcription',env),'speech');
      headers['x-scanner-action']='exclude';
      for (const service of ['analysis','transcription']) assert.equal(usageKind(req,service,env),undefined);
    }
  }
  for(const headers of [{'user-agent':'Android'},{origin:'https://carbo-app.vercel.app','user-agent':'Windows'}]){
    assert.equal(usageKind({headers,method:'POST'},'analysis',env),undefined);
  }
});
