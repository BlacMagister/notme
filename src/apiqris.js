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
    headers: {'x-api-key':key, 'Content-Type':'application/json'},
    body: create?JSON.stringify({order_id:ref,amount}):undefined,
    redirect:'error',
    signal:AbortSignal.timeout(10000)
  })
  if (!response.ok) throw Error('APIQRIS '+response.status)
  const {data} = await response.json()
  if (data?.ref_id !== ref || !Object.hasOwn(states,data.status) ||
      !Number.isSafeInteger(data.amount) || data.amount < 1000 ||
      !Number.isSafeInteger(data.total_amount) || data.total_amount < data.amount ||
      (create && data.amount !== amount)) throw Error('Tagihan tidak sesuai')
  const result = {amount:data.amount, state:data.status, status:states[data.status], total:data.total_amount}
  if (data.status === 'pending') {
    const url = new URL(data.pay_url)
    if (url.origin !== base || url.username || url.password || !url.pathname.startsWith('/pay/'))
      throw Error('URL pembayaran tidak valid')
    result.url = url.href
    if (typeof data.qr_image_url === 'string' &&
        /^https:\/\/app\.apiqris\.com\/api\/public\/invoices\/[a-zA-Z0-9-]+\/qr\.png$/.test(data.qr_image_url))
      result.photo = data.qr_image_url
  }
  return result
}
