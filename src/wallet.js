export const rupiah=n=>'Rp'+n.toLocaleString('id-ID')
export const minPrice=10000
export const maxPrice=10000000
export const isTopup=product=>product<=-minPrice

export function initWallet(sql){
  sql.exec('CREATE TABLE IF NOT EXISTS wallet_input(uid INTEGER PRIMARY KEY,mode TEXT,expires INTEGER,token TEXT,amount INTEGER,previous INTEGER)')
  sql.exec('CREATE TABLE IF NOT EXISTS wallet_edit(token TEXT PRIMARY KEY,uid INTEGER,delta INTEGER,created INTEGER)')
  sql.exec('CREATE INDEX IF NOT EXISTS wallet_user ON wallet_edit(uid)')
  sql.exec('CREATE INDEX IF NOT EXISTS qr_user ON qris_order(uid,state)')
}

// A verified order contributes once, regardless of how often Telegram or an alarm checks it.
export function balance(sql,uid){
  return sql.exec(`SELECT
    coalesce((SELECT sum(delta) FROM wallet_edit WHERE uid=?),0) +
    coalesce((SELECT sum(CASE WHEN provider='wallet' THEN -amount ELSE amount END)
      FROM qris_order WHERE uid=? AND state='paid' AND (provider='wallet' OR product<=-10000)),0) AS value`,uid,uid).toArray()[0].value
}

export function buyWithBalance(sql,uid,product,message,amount){
  const test=product.id===-100 && amount===10000
  if(!test && (product.id<=0 || product.price<minPrice)) return {error:'Produk tidak tersedia.'}
  const prior=sql.exec('SELECT provider,ref FROM qris_order WHERE uid=? AND product=? AND message=?',uid,product.id,message).toArray()[0]
  if(prior) return {error:prior.provider==='wallet'?'Sudah dibayar. Saldo tidak dipotong lagi.':'Pesanan ini sudah menggunakan QRIS. Periksa Pesanan saya.'}
  if(!Number.isSafeInteger(amount)||amount<minPrice||amount>maxPrice) return {error:'Nominal tidak valid.'}
  if(balance(sql,uid)<amount) return {error:'Saldo belum cukup. Isi saldo lewat Profil.'}
  // No await between checking funds and committing the debit in the single Shop object.
  const ref=crypto.randomUUID()
  sql.exec(`INSERT INTO qris_order(ref,uid,product,message,amount,total,provider,state)
    VALUES(?,?,?,?,?,?,'wallet','paid')`,ref,uid,product.id,message,amount,amount)
  return {ref,amount}
}

const btn=(text,callback_data)=>({text,callback_data})
const back=btn('‹ Profil','/profil')
export const topup=btn('💳 Isi saldo QRIS','/isi')
export const edit=btn('🛠 Edit saldo sendiri','/atur')

export async function walletMenu({db,sql,id,admin,cmd,input,cb,page}){
  const draft=db('SELECT * FROM wallet_input WHERE uid=?',id)[0]
  const clear=()=>db('DELETE FROM wallet_input WHERE uid=?',id)
  const active=draft && draft.expires>Date.now()
  const current=balance(sql,id)
  if(cmd==='/atur' && !admin) return false
  if(cmd==='/isi'||cmd==='/atur'){
    db('DELETE FROM product_draft WHERE uid=?',id)
    const editing=cmd==='/atur'
    db('INSERT OR REPLACE INTO wallet_input(uid,mode,expires) VALUES(?,?,?)',id,cmd,Date.now()+600000)
    const values=editing?[0,10000,50000,100000]:[10000,25000,50000,100000]
    const buttons=values.map(n=>btn(rupiah(n),'/nilai_'+(editing?'a':'i')+'_'+n))
    await page(editing?'🛠 Saldo admin':'💳 Isi saldo','Saldo saat ini   <b>'+rupiah(current)+'</b>\n\n'+
      (editing?'Pilih atau ketik saldo akhir akun Anda. Perubahan dicatat sebagai penyesuaian admin.':'Pilih atau ketik nominal Rp10.000–Rp10.000.000. Saldo hanya untuk belanja di katalog rupiah.'),
      [buttons.slice(0,2),buttons.slice(2),[back]])
    return true
  }
  if(cb && cmd.startsWith('/tetap_')){
    if(!admin || !active || draft.mode!=='/atur' || draft.token!==cmd.slice(7) || draft.previous!==current){
      await page('Konfirmasi tidak berlaku','Buka Profil dan periksa saldo terbaru.',[[back]])
      return true
    }
    db('INSERT INTO wallet_edit VALUES(?,?,?,?)',draft.token,id,draft.amount-current,Date.now())
    clear()
    await page('✅ Saldo diperbarui','Saldo admin   <b>'+rupiah(balance(sql,id))+'</b>',[[back,btn('List Produk','/katalogqris')]])
    return true
  }
  const preset=cb && cmd.match(/^\/nilai_([ai])_(\d{1,8})$/)
  if(!preset && (cmd.startsWith('/') || !active || draft.token)){
    if(draft && (cmd.startsWith('/') || !active)) clear()
    return false
  }
  const editing=preset?preset[1]==='a':draft.mode==='/atur'
  if(editing && !admin) return false
  const raw=preset?preset[2]:input.replace(/^rp\s*/i,'')
  const amount=Number(raw.replaceAll('.',''))
  if(!/^(\d+|\d{1,3}(\.\d{3})+)$/.test(raw)||amount<(editing?0:minPrice)||amount>maxPrice){
    await page('Nominal tidak valid','Ketik nominal dari '+rupiah(editing?0:minPrice)+' sampai Rp10.000.000.',[[back]])
    return true
  }
  clear()
  if(editing){
    const token=crypto.randomUUID()
    db('INSERT INTO wallet_input VALUES(?,?,?,?,?,?)',id,'/atur',Date.now()+300000,token,amount,current)
    await page('Konfirmasi saldo sendiri',rupiah(current)+' → <b>'+rupiah(amount)+'</b>\nTidak ada transfer uang.',[[btn('Simpan saldo','/tetap_'+token)],[back]])
  }else{
    await page('Isi saldo via QRIS','Nominal   <b>'+rupiah(amount)+'</b>\nSaldo bertambah setelah pembayaran terverifikasi.',[[btn('Buat QRIS '+rupiah(amount),'/isiqr_'+amount)],[back]])
  }
  return true
}
