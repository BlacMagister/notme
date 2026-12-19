import test from 'node:test'
import assert from 'node:assert/strict'
import {setup} from '../support/shop.mjs'
import {gatewayFor} from '../src/payments.js'

const env={BAYARPRO_API_KEY:'bp_live_test',BAYARPRO_SECRET_KEY:'test'}
test('checkout BayarPro, QR Telegram, cek ulang dan alarm SUCCESS',async t=>{
  const {shop,db}=setup(env)
  db.exec('UPDATE qris_item SET price=10000,qty=1 WHERE id=1')
  const calls=[],sent=[]
  let status='PENDING',merchant
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    if(url.startsWith('https://api.telegram.org/')){
      sent.push(options.body instanceof FormData?options.body:JSON.parse(options.body))
      return Response.json({ok:true})
    }
    const body=JSON.parse(options.body)
    calls.push({url,body,headers:options.headers})
    if(body.merchant_ref_id) merchant=body.merchant_ref_id
    const data={reference_id:'BP-DEMO-1',amount:10000,status}
    if(body.merchant_ref_id) Object.assign(data,{merchant_ref_id:merchant,payment_channel:'QRIS',fee:10,nett_amount:9990,qris_data:'000201TEST'})
    return Response.json({success:true,data})
  })
  const click=()=>shop.fetch({json:async()=>({callback_query:{id:'cb',from:{id:2},data:'/qrbuat_1',message:{chat:{type:'private',id:2},message_id:51}}})})
  await click()
  await click()
  assert.equal(calls[0].url,'https://bayar-pro.com/api/v1/payment/create')
  assert.equal(calls[0].headers['X-Api-Key'],env.BAYARPRO_API_KEY)
  assert.equal(calls[0].headers['X-Secret-Key'],env.BAYARPRO_SECRET_KEY)
  assert.match(merchant,/^notme-BUY-/)
  assert.deepEqual(calls[0].body,{payment_channel:'QRIS',amount:10000,merchant_ref_id:merchant,customer_name:'Pembeli Telegram'})
  assert.match(sent.at(-1).get('caption'),/Rp10.000/)
  assert.equal(sent.at(-1).get('photo').type,'image/png')
  status='SUCCESS'
  db.exec('UPDATE qr_watch SET due=0')
  await shop.alarm()
  assert.equal(calls.length,3)
  for(const call of calls.slice(1)){
    assert.equal(call.url,'https://bayar-pro.com/api/v1/payment/status')
    assert.deepEqual(call.body,{reference_id:'BP-DEMO-1'})
  }
  assert.equal(db.prepare('SELECT state FROM qris_order').get().state,'paid')
  assert.match(sent.at(-1).text,/lunas/)
})
test('tolak nominal dan referensi salah serta kunci sandbox',async t=>{
  const {shop}=setup(env)
  const invoice=gatewayFor(env,'bayarpro',shop.sql)
  let data={status:'PENDING',reference_id:'BP-1',merchant_ref_id:'notme-test',amount:1000}
  t.mock.method(globalThis,'fetch',async()=>Response.json({success:true,data}))
  await invoice('test',1000)
  data={...data,status:'SUCCESS',amount:999}
  await assert.rejects(invoice('test'))
  data={...data,amount:1000,reference_id:'BP-2'}
  await assert.rejects(invoice('test'))
  assert.throws(()=>gatewayFor({...env,BAYARPRO_API_KEY:'bp_sb_test'},'bayarpro',shop.sql))
})

test('alasan HTTP 400 tersedia tanpa membocorkan kunci',async t=>{
  const {shop}=setup(env)
  const invoice=gatewayFor(env,'bayarpro',shop.sql)
  t.mock.method(globalThis,'fetch',async()=>Response.json({
    message:'Nominal ditolak '+env.BAYARPRO_API_KEY+' '+env.BAYARPRO_SECRET_KEY
  },{status:400}))
  await assert.rejects(invoice('test',1000),error=>{
    assert.equal(error.status,400)
    assert.match(error.detail,/Nominal ditolak/)
    assert.doesNotMatch(error.detail,/bp_live|test/)
    return true
  })
  assert.equal(shop.sql.exec('SELECT * FROM bp_invoice').toArray().length,0)
})

test('batas gateway tidak mengubah harga dan tes lain perlu konfirmasi admin',async t=>{
  const {shop}=setup(env)
  const amounts=[]
  let reply
  t.mock.method(globalThis,'fetch',async (url,opts)=>{
    const body=JSON.parse(opts.body)
    if(url.includes('api.telegram.org')){
      reply=body
      return Response.json({ok:true})
    }
    amounts.push(body.amount)
    return Response.json({message:'Nominal di luar batas gateway.'},{status:400})
  })
  async function click(data,id=1){
    await shop.fetch({json:async()=>({callback_query:{id:'callback',from:{id},data,
      message:{chat:{type:'private',id},message_id:12}}})})
  }
  await click('/qrbuat_1')
  assert.match(reply.text,/minimal Rp10\.000/)
  await click('/tes_100')
  assert.match(reply.text,/Total Rp10\.000/)
  const confirm=reply.reply_markup.inline_keyboard[0][0].callback_data
  await click(confirm,2)
  assert.deepEqual(amounts,[])
  await click(confirm)
  assert.deepEqual(amounts,[10000])
})
