const base = 'https://app.apiqris.com'
const states = {
  pending: 'Menunggu pembayaran',
  paid: 'Lunas',
  expired: 'Kedaluwarsa',
  cancelled: 'Dibatalkan'
}

export async function invoice(key, ref, amount) {
  const create = amount !== undefined
  const response = await fetch(base+'/v1/invoices'+(create?'':'/'+encodeURIComponent(ref)), {
    method: create?'POST':'GET',
    headers: {'x-api-key':key.trim(), 'Content-Type':'application/json'},
    body: create?JSON.stringify({order_id:ref,amount}):undefined,
    redirect:'manual',
    signal:AbortSignal.timeout(10000)
  })
  if (!response.ok) throw Object.assign(Error('APIQRIS'),{status:response.status})
  const {data} = await response.json()
  const integer=v=>typeof v==='string' && /^\d+$/.test(v)?Number(v):v
  const subtotal=integer(data?.amount),total=integer(data?.total_amount)
  if ((data?.ref_id ?? data?.order_id) !== ref || !Object.hasOwn(states,data.status) ||
      !Number.isSafeInteger(subtotal) || subtotal < 1000 ||
      !Number.isSafeInteger(total) || total < subtotal ||
      (create && subtotal !== amount)) throw Error('Tagihan tidak sesuai')
  const result={amount:subtotal,state:data.status,status:states[data.status],total}
  if(data.status==='pending'){
    const trusted=(value,path)=>{
      if(!value || !URL.canParse(value,base)) return
      const url=new URL(value,base)
      if(url.protocol==='https:' && ['app.apiqris.com','apiqris.com'].includes(url.host) &&
          !url.username && !url.password && path.test(url.pathname)) return url.href
    }
    result.url=trusted(data.pay_url,/^\/pay\//)
    result.photo=trusted(data.qr_image_url,/^\/api\/public\/invoices\/[a-zA-Z0-9-]+\/qr\.png$/)
    if(typeof data.qris_content==='string' && data.qris_content.startsWith('000201') &&
       data.qris_content.length<=2953) result.content=data.qris_content
    if(!result.photo && !result.url && !result.content) throw Error('QR tidak tersedia')
  }
  return result
}
