import test from 'node:test'
import assert from 'node:assert/strict'
import { setup } from '../support/shop.mjs'

async function run(t,text,{id=1,key='test',changes={}}={}) {
  const {shop}=setup({APIQRIS_API_KEY:key})
  const calls=[]
  let reply
  t.mock.method(globalThis,'fetch',async (url,opts)=>{
    if(url.startsWith('https://api.telegram.org/')){
      reply=JSON.parse(opts.body).text
      return Response.json({ok:true})
    }
    calls.push({url,opts})
    return Response.json({data:{ref_id:'notme-A',amount:25000,total_amount:25123,
      pay_url:'https://app.apiqris.com/pay/example',status:'pending',...changes}})
  })
  await shop.fetch({json:async()=>({message:{chat:{type:'private',id},from:{id},text}})})
  t.mock.restoreAll()
  return {calls,reply}
}

test('admin dapat membuat tagihan dengan kode unik',async t=>{
  const {calls,reply}=await run(t,'/qris A 25000')
  const [{url,opts}]=calls
  assert.equal(url,'https://app.apiqris.com/v1/invoices')
  assert.equal(opts.headers['x-api-key'],'test')
  assert.equal(opts.method,'POST')
  assert.deepEqual(JSON.parse(opts.body),{order_id:'notme-A',amount:25000})
  assert.match(reply,/25\.123/)
  assert.match(reply,/pay\/example/)
})
test('cek status lunas tanpa tautan bayar',async t=>{
  const {calls,reply}=await run(t,'/cekqris A',{changes:{status:'paid'}})
  assert.equal(calls[0].opts.method,'GET')
  assert.equal(calls[0].url,'https://app.apiqris.com/v1/invoices/notme-A')
  assert.match(reply,/Lunas/)
  assert.doesNotMatch(reply,/https/)
})
test('batasi akses dan validasi input sebelum menghubungi API',async t=>{
  for(const [text,options] of [['/qris A 25000',{id:2}],['/cekqris A',{id:2}],
    ['/qris A 25000',{key:''}],['/qris A 999'],['/qris A 10000001'],['/cekqris ../']])
    assert.equal((await run(t,text,options)).calls.length,0)
})
test('tolak respons yang tidak sesuai',async t=>{
  for(const changes of [{amount:24999},{ref_id:'lain'},{pay_url:'https://example.com/pay/a'}])
    assert.match((await run(t,'/qris A 25000',{changes})).reply,/belum bisa diverifikasi/)
})
