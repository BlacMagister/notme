import {encode as matrix} from 'uqr'
import {encode as png} from 'fast-png'

export function renderQR(content){
  const {size,data}=matrix(content,{border:4})
  const scale=Math.ceil(512/size)
  const width=size*scale
  const pixels=new Uint8Array(width*width)
  for(let y=0;y<size;y++){
    const row=y*scale*width
    for(let x=0;x<size;x++)
      if(!data[y][x]) pixels.fill(255,row+x*scale,row+(x+1)*scale)
    for(let i=1;i<scale;i++) pixels.copyWithin(row+i*width,row,row+width)
  }
  return png({width,height:width,channels:1,data:pixels})
}

export async function uploadQR(token,bytes,fields){
  const form=new FormData()
  for(const [k,v] of Object.entries(fields))
    form.set(k,typeof v==='object'?JSON.stringify(v):String(v))
  form.set('photo',new Blob([bytes],{type:'image/png'}),'qris.png')
  const response=await fetch('https://api.telegram.org/bot'+token+'/sendPhoto',{
    method:'POST',body:form,redirect:'manual'
  })
  if(!response.ok || !(await response.json()).ok) throw Error('Telegram upload')
}
