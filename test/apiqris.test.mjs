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
  const {shop,db}=setup({APIQRIS_API_KEY:'test'})
  db.exec('UPDATE qris_item SET price=10000,qty=1 WHERE id=1')
  const orders=[], messages=[]
  const photo='https://app.apiqris.com/api/public/invoices/abc-123/qr.png'
  t.mock.method(globalThis,'fetch',async (url,opts)=>{
    const body=JSON.parse(opts.body||'null')
    if(url.startsWith('https://api.telegram.org/')){
      messages.push(body)
      return Response.json({ok:true})
    }
    if(!body){
      const existing=orders.find(o=>url.endsWith('/'+o.order_id))
      return Response.json({data:{ref_id:existing.order_id,amount:existing.amount,total_amount:existing.amount+23,status:'paid'}})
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
  assert.match(button.text,/1 unit  ·  Rp10.000/)
  const detail=await send(button.callback_data,2,true)
  const pay=detail.reply_markup.inline_keyboard[0][0]
  assert.equal(pay.text,'Bayar pakai QRIS')
  assert.equal(orders.length,0)
  const first=await send(pay.callback_data,2,true)
  assert.equal(first.photo,photo)
  assert.match(first.caption,/Rp10\.023/)
  assert.equal(orders[0].amount,10000)
  const check=first.reply_markup.inline_keyboard[0][0].callback_data
  assert.match((await send(check,3,true)).text,/tidak ditemukan/)
  await Promise.all([send(pay.callback_data,3,true),send(pay.callback_data,3,true)])
  assert.equal(orders.length,2)
  assert.notEqual(orders[0].order_id,orders[1].order_id)
  assert.match((await send(check,2,true)).text,/Lunas/)
  assert.match((await send(pay.callback_data,2,true)).text,/Lunas/)
  assert.equal(orders.length,2)
  await send('/tambahqris 12500 2 Buku')
  await send('/qrbuat_2',1,true)
  assert.equal(orders[2].amount,25000)
})

test('QR langsung diunggah dengan nominal resmi setelah POST terputus',async t=>{
  const {shop,db}=setup({APIQRIS_API_KEY:'test'})
  db.exec('UPDATE qris_item SET price=10000,qty=1 WHERE id=1')
  let form,ref
  t.mock.method(globalThis,'fetch',async (url,opts)=>{
    if(!url.endsWith('answerCallbackQuery')) assert.equal(opts.redirect,'manual')
    if(url.endsWith('/sendPhoto')) form=opts.body
    if(url.includes('api.telegram.org')) return Response.json({ok:true})
    if(opts.method==='POST'){
      ref=JSON.parse(opts.body).order_id
      throw Error('timeout')
    }
    assert.ok(url.endsWith('/'+ref))
    return Response.json({data:{ref_id:ref,status:'pending',amount:'10000',total_amount:'10078',
      qris_content:'000201SIMULASI',pay_url:'https://example.org/pay/test'}})
  })
  await shop.fetch({json:async()=>({callback_query:{id:'cb',from:{id:2},data:'/qrbuat_1',
    message:{chat:{id:2,type:'private'},message_id:50}}})})
  assert.match(form.get('caption'),/Rp10\.078/)
  assert.doesNotMatch(form.get('caption'),/https/)
  assert.match(form.get('reply_markup'),/qrcek_/)
  assert.equal(form.get('photo').type,'image/png')
  assert.deepEqual([...new Uint8Array(await form.get('photo').arrayBuffer()).slice(0,4)],[137,80,78,71])
})
