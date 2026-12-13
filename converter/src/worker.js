import { load, JSON_SCHEMA } from 'js-yaml'

function formatFor(url, ua) {
  const requested = url.searchParams.get('format')?.toLowerCase() || 'auto'
  if (requested !== 'auto') return requested
  if (/quantumult(?:[\s_-]|%20)*x/i.test(ua)) return 'qx'
  if (/shadowrocket/i.test(ua)) return 'shadowrocket'
  return 'clash'
}

function field(value) {
  if (typeof value !== 'string' || !value.trim() || /[,\x00-\x1f\x7f]/.test(value))
    throw Error('Invalid node field')
  return value
}

function quantumult(node) {
  const {type, name, server, port} = node
  if (!['vmess', 'anytls', 'hysteria2', 'ss'].includes(type)) return null
  if (!Number.isInteger(+port) || +port < 1 || +port > 65535) throw Error('Invalid port')
  const host = field(server)
  const address = host.includes(':') && !host.startsWith('[') ? '['+host+']' : host
  const options = [(type === 'ss' ? 'shadowsocks' : type)+'='+address+':'+Number(port)]
  const add = (key, value) => options.push(key+'='+field(value))
  if (type === 'vmess') {
    if (node.network !== 'ws' || Number(node.alterId || 0) !== 0) return null
    const ws = node['ws-opts'] || {}
    const headers = ws.headers || node['ws-headers'] || {}
    add('method', !node.cipher || node.cipher === 'auto' ? 'aes-128-gcm' : node.cipher)
    add('password',node.uuid)
    add('aead','true')
    add('obfs',node.tls ? 'wss' : 'ws')
    add('obfs-host',headers.Host || headers.host || node.servername || host)
    add('obfs-uri',ws.path || node['ws-path'] || '/')
  } else {
    if (type === 'ss') {
      if (node.plugin) return null
      add('method',node.cipher)
    }
    add('password',node.password)
    if (type === 'anytls') add('over-tls','true')
  }
  if (type === 'anytls' || type === 'hysteria2' || node.tls) {
    add('tls-host',node.sni || node.servername || host)
    add('tls-verification','true')
  }
  add('udp-relay',String(node.udp !== false))
  add('tag',name)
  return options.join(', ')
}

function render(raw, format) {
  // Parse only the node section of this generated feed, never the large rules list.
  const section = /^proxies:[^\n]*(?:\n(?![\w-]+:)[^\n]*)*/m.exec(raw)
  if (!section) throw Error('Missing proxy section')
  const data = load(section[0], {schema:JSON_SCHEMA})
  if (!Array.isArray(data?.proxies) || !data.proxies.length) throw Error('Missing proxies')
  if (data.proxies.some(n=>n.name==='（订阅已过期）')) return null
  if (format === 'clash') return raw
  // Only the two informational rows from this feed are excluded.
  const nodes = data.proxies.filter(n => !(n.type === 'ss' &&
    /^(【★ 建议选用Rule模式|“在这片星空中)/.test(n.name)))
  nodes.sort((a,b) => Number(/openai/i.test(b.name))-Number(/openai/i.test(a.name)))
  if (!nodes.length) throw Error('Empty feed')
  if (format === 'shadowrocket') {
    // YAML block sequence with JSON-quoted inline mappings.
    return 'proxies:\n'+nodes.map(n => '  - '+JSON.stringify(n)).join('\n')+'\n'
  }
  const lines = nodes.map(quantumult).filter(Boolean)
  if (!lines.length) throw Error('No compatible nodes')
  return lines.join('\n')+'\n'
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (!url.pathname.startsWith('/sub/')) return env.ASSETS.fetch(request)
    const headers = {'Cache-Control':'private, no-store','Vary':'User-Agent',
      'Content-Type':'text/plain; charset=utf-8','X-Content-Type-Options':'nosniff'}
    const respond = (status, body) => new Response(request.method==='HEAD'?null:body,{status,headers})
    if (!['GET','HEAD'].includes(request.method)) return respond(405,'Method not allowed')
    const match = /^\/sub\/(\d{1,16})$/.exec(url.pathname)
    if (!match) return respond(404,'Not found')
    const format = formatFor(url,request.headers.get('User-Agent')||'')
    if (!['qx','clash','shadowrocket'].includes(format)) return respond(400,'Unknown format')
    try {
      const asset = await env.ASSETS.fetch(new Request(new URL('/docs/'+match[1]+'.yml',url)))
      if (asset.status === 404 || asset.headers.get('Content-Type')?.includes('text/html'))
        return respond(404,'Not found')
      if (!asset.ok) throw Error('Asset unavailable')
      const result = render(await asset.text(),format)
      if (result === null) return respond(410,'Subscription expired')
      headers['X-Subscription-Format'] = format
      if (format !== 'qx') headers['Content-Type']='text/yaml; charset=utf-8'
      return respond(200,result)
    } catch {
      return respond(502,'Subscription unavailable')
    }
  }
}
