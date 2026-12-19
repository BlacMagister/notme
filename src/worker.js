const origin = 'https://telegram404.siapakitee.workers.dev'
async function api(env, method, body = {}) {
  const r = await fetch('https://api.telegram.org/bot'+env.BOT_TOKEN+'/'+method, {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)
  })
  const data = await r.json()
  if (!data.ok) throw Error('Telegram '+method)
  return data.result
}
async function secret(env) {
  const hash = await crypto.subtle.digest('SHA-256',new TextEncoder().encode('hook:'+env.BOT_TOKEN))
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')
}
function menu(admin) {
  return {text:'Selamat datang di toko digital! Pilih /katalog untuk melihat file atau /riwayat untuk mengunduh ulang.',reply_markup:{keyboard:[['/katalog','/riwayat'],['/profil','/bantuan'],admin?['/terms','/admin']:['/terms']],resize_keyboard:true}}
}
export default {
  async fetch(req,env) {
    const url = new URL(req.url)
    if (['/','/health'].includes(url.pathname))
      return Response.json({service:'notme',status:'ok',version:'shop2'},{headers:{'Cache-Control':'no-store'}})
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
        await api(env,'setWebhook',{url:origin+'/telegram',secret_token:key,allowed_updates:['message','pre_checkout_query']})
        return new Response('Webhook aktif. Kirim /start ke @'+me.username)
      }
      if(req.method!=='POST'||req.headers.get('X-Telegram-Bot-Api-Secret-Token')!==key) return new Response(null,{status:403})
      const msg=(await req.clone().json()).message
      if(msg?.chat?.type==='private' && /^\/start(?:@otpwhatsapp404_bot)?(?:\s|$)/i.test(msg.text||'')){
        const payload=menu(String(msg.from.id)===env.ADMIN_ID)
        try {
          await api(env,'sendMessage',{chat_id:msg.chat.id,...payload})
          return new Response('ok')
        } catch {
          return Response.json({method:'sendMessage',chat_id:msg.chat.id,text:payload.text})
        }
      }
      return await env.SHOP.get(env.SHOP.idFromName('store')).fetch(req)
    } catch { return new Response('Periksa konfigurasi dan coba lagi',{status:503}) }
  }
}

export class Shop {
  constructor(ctx,env) {
    this.env=env
    this.sql=ctx.storage.sql
    this.sql.exec('CREATE TABLE IF NOT EXISTS item(id INTEGER PRIMARY KEY, source INTEGER UNIQUE, name TEXT, price INTEGER, cost INTEGER, file TEXT, active INTEGER DEFAULT 1)')
    this.sql.exec('CREATE TABLE IF NOT EXISTS sale(id INTEGER PRIMARY KEY, uid INTEGER, product INTEGER, charge TEXT UNIQUE, state TEXT, UNIQUE(uid,product,charge))')
    this.sql.exec('CREATE INDEX IF NOT EXISTS buyer ON sale(uid,product,state)')
  }
  async fetch(req) {
    const u=await req.json()
    const m=u.message, q=u.pre_checkout_query
    if(!q && (m?.chat.type!=='private'||!m.from)) return new Response('ok')
    const id=q?.from.id??m.from.id
    const admin=String(id)===this.env.ADMIN_ID
    const db=(s,...args)=>this.sql.exec(s,...args).toArray()
    const call=(method,data)=>api(this.env,method,data)
    const say=(text,extra={})=>call('sendMessage',{chat_id:id,text,...extra})
    const item=n=>db('SELECT * FROM item WHERE id=?',n)[0]
    const owned=n=>db("SELECT id FROM sale WHERE uid=? AND product=? AND state IN ('paid','sent')",id,n)[0]
    const deliver=p=>call('sendDocument',{chat_id:id,document:p.file,caption:p.name,protect_content:true})
    const support=this.env.SUPPORT||'Kontak admin belum diatur.'
    const enabled=this.env.ADMIN_ID && this.env.SUPPORT
    async function handle(){
      if(q){
        const p=item(Number(q.invoice_payload)||0)
        const ok=!!(enabled&&p?.active&&q.currency==='XTR'&&p.price===q.total_amount&&!owned(p.id))
        return call('answerPreCheckoutQuery',{pre_checkout_query_id:q.id,ok,...(ok?{}:{error_message:'Produk sudah dibeli atau tidak tersedia.'})})
      }
      const pay=m.successful_payment
      if(m.refunded_payment){
        db("UPDATE sale SET state='refund' WHERE charge=?",m.refunded_payment.telegram_payment_charge_id)
        return
      }
      if(pay){
        const charge=pay.telegram_payment_charge_id
        const p=item(Number(pay.invoice_payload)||0)
        const reject=!p?.active||pay.currency!=='XTR'||pay.total_amount!==p.price||owned(p.id)
        db('INSERT OR IGNORE INTO sale(uid,product,charge,state) VALUES(?,?,?,?)',id,p?.id||0,charge,reject?'returning':'paid')
        const row=db('SELECT * FROM sale WHERE charge=?',charge)[0]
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
          await call('refundStarPayment',{user_id:id,telegram_payment_charge_id:charge})
          db("UPDATE sale SET state='refund' WHERE charge=?",charge)
          return say('Pesanan gagal atau ganda. Stars dikembalikan.')
        }
        return
      }
      const text=(m.text||m.caption||'').trim()
      const cmd=text.split(' ')[0]
      const n=Number(text.split(' ')[1])||0
      if(admin && m.document && cmd==='/jual'){
        const match=text.match(/^\/jual (\d{1,4}) (\d{1,5}) (.{1,32})$/u)
        if(!match||!Number(match[1])||Number(match[1])>2500) return say('Contoh keterangan file: /jual 25 10 Panduan PDF')
        db('INSERT OR IGNORE INTO item(source,name,price,cost,file) VALUES(?,?,?,?,?)',m.message_id,match[3],+match[1],+match[2],m.document.file_id)
        return say('Produk tersimpan. Buka /katalog.')
      }
      if(admin && cmd==='/hapus'){
        db('UPDATE item SET active=0 WHERE id=?',n)
        return say('Katalog diperbarui. /katalog')
      }
      if(admin && cmd==='/admin'){
        const r=db("SELECT count(*) total,coalesce(sum(price),0) gross,coalesce(sum(price-cost),0) margin FROM sale JOIN item ON product=item.id WHERE state='sent'")[0]
        return say('Pesanan selesai '+r.total+' · Omzet '+r.gross+' ⭐ · Margin sebelum biaya '+r.margin+' ⭐\nKirim dokumen dengan keterangan /jual 25 10 Panduan PDF (harga, modal dalam Stars, nama).\n/hapus 1 untuk menarik produk #1.\n/riwayat untuk pesanan pribadi.')
      }
      if(cmd==='/profil') return say('ID Telegram kamu '+id)
      if(['/bantuan','/paysupport','/support'].includes(cmd)) return say('Untuk kendala pembayaran, sertakan nomor pesanan dari /riwayat. '+support)
      if(cmd==='/terms') return say('File dikirim di chat setelah pembayaran Stars. Pembelian ganda atau pengiriman gagal diproses untuk refund. Bantuan /paysupport.')
      if(cmd==='/riwayat'){
        const rows=db('SELECT sale.id,product,name,state FROM sale LEFT JOIN item ON product=item.id WHERE uid=? ORDER BY sale.id DESC LIMIT 20',id)
        return say(rows.map(r=>'#'+r.id+' '+(r.name||'Produk')+' · '+r.state+(r.state==='sent'?' /file_'+r.product:'')).join('\n')||'Belum ada pesanan.')
      }
      if(cmd==='/katalog'){
        const page=/^\d{1,6}$/.test(text.split(' ')[1])?n:0
        const rows=db('SELECT id,name,price FROM item WHERE active=1 ORDER BY id DESC LIMIT 21 OFFSET ?',page*20)
        return say(rows.slice(0,20).map(p=>p.name+' · '+p.price+' ⭐ /beli_'+p.id).join('\n')+(rows.length>20?'\nLanjut ketik /katalog '+(page+1):'')||'Katalog masih kosong.')
      }
      if(/^\/(beli|file)_\d+$/.test(cmd)){
        const p=item(+cmd.split('_')[1])
        if(p&&owned(p.id)) return deliver(p)
        if(!p?.active||cmd.startsWith('/file')) return say('File tidak tersedia.')
        if(!enabled) return say('Pembayaran belum aktif.')
        return call('sendInvoice',{chat_id:id,title:p.name,description:'File digital dikirim di chat ini. Baca /terms sebelum membayar.',payload:String(p.id),currency:'XTR',provider_token:'',prices:[{label:p.name,amount:p.price}],start_parameter:'item'+p.id})
      }
      return call('sendMessage',{chat_id:id,...menu(admin)})
    }
    try { await handle() } catch { return new Response(null,{status:m?.successful_payment?503:200}) }
    return new Response('ok')
  }
}
