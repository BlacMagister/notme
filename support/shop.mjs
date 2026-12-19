import { DatabaseSync } from 'node:sqlite'
import { Shop } from '../src/worker.js'

export function setup(env={}) {
  const db=new DatabaseSync(':memory:')
  const sql={exec(query,...params){
    const rows=db.prepare(query).all(...params)
    return {toArray:()=>rows}
  }}
  let alarm=null
  const storage={sql,getAlarm:async()=>alarm,setAlarm:async n=>{alarm=n},put:async()=>{},get:async()=>undefined}
  const shop=new Shop({storage}, {ADMIN_ID:'1',SUPPORT:'@support',...env})
  return {shop,db}
}
