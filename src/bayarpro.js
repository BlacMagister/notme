const base='https://bayar-pro.com'
const states={
  PENDING:['pending','Menunggu pembayaran'],
  SUCCESS:['paid','Lunas'],
  EXPIRED:['expired','Kedaluwarsa'],
  FAILED:['cancelled','Gagal'],
  CANCELLED:['cancelled','Dibatalkan']
}

export function ready(env){
  return !!(env.BAYARPRO_API_KEY?.trim().startsWith('bp_live_') && env.BAYARPRO_SECRET_KEY?.trim())
}

async function request(env,path,body){
  const response=await fetch(base+'/api/v1/payment/'+path,{
    method:'POST',redirect:'manual',signal:AbortSignal.timeout(10000),
    headers:{'Content-Type':'application/json',Accept:'application/json',
      'X-Api-Key':env.BAYARPRO_API_KEY.trim(),'X-Secret-Key':env.BAYARPRO_SECRET_KEY.trim()},
    body:JSON.stringify(body)
  })
  const result=await response.json().catch(()=>null)
  if(!response.ok || !result?.success){
    const message=[result?.message,result?.error?.message,typeof result?.error==='string'?result.error:null,
      ...Object.values(result?.errors||{}).flat()].filter(x=>typeof x==='string').join(' ')
    const safe=message.split(env.BAYARPRO_API_KEY.trim()).join('[disembunyikan]')
      .split(env.BAYARPRO_SECRET_KEY.trim()).join('[disembunyikan]')
      .replace(/https?:\/\/\S+|[\w.-]+@[\w.-]+|[\w-]{28,}/gi,'[disembunyikan]')
      .replace(/[\r\n]+/g,' ').slice(0,220)
    throw Object.assign(Error('BayarPro'),{status:response.status,detail:safe})
  }
  if(result.success!==true || !result.data) throw Error('Respons BayarPro tidak valid')
  return result.data
}

function paymentMedia(data,id){
  const media={}
  if(typeof data.qris_data==='string' && data.qris_data.startsWith('000201') && data.qris_data.length<=2953)
    media.content=data.qris_data
  if(data.checkout_url===base+'/checkout/pay/'+id) media.url=data.checkout_url
  if(data.qris_image_url===base+'/api/v1/qris-render/'+id) media.photo=data.qris_image_url
  return media
}

export async function bayarpro(env,sql,ref,amount){
  const saved=sql.exec('SELECT * FROM bp_invoice WHERE ref=?',ref).toArray()[0]
  if(saved && amount!==undefined && saved.amount!==amount) throw Error('Nominal berubah')
  const merchant='notme-'+ref
  let data
  if(saved){
    data=await request(env,'status',{reference_id:saved.id})
  }else{
    if(amount===undefined) throw Object.assign(Error('Referensi belum tersedia'),{status:404})
    data=await request(env,'create',{payment_channel:'QRIS',amount,merchant_ref_id:merchant,customer_name:'Pembeli Telegram'})
  }
  const id=data.reference_id
  const expected=saved?.amount ?? amount
  if(typeof id!=='string' || !/^BP-[A-Za-z0-9_-]{1,100}$/.test(id) ||
     (saved && saved.id!==id) || (!saved && data.merchant_ref_id!==merchant) ||
     (data.merchant_ref_id!==undefined && data.merchant_ref_id!==merchant) ||
     (data.payment_channel!==undefined && data.payment_channel!=='QRIS') ||
     !/^\d+(\.0+)?$/.test(String(data.amount)) || Number(data.amount)!==expected ||
     !Object.hasOwn(states,data.status)) throw Error('Tagihan BayarPro tidak sesuai')
  const [state,status]=states[data.status]
  const media=state==='pending'?{...JSON.parse(saved?.media||'{}'),...paymentMedia(data,id)}:{}
  if(!saved) sql.exec('INSERT INTO bp_invoice VALUES(?,?,?,?)',ref,id,expected,JSON.stringify(media))
  else if(state!=='pending') sql.exec("UPDATE bp_invoice SET media='{}' WHERE ref=?",ref)
  return {state,status,amount:expected,total:expected,...media}
}
