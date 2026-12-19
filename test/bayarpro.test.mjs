import test from 'node:test'
import assert from 'node:assert/strict'
import {setup} from '../support/shop.mjs'
import {gatewayFor} from '../src/payments.js'

const env={BAYARPRO_API_KEY:'bp_live_test',BAYARPRO_SECRET_KEY:'test'}
test('checkout BayarPro, QR Telegram, cek ulang dan alarm SUCCESS',async t=>{
  const {shop,db}=setup(env)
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
    const data={reference_id:'BP-DEMO-1',amount:1000,status}
    if(body.merchant_ref_id) Object.assign(data,{merchant_ref_id:merchant,payment_channel:'QRIS',fee:10,nett_amount:990,qris_data:'000201TEST'})
    return Response.json({success:true,data})
  })
  const click=()=>shop.fetch({json:async()=>({callback_query:{id:'cb',from:{id:2},data:'/qrbuat_1',message:{chat:{type:'private',id:2},message_id:51}}})})
  await click()
  await click()
  assert.equal(calls[0].url,'https://bayar-pro.com/api/v1/payment/create')
  assert.equal(calls[0].headers['X-Api-Key'],env.BAYARPRO_API_KEY)
  assert.equal(calls[0].headers['X-Secret-Key'],env.BAYARPRO_SECRET_KEY)
  assert.match(merchant,/^notme-BUY-/)
  assert.deepEqual(calls[0].body,{payment_channel:'QRIS',amount:1000,merchant_ref_id:merchant,customer_name:'Pembeli Telegram'})
  assert.match(sent.at(-1).get('caption'),/Rp1.000/)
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
