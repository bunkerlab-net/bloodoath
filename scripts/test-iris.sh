#!/usr/bin/env bash
# Run after scripts/build-iris.sh. With IRIS_URL every request goes to the real demo.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .tmp/iris
profile=$(mktemp -d)
chrome=${CHROMIUM:-$(command -v chromium || command -v google-chrome || command -v brave)}
exec {said}< <(exec "$chrome" --user-data-dir="$profile" --headless --disable-gpu --disable-background-networking --disable-extensions --no-first-run --remote-debugging-port=0 about:blank 2>&1)
pid=$!
trap 'kill "$pid" 2>/dev/null || :; wait "$pid" 2>/dev/null || :; rm -rf "$profile"' EXIT
# Chromium says when it listens. The first start on a cold machine takes a while.
port=
while IFS= read -r -t 30 -u "$said" line; do
  echo "$line" >>"$profile/log"
  if [[ $line =~ ^DevTools\ listening\ on\ ws://127\.0\.0\.1:([0-9]+)/ ]]; then port=${BASH_REMATCH[1]}; break; fi
done
if [[ -z $port ]]; then echo "Chromium did not start" >&2; cat "$profile/log" >&2; exit 1; fi
cat <&"$said" >>"$profile/log" &
node --input-type=module - "$port" <<'CDP'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {readFileSync,writeFileSync} from 'node:fs'
import {once} from 'node:events'

const mime = {html:'text/html',wasm:'application/wasm',js:'text/javascript',wgsl:'text/plain'}
const server = createServer((req,res)=>{
  const file = req.url === '/' ? 'index.html' : req.url.slice(1)
  if(!/^[a-z]+\.(wasm|js|html|wgsl)$/.test(file)){res.writeHead(204); res.end(); return}
  res.setHeader('Content-Type',mime[file.split('.')[1]])
  res.end(readFileSync('target/iris/'+file))
})
const live=Boolean(process.env.IRIS_URL)
if(!live){
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
}
const url=process.env.IRIS_URL || 'http://localhost:'+server.address().port
const debug=async path=>(await fetch(`http://127.0.0.1:${process.argv[2]}/json/${path}`)).json()
let ws
let invitationRequest
let seq=0, width, keys, name, calls=[]
const pending=new Map(), errors=[]
function send(method,params={}) {
  return new Promise((resolve,reject)=>{
    pending.set(++seq,{resolve,reject})
    ws.send(JSON.stringify({id:seq,method,params}))
  })
}
const issuer='Faber College', format='SD-JWT VC', title='University degree'
const degree={name:'degree',label:'Degree',kind:'text',sample:'Biology',is_suggested:true}
const course={id:'diploma',title,about:'A degree from Faber College.',format,ways:['openid','didcomm'],claims:[degree],can_be_revoked:true}
const question={id:'study',title:'Do you have a degree?',about:'Check a graduate’s degree.',languages:['dcql','pex'],ways:['openid'],claims:[degree,{name:'name',label:'Given name',is_suggested:false}],proves:[]}
const claim={name:'degree',label:'Degree',value:degree.sample}
const card={id:'credential',shelf:'sd',format,title,issuer,claims:[claim],status:'valid'}
const request={verifier:'Acme',is_verified:true,purpose:'Confirm a graduate’s qualification.',can_answer:true,asks:[{id:'a',title:'Degree',is_needed:true,options:[{...card,shows:[claim],proves:[]}]}]}
let cards,offers,requests,dids
let messages
const requestLink='openid4vp:request?request_uri=https://acme.example/'+('q'.repeat(240))
const peer={id:'peer',name:'Faber College',version:'v2',state:'connected',is_ready:true,created_at:1700000000000}
function api(path,b) {
  switch(path) {
    case 'me': return name?{name}:{error:'no_wallet',message:'Open a wallet first.'}
    case 'visit': name=b.name; return
    case 'leave': name=''; return
    case 'wallet/cards': return {cards}
    case 'wallet/waiting': return {waiting:[]}
    case 'wallet/inbox': return {items:[]}
    case 'wallet/refresh': assert.equal(b.id,card.id); card.status='valid'; return card
    case 'wallet/read':
      if(b.text===requestLink)return {kind:'request',request}
      assert.equal(b.text,'openid-credential-offer:degree')
      return {kind:'offer',offer:{issuer,credentials:[{title,format}],asks_first:false}}
    case 'wallet/accept-offer':
      assert.equal(b.text,offers[0].link)
      cards=[card]; card.status='unknown'; offers[0].state='accepted'; offers[0].can_revoke=true; return {cards,waiting:0}
    case 'wallet/answer-request':
      assert.deepEqual(b,{text:requests[0].link,picks:[{ask:'a',shelf:'sd',id:card.id}]})
      if(card.status==='revoked'){
        Object.assign(requests[0],{state:'refused',message:'The college revoked this diploma.',checks:[{name:'Status',is_passed:false}]})
        return {is_accepted:false,message:requests[0].message}
      }
      Object.assign(requests[0],{state:'verified',claims:[claim],checks:[{name:'Signature',is_passed:true},{name:'Status',is_passed:true}]})
      return {is_accepted:true,message:'The degree matches.'}
    case 'offices': return {offices:[{id:'faber',name:issuer,did:'did:web:faber'},{id:'acme',name:'Acme',did:'did:web:acme'}]}
    case 'faber/catalog': return {credentials:[course]}
    case 'faber/offers': return {offers}
    case 'faber/revoke':
      assert.equal(b.id,offers[0].id); card.status='revoked'
      Object.assign(offers[0],{state:'revoked',can_revoke:false}); return
    case 'faber/offer':
      assert.deepEqual(b,{credential:'diploma',claims:{degree:'Biology'},way:'openid',flow:'code-in-link',has_code:false,is_deferred:false})
      offers=[{id:'offer',title,way:b.way,link:'openid-credential-offer:degree',state:'offered',can_approve:false,can_revoke:false,created_at:1700000000000}]
      return {id:'offer',link:offers[0].link}
    case 'acme/catalog': return {questions:[question]}
    case 'acme/requests': return {requests}
    case 'acme/ask':
      assert.deepEqual(b,{question:'study',claims:['degree'],way:'openid',language:'dcql'})
      requests=[{...b,id:'request',title:question.title,link:requestLink,state:'asked',checks:[],claims:[],created_at:1700000000000}]
      return {id:'request',link:requests[0].link}
    case 'connections': return {connections:[peer]}
    case 'connections/invite': assert.deepEqual(b,{version:'v1',protocol:'connections'}); return {link:'https://example.org/?oob=invitation'}
    case 'connections/talk':
      assert.equal(b.id,peer.id)
      return {messages,questions:[{id:'q',is_mine:false,text:'Are you attending?',answers:['Yes','No']}],calls:[{id:'r',is_mine:false,method:'echo',params:'{}'}],menu:{title:'Support',about:'How can we help?',options:[{name:'help',title:'Get help',about:'Ask for help'}]}}
    case 'connections/write': assert.equal(b.text,'Hello'); messages.push({...b,is_mine:true,sent_at:1700000000000}); return
    case 'connections/answer': assert.deepEqual(b,{question:'q',text:'Yes'}); return
    case 'connections/menu/pick': assert.deepEqual(b,{id:'peer',name:'help'}); return
    case 'connections/mediate': assert.equal(b.id,'peer'); return
    case 'dids': return {dids}
    case 'dids/create': assert.equal(b.method,'key'); dids.push({did:'did:key:demo'}); return {didState:dids[0]}
    case 'dids/resolve': return {didDocument:{id:b.id,verificationMethod:[]}}
    default: throw Error('Unhandled '+path)
  }
}
async function route({requestId,request}) {
  const path=new URL(request.url).pathname.slice('/demo/api/'.length)
  if(path==='wallet/inbox' && card.status==='revoked'){
    await send('Fetch.fulfillRequest',{requestId,responseCode:404,body:''})
    return
  }
  const result=api(path,JSON.parse(request.postData||'{}'))
  await send('Fetch.fulfillRequest',{requestId,responseCode:result===undefined?204:result.error?401:200,responseHeaders:[{name:'Content-Type',value:'application/json'}],body:Buffer.from(JSON.stringify(result)||'').toString('base64')})
}
async function attach(endpoint){
  const socket=new WebSocket(endpoint)
  await once(socket,'open')
  socket.onmessage=({data})=>{
  const {id,result,error,method,params}=JSON.parse(data)
  if(id){const p=pending.get(id);pending.delete(id); if(error)p.reject(Error(error.message)); else p.resolve(result)}
  if(method==='Fetch.requestPaused') route(params).catch(e=>errors.push(e.stack))
  if(method==='Network.requestWillBeSent'){
    const path=new URL(params.request.url).pathname
    if(path.startsWith('/demo/api/')) calls.push(path.slice('/demo/api/'.length))
    if(path.endsWith('/acme/ask')) assert.deepEqual(JSON.parse(params.request.postData).claims,['degree'])
  }
  if(method==='Runtime.exceptionThrown' || (method==='Runtime.consoleAPICalled' && params.type==='error')) errors.push(JSON.stringify(params))
  if(method==='Network.responseReceived' && params.response.url.endsWith('/demo/api/connections/invite')) invitationRequest=params.requestId
}
  return socket
}
const browser=await attach((await debug('version')).webSocketDebuggerUrl)
const first=await attach((await debug('list')).find(t=>t.type==='page').webSocketDebuggerUrl)
async function setup(socket){
  ws=socket
  for(const domain of ['Page','Runtime','Network']) await send(domain+'.enable')
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:keys?'reduce':'no-preference'}]})
  if(!live) await send('Page.addScriptToEvaluateOnNewDocument',{source:`
    window.irisFrames=[]
    // The host repaints synchronously in its pointer and wheel handlers.
    let start
    for (const type of ['pointermove','wheel']) {
      window.addEventListener(type,()=>{start=performance.now()},true)
      window.addEventListener(type,()=>{irisFrames.push(performance.now()-start)})
    }
  `})
  if(!live) await send('Fetch.enable',{patterns:[{urlPattern:'*/demo/api/*'}]})
}
await setup(first)
const evaluate=async expression=>(await send('Runtime.evaluate',{expression,returnByValue:true})).result.value
// Until the browser has painted twice, so that a change is on the screen.
const painted=()=>send('Runtime.evaluate',{expression:'new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))',awaitPromise:true})
async function shot(name){
  // Until the picture stands still.
  let data='',last
  for(let i=0;i<120 && data!==last;i++){
    await painted()
    last=data
    data=(await send('Page.captureScreenshot')).data
  }
  assert.equal(data,last,'The page never stands still: '+name)
  writeFileSync(`.tmp/iris/${live?'live-':''}${name}-${width}.png`,Buffer.from(data,'base64'))
}
async function controls(){
  const error=await evaluate('document.querySelector("#error")?.textContent')
  if(error)errors.push(error)
  assert.deepEqual(errors,[])
  const list=await evaluate(`Array.from(document.querySelectorAll('#access button,#access input')).map(e=>{
    const {x,y,width:w,height:h}=e.getBoundingClientRect();
    return {role:e.role||(e.tagName==='INPUT'?'textbox':'button'),name:e.ariaLabel,checked:e.ariaChecked,focus:e===document.activeElement,x:x+w/2,y:y+h/2,h}
  })`)
  const names=new Set()
  for(const c of list){
    assert(c.name,'Control without name')
    assert(!names.has(c.name),'Duplicate control: '+c.name)
    names.add(c.name)
    if(c.role==='switch')assert(['true','false'].includes(c.checked),`Missing state: ${c.name}`)
  }
  return list
}
async function key(key){
  for(const type of ['keyDown','keyUp']) await send('Input.dispatchKeyEvent',{type,key,code:key,windowsVirtualKeyCode:{Tab:9,Enter:13,PageDown:34,PageUp:33,Escape:27}[key]})
}
const reading=()=>evaluate('document.getElementById("reading")?.textContent || ""')
const matches=(actual,want)=>typeof want==='string'?actual===want:want.test(actual)
async function scroll(down){
  if(keys){await key('Escape'); await key(down?'PageDown':'PageUp')}
  else await send('Input.dispatchMouseEvent',{type:'mouseWheel',x:width/2,y:440,deltaX:0,deltaY:down?460:-460})
  await painted()
}
async function locate(name,role='button'){
  let list
  for(let i=0;i<135;i++){
    list=await controls()
    const c=list.find(c=>matches(c.name,name) && c.role===role && c.h>=24)
    if(c)return c
    if(i%13===12) await scroll(i<65)
    await painted()
  }
  throw Error(`Missing ${role} ${name}: ${list.map(c=>c.name)}; recent calls ${calls.slice(-15)}`)
}
async function use(name,role='button'){
  const c=await locate(name,role)
  if(keys){
    for(let i=0;i<48;i++){
      if((await controls()).some(a=>a.name===c.name && a.role===role && a.focus)){
        if(role!=='textbox')await key('Enter')
        return
      }
      await key('Tab')
    }
    throw Error('Cannot tab to '+name)
  }
  for(const type of ['mouseMoved','mousePressed','mouseReleased']) await send('Input.dispatchMouseEvent',{type,x:c.x,y:c.y,button:'left',clickCount:1})
}
async function choose(name){
  const c=await locate(name,'switch')
  if(c.checked==='false')await use(name,'switch')
  assert.equal((await locate(c.name,'switch')).checked,'true')
}
async function expectText(pattern){
  const end=Date.now()+10_000
  while(Date.now()<end){
    if(pattern.test(await reading()))return
    await controls()
    await painted()
  }
  throw Error('Missing text: '+pattern)
}
async function fill(name,text){await use(name,'textbox'); await send('Input.insertText',{text})}
async function go(name){
  await use('Menu')
  await use(name)
}
async function visit(person){
  await send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:false})
  await send('Page.navigate',{url:url+'/'})
  await locate('Open a wallet')
  if(person==='Alice')await shot('welcome')
  await fill('Your name',person)
  await key('Enter')
  await locate('Get a credential')
  if(person==='Alice')await shot('empty')
}
async function present(refused){
  await locate('Ask: Do you have a degree?')
  if(!refused)await shot('acme')
  await use('Ask: Do you have a degree?')
  assert.equal((await locate('Degree','switch')).checked,'true')
  assert.equal((await locate('Given name','switch')).checked,'false')
  await shot('claims')
  await use('Create request')
  await locate('Open in my wallet')
  await shot('request')
  await use('Open in my wallet')
  await choose(/^Use University degree/)
  assert.doesNotMatch(await reading(),/Erika|Mustermann/)
  await shot('consent')
  await use('Share selected details')
  await locate(/^View University degree/)
  await expectText(refused?/Proof refused/:/Verified/)
  if(refused)await shot('wallet-refusal')
  await go('Acme')
  await choose('Requests')
  await expectText(refused?/Failed:/:/Passed:/)
  assert.doesNotMatch(await reading(),/Erika|Mustermann/)
  await shot(refused?'refused':'verified')
}
async function transcript(){
  await go('Faber College')
  await use('Offer Transcript of records')
  await choose('Ask for proof first')
  await use('Create offer')
  await use('Open in my wallet')
  await use('Review request')
  await choose(/^Use University degree/)
  await shot('transcript-proof')
  await use('Share selected details')
  await locate(/^View Transcript of records/)
}
async function issuanceOptions(){
  await go('Faber College')
  await use('Offer University degree')
  await choose('Require a transaction code')
  await use('Create offer')
  await locate('Open in my wallet')
  const code=(await reading()).match(/Transaction code: (\d{6})/)?.[1]
  assert(code,'Expected a six-digit code')
  await use('Open in my wallet')
  await fill('Transaction code',code)
  await use('Accept offer')
  await expectText(/Saved to your wallet/)
  await go('Faber College')
  await use('Offer University degree')
  await choose('Wait for my approval')
  await use('Create offer')
  await use('Open in my wallet')
  await use('Accept offer')
  await expectText(/Waiting for the issuer/)
  await go('Faber College')
  await choose('Offers')
  await use(/^Approve University degree/)
  await expectText(/Offer approved/)
  await go('Wallet')
  // The issuer has a clock of its own, and gives nothing before its second is over. So the wallet asks until then.
  const end=Date.now()+10_000
  while(Date.now()<end){
    await use(/^Check .*approval/)
    await expectText(/Saved to your wallet|Waiting for the issuer/)
    if(/Saved to your wallet/.test(await reading()))break
  }
  await expectText(/Saved to your wallet/)
  await shot('batch')
}
async function focus(socket){
  ws=socket
  await send('Page.bringToFront')
}
async function chat(){
  ws=browser
  const {browserContextId}=await send('Target.createBrowserContext')
  const {targetId}=await send('Target.createTarget',{url:'about:blank',browserContextId})
  const second=await attach((await debug('list')).find(t=>t.id===targetId).webSocketDebuggerUrl)
  await setup(second)
  await visit('Bob')
  for(const version of ['v1','v2']){
    await focus(first); await go('Connections')
    await use('Invite someone'); await choose('DIDComm '+version); await use('Create invitation')
    await locate('Copy invitation')
    const response=await send('Network.getResponseBody',{requestId:invitationRequest})
    const {link}=JSON.parse(response.body)
    assert(link?.startsWith('http'),'No invitation in response')
    await focus(second); await go('Connections')
    await fill('Invitation link',link); await use('Accept invitation')
    await locate(new RegExp('^Talk to .* / '+version))
    await shot('connections')
    await use(new RegExp('^Talk to .* / '+version))
    await fill('Message','Hello Alice '+version); await use('Send message')
    await expectText(new RegExp('Hello Alice '+version))
    await focus(first); await use('Back to connections')
    await use(new RegExp('^Talk to .* / '+version))
    await expectText(new RegExp('Hello Alice '+version))
    await fill('Message','Hello Bob '+version); await use('Send message')
    await expectText(new RegExp('Hello Bob '+version))
    await shot('chat-'+version)
    await focus(second); await expectText(new RegExp('Hello Bob '+version))
  }
  ws=browser
  await send('Target.disposeBrowserContext',{browserContextId})
  await focus(first)
}
async function frameCost(){
  cards=Array.from({length:30},(_,i)=>({...card,id:'card-'+i,status:i===2?'revoked':'valid'}))
  await go('Wallet')
  const one=await locate('View University degree (1)')
  const two=await locate('View University degree (2)')
  await shot('thirty')
  await evaluate('window.irisFrames.length=0')
  for(let i=0;i<25;i++){
    const {x,y}=i%2?one:two
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y})
    await painted()
  }
  await shot('hover')
  for(let i=0;i<10;i++){
    await send('Input.dispatchMouseEvent',{type:'mouseWheel',x:Math.round(width*.65),y:450,deltaX:0,deltaY:64})
    await painted()
  }
  const times=await evaluate('window.irisFrames.slice()')
  times.sort((a,b)=>a-b)
  assert(times.length>=10)
  console.log('30 cards, pointer and scroll event through host paint (ms)', {samples:times.length,median:times[Math.floor(times.length/2)],p95:times[Math.floor(times.length*.95)]})
}
async function test(){
  name=''; calls=[]; cards=[]; offers=[]; requests=[]
  messages=[]; dids=[]; card.status='valid'
  await visit('Alice')
  await use('Menu'); await locate('Close'); await shot('navigation'); await use('Close')
  await use('Get a credential')
  await locate('Offer University degree'); await shot('faber')
  await use('Offer University degree')
  await locate('Degree','textbox'); await shot('offer-form')
  await use('Degree','textbox'); await key('Enter')
  await locate('Open in my wallet'); await shot('offer')
  await use('Open in my wallet'); await use('Accept offer')
  await locate('View University degree'); await shot('wallet')
  await use('View University degree'); await locate('Check status')
  assert.equal(calls.filter(p=>p==='wallet/refresh').length,1)
  await shot('credential')
  await use('Back to wallet'); await use('Show proof to Acme')
  await present(false)
  if(live)await transcript()
  await go('Faber College'); await choose('Offers')
  await use(/^× +Revoke University degree/); await use('Confirm')
  await expectText(/Credential revoked/)
  await go('Acme'); await present(true)
  if(live)await issuanceOptions()
  // The browser still has the wallet after a reload.
  await send('Page.reload'); await locate(/^View University degree/)
  if(!live)await frameCost()
  await go('DIDs'); await locate('New DID'); await shot('dids')
  await use('New DID'); await use('Create DID'); await locate('Copy JSON')
  await shot('document')
  await use('Back to identifiers'); await locate(/^View document/); await shot('identifiers')
  if(live)await chat()
  else {
    await go('Connections'); await locate(/^Talk to/); await shot('connections')
    await use('Invite someone'); await choose('DIDComm v1'); await choose('Connections 1.0'); await use('Create invitation')
    await locate('Copy invitation'); await use('Back to connections'); await use(/^Talk to/)
    await fill('Message','Hello'); await key('Enter'); await locate('Send message')
    assert.equal(messages[0].text,'Hello'); await shot('chat')
    await choose('Questions'); await use('Answer 1: Yes'); await choose('Action menu'); await use('Choose Get help')
    await choose('Remote calls'); await locate('Send call')
    await choose('Delivery and connection'); await use('Request mediation')
    await locate(/^× +End connection/)
    assert(calls.includes('connections/mediate'))
  }
  await use('Menu'); await use(/^× +Delete my wallet/); await use('Confirm')
  await locate('Open a wallet')
  await send('Page.reload'); await locate('Open a wallet')
}
try {
  for(width of (process.env.IRIS_WIDTH?[+process.env.IRIS_WIDTH]:[390,1280]))
    for(keys of (process.env.IRIS_INPUT?[process.env.IRIS_INPUT==='keys']:[false,true])) {
      await test()
      console.log(width,keys?'keyboard':'pointer','passed')
    }
  assert.deepEqual(errors,[])
} catch(e){await shot('failure');throw e}
finally{ws=browser;await send('Browser.close');server.close()}
CDP
