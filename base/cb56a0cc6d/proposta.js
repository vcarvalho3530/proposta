(() => {
'use strict'
const $=id=>document.getElementById(id),all=q=>[...document.querySelectorAll(q)]
const txt=(id,s)=>$(id).textContent=s||''
function el(tag,s,cls){const a=document.createElement(tag);a.textContent=s||'';if(cls)a.className=cls;return a}
const langNodes=all('[data-es]').map(node=>[node,node.textContent,node.dataset.es])
const portable=window.__ALTISSIA_PORTABLE__||null
const Docs=window.AltissiaDocuments
// Static page built by tools/site.mjs: the model travels with the page and nothing is sent back.
const site=window.__ALTISSIA_SITE__||null
// Short address per client: the server writes the proposal and the still picture on the html element.
const hosted=document.documentElement?.dataset||{},picture=site&&!site.videos?site.picture:hosted.picture||''
const inPreview=!!portable||location.pathname==='/preview.html'
const asset=path=>portable?(portable.assets[path]||''):path
let preview=inPreview, model={}, key='',version=0,es=false,locale='pt-BR',moneyFormatter
let offers=[],choice=null,previous=null,mail='',phone='',recipient='',otherPhone='',agenda='',videoKey='',tracked=new Set(),watch
let offline=false,remoteModel=false,fetching=false,pending=new Map(),verifiedAt=0
const SNAPSHOTS='altissia-public-models-v1',SNAP_TTL=24*60*60*1000
const validKey=k=>k==='demo'||/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(k)
const snapKey=k=>new URL('/__offline__/proposal?key='+encodeURIComponent(k),location.origin).href
const localDay=(zone='America/Sao_Paulo')=>{try{return new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(Date.now())}catch{return localDay('America/Sao_Paulo')}}
const currentModel=m=>m&&(!m.validUntil||/^\d{4}-\d{2}-\d{2}$/.test(m.validUntil)&&m.validUntil>=localDay(m.timezone))
function publicSnapshot(data){
 const m=data.model||{},v={}
 for(const k of ['org','short','title','goal','scope','measure','decision','domain','country','lang','currency','seller','email','whatsapp','role','phone','agenda','timezone','validUntil'])if(typeof m[k]==='string')v[k]=m[k]
 for(const k of ['trial','demo','cases','simulation','contactDisabled'])v[k]=m[k]===true
 v.steps=Array.isArray(m.steps)?m.steps.filter(Array.isArray).map(row=>row.slice(0,4).map(x=>typeof x==='string'?x:'')):[]
 v.prices=Array.isArray(m.prices)?m.prices.filter(r=>r&&Number.isSafeInteger(r.qty)&&r.qty>0&&Number.isFinite(r.total)&&r.total>0).map(({qty,total})=>({qty,total})):[]
 v.documents=Docs.normalize(m.documents)
 return {key:data.key,version:data.version,model:v}
}
const usableSnapshot=(r,k)=>r?.key===k&&Number.isSafeInteger(r.version)&&r.version>0&&Number.isFinite(r.savedAt)&&Date.now()-r.savedAt>=0&&Date.now()-r.savedAt<SNAP_TTL&&currentModel(r.model)
async function saveModel(data){
 if(!validKey(data.key)||!Number.isSafeInteger(data.version)||data.version<1||!currentModel(data.model)||!('caches' in window))return
 try{
  const c=await caches.open(SNAPSHOTS)
  const list=[]
  for(const req of await c.keys()){const item=await (await c.match(req)).json().catch(()=>null);if(!item||!usableSnapshot(item,item.key)||item.key===data.key)await c.delete(req);else list.push([req,item.savedAt])}
  list.sort((a,b)=>a[1]-b[1]);while(list.length>=8)await c.delete(list.shift()[0])
  // Public model only: the API applies an explicit server-side projection.
  await c.put(snapKey(data.key),new Response(JSON.stringify({...publicSnapshot(data),savedAt:Date.now()}),{headers:{'Content-Type':'application/json'}}))
 }catch{}
}
async function readModel(k){
 if(!validKey(k)||!('caches' in window))return null
 try{const c=await caches.open(SNAPSHOTS),res=await c.match(snapKey(k)),data=res?await res.json():null;if(usableSnapshot(data,k))return {...publicSnapshot(data),savedAt:data.savedAt};await c.delete(snapKey(k))}catch{}
 return null
}
async function clearModel(k){try{await (await caches.open(SNAPSHOTS)).delete(snapKey(k))}catch{}}
function connectionStatus(){
 $('connectionNote').hidden=!offline
 txt('connectionText',t('Cópia offline temporária. Confirme se o projeto continua válido ao reconectar. Vídeos podem não estar disponíveis.','Copia temporal sin conexión. Comprueba si el proyecto sigue vigente al reconectar. Es posible que los vídeos no estén disponibles.'))
 $('trialOffline').hidden=$('contactOffline').hidden=!offline
}
function markOffline(on){offline=on;if(on)remoteModel=false;connectionStatus();docControls()}
function expiredCopy(){return !preview&&(!currentModel(model)||offline&&(!verifiedAt||Date.now()-verifiedAt>=SNAP_TTL||Date.now()<verifiedAt))}
function rejectExpired(){if(!expiredCopy())return false;discardPending();void clearModel(key);showError(410);return true}
function discardPending(){for(const [path,job] of pending){txt(job.output,t('A versão mudou ou expirou. Revise a proposta e solicite novamente.','La versión cambió o venció. Revisa la propuesta y vuelve a solicitar.'));job.form.querySelector('button').disabled=false}pending.clear()}
async function flushPending(){
 if(offline||!remoteModel||rejectExpired())return
 for(const [path,job] of [...pending]){
  pending.delete(path);job.form.querySelector('button').disabled=false
  if(!$(path==='trial'?'trialConsent':'contactConsent').checked){txt(job.output,t('Solicitação pendente cancelada.','Solicitud pendiente cancelada.'));continue}
  if(job.key===key&&job.version===version)await send(job.form,path,job.fields,job.output,job.success)
  else txt(job.output,t('A versão mudou. Revise a proposta e solicite novamente.','La versión cambió. Revisa la propuesta y vuelve a solicitar.'))
 }
}
const t=(pt,sp)=>es?sp:pt
const cash=n=>moneyFormatter.format(n),qty=n=>Number(n).toLocaleString(locale)
const esc=encodeURIComponent
const goodEmail=s=>/^[^\s,;<>?&#@]+@(?:[a-z\d-]+\.)+[a-z]{2,}$/i.test(s)&&s.length<=254
const plain=x=>String(x||'').replace(/[\r\n\u0000-\u001F]/g,' ').trim()
const projectName=()=>plain(model.title)+' · '+plain(model.short||model.org)
const subject=()=>esc(projectName())
const link=()=>site?location.origin+location.pathname:hosted.proposal===key&&key?location.origin+location.pathname:location.origin+'/?key='+esc(key)
function terms(){
 const label=[]
 if(portable)label.push(t('Cópia portátil · confirme a vigência com o responsável','Copia portátil · confirma su vigencia con el responsable'))
 else if(preview)label.push(t('Prévia','Vista previa'))
 if(model.simulation)label.push(t('Simulação sem validade comercial','Simulación sin validez comercial'))
 if(/^\d{4}-\d{2}-\d{2}$/.test(model.validUntil||''))label.push(t('Link disponível até ','Enlace disponible hasta el ')+model.validUntil.split('-').reverse().join('/'))
 return label.join(' · ')
}
const eventIds=new Map()
function event(kind){
 if(preview||offline||!remoteModel||!key||tracked.has(kind))return
 tracked.add(kind)
 // An unconfirmed attempt keeps its identifier, so a retry is not counted twice.
 const slot=[key,version,kind].join(':'),eventId=eventIds.get(slot)||crypto.randomUUID?.()
 if(eventId)eventIds.set(slot,eventId)
 fetch('/api/event',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind,key,version,...(eventId?{eventId}:{})}),keepalive:true,cache:'no-store',credentials:'omit',redirect:'error'}).then(r=>{if(r.ok)eventIds.delete(slot);else tracked.delete(kind)}).catch(()=>tracked.delete(kind))
}
function section(id,on){
 $(id).hidden=!on
 all('a[href="#'+id+'"]').forEach(a=>a.hidden=!on)
}
function menu(on){$('links').classList.toggle('open',on);$('toggle').setAttribute('aria-expanded',String(on))}
$('toggle').onclick=()=>menu(!$('links').classList.contains('open'))
document.addEventListener('click',e=>{if(!e.target.closest('#toggle'))menu(false)})
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('links').classList.contains('open')){menu(false);$('toggle').focus()}})
function selectClip(slug){
 const lang=es?'es':'pt'
 const scene={
   aula:t('Em “Having a Coffee”, o aluno ouve uma conversa e identifica onde ela acontece. Veja a resposta e a correção na própria lição.','En «Having a Coffee», el estudiante escucha una conversación e identifica dónde ocurre. Mira la respuesta y la corrección en la propia lección.'),
   idioma:t('O aluno escolhe o inglês americano e vê as missões de nível A1 sobre o alfabeto e os números.','El estudiante elige el inglés estadounidense y ve las misiones de nivel A1 sobre el alfabeto y los números.'),
   nivel:t('No nível B1, o aluno abre uma missão sobre como alugar um apartamento e vê as atividades propostas.','En el nivel B1, el estudiante abre una misión sobre cómo alquilar un apartamento y ve las actividades propuestas.'),
   noticias:t('O aluno percorre a lista de notícias, que reúne textos com perguntas e vídeos sobre temas atuais.','El estudiante recorre la lista de noticias, que reúne textos con preguntas y videos sobre temas actuales.')
 }
 if(!Object.hasOwn(scene,slug))return
 if(picture){
  const img=el('img');img.src=picture;img.alt=t('Tela de lições da plataforma Altissia','Pantalla de lecciones de la plataforma Altissia')
  $('chapters').hidden=true;$('scene').hidden=true;$('screen').replaceChildren(img);txt('caption',t('Catálogo de lições na plataforma.','Catálogo de lecciones en la plataforma.'));return
 }
 const current=lang+'-'+slug
 if(videoKey===current)return
 videoKey=current
 const old=$('screen').querySelector('video')
 if(old)old.pause()
 txt('scene',scene[slug])
 all('[data-clip]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.clip===slug)))
 const video=document.createElement('video')
 video.controls=true;video.playsInline=true;video.preload='metadata';video.poster=asset('/midia/'+slug+'.jpg')
 video.setAttribute('aria-label',scene[slug])
 video.src=asset('/midia/'+current+'.mp4')
 const captions=document.createElement('track')
 captions.kind='captions';captions.srclang=lang;captions.label=t('Português','Español')
 captions.default=true;captions.src=asset('/midia/'+current+'.vtt')
 video.append(captions)
 video.onplaying=()=>event('demo')
 video.onerror=()=>txt('caption',offline?t('Vídeo não armazenado para uso offline. Reconecte para assistir.','Vídeo no almacenado para uso sin conexión. Vuelve a conectarte para verlo.'):t('Vídeo indisponível. Selecione outro tema ou tente novamente mais tarde.','Video no disponible. Elige otro tema o vuelve a intentarlo más tarde.'))
 $('screen').replaceChildren(video)
 txt('caption',t('Demonstração na plataforma com narração e legendas em português.','Interfaz en portugués con narración y subtítulos en español.'))
}
all('[data-clip]').forEach(b=>b.onclick=()=>selectClip(b.dataset.clip))
function scenario(){
 if(!choice)return t('Cotação sob consulta','Cotización previa solicitud')
 return qty(choice.qty)+t(' licenças · ',' licencias · ')+cash(choice.total)+t(' por ano · ',' al año · ')+cash(choice.total/choice.qty)+t(' por licença ao ano',' por licencia al año')
}
function choose(i){
 if(choice!==offers[i])previous=choice
 choice=offers[i]||null
 all('#prices button').forEach((b,j)=>{
  b.setAttribute('aria-pressed',String(i===j))
  b.closest('tr').classList.toggle('chosen',i===j)
 })
 if(choice){
  txt('volume',qty(choice.qty)+t(' licenças',' licencias'))
  txt('total',cash(choice.total))
  txt('unit',cash(choice.total/choice.qty)+t(' por licença ao ano',' por licencia al año'))
  const other=previous||(offers.length>1&&offers[0]!==choice?offers[0]:null)
  const delta=other?choice.total-other.total:0
  txt('compare',other?t('Em relação a ','En comparación con ')+qty(other.qty)+t(' licenças, ',' licencias, ')+(delta===0?t('o total anual é o mesmo.','el total anual es el mismo.'):cash(Math.abs(delta))+(delta>0?t(' a mais por ano.',' más al año.'):t(' a menos por ano.',' menos al año.'))):'')
 }
 if(!$('message').dataset.edited)$('message').value=suggested()
 updateLinks()
 buildPaper()
}
function budget(){
 const has=offers.length>0
 txt('jumpCost',has?t('Investimento','Inversión'):t('Cotação','Cotización'))
 txt('costLabel',model.simulation?t('Simulação sem validade comercial','Simulación sin validez comercial'):plain(model.short||model.org))
 txt('budgetTitle',has?t('Investimento anual','Inversión anual'):t('Solicite uma cotação','Pide una cotización'))
 $('money').hidden=$('amount').hidden=!has;$('noCost').hidden=$('requestCost').hidden=has
 $('independent').hidden=offers.length<2
 const idx=offers.findIndex(o=>o.qty===choice?.qty)
 choice=null; previous=null
 $('prices').replaceChildren(...offers.map((o,i)=>{
  const row=el('tr'),cell=el('td'),pick=el('button',qty(o.qty))
  pick.setAttribute('aria-label',qty(o.qty)+t(' licenças por ',' licencias por ')+cash(o.total)+t(' ao ano',' al año'))
  pick.onclick=()=>{choose(i);event('scenario')}
  cell.append(pick)
  row.append(cell,el('td',cash(o.total/o.qty)),el('td',cash(o.total)))
  return row
 }))
 choose(idx<0?0:idx)
}
function suggested(){
 const label=plain(model.short||model.org)
 const hello=t('Olá','Hola')+(recipient?', '+recipient.split(' ')[0]:'')+'! '
 const opening=t('Vi a proposta “'+model.title+'” para '+label+'. ','Vi la propuesta «'+model.title+'» para '+label+'. ')
 const request=choice?t('Quero conversar sobre o cenário de '+qty(choice.qty)+' licenças.','Me gustaría hablar del escenario de '+qty(choice.qty)+' licencias.'):t('Gostaria de receber uma cotação para este projeto.','Quisiera recibir una cotización para este proyecto.')
 return (hello+opening+request).slice(0,700)
}
function updateLinks(){
 const body=esc($('message').value)
 $('forward').hidden=preview
 if(!preview){
  const fwd=[t('Olá, equipe!','¡Hola, equipo!'),projectName(),model.goal,scenario(),terms(),link()].filter(Boolean).join('\n\n')
  $('forward').href='mailto:?subject='+subject()+'&body='+esc(fwd)
 }
 for(const [id,to,href] of [['wa',phone,'https://wa.me/'+phone+'?text='+body],['mail',mail,'mailto:'+mail+'?subject='+subject()+'&body='+body],['callPhone',otherPhone,'tel:+'+otherPhone],['agenda',agenda,agenda]]){
  const a=$(id)
  a.hidden=!to
  a.setAttribute('aria-disabled',String(preview&&!portable))
  if((preview&&!portable)||!to)a.removeAttribute('href')
  else a.href=href
 }
}
$('message').oninput=()=>{$('message').dataset.edited='1';txt('copied','');updateLinks()}
$('forward').onclick=()=>event('summary')
$('wa').onclick=()=>event('whatsapp')
$('mail').onclick=()=>event('email')
$('copy').onclick=async()=>{
 try{await navigator.clipboard.writeText($('message').value);txt('copied',t('Texto copiado.','Texto copiado.'))}
 catch{$('message').focus();$('message').select();txt('copied',t('Texto selecionado. Use a opção de copiar do seu dispositivo.','Texto seleccionado. Usa la opción de copiar de tu dispositivo.'))}
}
function contact(){
 const valid=phone||mail||otherPhone||agenda
 txt('seller',recipient?[recipient,plain(model.role),'Altissia'].filter(Boolean).join(' · '):'Altissia')
 txt('contactTitle',t('Vamos conversar sobre o projeto?','¿Hablamos del proyecto?'))
 txt('contactIntro',valid?t('Revise o texto e abra a conversa no canal de sua preferência. Você decide quando enviar.','Revisa el texto y abre la conversación en el canal que prefieras. Tú decides cuándo enviar.'):t('Edite a mensagem e informe seu e-mail para que a equipe da Altissia entre em contato.','Edita el mensaje y deja tu correo para que el equipo de Altissia se ponga en contacto contigo.'))
 $('channels').hidden=!valid
 $('mail').classList.toggle('outline',!!phone)
 $('callback').open=!valid&&!site
 $('callback').hidden=!!portable||!!site
 $('previewWarning').hidden=!preview
 if(portable){
  txt('previewWarning',t('Cópia portátil. Não envia dados nem solicita licenças. Para confirmar a vigência, contate o responsável.','Copia portátil. No envía datos ni solicita licencias. Para confirmar su vigencia, contacta con el responsable.'))
  if(!valid)txt('contactIntro',t('Nenhum canal de contato foi disponibilizado nesta cópia.','No se ha incluido un canal de contacto en esta copia.'))
 }
}
async function send(form,path,fields,output,success){
 if(preview){txt(output,t('Prévia. Nenhum dado foi enviado.','Vista previa. No se ha enviado ningún dato.'));return}
 const button=form.querySelector('button')
 if(button.disabled)return
 if(rejectExpired()){txt(output,t('Esta proposta expirou. Confira o link atualizado.','Esta propuesta venció. Consulta el enlace actualizado.'));return}
 if(offline||!remoteModel){
  const consent=$(path==='trial'?'trialConsent':'contactConsent')
  if(!consent.checked){txt(output,t('Sem conexão. Marque a opção acima para autorizar uma tentativa ao reconectar, ou aguarde a rede.','Sin conexión. Marca la opción para autorizar un intento al reconectar, o espera a tener red.'));return}
  pending.set(path,{form,fields,output,success,key,version});button.disabled=true
  txt(output,t('Solicitação pendente somente nesta aba. Ainda não foi enviada. Desmarque a opção para cancelar.','Solicitud pendiente solo en esta pestaña. Todavía no se ha enviado. Desmarca la opción para cancelarla.'));return
 }
 button.disabled=true
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000)
 let done=false
 txt(output,t('Registrando sua solicitação…','Registrando tu solicitud…'))
 try{
  const r=await fetch('/api/'+path,{method:'POST',cache:'no-store',credentials:'omit',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({...fields,key,version}),signal:controller.signal})
  if(!r.ok||!(await r.json()).ok)throw new Error(String(r.status))
  done=true
  form.reset()
  txt(output,success)
  button.textContent=t('Solicitação recebida','Solicitud recibida')
 }catch(err){
  if(!navigator.onLine||err.name==='TypeError'||err.name==='AbortError'){markOffline(true);if(rejectExpired())return}
  const messages={
   '400':t('Confira os dados e tente novamente.','Verifica los datos y vuelve a intentarlo.'),
   '409':t('A proposta mudou. Recarregue a página para continuar.','La propuesta ha cambiado. Vuelve a cargar la página para continuar.'),
   '410':t('Esta proposta não recebe mais pedidos. Entre em contato com a Altissia.','Esta propuesta ya no acepta solicitudes. Ponte en contacto con Altissia.'),
   '429':t('Muitos pedidos em pouco tempo. Tente novamente em alguns minutos.','Demasiadas solicitudes. Vuelve a intentarlo en unos minutos.')
  }
  txt(output,messages[err.message]||t('Não conseguimos confirmar o pedido. Verifique sua conexão e tente novamente.','No pudimos confirmar la solicitud. Comprueba la conexión y vuelve a intentarlo.'))
 }finally{clearTimeout(timer);button.disabled=done;$(output).classList.toggle('problem',!done)}
}
for(const [path,id] of [['trial','trialConsent'],['contact','contactConsent']])$(id).onchange=()=>{
 if(!$(id).checked&&pending.has(path)){const job=pending.get(path);pending.delete(path);job.form.querySelector('button').disabled=false;txt(job.output,t('Solicitação pendente cancelada.','Solicitud pendiente cancelada.'))}
}
$('request').onsubmit=e=>{
 e.preventDefault()
 const field=$('student'),email=field.value.trim().toLowerCase(),host=email.split('@')[1]||'',domain=(model.domain||'').toLowerCase()
 if(!goodEmail(email)||domain&&host!==domain&&!host.endsWith('.'+domain)){
  field.focus();field.setAttribute('aria-invalid','true')
  txt('result',domain?t('Use o e-mail institucional de ','Usa el correo institucional de ')+domain+'.':t('Confira o e-mail informado.','Verifica tu correo.'))
  return
 }
 field.removeAttribute('aria-invalid')
 send($('request'),'trial',{email},'result',t('Pedido recebido. Após a validação, você receberá as orientações por e-mail.','Solicitud recibida. Tras la validación, recibirás las instrucciones por correo.'))
}
$('inquiry').onsubmit=e=>{
 e.preventDefault()
 const email=$('personEmail').value.trim().toLowerCase(),name=$('person').value.trim(),message=$('message').value.trim()
 if(!goodEmail(email)){txt('inquiryResult',t('Confira seu e-mail.','Verifica tu correo.'));$('personEmail').focus();return}
 if(!message){txt('inquiryResult',t('Escreva uma mensagem.','Escribe un mensaje.'));$('message').focus();return}
 send($('inquiry'),'contact',{email,name,message},'inquiryResult',t('Pedido recebido pela equipe da Altissia.','El equipo de Altissia ha recibido tu solicitud.'))
}
function buildPaper(){
 const paper=$('paper'),brand=el('div','','brandline'),logo=el('img')
 logo.src=site.base+'logo.png';logo.alt='Altissia'
 brand.append(logo)
 if(portable)brand.append(el('small',terms(),'paperterms'))
 const part=(id,title)=>{const node=el('section');node.dataset.printSection=id;node.append(el('h2',title));return node}
 const cover=part('cover',model.title||t('Proposta Altissia','Propuesta Altissia'));cover.append(el('p',terms()))
 const institution=part('institution',t('Instituição','Institución'));institution.append(el('p',[model.org||model.short,model.country].filter(Boolean).join(' · ')))
 const project=part('project',t('Escopo do projeto','Alcance del proyecto'))
 project.append(el('p',model.goal),el('p',model.scope))
 const plan=part('plan',t('Etapas propostas','Etapas propuestas')),steps=el('ol')
 for(const s of model.steps){
  const li=el('li')
  li.append(el('b',s.slice(0,3).filter(Boolean).join(' · ')),el('p',s[3]||''))
  steps.append(li)
 }
 plan.append(steps)
 const continuity=part('continuity',t('Acompanhamento e continuidade','Seguimiento y continuidad'))
 continuity.append(el('p',model.measure),el('p',model.decision))
 const platform=part('platform',t('Experiência na plataforma','Experiencia en la plataforma'))
 all('#platform details').forEach(d=>{platform.append(el('h3',d.querySelector('summary')?.textContent),el('p',d.querySelector('p')?.textContent))})
 const cases=part('cases',t('Projetos de referência','Proyectos de referencia'))
 all('#cases article').forEach(d=>{cases.append(el('h3',d.querySelector('h3')?.textContent),...[...d.querySelectorAll('b,p')].map(x=>el(x.tagName.toLowerCase(),x.textContent)))})
 const source=$('cases').querySelector('small');if(source)cases.append(el('small',source.textContent))
 const budget=part('budget',choice?t('Investimento anual','Inversión anual'):t('Cotação','Cotización')),price=el('div','','paperprice')
 if(choice){
  price.append(el('strong',cash(choice.total)),el('p',qty(choice.qty)+t(' licenças · ',' licencias · ')+cash(choice.total/choice.qty)+t(' por licença ao ano',' por licencia al año')))
 }else price.append(el('p',scenario()))
 budget.append(price,el('p',terms()))
 const next=part('contact',t('Contato comercial','Contacto comercial'));next.classList.add('papercontact')
 next.append(el('b',[recipient,plain(model.role),'Altissia'].filter(Boolean).join(' · ')))
 const contactLink=(label,url)=>{const a=el('a',label);a.href=url;next.append(a)}
 if(mail)contactLink(mail,'mailto:'+mail)
 if(phone)contactLink('WhatsApp +'+phone,'https://wa.me/'+phone)
 if(otherPhone)contactLink('+'+otherPhone,'tel:+'+otherPhone)
 if(agenda)contactLink(agenda,agenda)
 if(!preview)contactLink(link(),link())
 paper.replaceChildren(brand,cover,institution,project,...(model.steps.length?[plan]:[]),continuity,...(model.demo?[platform]:[]),...(model.cases?[cases]:[]),budget,next)
}
const labels={a4:['PDF A4','PDF A4'],executive:['PDF executivo','PDF ejecutivo'],phone:['PDF celular','PDF móvil'],deck:['PDF apresentação','PDF presentación']}
const partLabels={cover:['Capa','Portada'],institution:['Instituição','Institución'],project:['Escopo e objetivo','Alcance y objetivo'],plan:['Cronograma','Cronograma'],continuity:['Acompanhamento','Seguimiento'],platform:['Demonstração','Demostración'],cases:['Casos','Casos'],budget:['Investimento','Inversión'],contact:['Contato comercial','Contacto comercial']}
function docsConfig(){
 const cfg=Docs.normalize(model.documents)
 return {...cfg,sections:cfg.sections.filter(id=>id==='plan'?model.steps.length:id==='platform'?model.demo:id==='cases'?model.cases:id==='contact'?!model.contactDisabled:id==='institution'?model.org||model.country||model.short:id==='project'?model.goal||model.scope:id==='continuity'?model.measure||model.decision:true)}
}
function selection(){
 const cfg=docsConfig(),section=$('documentSection').value
 return section==='all'?cfg:{...cfg,sections:cfg.sections.filter(id=>id===section)}
}
function documentParts(cfg=docsConfig()){
 const chosen=new Set(cfg.sections)
 const paper=$('paper')
 return [...paper.children].filter(x=>chosen.has(x.dataset.printSection)).map(x=>{
  const heading=x.querySelector('h2')
  return {id:x.dataset.printSection,title:heading?.textContent||'',items:[...x.querySelectorAll('h3,p,b,strong,small,a')].map(n=>({text:n.textContent,kind:n.tagName==='H3'||n.tagName==='B'?'heading':n.tagName==='STRONG'?'title':n.tagName==='SMALL'?'small':'text',url:n.tagName==='A'?n.href:''}))}
 })
}
function docControls(){
 const cfg=docsConfig(),available=cfg.sections.length>0
 const section=$('documentSection'),prior=section.value,format=$('format').value
 const option=(id,label)=>{const o=el('option',label);o.value=id;return o}
 section.replaceChildren(option('all',t('Todas as seções disponíveis','Todas las secciones disponibles')),...cfg.sections.map(id=>option(id,t(...partLabels[id]))))
 section.value=cfg.sections.includes(prior)?prior:'all';section.hidden=$('documentSectionLabel').hidden=cfg.sections.length<2
 const keys=cfg.formats.filter(v=>v!=='html'&&available)
 $('format').replaceChildren(...keys.map(k=>{const option=el('option',t(...labels[k]));option.value=k;return option}))
 $('format').value=keys.includes(format)?format:keys[0]||'';$('format').hidden=$('formatLabel').hidden=keys.length<2
 $('pdf').hidden=!keys.length
 $('downloadHtml').hidden=!!portable||offline||!available||!cfg.formats.includes('html')
 $('documentActions').hidden=$('pdf').hidden&&$('downloadHtml').hidden
}
const suffix=cfg=>cfg.sections.length===1?'_'+cfg.sections[0]:''
const fileName=(format,ext)=>'Altissia_'+String(model.short||model.org||'Proposta').replace(/[^a-zA-Z0-9_-]/g,'_')+'_'+format+'.'+ext
const nativeStyles={a4:'',executive:'@page{size:A4;margin:15mm}#paper:not(:empty){font-size:10pt}',phone:'@page{size:90mm 160mm;margin:7mm}#paper:not(:empty){font-size:10pt}',deck:'@page{size:338.67mm 190.5mm;margin:15mm}#paper:not(:empty){font-size:14pt}'}
function nativePrint(format,cfg){
 let style=$('portablePrint')
 if(!style){style=el('style');style.id='portablePrint';document.head.append(style)}
 style.textContent='@media print{'+nativeStyles[format]+Docs.sections.filter(id=>!cfg.sections.includes(id)).map(id=>'#paper [data-print-section="'+id+'"]{display:none!important}').join('')+'}'
 window.print()
}
async function exportPDF(format,cfg=selection()){
 if(!preview&&($('proposal').hidden||rejectExpired()))throw Error(t('Proposta indisponível.','Propuesta no disponible.'))
 const allowed=docsConfig()
 cfg={formats:cfg.formats.filter(id=>allowed.formats.includes(id)),sections:cfg.sections.filter(id=>allowed.sections.includes(id))}
 if(!cfg.formats.includes(format)||!labels[format])throw Error(t('Formato não disponibilizado.','Formato no disponible.'))
 buildPaper()
 const parts=documentParts(cfg)
 // Portable files do not embed the PDF library; print only their selected content.
 if(!parts.length)throw Error(t('Selecione uma seção disponível.','Selecciona una sección disponible.'))
 if(portable){nativePrint(format,cfg);return}
 await Docs.savePDF({format,lang:model.lang,parts,notice:parts.some(x=>x.id==='cover'||x.id==='budget')?'':terms()},fileName(format+suffix(cfg),'pdf'))
}
window.exportProposalPDF=(format,cfg)=>exportPDF(format,Docs.normalize(cfg))
$('pdf').onclick=async()=>{
 const format=$('format').value||'a4';$('pdf').disabled=true
 try{await exportPDF(format);event('pdf');txt('documentStatus',t('Documento preparado.','Documento preparado.'))}
 catch(e){txt('documentStatus',e.message||t('Não foi possível gerar o PDF.','No fue posible generar el PDF.'))}
 finally{$('pdf').disabled=false}
}
$('downloadHtml').onclick=async()=>{
 const cfg=selection()
 if(portable||offline||!cfg.formats.includes('html')||!cfg.sections.length||!preview&&($('proposal').hidden||rejectExpired()))return
 $('downloadHtml').disabled=true
 try{const html=await Docs.buildHTML({...model,documents:cfg},choice?.qty,inPreview?'/preview.html':'/index.html');Docs.download(html,fileName('portatil'+suffix(cfg),'html'),'text/html;charset=utf-8');txt('documentStatus',t('Cópia portátil preparada.','Copia portátil preparada.'))}
 catch(e){txt('documentStatus',e.message||t('Documento indisponível.','Documento no disponible.'))}
 finally{$('downloadHtml').disabled=false}
}
function renderProposal(input,options={}){
 preview=inPreview||!!options.preview
 const newKey=String(options.key||''),newVersion=options.version||0
 if(key!==newKey||version!==newVersion){tracked.clear();if(key)discardPending()}
 key=newKey;version=newVersion;remoteModel=!site&&!preview&&!options.offline;offline=!!options.offline;verifiedAt=offline?(options.savedAt||0):Date.now()
 model={...input,steps:Array.isArray(input.steps)?input.steps.filter(Array.isArray):[]}
 es=model.lang==='es'
 locale=es?'es-419':'pt-BR'
 document.documentElement.lang=locale
 document.title=projectName()+' · Altissia'
 langNodes.forEach(([node,pt,sp])=>node.textContent=t(pt,sp))
 all('[data-field]').forEach(node=>node.textContent=model[node.dataset.field]||'')
 recipient=plain(model.seller)
 const address=(model.email||'').trim()
 mail=goodEmail(address)&&!/[\s"'%\\]/.test(address)&&!/(?:\.test|\.invalid|@example\.(?:com|org|net))$/i.test(address)?address:''
 phone=/^[1-9]\d{7,14}$/.test(model.whatsapp)?model.whatsapp:''
 const rawPhone=String(model.phone||'').replace(/[+() .-]/g,'');otherPhone=/^[1-9]\d{7,14}$/.test(rawPhone)&&rawPhone!==phone?rawPhone:''
 agenda='';try{const u=new URL(model.agenda);if(u.protocol==='https:'&&!u.username&&!u.password)agenda=u.href}catch{}
 offers=Array.isArray(model.prices)?model.prices.filter(o=>o&&Number.isInteger(o.qty)&&o.qty>0&&Number.isFinite(o.total)&&o.total>0).sort((a,b)=>a.qty-b.qty):[]
 try{moneyFormatter=new Intl.NumberFormat(locale,{style:'currency',currency:model.currency,currencyDisplay:model.currency==='BRL'&& !es?'symbol':'code'})}
 catch{offers=[]}
 txt('intro',t('Proposta para ','Propuesta para ')+(model.short||model.org))
 txt('legal',terms())
 txt('footnote',[model.short||model.org,'Altissia',version?t('Versão ','Versión ')+version:''].filter(Boolean).join(' · '))
 section('trial',!!model.trial&&!model.contactDisabled);section('contact',!model.contactDisabled);section('platform',!!model.demo);section('cases',!!model.cases);section('plan',model.steps.length>0)
 section('worldSection',false)
 if(portable){
  const parts=new Set(docsConfig().sections)
  section('cover',parts.has('cover'));section('worldSection',parts.has('institution'));section('plan',parts.has('plan'))
  $('scopeContent').hidden=!parts.has('project');$('continuityContent').hidden=!parts.has('continuity')
  $('scopeAndContinuity').hidden=!parts.has('project')&&!parts.has('continuity')
  section('project',parts.has('project')||parts.has('continuity')||parts.has('plan'))
  section('budget',parts.has('budget'));section('contact',parts.has('contact'))
  txt('portableNotice',terms());$('portableNotice').hidden=false;$('legal').hidden=true
  txt('institutionDetails',[model.org||model.short,model.country].filter(Boolean).join(' · '));$('institutionDetails').hidden=false
  txt('portableGoal',parts.has('project')?model.goal:'');$('portableGoal').hidden=!parts.has('project')||!model.goal
  $('portableDocumentSlot').append($('leave'));$('portableDocumentSlot').hidden=false
 }

 docControls()
 $('project').classList.toggle('no-plan',$('plan').hidden||$('scopeAndContinuity').hidden)
 $('tracking').hidden=preview||!!site
 $('timeline').replaceChildren(...model.steps.map(([name,period,who,task])=>{
  const li=el('li');li.append(el('strong',name),el('p',task),el('small',[period,who].filter(Boolean).join(' · ')));return li
 }))
 if(model.demo)selectClip(videoKey.split('-')[1]||'aula')
 else{$('screen')?.replaceChildren();videoKey=''}
 txt('trialIntro',t('Informe seu e-mail institucional para solicitar o acesso. A equipe da Altissia validará seu pedido e enviará as orientações por e-mail.','Ingresa tu correo institucional para solicitar acceso. El equipo de Altissia validará tu solicitud y te enviará las instrucciones por correo.'))
 txt('trialNotice',preview?t('Prévia. Nenhum dado será enviado.','Vista previa. No se enviarán datos.'):t('Seu endereço será registrado na Central de Propostas da Altissia para que o responsável acompanhe o teste.','Tu dirección se registrará en la Central de Propuestas de Altissia para que el responsable pueda hacer seguimiento de la prueba.'))
 $('student').placeholder=model.domain?t('nome@','nombre@')+model.domain:t('Seu e-mail institucional','Tu correo institucional')
 delete $('message').dataset.edited
 contact()
 if(Number.isSafeInteger(options.qty))choice={qty:options.qty}
 budget()
 $('waiting').hidden=true;$('header').hidden=$('proposal').hidden=false
 connectionStatus()
 menu(false)
 paintGlobe()
 if(watch)watch.disconnect()
 if(!preview){
  if(remoteModel){
   event('open')
   if(options.returning)event('return')
   if('IntersectionObserver' in window){
    const sections={budget:'quote',project:'project',plan:'plan',platform:'platform',cases:'cases',contact:'contactSection'}
    watch=new IntersectionObserver(entries=>{for(const x of entries)if(x.isIntersecting){event(sections[x.target.id]);watch.unobserve(x.target)}},{threshold:.15})
    for(const id of Object.keys(sections))if(!$(id).hidden)watch.observe($(id))
   }
  }
 }
}
window.renderProposal=renderProposal
window.getProposalSelection=()=>({qty:choice?.qty??null})
function showError(status){
 remoteModel=false
 const gone=denied(status)
 $('waiting').hidden=false;$('proposal').hidden=$('header').hidden=true
 txt('waitText',gone?'Esta proposta está indisponível ou expirou. Entre em contato com a Altissia. / Esta propuesta no está disponible o ha vencido. Ponte en contacto con Altissia.':'Não foi possível carregar a proposta. / No se pudo cargar la propuesta.')
 $('retry').hidden=gone
}
const denied=status=>[401,403,404,410].includes(status)
async function getProposal(){
 if(fetching)return
 const id=new URLSearchParams(location.search).get('key')??hosted.proposal??'demo'
 if(!validKey(id)){showError(404);return}
 fetching=true
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000)
 try{
  const response=await fetch('/api/proposal?key='+esc(id),{credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal})
  if(denied(response.status)){await clearModel(id);discardPending();showError(response.status);return}
  if(!response.ok)throw Error(String(response.status))
  const data=await response.json()
  if(!data.model||data.key!==id||!Number.isSafeInteger(data.version)||data.version<1||!currentModel(data.model)){await clearModel(id);discardPending();showError(410);return}
  const returning=!!await readModel(id)
  // Don't erase the form currently awaiting reconnection when rechecking the same version.
  if(pending.size&&id===key&&data.version===version&&remoteModel===false&&JSON.stringify(publicSnapshot(data).model)===JSON.stringify(publicSnapshot({key,version,model}).model)){
   remoteModel=true;verifiedAt=Date.now();markOffline(false);event('open');if(returning)event('return')
  }else {
   if(pending.size)discardPending()
   renderProposal(data.model,{key:id,version:data.version,returning})
  }
  void saveModel(data)
  await flushPending()
  const hash=location.hash.slice(1),legacy={licenca:'trial',contato:'contact',orcamento:'budget',resumo:'budget',demo:'platform'}
  const dest=Object.hasOwn(legacy,hash)?legacy[hash]:hash
  if(['trial','contact','project','cases','plan','budget','platform'].includes(dest)&&!$(dest).hidden)$(dest).scrollIntoView()
 }catch{
  const saved=await readModel(id)
  if(saved){if(key===id&&version===saved.version&&!$('proposal').hidden&&JSON.stringify(publicSnapshot(saved).model)===JSON.stringify(publicSnapshot({key,version,model}).model)){verifiedAt=saved.savedAt;markOffline(true)}else {discardPending();renderProposal(saved.model,{key:id,version:saved.version,offline:true,savedAt:saved.savedAt})}}
  else {discardPending();showError(503)}
 }finally{clearTimeout(timer);fetching=false}
}
$('retry').onclick=getProposal
$('recheck').onclick=getProposal
if(!inPreview){
 window.addEventListener('offline',()=>{if(remoteModel){markOffline(true);rejectExpired()}})
 window.addEventListener('online',()=>{if(offline||pending.size)getProposal()})
 document.addEventListener('visibilitychange',()=>{if(!document.hidden){if(offline&&navigator.onLine)getProposal();else rejectExpired()}})
 window.setInterval(()=>{if(!$('proposal').hidden)rejectExpired()},60000)
}
const canvas=$('globe'),ctx=canvas.getContext('2d'),rad=Math.PI/180,card=$('globeCard'),picker=$('countries')
// Institutions with a public source each (docs/ALTISSIA_CLIENTES_GLOBO.md): [country, [[name, city, longitude, latitude]], optional note].
const clients=[["BR",[["IFSP","São Paulo",-46.6,-23.5],["Unaerp","Ribeirão Preto",-47.8,-21.2],["IFPE","Recife",-34.9,-8.1],["IFRN","Natal",-35.2,-5.8],["UFT","Palmas",-48.3,-10.2]]],["PE",[["Universidad Señor de Sipán","Chiclayo",-79.8,-6.8]]],["CO",[["Universidad Industrial de Santander","Bucaramanga",-73.1,7.1]]],["MA",[["OFPPT","Casablanca",-7.6,33.6]]],["ES",[["Universidad de Burgos","Burgos",-3.7,42.3]]],["LU",[["LUNEX","Differdange",5.9,49.5]]]]
const vector=(lo,la)=>[Math.cos(la*rad)*Math.sin(lo*rad),Math.sin(la*rad),Math.cos(la*rad)*Math.cos(lo*rad)]
// Land dots every 2 degrees, one bit each, from Natural Earth 1:110m (public domain).
const land=[]
{
 const mask=atob('AAAAAAAAAAAAAAAAAAAAADAAAAAAAAAAAAAAAACAAQAAAAAAAAAAAAAAAAADAAAAAAAAAAAAAAAAAOAAAAAAAAAAAAAAAAAAAMABAAAAAAAAAAAADAAAAADgAAAAAAAAAAAAABAAAAAAgAcAAAAAAAAAAAACCAAAAACABwAAAAAAAAAAAABAAAAAAAD8AAAAAAAAAAAAwAEQAAAAAAD+AAAAAAAAAAAAAA8gAAAAAADgDwAAAAwAAAAADPwBAAAAAAAA+AcAAAA+AAAAAPj8AwAAAAAAAOA/AAAA+AEAAADA/z8AAAAAAAAA/A8AAAD/AAAAAPD/HwAAAAAAAAD8DwAAAP4BAAAA4P9/AAAAAAAAAOD/AAAA8B8GAAAA/v8DAAAAAAAAAPx/AAAA/ocBAAAA//+AAAAAAAAAAPz/AAAA/ocBAAAA/P8AAAAAAAAAAPj/AwAA/D8OAAAAgP8DAAAAAAAAAOD/PwAAwP/PAAAAAPAzAAAAAAAAAAD+/w8AAPD/QwAAAADACQAAAAAAAAAA//8PAADg/wMAAAAAgAkAAAAAAAAAAP//HwAA4P8DAAAAAAqAAAAAAAAAAAD+/38AAMD/BwAAAMABcAEAAAAAAAAA/P//AQAA/j8AAACAAICvAAAAAAAAAOD//wcAAPD/AwAAAIYAPwQAAAAAAAAA/P8PAACA/38AAAAwTtAAAAAAAAAAAMD/HwAAAPj/BwAAAOMBAAAAAAAAAAAA+P8BAACA//8BAAA4HAAAAAAAAAAAAID/DwAAAPz/PwAAQIMBAAAAAAAAAAAA+B8AAPDz//8DAAIIiAAAAAAAAAAAAOB/AADA////HwAIIAAHAAAAAAAAAAAYewAAwP///z8ACAACAAAAAAAAAAAAEAAAAMD///8HABhABwAAAAAAAAAAAB4AAADg////HwAM4AcDAAAAAAAAAOABAAAA8P//Px+AA/4gAAAAAAAAAIA/JAAAAP////sDfPADAgAAAAABAACPIAAAAPz///cf8OMnAAAAAIAAAAAPFAAAAPz///cf/Pc/AAAAAAAAANADAAAAAP//f//B//8fAAAAAAAAgD4gAAAA+P///fH///8AAAAAAAAA/0AAAADg/////v///wAAAAAAAID/EQAAAPD///////8fAAAAAAAA/v8AAADA/xn+////PwAAAAAAAP//AQAAgD8A/////wcDAAAAAPD/PwAAAOAB8P///z8zAAAAAOD/fwAAAByk//z//88QAAAAAP7/HwAAwBH67///fwMAAAAA+P9/AADAcyfm////IQAAAAD//w8AAHB9mP///58BAAAA//9fAAD4v87///8HAAAA8P//DADg//////8/AAAA+P9/AgDw//////8BAADA/+8PALT//////wMAAPD/+wGA4v////8DARDw//EAAKH/////YAAE/4cHAIT8////IcD3/2AAAJ7///9/Af//IRAA7v/////B/7/EIbD/////9//POQbf////579uPMDn//8fJ+/4gAH//wLoxgeA+CcACPABAAcAQPABxAEA+gEAAGCPIAD4AAA=');let i=0
 for(let la=-56;la<84;la+=2){const n=Math.round(180*Math.cos(la*rad));for(let k=0;k<n;k++,i++)if(mask.charCodeAt(i>>3)>>(i&7)&1)land.push(vector(-180+(k+.5)*360/n,la))}
}
const pins=clients.map(([,list])=>vector(list[0][2],list[0][3])),spots=clients.map(([,list])=>list.map(p=>vector(p[2],p[3])))
const calm=window.matchMedia?.('(prefers-reduced-motion:reduce)')
let names=[],center=-100,tilt=0,sel=-1,hit=[],drag=null,spin=null,trip=null,frame=0,last=0,seen=!('IntersectionObserver'in window),width=0,height=0
const limit=v=>Math.max(-50,Math.min(62,v))
function paintGlobe(){
 canvas.setAttribute('aria-label',t('Globo com instituições que têm projetos Altissia. Escolha um país na lista para ver os nomes.','Globo con instituciones que tienen proyectos Altissia. Elige un país de la lista para ver los nombres.'))
 $('previousCountry').setAttribute('aria-label',t('País anterior','País anterior'));$('nextCountry').setAttribute('aria-label',t('Próximo país','País siguiente'));picker.setAttribute('aria-label',t('Escolher país','Elegir país'))
 const label=(lang,code)=>{try{return new Intl.DisplayNames([lang],{type:'region'}).of(code)}catch{return code}}
 names=clients.map(([code])=>label(es?'es':'pt-BR',code))
 picker.replaceChildren(...names.map((name,i)=>{const o=document.createElement('option');o.value=i;o.textContent=name;return o}))
 // The client starts on the own country when there is an institution there.
 if(sel<0)sel=Math.max(0,clients.findIndex(([code])=>[label('pt-BR',code),label('es',code),code].includes(model.country)))
 showCountry(sel,true)
}
function showCountry(i,first){
 sel=(i+clients.length)%clients.length;picker.value=sel
 const [,list,note]=clients[sel],title=document.createElement('strong'),ul=document.createElement('ul');title.textContent=names[sel]
 for(const [name,city] of list){const li=document.createElement('li'),b=document.createElement('b'),s=document.createElement('span');b.textContent=name;s.textContent=city;li.append(b,' ',s);ul.append(li)}
 card.replaceChildren(title,ul);if(note){const p=document.createElement('p');p.textContent=note;card.append(p)}
 // The country stops in the upper part of the globe, leaving room for its card underneath.
 const [, ,lo,la]=list[0],to={center:lo,tilt:limit(la-26)};spin=null
 const turn=((to.center-center)%360+540)%360-180
 if(calm?.matches){center=to.center;tilt=to.tilt;trip=null}
 else trip={from:center,turn,tilt,rise:to.tilt-tilt,time:first?1500:Math.min(1300,550+Math.abs(turn)*7),at:0}
 scheduleDraw()
}
function step(now){
 frame=0;const gap=Math.min(50,now-(last||now));last=now
 if(trip&&seen){
  trip.at+=gap;const p=Math.min(1,trip.at/trip.time),k=p<.5?4*p*p*p:1-Math.pow(-2*p+2,3)/2
  center=trip.from+trip.turn*k;tilt=trip.tilt+trip.rise*k;if(p===1)trip=null
 }else if(spin){
  center+=spin.x*gap;tilt=limit(tilt+spin.y*gap);const f=Math.exp(-gap/420);spin.x*=f;spin.y*=f;if(Math.hypot(spin.x,spin.y)<.004)spin=null
 }
 draw();if((trip&&seen)||spin)scheduleDraw();else last=0
}
function scheduleDraw(){if(ctx&&!frame)frame=requestAnimationFrame(step)}
const radius=()=>width*.4
function draw(){
 if(!ctx||!names.length)return
 const box=canvas.clientWidth,ratio=Math.min(2,window.devicePixelRatio||1)
 if(!box)return
 width=box;height=canvas.clientHeight
 if(canvas.width!==Math.round(width*ratio)||canvas.height!==Math.round(height*ratio)){canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio)}
 const c=ctx,R=radius(),cx=width/2,cy=height/2,sc=Math.sin(center*rad),cc=Math.cos(center*rad),st=Math.sin(tilt*rad),ct=Math.cos(tilt*rad)
 const proj=([x,y,z])=>{const f=x*sc+z*cc;return [cx+R*(x*cc-z*sc),cy-R*(y*ct-f*st),f*ct+y*st]}
 c.setTransform(ratio,0,0,ratio,0,0);c.clearRect(0,0,width,height)
 const sea=c.createRadialGradient(cx-R*.4,cy-R*.45,R*.05,cx,cy,R)
 sea.addColorStop(0,'#1e5b74');sea.addColorStop(.76,'#102f4b');sea.addColorStop(1,'#0a223e')
 c.beginPath();c.arc(cx,cy,R,0,2*Math.PI);c.fillStyle=sea;c.fill();c.lineWidth=1;c.strokeStyle='#65aac4';c.stroke()
 // Three depths are enough for the edge to fade without changing style for every dot.
 for(const [from,to,alpha] of [[.02,.25,.35],[.25,.55,.65],[.55,2,1]]){
  c.globalAlpha=alpha;c.fillStyle='#77d9c8';c.beginPath()
  for(const p of land){const [x,y,z]=proj(p);if(z<=from||z>to)continue;const r=R*(.0032+.0042*z);c.moveTo(x+r,y);c.arc(x,y,r,0,2*Math.PI)}
  c.fill()
 }
 c.globalAlpha=1
 hit=pins.map((p,i)=>{const [x,y,z]=proj(p);return {x,y,z,i}}).filter(p=>p.z>.08).sort((a,b)=>b.z-a.z)
 const dot=(x,y,r,fill)=>{c.beginPath();c.arc(x,y,r,0,2*Math.PI);c.fillStyle=fill;c.fill();c.lineWidth=2;c.strokeStyle='#0b2643';c.stroke()}
 for(const p of hit)if(p.i!==sel)dot(p.x,p.y,5,'#fff')
 for(const s of spots[sel]){const [x,y,z]=proj(s);if(z>.08)dot(x,y,4.5,'#c4eb50')}
 const main=hit.find(p=>p.i===sel),taken=placeCard(main)
 if(main){dot(main.x,main.y,7,'#c4eb50');c.beginPath();c.arc(main.x,main.y,12,0,2*Math.PI);c.lineWidth=1.5;c.strokeStyle='#c4eb50';c.stroke()}
 // Names only where they fit: never over the card, another name or another point.
 c.font='600 12px Inter,Arial,sans-serif';c.textBaseline='middle'
 for(const p of hit){
  if(p.i===sel||p.z<.3)continue
  const w=c.measureText(names[p.i]).width+8
  for(const x of [p.x+8,p.x-8-w]){
   const b={l:x,r:x+w,t:p.y-9,b:p.y+9}
   if(b.l<2||b.r>width-2||taken.some(o=>b.l<o.r&&b.r>o.l&&b.t<o.b&&b.b>o.t)||hit.some(o=>o.i!==p.i&&o.x>b.l-5&&o.x<b.r+5&&o.y>b.t-3&&o.y<b.b+3))continue
   taken.push(b);c.lineWidth=3;c.strokeStyle='#0c213e';c.strokeText(names[p.i],x+4,p.y);c.fillStyle='#fff';c.fillText(names[p.i],x+4,p.y);break
  }
 }
}
function placeCard(p){
 card.style.opacity=p?Math.min(1,Math.max(0,(p.z-.2)*3)):0
 if(!p||p.z<=.2)return []
 const w=card.offsetWidth,h=card.offsetHeight,x=Math.max(0,Math.min(width-w,p.x-w/2)),under=p.y+20,y=under+h<=height?under:p.y-20-h>=0?p.y-20-h:Math.max(0,height-h)
 card.style.transform=`translate(${x}px,${y}px)`
 return [{l:x-4,r:x+w+4,t:y-4,b:y+h+4}]
}
function pick(e){const b=canvas.getBoundingClientRect(),x=e.clientX-b.left,y=e.clientY-b.top;let best=null,near=24;for(const p of hit){const d=Math.hypot(x-p.x,y-p.y);if(d<near){near=d;best=p}}return best}
canvas.onpointerdown=e=>{trip=spin=null;drag={x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,at:e.timeStamp,vx:0,vy:0};canvas.setPointerCapture(e.pointerId)}
canvas.onpointermove=e=>{
 if(!drag){canvas.style.cursor=pick(e)?'pointer':'';return}
 // The point under the finger stays under the finger.
 const k=1/(radius()*rad),dx=-(e.clientX-drag.x)*k,dy=(e.clientY-drag.y)*k,gap=Math.max(1,e.timeStamp-drag.at)
 center+=dx;tilt=limit(tilt+dy);drag.vx=.6*drag.vx+.4*dx/gap;drag.vy=.6*drag.vy+.4*dy/gap;drag.x=e.clientX;drag.y=e.clientY;drag.at=e.timeStamp;scheduleDraw()
}
canvas.onpointerup=e=>{
 if(!drag)return
 const d=drag,p=pick(e);drag=null
 if(Math.hypot(e.clientX-d.startX,e.clientY-d.startY)<7){if(p)showCountry(p.i)}
 else if(!calm?.matches&&e.timeStamp-d.at<80){spin={x:d.vx,y:d.vy};scheduleDraw()}
}
canvas.onpointercancel=()=>{drag=null}
picker.onchange=()=>showCountry(+picker.value)
$('previousCountry').onclick=()=>showCountry(sel-1);$('nextCountry').onclick=()=>showCountry(sel+1)
if(!seen)new IntersectionObserver((list,o)=>{if(list.some(x=>x.isIntersecting)){seen=true;o.disconnect();scheduleDraw()}},{threshold:.35}).observe(canvas)
if('ResizeObserver'in window)new ResizeObserver(()=>scheduleDraw()).observe(canvas)
document.fonts?.ready.then(()=>scheduleDraw())
if(portable){
 renderProposal(portable.model,{preview:true,qty:portable.qty})
}else if(inPreview){
 window.addEventListener('message',e=>{
  if(e.origin!==location.origin||e.source!==parent||e.data?.preview!==true||!e.data.model)return
  renderProposal(e.data.model,{preview:true})
 })
 if(parent!==window)parent.postMessage({previewReady:true},location.origin)
}else if(site){
 if(currentModel(site.model))renderProposal(site.model,{key:site.slug,version:site.version})
 else showError(410)
}else getProposal()
})()

if(!window.__ALTISSIA_PORTABLE__&&location.pathname!=='/preview.html'&&!window.__ALTISSIA_SITE__&&'serviceWorker'in navigator)navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).catch(()=>{})
