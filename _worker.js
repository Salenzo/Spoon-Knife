function formatFor(url, ua) {
  const requested = url.searchParams.get('format')?.toLowerCase() || 'auto'
  if (requested !== 'auto') return requested
  if (/quantumult(?:[\s_-]|%20)*x/i.test(ua)) return 'qx'
  if (/shadowrocket/i.test(ua)) return 'shadowrocket'
  return 'clash'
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
      const read = suffix => env.ASSETS.fetch(new Request(new URL('/docs/'+match[1]+suffix,url)))
      const suffix = {clash:'.yml',shadowrocket:'-sr.yml',qx:'-qx.txt'}[format]
      const asset = await read(suffix)
      if (asset.status===404 || asset.headers.get('Content-Type')?.includes('text/html')) {
        if (format !== 'clash') {
          const original = await read('.yml')
          if (original.ok && (await original.text()).includes('（订阅已过期）'))
            return respond(410,'Subscription expired')
        }
        return respond(404,'Not found')
      }
      if (!asset.ok) throw Error('Asset unavailable')
      const result = await asset.text()
      if (format==='clash' && result.includes('（订阅已过期）')) return respond(410,'Subscription expired')
      if (!result.trim()) return respond(502,'Subscription unavailable')
      headers['X-Subscription-Format'] = format
      if (format !== 'qx') headers['Content-Type']='text/yaml; charset=utf-8'
      return respond(200,result)
    } catch {
      return respond(502,'Subscription unavailable')
    }
  }
}
