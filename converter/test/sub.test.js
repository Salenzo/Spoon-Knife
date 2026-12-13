import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {load} from 'js-yaml'
import worker from '../../_worker.js'

const raw = readFileSync('../docs/hello.yml','utf8')
const expired = readFileSync('../docs/mfgexp.yml','utf8')
const nodes = load(raw).proxies.filter(n => n.type !== 'ss')
const send = (ua, path='/sub/123', method='GET', body=raw) =>
  worker.fetch(new Request('https://example.org'+path,{method,headers:{'User-Agent':ua}}),
    {ASSETS:{fetch(req) {
      const url = new URL(req.url)
      assert.equal(url.origin,'https://example.org')
      assert.equal(url.pathname,'/docs/123.yml')
      assert.equal(url.search,'')
      return new Response(body)
    }}})

test('legacy assets stay untouched',async()=>{
  const req=new Request('https://example.org/docs/123.yml')
  const result=await worker.fetch(req,{ASSETS:{fetch:r=>r}})
  assert.equal(result,req)
})
test('Clash and unknown agents retain original bytes',async()=>{
  for (const ua of ['FlClash','clash.meta','']) {
    const response=await send(ua)
    assert.equal(response.status,200)
    assert.ok(await response.text()===raw)
  }
})
test('Shadowrocket receives node-only YAML', async()=>{
  const response=await send('Shadowrocket/2')
  assert.equal(response.status,200)
  const data=load(await response.text())
  assert.deepEqual(Object.keys(data),['proxies'])
  assert.equal(data.proxies.length,nodes.length)
  assert.ok(data.proxies.every(n=>nodes.some(x=>JSON.stringify(n)===JSON.stringify(x))))
})
test('Quantumult X protocol mapping and stable OpenAI priority',async()=>{
  for(const ua of ['Quantumult%20X/1','Quantumult X','QuantumultX']){
    const response=await send(ua)
    assert.equal(response.status,200)
    assert.equal(response.headers.get('vary'),'User-Agent')
    assert.match(response.headers.get('cache-control'),/no-store/)
    const lines=(await response.text()).trim().split('\n')
    assert.equal(lines.length,nodes.length)
    const sorted=nodes.slice().sort((a,b)=>Number(/OpenAI/i.test(b.name))-Number(/OpenAI/i.test(a.name)))
    for (const [i,n] of sorted.entries()){
      const line=lines[i]
      assert.ok(line.startsWith(n.type+'='+n.server+':'+n.port+', '))
      assert.ok(line.endsWith('tag='+n.name))
      assert.ok(line.includes('password='+(n.uuid||n.password)+','))
      if(n.type==='vmess')assert.ok(line.includes('obfs-uri='+n['ws-opts'].path+','))
    }
  }
})
test('explicit overrides, HEAD, unknown IDs, malformed data and expired feed',async()=>{
  assert.equal((await send('clash','/sub/123?format=qx','HEAD')).headers.get('X-Subscription-Format'),'qx')
  assert.equal((await send('','/sub/123?format=other')).status,400)
  assert.equal((await send('','/sub/abc')).status,404)
  assert.equal((await send('','/sub/123','POST')).status,405)
  assert.equal((await send('','/sub/123','GET','not YAML')).status,502)
  assert.equal((await send('','/sub/123','GET',expired)).status,410)
})
