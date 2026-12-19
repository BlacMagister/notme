import {Payments,recordInvoice,gatewayFor} from './payments.js'
import {renderQR,uploadQR} from './qr.js'
import {addProduct,editProduct} from './product.js'
import {ready} from './bayarpro.js'

const ranks=[
  {name:'Member',price:0,discount:0},
  {name:'Silver',price:50,discount:5},
  {name:'Gold',price:100,discount:10},
  {name:'Platinum',price:200,discount:20}
]
const origin = 'https://telegram404.siapakitee.workers.dev'
async function api(env, method, body = {}) {
  const r = await fetch('https://api.telegram.org/bot'+env.BOT_TOKEN+'/'+method, {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)
  })
  const data = await r.json()
  if (!data.ok) throw Object.assign(Error('Telegram '+method),{alreadyRefunded:data.description?.includes('CHARGE_ALREADY_REFUNDED')})
  return data.result
}
async function secret(env) {
  const hash = await crypto.subtle.digest('SHA-256',new TextEncoder().encode('hook:'+env.BOT_TOKEN))
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')
}
const escapeHtml=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const button=(text,callback_data)=>({
  text,callback_data,
  style:/^\/(qrbuat_|beli_|upgrade_)/.test(callback_data)?'success':
    ['/katalogqris','/pangkat'].includes(callback_data)?'primary':undefined
})
const home=button('‹ Beranda','/home')
const browse=button('📁 File digital','/katalog')
const library=button('🧾 Pesanan saya','/riwayat')
const help=button('💬 Bantuan','/bantuan')
const card=(title,body,rows)=>({
  text:'<b>◈  404 STUDIO</b>   ·   <i>'+title+'</i>\n\n'+body,
  parse_mode:'HTML',link_preview_options:{is_disabled:true},
  reply_markup:{inline_keyboard:rows}
})
function menu(admin,name){
  const rows=[[button("🧾 Katalog QRIS","/katalogqris")],[browse,button('🏅 Pangkat','/pangkat')],[library,button('👤 Profil','/profil')],[help,button('📖 Cara belanja','/terms')]]
  if(admin) rows.push([button('⚙️ Kelola toko','/admin')])
  return card('Beranda','Selamat datang, <b>'+escapeHtml(name||'teman')+'</b>.\n\n🛍  <b>Mau belanja apa hari ini?</b>\n\n<blockquote>📦  Katalog QRIS · Bayar dalam rupiah\n📁  File digital · Bayar dengan Stars</blockquote>\n\n🏅 Naikkan pangkat untuk mendapat diskon file hingga 20%.',rows)
}
const shortcuts=new Map([
  ['📁 File digital','/katalog'],['🧾 Pesanan saya','/riwayat'],
  ['👤 Profil','/profil'],['💬 Bantuan','/bantuan'],
  ['📖 Cara belanja','/terms'],['🏠 Beranda','/home'],['⚙️ Admin','/admin']
])
shortcuts.set('🛍️ Katalog','/katalog')
shortcuts.set('🧾 Katalog QRIS','/katalogqris')
shortcuts.set('➕ Tambah produk','/produk')
shortcuts.set('🏅 Pangkat','/pangkat')
function keyboard(admin){
  const [catalog,orders,profile,support,guide,start,manage]=shortcuts.keys()
  return {keyboard:[['🧾 Katalog QRIS',catalog],[orders,'🏅 Pangkat'],[profile,support],[guide,start],...(admin?[[manage,addProduct.text]]:[])],resize_keyboard:true,is_persistent:true,input_field_placeholder:'Pilih menu 404 Studio'}
}
const updates=['message','pre_checkout_query','callback_query']
let checkedUntil=0
async function enableButtons(env,key){
  if(Date.now()<checkedUntil) return
  const info=await api(env,'getWebhookInfo')
  if(info.url===origin+'/telegram' && info.allowed_updates?.length && !info.allowed_updates.includes('callback_query')){
    await api(env,'setWebhook',{url:info.url,secret_token:key,allowed_updates:[...new Set([...info.allowed_updates,...updates])]})
  }
  checkedUntil=Date.now()+3600000
}
export default {
  async fetch(req,env) {
    const url = new URL(req.url)
    if(url.origin===origin && url.pathname==='/retry-once' && req.method==='POST'){
      const proof=req.headers.get('Authorization')||''
      const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(proof))
      if(Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')!=='a84860ec5fa703f14ef329b672f81a6fd7f8ffaa25df64b7898df68ed45ce20b') return new Response(null,{status:403})
      return env.SHOP.get(env.SHOP.idFromName('store')).fetch('https://internal/retry',{method:'POST',body:proof.split(':')[1]})
    }
    if(url.pathname==='/health') return env.SHOP.get(env.SHOP.idFromName('store')).fetch('https://internal/health')
    if(url.pathname==='/') return Response.json({service:'notme',status:'ok',version:'studio8check'})
    if (url.origin!==origin || !['/setup','/telegram'].includes(url.pathname)) return new Response(null,{status:404})
    if (!env.BOT_TOKEN || !env.SHOP) return new Response('Konfigurasi belum lengkap',{status:503})
    const key = await secret(env)
    try {
      if (url.pathname==='/setup') {
        if (req.method==='GET' && url.search==='?status') {
          const cache=globalThis.caches?.default
          const cached=await cache?.match(req)
          if(cached) return cached
          const me=await api(env,'getMe')
          const info=await api(env,'getWebhookInfo')
          const state=me.username.toLowerCase()!=='otpwhatsapp404_bot'?'wrong_bot':
            !info.url?'missing':info.url!==origin+'/telegram'?'different':
            info.allowed_updates?.length&&!info.allowed_updates.includes('message')?'messages_disabled':'connected'
          const result=Response.json({state,recentError:info.last_error_date>Date.now()/1000-600,setupReady:env.SETUP_KEY?.length>=24},{headers:{'Cache-Control':'public,max-age=30'}})
          await cache?.put(req,result.clone())
          return result
        }
        if (req.method==='GET') return new Response('<meta name="viewport" content="width=device-width"><title>Toko</title><form method="post"><h2>Aktifkan toko Telegram</h2><input type="password" name="key" placeholder="SETUP_KEY" required><button>Pasang webhook</button></form>',{headers:{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; form-action 'self'; frame-ancestors 'none'"}})
        if(req.method!=='POST'||req.headers.get('Origin')!==origin||!(env.SETUP_KEY?.length>=24)||(await req.formData()).get('key')!==env.SETUP_KEY) return new Response('Akses ditolak',{status:403})
        const me=await api(env,'getMe')
        if(me.username.toLowerCase()!=='otpwhatsapp404_bot') return new Response('Bot tidak sesuai')
        await api(env,'setWebhook',{url:origin+'/telegram',secret_token:key,allowed_updates:updates})
        return new Response('Webhook aktif. Kirim /start ke @'+me.username)
      }
      if(req.method!=='POST'||req.headers.get('X-Telegram-Bot-Api-Secret-Token')!==key) return new Response(null,{status:403})
      const msg=(await req.clone().json()).message
      if(msg?.chat?.type==='private' && /^\/start(?:@otpwhatsapp404_bot)?(?:\s|$)/i.test(msg.text||'')){
        if(String(msg.from.id)===String(env.ADMIN_ID)){
          await env.SHOP.get(env.SHOP.idFromName('store')).fetch('https://internal/reset-draft',{method:'POST'})
        }
        const payload=menu(String(msg.from.id)===String(env.ADMIN_ID),msg.from.first_name)
        payload.reply_markup=keyboard(String(msg.from.id)===String(env.ADMIN_ID))
        try { await enableButtons(env,key) } catch {
          payload.text+='\n\n/katalog · /riwayat · /profil · /bantuan'
        }
        try {
          await api(env,'sendMessage',{chat_id:msg.chat.id,...payload})
          return new Response('ok')
        } catch {
          return Response.json({method:'sendMessage',chat_id:msg.chat.id,...payload})
        }
      }
      return await env.SHOP.get(env.SHOP.idFromName('store')).fetch(req)
    } catch { return new Response('Periksa konfigurasi dan coba lagi',{status:503}) }
  }
}

export class Shop {
  constructor(ctx,env) {
    this.busy=new Set()
    this.env=env
    this.sql=ctx.storage.sql
    this.sql.exec(`CREATE TABLE IF NOT EXISTS qris_order(
      ref TEXT PRIMARY KEY, uid INTEGER, product INTEGER, message INTEGER,
      amount INTEGER, state TEXT DEFAULT 'new', total INTEGER,
      UNIQUE(uid,product,message))`)
    this.sql.exec('CREATE TABLE IF NOT EXISTS qris_item(id INTEGER PRIMARY KEY, source INTEGER UNIQUE, name TEXT, price INTEGER, qty INTEGER)')
    this.sql.exec("INSERT OR IGNORE INTO qris_item VALUES(1,0,'Item tes',100,10)")
    this.sql.exec('CREATE TABLE IF NOT EXISTS product_draft(uid INTEGER PRIMARY KEY,data TEXT)')
    this.sql.exec('CREATE TABLE IF NOT EXISTS item(id INTEGER PRIMARY KEY, source INTEGER UNIQUE, name TEXT, price INTEGER, cost INTEGER, file TEXT, active INTEGER DEFAULT 1)')
    this.sql.exec('CREATE TABLE IF NOT EXISTS sale(id INTEGER PRIMARY KEY, uid INTEGER, product INTEGER, charge TEXT UNIQUE, state TEXT, UNIQUE(uid,product,charge))')
    this.sql.exec('CREATE TABLE IF NOT EXISTS checkout(uid INTEGER, product INTEGER, token TEXT, expires INTEGER, query TEXT, locked INTEGER, PRIMARY KEY(uid,product))')
    this.sql.exec('CREATE TABLE IF NOT EXISTS reversed(charge TEXT PRIMARY KEY)')
    this.sql.exec('CREATE TABLE IF NOT EXISTS amount(charge TEXT PRIMARY KEY, stars INTEGER)')
    this.sql.exec('CREATE INDEX IF NOT EXISTS buyer ON sale(uid,product,state)')
    this.payments=new Payments(ctx.storage,env,body=>api(env,'sendMessage',body))
  }
  async alarm(){
    await this.payments.tick()
  }
  async fetch(req) {
    if(req.url==='https://internal/retry'){
      const ref=await req.text()
      const key='BUY-'+ref
      const order=this.sql.exec("SELECT * FROM qris_order WHERE ref=? AND uid=? AND amount=1000 AND provider='bayarpro' AND state='new' AND total IS NULL",ref,Number(this.env.ADMIN_ID)).toArray()[0]
      if(!order || this.busy.has(key) || this.sql.exec('SELECT 1 FROM bp_invoice WHERE ref=?',key).toArray().length) return Response.json({skip:true})
      this.sql.exec('CREATE TABLE IF NOT EXISTS bp_retry_once(ref TEXT PRIMARY KEY)')
      if(!this.sql.exec('INSERT OR IGNORE INTO bp_retry_once VALUES(?) RETURNING ref',ref).toArray().length) return Response.json({skip:true})
      this.busy.add(key)
      let phase='create'
      try{
        const bill=await gatewayFor(this.env,'bayarpro',this.sql)(key,1000)
        recordInvoice(this.sql,ref,bill)
        await this.payments.track(ref,15000)
        if(bill.state!=='pending') return Response.json({state:bill.state})
        phase='telegram'
        const fields={chat_id:order.uid,caption:'💳 Total bayar · Rp1.000\nItem tes · BayarPro\n'+key+'\nKonfirmasi otomatis. Jangan bayar dua kali.',reply_markup:{inline_keyboard:[[button('Cek pembayaran','/qrcek_'+ref)]]}}
        if(bill.content) await uploadQR(this.env.BOT_TOKEN,renderQR(bill.content),fields)
        else if(bill.photo) await api(this.env,'sendPhoto',{...fields,photo:bill.photo})
        else return Response.json({missingQR:true})
        return Response.json({sent:true})
      }catch(e){return Response.json({phase,status:e.status,reason:e.detail||'unknown'})}
      finally{this.busy.delete(key)}
    }
    if(req.url==='https://internal/health'){
      await this.payments.schedule()
      const last=await this.payments.storage.get('qrChecked')
      return Response.json({service:'notme',status:'ok',version:'studio8check',gateway:ready(this.env)?'bayarpro':(this.env.BAYARPRO_API_KEY||this.env.BAYARPRO_SECRET_KEY?'incomplete':this.env.APIQRIS_API_KEY?'apiqris':'none'),monitor:last?'started':'ready'},
        {headers:{'Cache-Control':'no-store'}})
    }
    if(req.url==='https://internal/reset-draft'){
      this.sql.exec('DELETE FROM product_draft WHERE uid=?',Number(this.env.ADMIN_ID))
      return new Response('ok')
    }
    const u=await req.json()
    const cb=u.callback_query
    if(cb){
      await api(this.env,'answerCallbackQuery',{callback_query_id:cb.id}).catch(()=>{})
      if(cb.message?.chat.type!=='private'||cb.message.chat.id!==cb.from.id||!/^\/(home|katalog|riwayat|profil|pangkat|upgrade_[123]|terms|bantuan|admin|produk|baru_qris|baru_file|edit_[a-f0-9-]{12}_(minus|plus|ten|less|back|save|cancel)|katalogqris|qrlihat_\d+|qrcek_[a-f0-9-]{36}|qrbuat_\d+|panduan|lihat_\d+|beli_\d+|file_\d+)( \d{1,6})?$/.test(cb.data)) return new Response('ok')
    }
    const m=cb?{from:cb.from,chat:cb.message.chat,text:cb.data}:u.message, q=u.pre_checkout_query
    if(!q && (m?.chat.type!=='private'||!m.from)) return new Response('ok')
    const id=q?.from.id??m.from.id
    const admin=String(id)===String(this.env.ADMIN_ID)
    const db=(s,...args)=>this.sql.exec(s,...args).toArray()
    const call=(method,data)=>api(this.env,method,data)
    const say=(text,extra={})=>call('sendMessage',{chat_id:id,text,...extra})
    const show=payload=>cb?call('editMessageText',{chat_id:id,message_id:cb.message.message_id,...payload}):call('sendMessage',{chat_id:id,...payload})
    const page=(title,body,rows=[[home]])=>show(card(title,body,rows))
    // Negative product IDs represent rank upgrades. Refunds remove their contribution.
    const credit=db("SELECT coalesce(sum(stars),0) AS total FROM sale JOIN amount USING(charge) WHERE uid=? AND product<0 AND state='sent'",id)[0].total
    const rank=ranks.findLast(r=>r.price<=credit)
    const discounted=price=>Math.max(1,Math.round(price*(100-rank.discount)/100))
    const item=n=>{
      if(n<0){
        const r=ranks[-n]
        return r && {id:n,name:'Pangkat '+r.name,active:r.price>credit,price:r.price-credit}
      }
      const p=db('SELECT * FROM item WHERE id=?',n)[0]
      return p && {...p,price:discounted(p.price)}
    }
    const owned=n=>db("SELECT id,state FROM sale WHERE uid=? AND product=? AND state IN ('paid','sent')",id,n)[0]
    const deliver=p=>call('sendDocument',{chat_id:id,document:p.file,caption:"404  /  KOLEKSI\n"+p.name+"\n\nUnduh ulang lewat /riwayat.",protect_content:true})
    const support=this.env.SUPPORT||'Kontak admin belum diatur.'
    const enabled=this.env.ADMIN_ID && this.env.SUPPORT
    const tokenBot=this.env.BOT_TOKEN
    const payments=this.payments
    const sql=this.sql
    const catalogProvider=this.env.BAYARPRO_API_KEY || this.env.BAYARPRO_SECRET_KEY ? 'bayarpro':'apiqris'
    const blocked=catalogProvider==='bayarpro' && !ready(this.env)
    const qrisKey=ready(this.env)||this.env.APIQRIS_API_KEY
    const busy=this.busy
    const now=Date.now()
    const checkout=n=>db('SELECT * FROM checkout WHERE uid=? AND product=?',id,n)[0]
    async function handle(){
      if(q){
        const p=item(Number(q.invoice_payload.split(':')[0])||0)
        const order=p&&checkout(p.id)
        const ok=!!(enabled&&p?.active&&q.currency==='XTR'&&p.price===q.total_amount&&(p.id<0||!owned(p.id))
          &&order&&order.token===q.invoice_payload&&order.expires>now
          &&(order.query===q.id||order.locked<=now))
        if(ok) db('UPDATE checkout SET query=?,locked=? WHERE uid=? AND product=?',q.id,now+120000,id,p.id)
        return call('answerPreCheckoutQuery',{pre_checkout_query_id:q.id,ok,...(ok?{}:{error_message:'Tagihan kedaluwarsa atau sudah diproses. Cek Pesanan saya sebelum mencoba lagi.'})})
      }
      const pay=m.successful_payment
      if(m.refunded_payment){
        db('INSERT OR IGNORE INTO reversed VALUES(?)',m.refunded_payment.telegram_payment_charge_id)
        db("UPDATE sale SET state='refund' WHERE charge=?",m.refunded_payment.telegram_payment_charge_id)
        return
      }
      if(pay){
        const charge=pay.telegram_payment_charge_id
        if(!charge||busy.has(charge)||db('SELECT 1 FROM reversed WHERE charge=?',charge).length) return
        busy.add(charge)
        try {
          const p=item(Number(pay.invoice_payload.split(':')[0])||0)
          db('INSERT OR IGNORE INTO amount VALUES(?,?)',charge,pay.total_amount)
          const verified=p && checkout(p.id)?.token===pay.invoice_payload
          db('DELETE FROM checkout WHERE uid=? AND product=? AND token=?',id,p?.id||0,pay.invoice_payload)
          const reject=!verified||!p?.active||pay.currency!=='XTR'||pay.total_amount!==p.price||(p.id>0&&owned(p.id))
          db('INSERT OR IGNORE INTO sale(uid,product,charge,state) VALUES(?,?,?,?)',id,p?.id||0,charge,reject?'returning':'paid')
          const row=db('SELECT * FROM sale WHERE charge=?',charge)[0]
          if(row.uid!==id||row.product!==(p?.id||0)) return
          if(row.state==='paid' && p.id<0){
            db("UPDATE sale SET state='sent' WHERE charge=?",charge)
            return say(p.name+' aktif permanen. Diskon '+ranks[-p.id].discount+'% otomatis berlaku di katalog.').catch(()=>{})
          }
          if(row.state==='paid'){
            try {
              await deliver(p)
              db("UPDATE sale SET state='sent' WHERE charge=? AND state='paid'",charge)
              return
            } catch {
              db("UPDATE sale SET state='returning' WHERE charge=? AND state='paid'",charge)
            }
          }
          if(db('SELECT state FROM sale WHERE charge=?',charge)[0].state==='returning'){
            try { await call('refundStarPayment',{user_id:id,telegram_payment_charge_id:charge}) }
            catch(e){ if(!e.alreadyRefunded) throw e }
            db("UPDATE sale SET state='refund' WHERE charge=?",charge)
            return say('Pesanan gagal atau ganda. Stars dikembalikan.')
          }
        } finally { busy.delete(charge) }
        return
      }
      const input=(m.text||m.caption||'').trim()
      const text=shortcuts.get(input)||input
      const cmd=text.split(' ')[0]
      const n=Number(text.split(' ')[1])||0
      if(admin && await editProduct({db,id,cmd:text==='/tambahqris'?'/baru_qris':cmd,input,m,cb,page,escapeHtml})!==false) return
      if(admin && cmd==='/tambahqris'){
        const parts=text.match(/^\/tambahqris (\d{1,8}) (\d{1,6}) (.{1,30})$/u)
        const total=parts && Number(parts[1])*Number(parts[2])
        if(!total || total<1000 || total>10000000)
          return say('Gunakan /tambahqris 100 10 Nama barang. Total paket Rp1.000 sampai Rp10.000.000.')
        db('INSERT OR IGNORE INTO qris_item(source,name,price,qty) VALUES(?,?,?,?)',m.message_id,parts[3],+parts[1],+parts[2])
        return page('✅ Produk terbit',escapeHtml(parts[3])+' · Rp'+total.toLocaleString('id-ID'),[[button('Buka katalog QRIS','/katalogqris')],[addProduct]])
      }
      if(cmd==='/katalogqris'){
        const index=Number.isInteger(n)&&n>=0&&n<1000000?n:0
        const items=db('SELECT * FROM qris_item ORDER BY id DESC LIMIT 6 OFFSET ?',index*5)
        const rows=items.slice(0,5).map(p=>[button(p.name+' · '+p.qty+' × Rp'+p.price.toLocaleString('id-ID')+' = Rp'+(p.qty*p.price).toLocaleString('id-ID'),'/qrlihat_'+p.id)])
        if(index) rows.push([button('‹ Sebelumnya','/katalogqris '+(index-1))])
        if(items.length>5) rows.push([button('Berikutnya ›','/katalogqris '+(index+1))])
        if(admin) rows.push([addProduct])
        return page('📦 Katalog QRIS  ·  '+(index+1),'<b>Pilih paket belanja</b>\nHarga di tombol sudah mencakup seluruh unit dalam satu paket.\n\n<i>Periksa rincian sebelum membuat QR.</i>',[...rows,[home]])
      }
      if(cb && cmd.startsWith('/qrlihat_')){
        const p=db('SELECT * FROM qris_item WHERE id=?',Number(cmd.split('_')[1]))[0]
        if(!p) return say('Barang tidak tersedia.')
        return page('🛒 Rincian pesanan','<b>'+escapeHtml(p.name)+'</b>'+'\n'+p.qty+' × Rp'+p.price.toLocaleString('id-ID')+
          '\nSubtotal Rp'+(p.price*p.qty).toLocaleString('id-ID')+
          '\n\nTagihan nyata, termasuk untuk item tes. Bayar sesuai total yang tampil.',
          [[button('Bayar pakai QRIS','/qrbuat_'+p.id)],[button('‹ Katalog QRIS','/katalogqris')]])
      }
      const selected=cb && /^\/qrbuat_\d+$/.test(cmd)
      const checking=cb && cmd.startsWith('/qrcek_')
      if(selected||checking||(admin && (cmd==='/qris'||cmd==='/cekqris'))){
        if(!qrisKey) return say(admin?'Atur BAYARPRO_API_KEY dan BAYARPRO_SECRET_KEY di Cloudflare Workers.':'Pembayaran QRIS belum aktif.')
        let amount,ref,product,order
        if(selected||checking){
          if(selected){
            if(blocked && !db('SELECT 1 FROM qris_order WHERE uid=? AND product=? AND message=?',id,Number(cmd.split('_')[1]),cb.message.message_id).length)
              return say(admin?'Lengkapi kedua kunci live BayarPro.':'Pembayaran baru belum aktif.')
            product=db('SELECT * FROM qris_item WHERE id=?',Number(cmd.split('_')[1]))[0]
            if(!product) return say('Barang tidak tersedia.')
            const message=cb.message.message_id
            // Persist the request identity before the first network call.
            db('INSERT OR IGNORE INTO qris_order(ref,uid,product,message,amount,provider) VALUES(?,?,?,?,?,?)',
              crypto.randomUUID(),id,product.id,message,product.price*product.qty,catalogProvider)
            order=db('SELECT * FROM qris_order WHERE uid=? AND product=? AND message=?',id,product.id,message)[0]
          }else{
            order=db('SELECT * FROM qris_order WHERE uid=? AND ref=?',id,cmd.slice(7))[0]
            if(!order) return say('Pesanan tidak ditemukan.')
            product=db('SELECT * FROM qris_item WHERE id=?',order.product)[0]
          }
          ref='BUY-'+order.ref
          if(order.state==='new'){
            amount=order.amount
            await payments.track(order.ref,30000)
          }
        }else{
          const create=cmd==='/qris'
          const match=create
            ? text.match(/^\/qris ([A-Za-z0-9_-]{1,48}) (\d{1,8})$/)
            : text.match(/^\/cekqris ([A-Za-z0-9_-]{1,48})$/)
          amount=create?Number(match?.[2]):undefined
          if(!match || (create && !(amount>=1000 && amount<=10000000)))
            return say('Gunakan /qris INV-1001 25000 atau /cekqris INV-1001. Nominal Rp1.000 sampai Rp10.000.000.')
          ref=match[1]
          if(create && ref.startsWith('BUY-')) return say('Awalan BUY- khusus pesanan katalog.')
        }
        const controls=order?{reply_markup:{inline_keyboard:[[button('Cek pembayaran','/qrcek_'+order.ref)]]}}:{}
        const provider=order?.provider ?? (db('SELECT 1 FROM bp_invoice WHERE ref=?',ref).length?'bayarpro':
          amount!==undefined?catalogProvider:'apiqris')
        if(busy.has(ref)) return say('Tagihan sedang diproses.')
        busy.add(ref)
        let bill
        try {
          const invoice=gatewayFor(payments.env,provider,sql)
          try {
            bill=await invoice(ref,amount)
          } catch(error){
            // An interrupted POST may already have created the invoice.
            if(provider==='bayarpro' || !order || amount===undefined || [400,401,402,403,429].includes(error.status)) throw error
            bill=await invoice(ref).catch(()=>{throw error})
          }
          if(order){
            recordInvoice(sql,order.ref,bill)
            await payments.track(order.ref,bill.state==='paid'?1000:15000)
          }
        } catch(error){
          const reason=provider==='bayarpro'?(error.detail?'BayarPro · '+error.detail:'Periksa transaksi di dasbor BayarPro.'):{
            400:'Periksa nominal dan ID pesanan.',
            401:'Periksa secret APIQRIS_API_KEY.',
            402:'Isi saldo biaya layanan APIQRIS.',
            403:'Akses ditolak. Periksa izin toko APIQRIS.',
            429:'Terlalu banyak permintaan. Tunggu sebentar.'
          }[error.status]
          const detail=admin?'\n'+(reason||'Periksa tagihan di dasbor APIQRIS.')+
            (error.status?' (HTTP '+error.status+')':''):'\nHubungi admin jika kendala berlanjut.'
          return say('Tagihan belum bisa diverifikasi. Jangan bayar dulu.\n'+ref+detail,controls)
        } finally { busy.delete(ref) }
        const caption=[
          bill.state==='pending'?'💳 Total bayar  ·  Rp'+bill.total.toLocaleString('id-ID'):
            bill.status+'  ·  Rp'+bill.total.toLocaleString('id-ID'),
          ...(product?[product.name+' · '+product.qty+' unit']:[]),
          ...(bill.state==='pending'?['Bayar sesuai total di atas. Konfirmasi lunas dikirim otomatis.']:[]),
          '',ref
        ].join('\n')
        const fields={chat_id:id,caption,...controls}
        if(bill.content){
          try { return await uploadQR(tokenBot,renderQR(bill.content),fields) }
          catch { /* Retry with the official image below. */ }
        }
        if(bill.photo){
          try { return await call('sendPhoto',{...fields,photo:bill.photo}) }
          catch {
            try {
              const image=await fetch(bill.photo,{redirect:'manual',signal:AbortSignal.timeout(8000)})
              if(image.ok && image.headers.get('content-type')?.startsWith('image/png'))
                return await uploadQR(tokenBot,await image.arrayBuffer(),fields)
            } catch { /* Keep the payment page available. */ }
          }
        }
        const fallback=bill.state==='pending'?'\n'+(bill.url||'Gambar belum tersedia. Coba lagi.'):''
        return say(caption.replace('Bayar sesuai total di atas. Konfirmasi lunas dikirim otomatis.','')+fallback+
          (!order && bill.url?'\n/cekqris '+ref:''),{...controls,link_preview_options:{is_disabled:true}})
      }
      if(admin && m.document && cmd==='/jual'){
        const match=text.match(/^\/jual (\d{1,4}) (\d{1,5}) (.{1,32})$/u)
        if(!match||!Number(match[1])||Number(match[1])>2500) return say('Contoh keterangan file: /jual 25 10 Panduan PDF')
        db('INSERT OR IGNORE INTO item(source,name,price,cost,file) VALUES(?,?,?,?,?)',m.message_id,match[3],+match[1],+match[2],m.document.file_id)
        return page('PRODUK TERSIMPAN',escapeHtml(match[3])+' · '+match[1]+' ⭐',[[browse],[home]])
      }
      if(admin && cmd==='/hapus'){
        db('UPDATE item SET active=0 WHERE id=?',n)
        return page('KATALOG','Daftar produk sudah diperbarui.',[[browse],[home]])
      }
      if(admin && cmd==='/admin'){
        const r=db("SELECT count(*) total,coalesce(sum(coalesce(stars,price)),0) gross,coalesce(sum(coalesce(stars,price)-coalesce(cost,0)),0) margin FROM sale LEFT JOIN amount USING(charge) LEFT JOIN item ON product=item.id WHERE state='sent'")[0]
        const count=db('SELECT count(*) n FROM item WHERE active=1')[0].n
        const packages=db('SELECT count(*) n FROM qris_item')[0].n
        return page('⚙️ Ruang admin','<b>Etalase toko</b>\n📦  '+packages+' paket QRIS     📁  '+count+' file aktif\n\n<blockquote><b>Transaksi Stars · '+r.total+' selesai</b>\nOmzet   '+r.gross+' ⭐\nMargin sebelum biaya   '+r.margin+' ⭐</blockquote>\n\n'+(blocked?'🟠 Lengkapi kunci live BayarPro':qrisKey?'🟢 QRIS · '+(catalogProvider==='bayarpro'?'BayarPro':'APIQRIS'):'🟠 QRIS · Atur kunci BayarPro')+'\n'+(enabled?'🟢 Stars aktif':'🟠 Stars · Atur SUPPORT'),[[addProduct],[button('📦 Katalog QRIS','/katalogqris'),browse],[button('Panduan file','/panduan'),home]])

      }
      if(admin&&cmd==='/panduan') return page('KELOLA PRODUK','<b>Terbitkan file</b>\nKirim dokumen dengan keterangan berisi harga, modal dalam Stars, lalu judul. Ketuk contoh untuk menyalin.\n\n<code>/jual 25 10 Panduan PDF</code>\n\n<b>Tarik dari katalog</b>\nLihat nomor produk di halaman detail. Untuk produk #1, kirim <code>/hapus 1</code>. Pembeli lama tetap bisa mengunduhnya.',[[button('‹ Ruang admin','/admin'),home]])
      if(cmd==='/pangkat'){
        const rows=ranks.flatMap((r,i)=>enabled&&r.price>credit?
          [[button(r.name+' · '+(r.price-credit)+' ⭐ · diskon '+r.discount+'%','/upgrade_'+i)]]:[])
        return page('🏅 Pangkat','Pangkat aktif  ·  <b>'+rank.name+'</b> · Diskon '+rank.discount+'%\n\n'+
          ranks.slice(1).map(r=>r.name+' · '+r.price+' ⭐ · '+r.discount+'%').join('\n')+
          '\n\nPermanen. Bayar selisih untuk naik pangkat. Harga file dibulatkan ke Stars terdekat, minimal 1 ⭐.'+
          (enabled?'':'\nPembayaran belum dibuka.'),[...rows,[browse,home]])
      }
      if(cmd==='/profil'){
        const count=db("SELECT count(*) n FROM sale WHERE uid=? AND product>0 AND state='sent'",id)[0].n
        return page('👤 Profil saya','<b>'+escapeHtml(m.from.first_name||'Pengguna')+'</b>\nID Telegram  <code>'+id+'</code>\n\n'+count+' file di koleksi pribadi.\n'+rank.name+' · Diskon '+rank.discount+'%',[[button('🏅 Pangkat','/pangkat')],[library],[home]])
      }
      if(['/bantuan','/paysupport','/support'].includes(cmd)){
        const rows=[[library],[home]]
        if(/^@[a-zA-Z0-9_]{5,32}$/.test(support)) rows.unshift([{text:'Hubungi admin ↗',url:'https://t.me/'+support.slice(1)}])
        return page('💬 Pusat bantuan','<b>File belum sampai?</b>\nBuka Pesanan saya dan ketuk judul file untuk mengunduh ulang.\n\n<b>Kendala pembayaran?</b>\nSertakan nomor pesanan saat menghubungi admin. Jangan bagikan kode login.\n\n'+escapeHtml(support),rows)
      }
      if(cmd==='/terms') return page('📖 Cara belanja','<b>📦  QRIS</b>\nPilih paket, ketuk Bayar pakai QRIS, bayar sesuai total lalu tunggu konfirmasi otomatis.\n\n<b>📁  File digital</b>\n<b>01   Pilih file</b>\nPeriksa judul dan harga di katalog.\n\n<b>02   Bayar dengan Telegram Stars</b>\nBuka tagihan, lalu konfirmasi di Telegram.\n\n<b>03   Terima file</b>\nFile dikirim ke chat ini. Jika pembayaran ganda atau pengiriman gagal, bot akan mengajukan pengembalian Stars.',[[browse],[home,help]])
      if(cmd==='/riwayat' && !text.includes(' ')){
        const recent=db(`SELECT o.ref,o.state,o.total,p.name FROM qris_order o JOIN qris_item p ON p.id=o.product
          WHERE o.uid=? AND o.total IS NOT NULL ORDER BY o.rowid DESC LIMIT 6`,id)
        if(recent.length){
          const labels={pending:'Menunggu',paid:'✅ Lunas',expired:'Kedaluwarsa',cancelled:'Dibatalkan'}
          const keys=recent.map(o=>[button(o.name+' · Rp'+o.total.toLocaleString('id-ID')+' · '+labels[o.state],'/qrcek_'+o.ref)])
          return page('🧾 Pesanan saya','<b>QRIS terbaru</b>\nKetuk pesanan untuk memeriksa status.',[...keys,[button('📁 Riwayat Stars','/riwayat 0'),home]])
        }
      }
      if(cmd==='/riwayat'||cmd==='/katalog'){
        const mine=cmd==='/riwayat'
        const index=Number.isInteger(n)&&n>=0&&n<1000000?n:0
        const rows=mine?db('SELECT sale.id,product,name,state,stars FROM sale LEFT JOIN amount USING(charge) LEFT JOIN item ON product=item.id WHERE uid=? ORDER BY sale.id DESC LIMIT 6 OFFSET ?',id,index*5):db('SELECT id,name,price FROM item WHERE active=1 ORDER BY id DESC LIMIT 6 OFFSET ?',index*5)
        const title=mine?'🧾 Riwayat Stars':'📁 File digital'
        if(!rows.length) return page(title,index?'Halaman ini sudah berubah. Buka kembali daftar terbaru.':mine?'Koleksimu masih kosong. Setelah pembelian pertama, file dan nomor pesanan akan muncul di sini.':'Belum ada file yang diterbitkan.',[index?[button('Halaman pertama',cmd)]:mine?[browse]:admin?[button('Terbitkan produk','/panduan')]:[library],[home]])
        const statuses={sent:'Terkirim',paid:'Diproses',returning:'Pengembalian diproses',refund:'Stars dikembalikan'}
        const keys=[],lines=[]
        for(const p of rows.slice(0,5)){
          if(mine){
            lines.push('<b>'+escapeHtml(p.product<0?'Pangkat '+ranks[-p.product].name:p.name||'File digital')+'</b>\n<code>#'+p.id+'</code>  ·  '+(p.product<0&&p.state==='sent'?'Upgrade berhasil':statuses[p.state]||'Diproses')+(p.stars?'  ·  '+p.stars+' ⭐':''))
            if(p.product>0&&p.state==='sent') keys.push([button('↓ '+p.name,'/file_'+p.product)])
          }else keys.push([button(p.name+'  ·  '+discounted(p.price)+' ⭐','/lihat_'+p.id+' '+index)])
        }
        const nav=[]
        if(index) nav.push(button('‹ Sebelumnya',cmd+' '+(index-1)))
        if(rows.length>5) nav.push(button('Berikutnya ›',cmd+' '+(index+1)))
        if(nav.length) keys.push(nav)
        keys.push([home,mine?help:library])
        return page(title+'   ·   '+(index+1),mine?lines.join('\n\n'):'Pilih judul untuk melihat detail dan harga dalam Telegram Stars.',keys)
      }
      if(/^\/(lihat|beli|file)_\d+$/.test(cmd)||/^\/upgrade_[123]$/.test(cmd)){
        const upgrade=cmd.startsWith('/upgrade_')
        const p=item(Number(cmd.split('_')[1])*(upgrade?-1:1))
        if(upgrade&&!p?.active) return say('Pangkat ini sudah tercapai. Cek /pangkat.')
        const has=!upgrade&&p&&owned(p.id)
        if(has?.state==='paid') return page('PESANAN','⏳ Pembayaran diterima. File sedang dikirim.',[[library,help],[home]])
        if(has&&cmd.startsWith('/file')) return deliver(p)
        if(has&&cmd.startsWith('/beli')) return page('SUDAH DIBELI','✅ File ini sudah ada di Pesanan saya. Unduh ulang gratis.',[[button('📥 Unduh ulang','/file_'+p.id)],[home]])
        if(!p?.active||cmd.startsWith('/file')) return page('FILE','File ini tidak tersedia. Periksa koleksi atau hubungi admin.',[[library,help],[home]])
        if(cmd.startsWith('/lihat')){
          const rows=[]
          if(has) rows.push([button('Unduh ulang','/file_'+p.id)])
          else if(enabled) rows.push([button('Buka tagihan  ·  '+p.price+' ⭐','/beli_'+p.id)])
          rows.push([button('‹ Katalog','/katalog '+n),button('📖 Cara belanja','/terms')],[home])
          return page('DETAIL   ·   #'+p.id,'<b>'+escapeHtml(p.name)+'</b>\n'+p.price+' ⭐  ·  Telegram Stars\n\n'+(has?'Sudah ada di koleksimu.':enabled?'File dikirim ke chat ini setelah pembayaran. Unduh ulang gratis dari Pesanan saya.':'Pembayaran belum dibuka.'),rows)
        }
        if(!enabled) return page('PEMBAYARAN','Pembayaran belum dibuka.',[[home,help]])
        const previous=checkout(p.id)
        if(previous&&(previous.locked>now||(previous.expires>now&&previous.token.split(':')[2]===String(p.price)))) return say('🧾 Tagihan aktif untuk '+p.name+'. Gunakan tagihan sebelumnya. Jika belum dibayar, tagihan berlaku 15 menit sejak dibuat.')
        const token=p.id+':'+crypto.randomUUID()+':'+p.price
        db('INSERT OR REPLACE INTO checkout VALUES(?,?,?,?,NULL,0)',id,p.id,token,now+900000)
        try {
          return await call('sendInvoice',{chat_id:id,title:p.name,description:upgrade?'Upgrade permanen. Diskon '+ranks[-p.id].discount+'% untuk file di katalog. Tagihan berlaku 15 menit.':'Berlaku 15 menit. Saldo Stars dipotong saat pembayaran berhasil. File dikirim ke chat ini setelah pembayaran. Unduh ulang melalui Pesanan saya. Ketentuan /terms.',payload:token,currency:'XTR',provider_token:'',prices:[{label:p.name,amount:p.price}],start_parameter:'item'+p.id})
        } catch {
          db('DELETE FROM checkout WHERE token=? AND uid=? AND product=? AND query IS NULL',token,id,p.id)
          return say('Tagihan gagal dibuat. Silakan coba lagi lewat katalog.')
        }
      }
      return show(menu(admin,m.from.first_name))
    }
    try { await handle() } catch { return new Response(null,{status:m?.successful_payment?503:200}) }
    return new Response('ok')
  }
}
