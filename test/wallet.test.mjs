import test from 'node:test'
import assert from 'node:assert/strict'
import {setup} from '../support/shop.mjs'
import {balance} from '../src/wallet.js'

function bot(t){
  const {shop,db}=setup({BAYARPRO_API_KEY:'bp_live_demo',BAYARPRO_SECRET_KEY:'demo'})
  db.exec("INSERT INTO qris_item(name,price,qty) VALUES('Buku',10000,1)")
  const calls=[],sent=[]
  let paid=false
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    if(url.includes('api.telegram.org')){
      sent.push(opts.body instanceof FormData?opts.body:JSON.parse(opts.body))
      return Response.json({ok:true})
    }
    const body=JSON.parse(opts.body)
    calls.push(body)
    return Response.json({success:true,data:{reference_id:'BP-TOPUP',merchant_ref_id:calls[0].merchant_ref_id,
      status:paid?'SUCCESS':'PENDING',amount:25000,qris_data:'000201SIMULASI'}})
  })
  async function send(text,id=1,message_id=100,click=true){
    const message={message_id,text,chat:{id,type:'private'},from:{id}}
    await shop.fetch({json:async()=>click?{callback_query:{id:'a',from:{id},message,data:text}}:{message}})
    return sent.at(-1)
  }
  return {db,shop,calls,sent,send,pay:()=>paid=true,funds:id=>balance(shop.sql,id)}
}
const first=r=>r.reply_markup.inline_keyboard[0][0].callback_data

test('isi saldo via QRIS, alarm dan tombol ulang hanya kredit sekali',async t=>{
  const {db,shop,calls,sent,send,pay,funds}=bot(t)
  assert.doesNotMatch(JSON.stringify(await send('/profil',2)),/Edit saldo/)
  await send('/isiqr_9999',2)
  assert.equal(calls.length,0)
  await send('/isi',2)
  assert.match((await send('9.999',2,2,false)).text,/tidak valid/)
  const confirm=first(await send('25.000',2,3,false))
  const qr=await send(confirm,2)
  assert.equal(calls[0].amount,25000)
  assert.equal(funds(2),0)
  const check=JSON.parse(qr.get('reply_markup')).inline_keyboard[0][0].callback_data
  pay()
  db.exec('UPDATE qr_watch SET due=0')
  await shop.alarm()
  assert.match(sent.find(m=>m.chat_id===2 && m.text?.includes('berhasil')).text,/Rp25.000/)
  await send(check,2)
  await send(check,2)
  assert.equal(funds(2),25000)
  assert.equal(funds(1),0)
  assert.equal(calls.filter(c=>c.merchant_ref_id).length,1)
  assert.match((await send('/profil',2)).text,/25.000/)
})

test('edit hanya admin, konfirmasi sekali, debit tidak ganda atau negatif',async t=>{
  const {send,db,funds,calls}=bot(t)
  await send('/atur')
  const save=first(await send('15.000',1,5,false))
  await send(save,2)
  assert.equal(funds(2),0)
  await send(save)
  assert.equal(funds(1),15000)
  await send(save)
  assert.equal(db.prepare('SELECT count(*) n FROM wallet_edit').get().n,1)
  await send('/atur')
  const stale=first(await send('0',1,6,false))
  db.exec("INSERT INTO wallet_edit VALUES('adjust',1,1000,0)")
  await send(stale)
  assert.equal(funds(1),16000)
  const confirm=first(await send('/saldo_2'))
  await Promise.all([send(confirm),send(confirm)])
  assert.equal(funds(1),6000)
  await send(confirm,1,101)
  await send('/qrbuat_2')
  assert.equal(funds(1),6000)
  assert.equal(calls.length,0)
  assert.equal(db.prepare('SELECT count(*) n FROM qris_order').get().n,1)
})

test('item tes khusus admin mendukung saldo dan tidak menagih QRIS ganda',async t=>{
  const {send,funds,calls,db}=bot(t)
  await send('/atur')
  await send(first(await send('25000',1,5,false)))
  const item=await send('/tes_100')
  const buttons=item.reply_markup.inline_keyboard.flat()
  const wallet=buttons.find(b=>b.text.includes('Bayar pakai saldo')).callback_data
  const confirm=first(await send(wallet))
  await send(confirm,2)
  assert.equal(db.prepare('SELECT count(*) n FROM qris_order').get().n,0)
  assert.equal(funds(1),25000)
  assert.match((await send(confirm)).text,/Sisa saldo.*Rp15.000/)
  await send(confirm)
  await send(first(item))
  assert.equal(funds(1),15000)
  assert.equal(calls.length,0)
  assert.equal(db.prepare('SELECT count(*) n FROM qris_order').get().n,1)
})
