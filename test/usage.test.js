import test from 'node:test';
import assert from 'node:assert/strict';
import { observe, estimate } from '../lib/usage.js';

test('alleen gemarkeerde acties in productie, zonder inhoud of identiteit', async () => {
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
