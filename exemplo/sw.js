// Offline copy of this proposal only. The page and its data prefer the network; versioned files prefer the cache.
const PREFIX='altissia-site-exemplo-',CACHE=PREFIX+'cb56a0cc6d',here=['./','dados.js','app.webmanifest'],shared=["../base/cb56a0cc6d/proposta.css","../base/cb56a0cc6d/documents.js","../base/cb56a0cc6d/proposta.js","../base/cb56a0cc6d/pdf.js","../base/cb56a0cc6d/icone-180.png","../base/cb56a0cc6d/icone-192.png","../base/cb56a0cc6d/icone-512.png","../base/cb56a0cc6d/licoes.webp","../base/cb56a0cc6d/logo.png"]
const url=p=>new URL(p,self.location).href,fixed=new Set(shared.map(url)),live=new Set(here.map(url))
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll([...here,...shared].map(p=>new Request(url(p),{cache:'reload'})))).then(()=>self.skipWaiting())))
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(l=>Promise.all(l.filter(k=>k.startsWith(PREFIX)&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())))
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET')return
 const u=e.request.url.split(/[?#]/)[0].replace(/index\.html$/,'')
 if(fixed.has(u))e.respondWith(caches.match(u).then(r=>r||fetch(e.request)))
 else if(live.has(u))e.respondWith((async()=>{
  const c=await caches.open(CACHE)
  try{const r=await fetch(u,{cache:'no-cache',signal:AbortSignal.timeout(4000)});if(r.ok)await c.put(u,r.clone());return r}
  catch{return await c.match(u)||Response.error()}
 })())
})
