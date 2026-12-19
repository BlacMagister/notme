import { setup } from '../support/shop.mjs'

import test from 'node:test'
import assert from 'node:assert/strict'

test('upgrade, diskon, replay, unduh dan refund',async t=>{
  const {shop,db}=setup()
  db.exec("INSERT INTO item(name,price,cost,file) VALUES('PDF',100,10,'doc')")
  db.exec("INSERT INTO qris_item(name,price,qty) VALUES('Buku',100000,1)")
  const from={id:1}
  const calls=[]
  t.mock.method(globalThis,'fetch',async (url,opts)=>{
    calls.push({method:url.split('/').pop(),...JSON.parse(opts.body)})
    return Response.json({ok:true})
  })
  const update=async data=>{
    const res=await shop.fetch({json:async()=>data})
    assert.equal(res.status,200)
    return calls.at(-1)
  }
  const message=data=>update({message:{from,chat:{id:1,type:'private'},...data}})
  for(const [text,price,discounted] of [['/upgrade_1',50,95],['/upgrade_2',50,90],['/upgrade_3',100,80]]){
    const bill=await message({text})
    assert.equal(bill.method,'sendInvoice')
    assert.equal(bill.prices[0].amount,price)
    const payment={invoice_payload:bill.payload,currency:'XTR',total_amount:price,telegram_payment_charge_id:text}
    assert.equal((await update({pre_checkout_query:{...payment,id:text,from}})).ok,true)
    await message({successful_payment:payment})
    const count=calls.length
    await message({successful_payment:payment})
    assert.equal(calls.length,count)
    const catalog=await message({text:'/katalog'})
    assert.match(catalog.reply_markup.inline_keyboard[0][0].text,new RegExp(discounted+'[.]000'))
  }
  assert.notEqual((await message({text:'/beli_1'})).method,'sendInvoice')
  db.exec("INSERT INTO sale(uid,product,charge,state) VALUES(1,1,'old','sent'); INSERT INTO amount VALUES('old',80)")
  await message({text:'/file_1'})
  assert.equal(calls.filter(c=>c.method==='sendDocument').length,1)
  assert.match((await message({text:'/admin'})).text,/280 ⭐/)
  await message({refunded_payment:{telegram_payment_charge_id:'/upgrade_3'}})
  assert.match((await message({text:'/profil'})).text,/Gold/)
})
