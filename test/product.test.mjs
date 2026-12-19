import test from 'node:test'
import assert from 'node:assert/strict'
import {setup} from '../support/shop.mjs'

function bot(t){
  const {shop,db}=setup({ADMIN_ID:1})
  let reply,seq=0
  t.mock.method(globalThis,'fetch',async (url,opts)=>{
    if(!url.endsWith('answerCallbackQuery')) reply=JSON.parse(opts.body)
    return Response.json({ok:true})
  })
  async function send(text,id=1,click=false,document){
    const from={id}
    const message={from,chat:{id,type:'private'},text,message_id:++seq,document}
    reply=null
    await shop.fetch({json:async()=>click?{callback_query:{id:String(seq),from,message,data:text}}:{message}})
    return reply
  }
  function button(label){
    const b=reply.reply_markup.inline_keyboard.flat().find(b=>b.text.includes(label))
    assert.ok(b,label)
    return b.callback_data
  }
  return {send,db,button,tap:label=>send(button(label),1,true)}
}

test('admin membuat paket, pembeli melihat harga, simpan ulang aman',async t=>{
  const {send,db,tap,button}=bot(t)
  await send('⚙️ Admin')
  await tap('Tambah produk')
  await tap('Barang QRIS')
  assert.match((await send('abc')).text,/Masukkan harga/)
  await send('Rp5.000')
  assert.match((await send('Buku & Pena')).text,/Buku &amp; Pena/)
  await tap('+10')
  await tap('−10')
  assert.match((await tap('+')).text,/Rp10.000/)
  const save=button('Simpan')
  assert.match((await tap('Simpan')).text,/Produk terbit/)
  assert.match((await tap('Lihat produk')).text,/Buku &amp; Pena/)
  await send(save,1,true)
  assert.equal(db.prepare('SELECT count(*) n FROM qris_item').get().n,2)
  await send('🧾 Katalog QRIS',2)
  assert.equal(button('Buku & Pena'),'/qrlihat_2')
})
test('batal, batas minimum, akses admin dan unggahan file',async t=>{
  const {send,db,tap}=bot(t)
  await send('/baru_qris',2,true)
  assert.equal(db.prepare('SELECT count(*) n FROM product_draft').get().n,0)
  await send('➕ Tambah produk')
  await tap('Barang QRIS')
  await send('100')
  await send('Contoh')
  assert.match((await tap('−')).text,/10 unit/)
  await tap('Batal')
  await send('➕ Tambah produk')
  await tap('File digital')
  await send('25')
  await send('Buku digital')
  await send('',1,false,{file_id:'file'})
  await tap('Simpan')
  assert.equal(db.prepare('SELECT file FROM item').get().file,'file')
})
