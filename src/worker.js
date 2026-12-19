import {initWallet,balance,buyWithBalance,walletMenu,topup,edit,rupiah,isTopup} from './wallet.js'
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
  style:/^\/(qrbuat_|bayarsaldo_|isiqr_|upgrade_)/.test(callback_data)?'success':
    ['/katalogqris','/pangkat'].includes(callback_data)?'primary':undefined
})
const home=button('‹ Beranda','/home')
const browse=button('🛍 List Produk','/katalogqris')
const library=button('🧾 Pesanan saya','/riwayat')
const help=button('💬 Bantuan','/bantuan')
const card=(title,body,rows)=>({
  text:'<b>◈  404 STUDIO</b>   ·   <i>'+title+'</i>\n\n'+body,
  parse_mode:'HTML',link_preview_options:{is_disabled:true},
  reply_markup:{inline_keyboard:rows}
})
function menu(admin,name){
  const rows=[[browse],[topup,library],[button('👤 Profil','/profil'),button('🏅 Pangkat','/pangkat')],[help,button('📖 Cara belanja','/terms')]]
  if(admin) rows.push([addProduct,button('⚙️ Admin','/admin')])
  return card('Beranda','Halo, <b>'+escapeHtml(name||'teman')+'</b> 👋\n\n<blockquote><b>Mulai belanja</b>\nPilih paket di List Produk, lalu bayar dengan QRIS atau saldo toko.</blockquote>\n\n💳 Isi saldo mulai Rp10.000\n🧾 Cek pembayaran di Pesanan Saya',rows)
}
const keys=[['🛍 List Produk','💳 Isi Saldo'],['🧾 Pesanan Saya','👤 Profil'],['🏅 Pangkat','💬 Bantuan'],['🏠 Beranda','📖 Cara belanja']]
const shortcuts=new Map(keys.flat().map((label,i)=>[label,['/katalogqris','/isi','/riwayat','/profil','/pangkat','/bantuan','/home','/terms'][i]]))
for(const label of ['📁 File digital','🛍️ Katalog','🧾 Katalog QRIS']) shortcuts.set(label,'/katalogqris')
shortcuts.set('🧾 Pesanan saya','/riwayat')
shortcuts.set('➕ Tambah produk','/produk')
shortcuts.set('⚙️ Admin','/admin')
function keyboard(admin){
  return {keyboard:[...keys,...(admin?[[addProduct.text,'⚙️ Admin']]:[])],resize_keyboard:true,is_persistent:true,input_field_placeholder:'Pilih produk atau buka profil'}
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
    if(url.pathname==='/health') return env.SHOP.get(env.SHOP.idFromName('store')).fetch('https://internal/health')
    if(url.pathname==='/') return Response.json({service:'notme',status:'ok',version:'studio10'})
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
        await env.SHOP.get(env.SHOP.idFromName('store')).fetch('https://internal/reset-draft',{method:'POST',body:String(msg.from.id)})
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
    initWallet(this.sql)
    this.payments=new Payments(ctx.storage,env,body=>api(env,'sendMessage',body))
  }
  async alarm(){
    await this.payments.tick()
  }
  async fetch(req) {
    if(req.url==='https://internal/health'){
      await this.payments.schedule()
      const last=await this.payments.storage.get('qrChecked')
      return Response.json({service:'notme',status:'ok',version:'studio10',gateway:ready(this.env)?'bayarpro':(this.env.BAYARPRO_API_KEY||this.env.BAYARPRO_SECRET_KEY?'incomplete':this.env.APIQRIS_API_KEY?'apiqris':'none'),monitor:last?'started':'ready'},
        {headers:{'Cache-Control':'no-store'}})
    }
    if(req.url==='https://internal/reset-draft'){
      const uid=Number(await req.text())
      this.sql.exec('DELETE FROM product_draft WHERE uid=?',uid)
      this.sql.exec('DELETE FROM wallet_input WHERE uid=?',uid)
      return new Response('ok')
    }
    const u=await req.json()
    const cb=u.callback_query
    if(cb){
      await api(this.env,'answerCallbackQuery',{callback_query_id:cb.id}).catch(()=>{})
      if(cb.message?.chat.type!=='private'||cb.message.chat.id!==cb.from.id||!/^\/(home|katalog|riwayat|profil|pangkat|upgrade_[123]|terms|bantuan|admin|produk|baru_qris|baru_file|edit_[a-f0-9-]{12}_(minus|plus|ten|less|back|next|save|cancel)|katalogqris|tes_100|bayartes_100|saldo_tes|bayarsaldo_tes_10000|isi|atur|nilai_[ai]_\d{1,8}|tetap_[a-f0-9-]{36}|isiqr_\d{1,8}|saldo_\d+|bayarsaldo_\d+_\d+|histori|qrlihat_\d+|qrcek_[a-f0-9-]{36}|qrbuat_\d+|panduan|lihat_\d+|beli_\d+|file_\d+)( \d{1,6})?$/.test(cb.data)) return new Response('ok')
    }
    const m=cb?{from:cb.from,chat:cb.message.chat,text:cb.data}:u.message, q=u.pre_checkout_query
    if(!q && (m?.chat.type!=='private'||!m.from||m.chat.id!==m.from.id)) return new Response('ok')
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
    const packagePrice=p=>Math.max(10000,Math.round(p.price*p.qty*(100-rank.discount)/100))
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
        const ok=!!(enabled&&p?.id<0&&p.active&&q.currency==='XTR'&&p.price===q.total_amount&&(p.id<0||!owned(p.id))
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
      if(input==='🧾 Katalog QRIS'||input==='📁 File digital'||input==='🛍️ Katalog') await say('Menu diperbarui. Gunakan List Produk untuk belanja.',{reply_markup:keyboard(admin)})
      const n=Number(text.split(' ')[1])||0
      if(await walletMenu({db,sql,id,admin,cmd,input,cb,page})) return
      if(admin && await editProduct({db,id,cmd:text==='/tambahqris'?'/baru_qris':cmd,input,m,cb,page,escapeHtml})!==false) return
      if(admin && cmd==='/tambahqris'){
        const parts=text.match(/^\/tambahqris (\d{1,8}) (\d{1,6}) (.{1,30})$/u)
        const total=parts && Number(parts[1])*Number(parts[2])
        if(!total || +parts[1]<10000 || total>10000000)
          return say('Gunakan /tambahqris 10000 1 Nama barang. Harga satuan minimal Rp10.000, total sampai Rp10.000.000.')
        db('INSERT OR IGNORE INTO qris_item(source,name,price,qty) VALUES(?,?,?,?)',m.message_id,parts[3],+parts[1],+parts[2])
        return page('✅ Produk terbit',escapeHtml(parts[3])+' · Rp'+total.toLocaleString('id-ID'),[[button('Buka katalog QRIS','/katalogqris')],[addProduct]])
      }
      const testButtons=[button('Item tes · Rp10.000','/tes_100')]
      const test=admin && cb && cmd==='/bayartes_100'
      const testDetail=admin && cb && ['/tes_100','/saldo_tes','/bayarsaldo_tes_10000'].includes(cmd)
      if(test || testDetail) db("INSERT OR IGNORE INTO qris_item(id,name,price,qty) VALUES(-100,'Item tes',100,100)")
      if(cmd==='/katalogqris'||cmd==='/katalog'){
        const index=Number.isInteger(n)&&n>=0&&n<1000000?n:0
        const items=db('SELECT * FROM qris_item WHERE id>0 AND price>=10000 ORDER BY id DESC LIMIT 6 OFFSET ?',index*5)
        const rows=items.slice(0,5).map(p=>[button(p.name+'  ·  '+p.qty+' unit  ·  '+rupiah(packagePrice(p)),'/qrlihat_'+p.id)])
        if(index) rows.push([button('‹ Sebelumnya','/katalogqris '+(index-1))])
        if(items.length>5) rows.push([button('Berikutnya ›','/katalogqris '+(index+1))])
        if(admin) rows.push(testButtons)
        if(admin) rows.push([addProduct])
        return page('🛍 List Produk  ·  '+(index+1),'<blockquote>Saldo   <b>'+rupiah(balance(sql,id))+'</b>\n'+rank.name+'   ·   Diskon '+rank.discount+'%</blockquote>\n'+(items.length?'Pilih produk untuk melihat rincian dan cara bayar.':'Belum ada produk yang tersedia.'),[...rows,[topup,home]])
      }
      if(testDetail || (cb && /^\/(qrlihat|saldo|bayarsaldo)_\d+/.test(cmd))){
        const p=testDetail?db('SELECT * FROM qris_item WHERE id=-100')[0]:db('SELECT * FROM qris_item WHERE id=? AND id>0 AND price>=10000',Number(cmd.split('_')[1]))[0]
        if(!p) return say('Produk tidak tersedia. Harga satuan minimal Rp10.000.')
        const total=testDetail?10000:packagePrice(p),funds=balance(sql,id)
        const target=testDetail?'tes':p.id
        const backToItem=testDetail?'/tes_100':'/qrlihat_'+p.id
        const summary=testDetail?'<b>Item tes</b>\n<blockquote>Total Rp10.000</blockquote>\nQRIS membuat tagihan nyata. Saldo dipotong setelah konfirmasi.':'<b>'+escapeHtml(p.name)+'</b>\n<blockquote>'+p.qty+' unit × '+rupiah(p.price)+(total<p.price*p.qty?'\nDiskon   −'+rupiah(p.price*p.qty-total):'')+'\nTotal   <b>'+rupiah(total)+'</b></blockquote>'
        if(cmd.startsWith('/bayarsaldo_')){
          if(Number(cmd.split('_')[2])!==total) return page('Harga berubah','Buka kembali produk untuk melihat total terbaru.',[[browse]])
          const purchase=buyWithBalance(sql,id,p,cb.message.message_id,total)
          if(purchase.error) return page('Saldo toko',purchase.error,[[library,topup],[home]])
          await payments.track(purchase.ref,1000)
          return page('✅ Dibayar dengan saldo',summary+'\nSisa saldo   <b>'+rupiah(balance(sql,id))+'</b>\n<code>BUY-'+purchase.ref+'</code>',[[library,browse]])
        }
        if(cmd.startsWith('/saldo_')) return page('Konfirmasi pembayaran',summary+'\nSaldo saat ini   '+rupiah(funds)+'\n'+(funds>=total?'Sisa saldo   '+rupiah(funds-total):'Kurang   '+rupiah(total-funds)),
          [[funds>=total?button('Konfirmasi · '+rupiah(total),'/bayarsaldo_'+target+'_'+total):topup],[button('‹ Kembali',backToItem)]])
        return page('🛒 Rincian produk',summary+'\nPilih metode pembayaran',[[button('Bayar pakai QRIS',testDetail?'/bayartes_100':'/qrbuat_'+p.id)],[button('💰 Bayar pakai saldo · '+rupiah(funds),'/saldo_'+target)],[browse]])
      }
      const deposit=cb && cmd.startsWith('/isiqr_')
      const selected=deposit || test || cb && /^\/qrbuat_\d+$/.test(cmd)
      const checking=cb && cmd.startsWith('/qrcek_')
      if(selected||checking||(admin && (cmd==='/qris'||cmd==='/cekqris'))){
        if(!qrisKey && !checking) return say(admin?'Atur BAYARPRO_API_KEY dan BAYARPRO_SECRET_KEY di Cloudflare Workers.':'Pembayaran QRIS belum aktif.')
        let amount,ref,product,order
        if(selected||checking){
          if(selected){
            const qty=Number(cmd.split('_')[1])
            if(deposit && (qty<10000||qty>10000000)) return say('Minimum isi saldo Rp10.000.')
            const productId=deposit||test?-qty:qty
            if(deposit) db("INSERT OR IGNORE INTO qris_item(id,name,price,qty) VALUES(?,'Isi saldo',?,1)",productId,qty)
            if(blocked && !db('SELECT 1 FROM qris_order WHERE uid=? AND product=? AND message=?',id,productId,cb.message.message_id).length)
              return say(admin?'Lengkapi kedua kunci live BayarPro.':'Pembayaran baru belum aktif.')
            product=db('SELECT * FROM qris_item WHERE id=?',productId)[0]
            if(!product || (!test && product.price<10000)) return say('Harga satuan minimal Rp10.000.')
            const message=cb.message.message_id
            // Persist the request identity before the first network call.
            db('INSERT OR IGNORE INTO qris_order(ref,uid,product,message,amount,provider) VALUES(?,?,?,?,?,?)',
              crypto.randomUUID(),id,product.id,message,deposit?qty:test?10000:packagePrice(product),catalogProvider)
            order=db('SELECT * FROM qris_order WHERE uid=? AND product=? AND message=?',id,product.id,message)[0]
          }else{
            order=db('SELECT * FROM qris_order WHERE uid=? AND ref=?',id,cmd.slice(7))[0]
            if(!order) return say('Pesanan tidak ditemukan.')
            product=db('SELECT * FROM qris_item WHERE id=?',order.product)[0]
          }
          ref='BUY-'+order.ref
          if(order.provider==='wallet') return say('✅ Sudah dibayar dengan saldo · '+rupiah(order.amount)+'\n'+ref)
          if(order.state==='new'){
            if(order.amount<10000) return say('Minimum pembayaran Rp10.000.')
            amount=order.amount
            await payments.track(order.ref,30000)
          }
        }else{
          const create=cmd==='/qris'
          const match=create
            ? text.match(/^\/qris ([A-Za-z0-9_-]{1,48}) (\d{1,8})$/)
            : text.match(/^\/cekqris ([A-Za-z0-9_-]{1,48})$/)
          amount=create?Number(match?.[2]):undefined
          if(!match || (create && !(amount>=10000 && amount<=10000000)))
            return say('Gunakan /qris INV-1001 25000 atau /cekqris INV-1001. Nominal Rp10.000 sampai Rp10.000.000.')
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
          if(provider==='bayarpro' && /nominal di luar batas gateway/i.test(error.detail||'')){
            const total=amount??order?.amount
            return say('BayarPro menolak nominal'+(total?' Rp'+total.toLocaleString('id-ID'):'')+
              ' karena di luar batas pembayaran. Jangan transfer. Nominal pesanan tidak berubah.',
              {reply_markup:{inline_keyboard:[...(admin?[testButtons]:[]),[browse,help]]}})
          }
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
          ...(product?[isTopup(product.id)?'Isi saldo · '+rupiah(order.amount):product.name+' · '+product.qty+' unit']:[]),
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
      if(admin && cmd==='/admin'){
        const r=db("SELECT count(*) total,coalesce(sum(coalesce(stars,price)),0) gross,coalesce(sum(coalesce(stars,price)-coalesce(cost,0)),0) margin FROM sale LEFT JOIN amount USING(charge) LEFT JOIN item ON product=item.id WHERE state='sent'")[0]
        const packages=db('SELECT count(*) n FROM qris_item WHERE id>0 AND price>=10000')[0].n
        const stats=db("SELECT count(*) n,coalesce(sum(amount),0) gross FROM qris_order WHERE product>0 AND state='paid'")[0]
        return page('⚙️ Ruang admin','<b>Ringkasan toko</b>\n'+packages+' produk aktif  ·  '+stats.n+' pesanan lunas\n<blockquote>Penjualan produk   <b>'+rupiah(stats.gross)+'</b>\nTransaksi Stars   '+r.gross+' ⭐</blockquote>\n'+(blocked?'🟠 Lengkapi kunci live BayarPro':qrisKey?'🟢 QRIS · '+catalogProvider:'🟠 QRIS belum aktif'),[[addProduct],[browse,edit],[home]])
      }
      if(cmd==='/pangkat'){
        const rows=ranks.flatMap((r,i)=>enabled&&r.price>credit?
          [[button(r.name+' · '+(r.price-credit)+' ⭐ · diskon '+r.discount+'%','/upgrade_'+i)]]:[])
        return page('🏅 Pangkat','Pangkat aktif  ·  <b>'+rank.name+'</b> · Diskon '+rank.discount+'%\n\n'+
          ranks.slice(1).map(r=>r.name+' · '+r.price+' ⭐ · '+r.discount+'%').join('\n')+
          '\n\nPermanen. Bayar selisih untuk naik pangkat. Diskon berlaku untuk paket produk hingga batas minimum Rp10.000, tidak untuk isi saldo.'+
          (enabled?'':'\nPembayaran belum dibuka.'),[...rows,[browse,home]])
      }
      if(cmd==='/profil'){
        return page('👤 Profil saya','<b>'+escapeHtml(m.from.first_name||'Pengguna')+'</b>  ·  <code>'+id+'</code>\n\n<blockquote>Saldo toko\n<b>'+rupiah(balance(sql,id))+'</b></blockquote>\n🏅 '+rank.name+' · Diskon '+rank.discount+'%',[[topup],...(admin?[[edit]]:[]),[library,button('🏅 Pangkat','/pangkat')],[browse,home]])
      }
      if(['/bantuan','/paysupport','/support'].includes(cmd)){
        const rows=[[library],[home]]
        if(/^@[a-zA-Z0-9_]{5,32}$/.test(support)) rows.unshift([{text:'Hubungi admin ↗',url:'https://t.me/'+support.slice(1)}])
        return page('💬 Bantuan','Sudah transfer? Jangan bayar lagi. Periksa Pesanan Saya dan sertakan nomor tagihan saat menghubungi admin.\n\n'+escapeHtml(support),rows)
      }
      if(cmd==='/terms') return page('📖 Cara belanja','<b>01   Pilih produk</b>\nPeriksa jumlah dan total paket.\n\n<b>02   Pilih pembayaran</b>\nGunakan saldo toko atau pindai QRIS. Isi saldo mulai Rp10.000 dari Profil.\n\n<b>03   Cek pesanan</b>\nKonfirmasi otomatis muncul setelah pembayaran terverifikasi.',[[browse,topup],[home,help]])
      if(cmd==='/riwayat'){
        const index=Math.max(0,Math.min(100000,Math.floor(n)))
        const recent=db(`SELECT o.ref,o.state,o.total,p.name FROM qris_order o JOIN qris_item p ON p.id=o.product
          WHERE o.uid=? AND o.total IS NOT NULL ORDER BY o.rowid DESC LIMIT 7 OFFSET ?`,id,index*6)
        const labels={pending:'Menunggu',paid:'✅ Lunas',expired:'Kedaluwarsa',cancelled:'Dibatalkan'}
        const keys=recent.slice(0,6).map(o=>[button(o.name+' · '+rupiah(o.total)+' · '+labels[o.state],'/qrcek_'+o.ref)])
        if(index) keys.push([button('‹ Sebelumnya','/riwayat '+(index-1))])
        if(recent.length>6) keys.push([button('Berikutnya ›','/riwayat '+(index+1))])
        if(db('SELECT 1 FROM sale WHERE uid=? LIMIT 1',id).length) keys.push([button('Riwayat Stars','/histori')])
        return page('🧾 Pesanan Saya',recent.length?'Pilih transaksi untuk melihat status.':'Belum ada transaksi rupiah.',[...keys,[browse,home]])
      }
      if(cmd==='/histori'){
        const index=Number.isInteger(n)&&n>=0&&n<1000000?n:0
        const rows=db('SELECT sale.id,product,name,state,stars FROM sale LEFT JOIN amount USING(charge) LEFT JOIN item ON product=item.id WHERE uid=? ORDER BY sale.id DESC LIMIT 6 OFFSET ?',id,index*5)
        const title='Riwayat Stars'
        const statuses={sent:'Terkirim',paid:'Diproses',returning:'Pengembalian diproses',refund:'Stars dikembalikan'}
        const keys=[],lines=[]
        for(const p of rows.slice(0,5)){
            lines.push('<b>'+escapeHtml(p.product<0?'Pangkat '+ranks[-p.product].name:p.name||'File digital')+'</b>\n<code>#'+p.id+'</code>  ·  '+(p.product<0&&p.state==='sent'?'Upgrade berhasil':statuses[p.state]||'Diproses')+(p.stars?'  ·  '+p.stars+' ⭐':''))
            if(p.product>0&&p.state==='sent') keys.push([button('↓ '+p.name,'/file_'+p.product)])
        }
        const nav=[]
        if(index) nav.push(button('‹ Sebelumnya',cmd+' '+(index-1)))
        if(rows.length>5) nav.push(button('Berikutnya ›',cmd+' '+(index+1)))
        if(nav.length) keys.push(nav)
        keys.push([home,library])
        return page(title+'   ·   '+(index+1),lines.join('\n\n')||'Belum ada transaksi Stars.',keys)
      }
      if(/^\/(lihat|beli|file)_\d+$/.test(cmd)||/^\/upgrade_[123]$/.test(cmd)){
        const upgrade=cmd.startsWith('/upgrade_')
        const p=item(Number(cmd.split('_')[1])*(upgrade?-1:1))
        if(upgrade&&!p?.active) return say('Pangkat ini sudah tercapai. Cek /pangkat.')
        const has=!upgrade&&p&&owned(p.id)
        if(has?.state==='paid') return page('PESANAN','⏳ Pembayaran diterima. File sedang dikirim.',[[library,help],[home]])
        if(has&&cmd.startsWith('/file')) return deliver(p)
        if(!upgrade) return page('List Produk','Silakan pilih produk dari daftar terbaru.',[[browse]])
        if(!enabled) return page('PEMBAYARAN','Pembayaran belum dibuka.',[[home,help]])
        const previous=checkout(p.id)
        if(previous&&(previous.locked>now||(previous.expires>now&&previous.token.split(':')[2]===String(p.price)))) return say('🧾 Tagihan aktif untuk '+p.name+'. Gunakan tagihan sebelumnya. Jika belum dibayar, tagihan berlaku 15 menit sejak dibuat.')
        const token=p.id+':'+crypto.randomUUID()+':'+p.price
        db('INSERT OR REPLACE INTO checkout VALUES(?,?,?,?,NULL,0)',id,p.id,token,now+900000)
        try {
          return await call('sendInvoice',{chat_id:id,title:p.name,description:'Upgrade permanen. Diskon '+ranks[-p.id].discount+'% untuk produk, minimum Rp10.000. Tagihan berlaku 15 menit.',payload:token,currency:'XTR',provider_token:'',prices:[{label:p.name,amount:p.price}],start_parameter:'item'+p.id})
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
