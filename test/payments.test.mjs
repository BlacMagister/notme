import test from 'node:test'
import assert from 'node:assert/strict'
import {setup} from '../support/shop.mjs'
import {Payments} from '../src/payments.js'

test('pesanan lama diperiksa tanpa POST, hanya notifikasi gagal yang diulang',async t=>{
  const {shop,db}=setup({APIQRIS_API_KEY:'key'})
  db.exec("INSERT INTO qris_order(ref,uid,product,message,amount,state,total) VALUES('old',2,1,9,1000,'pending',1023)")
  const sent=[]
  let state='pending',total=1023,fail=true
  const monitor=new Payments(shop.payments.storage,shop.env,async body=>{
    if(fail && body.chat_id==='1') throw Error('gagal')
    sent.push(body)
  })
  t.mock.method(globalThis,'fetch',async (url,opts)=>{
    assert.equal(opts.method,'GET')
    return Response.json({data:{ref_id:'notme-BUY-old',status:state,amount:1000,total_amount:total,pay_url:'/pay/old'}})
  })
  const tick=async()=>{
    db.exec("UPDATE qr_watch SET due=0 WHERE due IS NOT NULL")
    await monitor.tick()
  }
  await monitor.schedule()
  assert.ok(await monitor.storage.getAlarm())
  await tick()
  assert.equal(sent.length,0)
  state='paid'
  total=1024
  await tick()
  assert.equal(sent.length,0)
  total=1023
  await tick()
  assert.equal(db.prepare('SELECT state FROM qris_order').get().state,'paid')
  assert.match(sent[0].text,/Rp1\.023/)
  fail=false
  await tick()
  await tick()
  assert.deepEqual(sent.map(m=>m.chat_id),[2,'1'])
  assert.equal(db.prepare('SELECT due FROM qr_watch').get().due,null)
})

test('migrasi menjaga penyedia tagihan lama dan tidak mengalihkan tagihan lain',async t=>{
  const {shop,db}=setup({APIQRIS_API_KEY:'test'})
  db.exec("ALTER TABLE qris_order DROP COLUMN provider; INSERT INTO qris_order VALUES('legacy',2,1,1,1000,'paid',1010)")
  const payments=new Payments(shop.payments.storage,shop.env,async()=>{})
  assert.equal(db.prepare('SELECT provider FROM qris_order').get().provider,'apiqris')
  db.exec("INSERT INTO qris_order VALUES('other',2,1,2,1000,'pending',1010,'bayarpro')")
  const request=t.mock.method(globalThis,'fetch',async()=>{throw Error('wrong provider')})
  await payments.track('other',-1000)
  await payments.tick()
  assert.equal(request.mock.callCount(),0)
})
