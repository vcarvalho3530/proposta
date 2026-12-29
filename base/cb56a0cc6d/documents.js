/* Versioned document settings and one PDF/HTML builder, used by Central and public proposal. */
(function(root){
'use strict'
const formats=['a4','executive','phone','deck','html']
const sections=['cover','institution','project','plan','continuity','platform','cases','budget','contact']
const defaults={formats:['a4'],sections:sections.slice()}
function normalize(value){
 const subset=(v,allowed,fallback)=>Array.isArray(v)?allowed.filter(k=>v.includes(k)):fallback.slice()
 return {formats:subset(value?.formats,formats,defaults.formats),sections:subset(value?.sections,sections,defaults.sections)}
}
function publicSnapshot(model){
 const cfg=normalize(model.documents),allowed=new Set(cfg.sections),s={}
 for(const key of ['lang','currency','timezone','validUntil'])if(typeof model[key]==='string')s[key]=model[key]
 const groups={institution:['org','short','country'],cover:['title'],project:['goal','scope'],continuity:['measure','decision'],contact:['seller','email','whatsapp','role','phone','agenda']}
 for(const [id,keys] of Object.entries(groups))if(allowed.has(id))for(const k of keys)if(typeof model[k]==='string')s[k]=model[k]
 s.simulation=model.simulation===true
 s.demo=allowed.has('platform')&&model.demo===true;s.cases=allowed.has('cases')&&model.cases===true
 s.steps=allowed.has('plan')&&Array.isArray(model.steps)?model.steps.filter(Array.isArray).map(a=>a.slice(0,4).map(x=>typeof x==='string'?x:'')):[]
 s.prices=allowed.has('budget')&&Array.isArray(model.prices)?model.prices.filter(p=>p&&Number.isSafeInteger(p.qty)&&p.qty>0&&Number.isFinite(p.total)&&p.total>0).map(({qty,total})=>({qty,total})):[]
 s.trial=false;s.documents={formats:cfg.formats.filter(x=>x!=='html'),sections:cfg.sections}
 return s
}
const mime={png:'image/png',jpeg:'image/jpeg',jpg:'image/jpeg',woff:'font/woff',mp4:'video/mp4',vtt:'text/vtt'}
const logo=window.__ALTISSIA_SITE__.base+'logo.png'
async function response(path){const r=await fetch(path,{cache:'no-store',credentials:'same-origin',redirect:'error'});if(!r.ok)throw Error('Arquivo não disponível.');return r}
async function dataAsset(path){const r=await response(path),blob=new Blob([await r.arrayBuffer()],{type:mime[path.split('.').pop()]||'application/octet-stream'});return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob)})}
const json=x=>JSON.stringify(x).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029')
async function buildHTML(model,selectedQty=null,htmlPath='/index.html'){
 const snapshot=publicSnapshot(model),s=snapshot
 let [html,css,doc,js]=await Promise.all([htmlPath,'/proposta.css','/documents.js','/proposta.js'].map(async p=>(await response(p)).text()))
 const base=[logo,'/altissia-6436fc44db2e.woff','/altissia-75aa88d051a7.woff',...(s.cases?['/altissia-5c023f062b18.jpeg','/altissia-977bcf546323.jpeg']:[])]
 const lang=s.lang==='es'?'es':'pt'
 const media=s.demo?['aula','idioma','nivel','noticias'].flatMap(k=>['/midia/'+k+'.jpg','/midia/'+lang+'-'+k+'.mp4','/midia/'+lang+'-'+k+'.vtt']):[]
 const files=Object.fromEntries(await Promise.all([...base,...media].map(async p=>[p,await dataAsset(p)])))
 for(const path of base){html=html.split(path).join(files[path]);css=css.split(path).join(files[path])}
 // Keep the structural hooks used by the shared renderer, but omit excluded static content.
 for(const id of ['platform','cases'])if(!s[id])html=html.replace(new RegExp(`<section\\b[^>]*\\bid="${id}"[^>]*>[\\s\\S]*?</section>`),`<section id="${id}" hidden></section>`)
 html=html.replace(/<link[^>]+(?:rel="(?:manifest|icon|apple-touch-icon)"|href="\/proposta\.css")[^>]*>/g,'')
 .replace(/<script\b[^>]*src="\/(?:proposta|documents)\.js"[^>]*><\/script>/g,'')
 .replace('</head>','<style>'+css+'</style><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data:; media-src data:; font-src data:; connect-src \'none\'; object-src \'none\'; form-action \'none\'; base-uri \'none\'"></head>')
 .replace('</body>','<script>window.__ALTISSIA_PORTABLE__='+json({model:s,qty:s.prices.some(x=>x.qty===selectedQty)?selectedQty:null,assets:files})+';\n'+(doc+';\n'+js).replace(/<\/script/gi,'<\\/script')+'</script></body>')
 return html
}
const SIZE={a4:[595.28,841.89,45,11],executive:[595.28,841.89,40,10],phone:[255.12,453.54,19,10.3],deck:[960,540,45,22]}
const textClean=s=>String(s??'').replace(/[\u00a0\u202f]/g,' ').replace(/[\u2000-\u200b]/g,' ').replace(/[\u2011\u2012\u2212]/g,'-').replace(/[\u2028\u2029]/g,'\n').replace(/[^\u0020-\u00ff\n\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026\u20ac]/g,'?')
const usableLink=s=>typeof s==='string'&&s.length<2048&&/^(https:\/\/[^\s]+|mailto:[^\s]+|tel:\+?\d{7,15})$/.test(s)&&!/[\u0000-\u001f]/.test(s)
async function renderPDF(lib,logoBytes,{format='a4',lang='pt',parts=[],notice=''}){
 if(!SIZE[format]||!Array.isArray(parts)||!parts.length)throw Error('Nenhuma seção disponível.')
 const [width,height,margin,body]=SIZE[format],{PDFDocument,StandardFonts,rgb,PDFName,PDFString}=lib
 const pdf=await PDFDocument.create(),regular=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold),mark=await pdf.embedPng(logoBytes)
 const navy=rgb(.063,.153,.271),green=rgb(0,.408,.369),muted=rgb(.2,.306,.4),line=rgb(.88,.91,.93)
 const max=width-margin*2,foot=margin+19,pages=[]
 // y = cursor, top = first usable line of the current page, open = section being drawn
 let page,y,top,open=null
 function addPage(){
  page=pdf.addPage([width,height]);pages.push(page);y=height-margin
  const mw=format==='phone'?61:84,mh=mw*mark.height/mark.width
  page.drawImage(mark,{x:margin,y:y-mh,width:mw,height:mh})
  y-=mh+10;page.drawLine({start:{x:margin,y},end:{x:width-margin,y},thickness:1.2,color:green});y-=18;top=y
 }
 function nextPage(){
  addPage()
  if(format!=='deck'||!open)return
  const title=open+(lang==='es'?' (continuación)':' (continuação)');open=null
  draw(title,{font:bold,size:body*1.2,color:green,after:10});open=title.replace(/ \([^)]*\)$/,'');top=y
 }
 const heightOf=(value,font,size,after)=>{const n=wrap(value,font,size).length;return n?n*size*1.35+after:0}
 const itemStyle=item=>{const primary=item.kind==='title',heading=item.kind==='heading',small=item.kind==='small';return {font:primary||heading?bold:regular,size:primary?body*1.35:heading?body*1.05:small?body*.88:body,after:heading?3:7}}
 const itemHeight=item=>{const s=itemStyle(item);return heightOf(item.text,s.font,s.size,s.after)}
 const partHeight=part=>(part.title?heightOf(part.title,bold,body*1.45,10):0)+(part.items||[]).reduce((n,item)=>n+itemHeight(item),0)
 function wrap(value,font,size){
  const arr=[];for(const paragraph of textClean(value).split('\n')){
   let row='';for(let word of paragraph.split(/\s+/).filter(Boolean)){
    if(font.widthOfTextAtSize(word,size)>max){const chunks=[];let chunk='';for(const char of word){if(chunk&&font.widthOfTextAtSize(chunk+char,size)>max){chunks.push(chunk);chunk=''}chunk+=char}if(chunk)chunks.push(chunk);if(row){arr.push(row);row=''}arr.push(...chunks.slice(0,-1));word=chunks[chunks.length-1]||''}
    const next=row?row+' '+word:word;if(row&&font.widthOfTextAtSize(next,size)>max){arr.push(row);row=word}else row=next
   }if(row)arr.push(row)
  }return arr
 }
 function draw(value,{size=body,font=regular,color=navy,url='',after=5,before=0}={}){
  const rows=wrap(value,font,size),step=size*1.35;if(!rows.length)return
  y-=before;let left=rows.length,room=0
  for(const row of rows){
   if(!room){
    room=Math.floor((y-foot)/step+1e-6)
    // Never leave a single line alone at the foot or at the head of a page.
    if(room<left&&y<top-1e-6){if(room<2||left-room===1&&room<3)room=0;else if(left-room===1)room--}
    else if(room<left&&left-room===1&&room>2)room--
    if(room<1){nextPage();room=Math.max(1,Math.floor((y-foot)/step+1e-6));if(left-room===1&&room>2)room--}
   }
   page.drawText(row,{x:margin,y:y-size,size,font,color});if(usableLink(url)){
    const uri=pdf.context.obj({Type:'Annot',Subtype:'Link',Rect:[margin,y-step,margin+font.widthOfTextAtSize(row,size),y],Border:[0,0,0],A:{Type:'Action',S:'URI',URI:PDFString.of(url)}})
    const ref=pdf.context.register(uri),existing=page.node.lookupMaybe(PDFName.of('Annots'),lib.PDFArray)
    if(existing)existing.push(ref);else page.node.set(PDFName.of('Annots'),pdf.context.obj([ref]))
   }y-=step;left--;room--;if(!room&&left)nextPage()
  }y-=after
 }
 addPage()
 if(notice)draw(notice,{size:body*.88,color:muted,after:10})
 let shared=0
 for(const [i,part] of parts.entries()){
  // Slides may hold two short sections; a longer one always starts on its own page.
  const join=format==='deck'&&i&&parts[i-1].id!=='cover'&&shared<1&&y-foot>=partHeight(part)+30
  open=null
  if(i&&(format==='deck'?!join:(format!=='executive'&&parts[i-1].id==='cover')||y<foot+body*6)){addPage();shared=0}else if(join)shared++
  if(part.id==='cover'&&format!=='executive'&&i===0)y=Math.min(y,height*.66)
  if(part.title)draw(part.title,{font:bold,size:part.id==='cover'?body*2.2:body*1.45,color:green,before:join?24:i?6:0,after:10})
  open=part.title||null
  for(const [n,item] of (part.items||[]).entries()){
   const heading=item.kind==='heading',small=item.kind==='small',next=part.items[n+1]
   if(heading){
    // A heading travels with its text whenever both fit on one page.
    const block=itemHeight(item)+(next&&next.kind!=='heading'?itemHeight(next)-itemStyle(next).after:0)
    if(y<top-1e-6&&(y<foot+body*3||block>y-foot&&block<=height-margin*2-90))nextPage()
   }
   draw(item.text,{...itemStyle(item),color:usableLink(item.url)?green:small?muted:navy,url:item.url||''})
  }
 }
 for(let i=0;i<pages.length;i++){
  const p=pages[i],size=format==='phone'?7.8:9
  p.drawLine({start:{x:margin,y:margin+9},end:{x:width-margin,y:margin+9},thickness:.6,color:line})
  p.drawText('Altissia',{x:margin,y:margin-3,size,font:bold,color:muted})
  const count=(lang==='es'?'Página ':'Página ')+(i+1)+' / '+pages.length
  p.drawText(count,{x:width-margin-regular.widthOfTextAtSize(count,size),y:margin-3,size,font:regular,color:muted})
 }
 pdf.setTitle(lang==='es'?'Propuesta Altissia':'Proposta Altissia');pdf.setAuthor('Altissia');if(notice)pdf.setSubject(notice)
 return pdf.save()
}
let pdfLoading
function loadPDFLib(){
 if(root.PDFLib)return Promise.resolve(root.PDFLib)
 if(!pdfLoading)pdfLoading=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=window.__ALTISSIA_SITE__.base+'pdf.js';s.onload=()=>root.PDFLib?resolve(root.PDFLib):reject(Error('Biblioteca PDF indisponível.'));s.onerror=()=>{pdfLoading=null;s.remove();reject(Error('Biblioteca PDF indisponível.'))};document.head.append(s)})
 return pdfLoading
}
function download(data,name,mime){
 const url=URL.createObjectURL(new Blob([data],{type:mime})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000)
}
async function savePDF(params,name){const [lib,r]=await Promise.all([loadPDFLib(),response(logo)]),bytes=await renderPDF(lib,new Uint8Array(await r.arrayBuffer()),params);download(bytes,name,'application/pdf')}
const api={normalize,formats,sections,publicSnapshot,buildHTML,renderPDF,savePDF,download,read:()=>normalize(undefined),fill:()=>{}}
if(typeof module==='object'&&module.exports)module.exports=api
root.AltissiaDocuments=api
})(typeof window==='object'?window:globalThis)
