import { DatabaseSync } from 'node:sqlite'
import { Shop } from '../src/worker.js'

export function setup(env={}) {
  const db=new DatabaseSync(':memory:')
  const sql={exec(query,...params){
    const rows=db.prepare(query).all(...params)
    return {toArray:()=>rows}
  }}
  const shop=new Shop({storage:{sql}}, {ADMIN_ID:'1',SUPPORT:'@support',...env})
  return {shop,db}
}
