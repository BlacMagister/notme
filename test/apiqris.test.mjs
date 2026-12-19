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

test('paket tes, pengulangan tombol, akses admin dan harga katalog',async t=>{
  const {shop}=setup({APIQRIS_API_KEY:'test'})
  const orders=[], messages=[]
  const photo='https://app.apiqris.com/api/public/invoices/abc-123/qr.png'
  t.mock.method(globalThis,'fetch',async (url,opts)=>{
    const body=JSON.parse(opts.body)
    if(url.startsWith('https://api.telegram.org/')){
      messages.push(body)
      return Response.json({ok:true})
    }
    orders.push(body)
    return Response.json({data:{ref_id:body.order_id,amount:body.amount,total_amount:body.amount+23,
      pay_url:'https://app.apiqris.com/pay/abc-123',qr_image_url:photo,status:'pending'}})
  })
  async function send(text,id=1,click=false){
    const message={chat:{type:'private',id},from:{id},message_id:99,text}
    await shop.fetch({json:async()=>click?{callback_query:{id:'cb',from:{id},message,data:text}}:{message}})
    return messages.at(-1)
  }
  const catalog=await send('/katalogqris')
  const button=catalog.reply_markup.inline_keyboard[0][0]
  assert.match(button.text,/10 × Rp100 = Rp1.000/)
  await send(button.callback_data,2,true)
  assert.equal(orders.length,0)
  for(let i=0;i<2;i++){
    const result=await send(button.callback_data,1,true)
    assert.equal(result.photo,photo)
    assert.match(result.caption,/Rp1\.023/)
    assert.deepEqual(orders[i],{order_id:'notme-CAT-1-99',amount:1000})
  }
  await send('/tambahqris 2500 2 Buku')
  await send('/qrbuat_2',1,true)
  assert.equal(orders[2].amount,5000)
})
