import {rupiah,minPrice,maxPrice} from './wallet.js'
const action=(text,callback_data,style)=>({text,callback_data,style})
export const addProduct=action('➕ Tambah produk','/produk','primary')
const list=action('🛍 List Produk','/katalogqris')
export async function editProduct({db,id,cmd,input,m,cb,page,escapeHtml}){
  const clear=()=>db('DELETE FROM product_draft WHERE uid=?',id)
  const start=['/produk','/baru_qris','/panduan'].includes(cmd)
  const editing=cb && cmd.startsWith('/edit_')
  if(!start && !editing && cmd.startsWith('/')){clear();return false}
  const d=start?{v:2,step:'name',qty:1}:JSON.parse(db('SELECT data FROM product_draft WHERE uid=?',id)[0]?.data||'null')
  if(d?.v!==2 || d.until<Date.now() || editing && cmd.split('_')[1]!==d.key){
    if(!editing) return false
    await page('Draf lama','Gunakan pesan terbaru atau mulai lagi.',[[addProduct]])
    return true
  }
  let error=''
  if(editing){
    const op=cmd.split('_')[2]
    if(op==='cancel'){
      clear()
      await page('Draf dibatalkan','Produk belum diterbitkan.',[[addProduct],[list]])
      return true
    }
    if(op==='back') d.step=d.step==='review'?'qty':d.step==='qty'?'price':'name'
    if(d.step==='qty'){
      const change={minus:-1,plus:1,ten:10,less:-10}[op]||0
      d.qty=Math.min(Math.floor(maxPrice/d.price),Math.max(1,d.qty+change))
      if(op==='next') d.step='review'
    }
    if(op==='save' && d.step==='review'){
      db('INSERT OR IGNORE INTO qris_item(source,name,price,qty) VALUES(?,?,?,?)',d.source,d.name,d.price,d.qty)
      const product=db('SELECT id FROM qris_item WHERE source=?',d.source)[0]
      clear()
      await page('✅ Produk terbit','<b>'+escapeHtml(d.name)+'</b>  ·  #'+product.id+'\n<blockquote>'+d.qty+' unit × '+rupiah(d.price)+'\nHarga paket   <b>'+rupiah(d.price*d.qty)+'</b></blockquote>\nSudah tampil di List Produk.',
        [[action('Lihat produk ↗','/qrlihat_'+product.id,'success')],[addProduct,list]])
      return true
    }
  }else if(!start){
    if(m.message_id && m.message_id<=d.last) return true
    d.last=m.message_id
    if(d.step==='name'){
      if(!/^.{1,30}$/u.test(input)) error='Masukkan nama sepanjang 1–30 karakter.'
      else {d.name=input;d.step='price'}
    }else if(d.step==='price'){
      const raw=input.replace(/^rp\s*/i,'')
      const price=Number(raw.replaceAll('.',''))
      if(!/^(\d+|\d{1,3}(\.\d{3})+)$/.test(raw)||price<minPrice||price>maxPrice)
        error='Harga satuan Rp10.000 sampai Rp10.000.000.'
      else{
        d.price=price
        d.step='qty'
        d.qty=1
        d.source=-Number.parseInt(crypto.randomUUID().replaceAll('-','').slice(0,13),16)-1
      }
    }
  }
  d.key=crypto.randomUUID().slice(0,12)
  d.until=Date.now()+1800000
  db('INSERT OR REPLACE INTO product_draft VALUES(?,?)',id,JSON.stringify(d))
  const btn=(text,op,style)=>action(text,'/edit_'+d.key+'_'+op,style)
  const rows=[]
  const title={name:'Nama produk',price:'Harga satuan',qty:'Jumlah per paket',review:'Pratinjau'}[d.step]
  const index=['name','price','qty','review'].indexOf(d.step)+1
  let body='● '.repeat(index)+'○ '.repeat(4-index)+'  <b>'+title+'</b>\n\n'
  if(error) body+='⚠️ '+error+'\n\n'
  if(d.step==='name') body+='Ketik nama yang akan dilihat pembeli.\nContoh   <code>Buku Catatan A5</code>'
  else if(d.step==='price') body+='<b>'+escapeHtml(d.name)+'</b>\nKetik harga per unit, minimal Rp10.000.\nContoh   <code>15000</code>'
  else {
    body+='<b>'+escapeHtml(d.name)+'</b>\n<blockquote>Harga satuan   '+rupiah(d.price)+'\nJumlah   '+d.qty+' unit\nTotal paket   <b>'+rupiah(d.price*d.qty)+'</b></blockquote>'
    if(d.step==='qty'){
      body+='\nAtur jumlah barang dalam satu paket. Maksimal '+Math.floor(maxPrice/d.price)+' unit.'
      rows.push([btn('−10','less'),btn('−1','minus'),btn('+1','plus'),btn('+10','ten')],[btn('Lanjut ke pratinjau →','next','primary')])
    }else rows.push([btn('✅ Simpan & terbitkan','save','success')])
  }
  rows.push([...(index>1?[btn('‹ Kembali','back')]:[]),btn('Batal','cancel','danger')])
  await page('Produk baru  ·  '+index+'/4',body,rows)
  return true
}
