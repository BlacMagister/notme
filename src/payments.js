import {balance,isTopup,rupiah} from './wallet.js'
import {bayarpro,ready} from './bayarpro.js'
import {invoice as apiqris} from './apiqris.js'

export function gatewayFor(env,provider,sql){
  if(provider==='bayarpro' && ready(env))
    return (ref,amount)=>bayarpro(env,sql,ref,amount)
  if(provider==='apiqris' && env.APIQRIS_API_KEY)
    return (ref,amount)=>apiqris(env.APIQRIS_API_KEY,'notme-'+ref,amount)
  throw Error('Penyedia pembayaran belum tersedia')
}

export function recordInvoice(sql,ref,bill){
  // Use the current row, since an automatic check and a button press can overlap.
  const changed=sql.exec(`UPDATE qris_order SET state=?,total=?
    WHERE ref=? AND amount=? AND (total IS NULL OR total=?)
    AND (state IN ('new','pending') OR state=? OR ?='paid')
    RETURNING ref`,bill.state,bill.total,ref,bill.amount,bill.total,bill.state,bill.state).toArray()
  if(!changed.length) throw Error('Tagihan tidak sesuai')
}

export class Payments {
  constructor(storage,env,send){
    this.storage=storage
    this.env=env
    this.send=send
    this.sql=storage.sql
    this.sql.exec('CREATE TABLE IF NOT EXISTS bp_invoice(ref TEXT PRIMARY KEY,id TEXT UNIQUE,amount INTEGER,media TEXT)')
    // Preserve the original gateway for invoices issued before the migration.
    if(!this.sql.exec('PRAGMA table_info(qris_order)').toArray().some(c=>c.name==='provider'))
      this.sql.exec("ALTER TABLE qris_order ADD COLUMN provider TEXT NOT NULL DEFAULT 'apiqris'")
    this.sql.exec(`CREATE TABLE IF NOT EXISTS qr_watch(
      ref TEXT PRIMARY KEY,due INTEGER,attempts INTEGER DEFAULT 0,
      buyer INTEGER DEFAULT 0,admin INTEGER DEFAULT 0)`)
    this.sql.exec('CREATE INDEX IF NOT EXISTS qr_due ON qr_watch(due)')
    // Include orders from releases without background verification.
    this.sql.exec(`INSERT OR IGNORE INTO qr_watch(ref,due)
      SELECT ref,0 FROM qris_order WHERE state IN ('new','pending','paid')`)
  }
  async schedule(){
    const next=this.sql.exec('SELECT min(due) AS due FROM qr_watch').toArray()[0].due
    if(next===null) return
    // Keep background lookups below the merchant request limit even during backfill.
    const last=await this.storage.get('qrChecked')
    const alarm=await this.storage.getAlarm()
    if(alarm==null || alarm>next+1000) await this.storage.setAlarm(Math.max(Date.now()+1000,next,(last||0)+8000))
  }
  async track(ref,delay){
    this.sql.exec(`INSERT INTO qr_watch(ref,due) VALUES(?,?)
      ON CONFLICT(ref) DO UPDATE SET due=excluded.due,attempts=0`,ref,Date.now()+delay)
    await this.schedule()
  }
  async tick(){
    const rows=this.sql.exec(`SELECT w.*,o.product,o.provider,o.uid,o.state,o.amount,o.total,p.name,p.qty
      FROM qr_watch w JOIN qris_order o ON o.ref=w.ref JOIN qris_item p ON p.id=o.product
      WHERE w.due<=? ORDER BY w.due LIMIT 10`,Date.now()).toArray()
    for(const row of rows){
      let due=null,attempts=0
      try{
        if(row.state!=='paid'){
          const bill=await gatewayFor(this.env,row.provider,this.sql)('BUY-'+row.ref)
          recordInvoice(this.sql,row.ref,bill)
          row.total=bill.total
          row.state=bill.state
        }
        if(row.state==='pending') due=Date.now()+15000
        if(row.state==='paid') await this.notify(row)
      }catch(error){
        attempts=row.attempts+1
        const missing=error.status===404 && row.state==='new'
        if(row.attempts<(missing?2:24))
          due=Date.now()+Math.min(3600000,30000*2**row.attempts)
      }
      this.sql.exec('UPDATE qr_watch SET due=?,attempts=? WHERE ref=? AND due IS ?',
        due,attempts,row.ref,row.due)
    }
    await this.storage.put('qrChecked',Date.now())
    await this.schedule()
  }
  async notify(row){
    const deposit=isTopup(row.product)
    const text=(deposit?'✅ Isi saldo berhasil\n+'+rupiah(row.amount):
      '✅ Pembayaran '+(row.provider==='wallet'?'saldo':'QRIS')+' lunas\n'+row.name+' · '+row.qty+' unit\n'+rupiah(row.total))+
      '\nBUY-'+row.ref
    const admin=this.env.ADMIN_ID
    let failed=false
    for(const [role,chat_id,body] of [
      ['buyer',row.uid,text+(deposit?'\nSaldo sekarang · '+rupiah(balance(this.sql,row.uid)):'\n\nSimpan bukti ini. Tidak perlu membayar lagi.')],
      ['admin',admin,text+'\n\nPembeli Telegram '+row.uid+(deposit?' · Saldo dikreditkan.':' · Pesanan siap diproses.')]
    ]){
      if(row[role] || !chat_id || (role==='admin' && String(admin)===String(row.uid))) continue
      try{
        await this.send({chat_id,text:body})
        this.sql.exec('UPDATE qr_watch SET '+role+'=1 WHERE ref=?',row.ref)
      }catch{ failed=true }
    }
    if(failed) throw Error('Notifikasi belum terkirim')
  }
}
