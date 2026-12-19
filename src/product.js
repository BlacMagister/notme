const money=n=>'Rp'+n.toLocaleString('id-ID')
const action=(text,callback_data)=>({
  text,callback_data,
  style:callback_data.endsWith('_save')?'success':callback_data.endsWith('_cancel')?'danger':
    callback_data==='/produk'?'primary':undefined
})
export const addProduct=action('➕ Tambah produk','/produk')

export async function editProduct({db,id,cmd,input,m,cb,page,escapeHtml}){
  const clear=()=>db('DELETE FROM product_draft WHERE uid=?',id)
  if(cmd==='/produk'){
    clear()
    return page('➕ Produk baru','<b>Pilih katalog tujuan</b>\n\n📦  Barang QRIS · Harga rupiah per unit dan jumlah per paket.\n\n📁  File digital · Harga Stars dan dokumen untuk pembeli.',[
      [action('📦 Barang QRIS','/baru_qris')],[action('📁 File digital','/baru_file')],[action('‹ Admin','/admin')]
    ])
  }
  let draft=JSON.parse(db('SELECT data FROM product_draft WHERE uid=?',id)[0]?.data||'null')
  const start=cmd==='/baru_qris'||cmd==='/baru_file'
  const editing=cmd.startsWith('/edit_')
  if(start) draft={file:cmd==='/baru_file',step:'price',qty:1}
  else if(!editing && cmd.startsWith('/')){ clear(); return false }
  else if(!draft || draft.until<Date.now() || editing && cmd.split('_')[1]!==draft.key){
    if(!editing) return false
    await page('Formulir lama','Gunakan pesan terbaru atau mulai lagi.',[[addProduct]])
    return true
  }
  const d=draft
  const price=n=>d.file?n+' ⭐':money(n)
  let error=''
  if(editing){
    const op=cmd.split('_')[2]
    if(op==='cancel'){
      clear()
      return page('Draf dibatalkan','Tidak ada produk yang diterbitkan.',[[addProduct],[action('‹ Admin','/admin')]])
    }
    if(op==='back'){
      d.step=d.step==='name'?'price':'name'
      delete d.document
    }
    if(d.step==='qty' && ['minus','plus','ten','less'].includes(op)){
      const min=Math.ceil(1000/d.price),max=Math.min(999999,Math.floor(10000000/d.price))
      d.qty=Math.min(max,Math.max(min,d.qty+({minus:-1,plus:1,ten:10,less:-10})[op]))
    }
    if(op==='save' && (d.step==='qty'||d.step==='confirm')){
      const table=d.file?'item':'qris_item'
      const cols=d.file?'cost,file':'qty'
      const values=d.file?[0,d.document]:[d.qty]
      // Negative sources are reserved for guided entries. Reuse on retry.
      db('INSERT OR IGNORE INTO '+table+'(source,name,price,'+cols+') VALUES(?,?,?,'+(d.file?'?,?':'?')+')',d.source,d.name,d.price,...values)
      const saved=db('SELECT id FROM '+table+' WHERE source=?',d.source)[0]
      clear()
      return page('✅ Produk terbit','<b>'+escapeHtml(d.name)+'</b>\n'+price(d.price*d.qty)+'  ·  '+(d.file?'File digital':'Paket '+d.qty+' unit')+'\n\nSudah terlihat di katalog pembeli.',[
        [action('Lihat produk ↗',(d.file?'/lihat_':'/qrlihat_')+saved.id)],[addProduct,action('‹ Admin','/admin')]
      ])
    }
  }else if(!start){
    if(m.message_id && m.message_id<=d.last) return true
    d.last=m.message_id
    if(d.step==='price'){
      const raw=input.replace(/^rp\s*/i,'')
      const value=Number(raw.replaceAll('.',''))
      if(!/^([0-9]+|[0-9]{1,3}(\.[0-9]{3})+)$/.test(raw)||value<1||value>(d.file?2500:10000000))
        error='Masukkan harga antara '+price(1)+' dan '+price(d.file?2500:10000000)+'.'
      else { d.price=value; d.step='name' }
    }else if(d.step==='name'){
      if(!/^.{1,30}$/u.test(input)) error='Nama harus berisi 1–30 karakter.'
      else {
        d.name=input
        d.step=d.file?'upload':'qty'
        d.qty=d.file?1:Math.ceil(1000/d.price)
        d.source=-Number.parseInt(crypto.randomUUID().replaceAll('-','').slice(0,13),16)-1
      }
    }else if(d.step==='upload'){
      if(!m.document) error='Kirim sebagai dokumen Telegram.'
      else { d.document=m.document.file_id; d.step='confirm' }
    }
  }
  d.key=crypto.randomUUID().slice(0,12)
  d.until=Date.now()+1800000
  db('INSERT OR REPLACE INTO product_draft VALUES(?,?)',id,JSON.stringify(d))
  const btn=(label,op)=>action(label,'/edit_'+d.key+'_'+op)
  const rows=[]
  let body
  if(d.step==='price') body='● ○ ○   <b>Harga satuan</b>\n\nKetik harga '+(d.file?'dalam Stars, misalnya <code>25</code>. Modal awal 0 ⭐.':'dalam rupiah, misalnya <code>5.000</code>.')
  else if(d.step==='name') body='● ● ○   <b>Nama produk</b>\n\nHarga satuan  ·  '+price(d.price)+'\nKetik nama yang akan tampil di katalog.'
  else {
    body='● ● ●   <b>'+escapeHtml(d.name)+'</b>\n\n'
    if(d.file) body+=price(d.price)+(d.document?'  ·  Dokumen siap':'\nKirim file sebagai dokumen tanpa keterangan.')
    else {
      body+='Jumlah per paket  ·  <b>'+d.qty+' unit</b>\n'+price(d.price)+' × '+d.qty+'\n\n<blockquote>Total paket   <b>'+price(d.price*d.qty)+'</b></blockquote>\nMinimum Rp1.000 · Maksimum Rp10.000.000'
      rows.push([btn('−10','less'),btn('−','minus'),btn('+','plus'),btn('+10','ten')])
    }
    if(d.step!=='upload') rows.push([btn('✅ Simpan & terbitkan','save')])
  }
  rows.push([...(d.step==='price'?[]:[btn('‹ Kembali','back')]),btn('✕ Batal','cancel')])
  await page(d.file?'📁 File digital':'📦 Barang QRIS',(error?'⚠️ '+error+'\n\n':'')+body,rows)
  return true
}
