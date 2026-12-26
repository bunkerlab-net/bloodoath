#!/usr/bin/env bash
# Run after scripts/build-iris.sh. With IRIS_URL every request goes to the real demo.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .tmp/iris
profile=$(mktemp -d)
chrome=${CHROMIUM:-$(command -v chromium || command -v google-chrome || command -v brave)}
"$chrome" --user-data-dir="$profile" --headless --disable-gpu --disable-background-networking --disable-extensions --no-first-run --remote-debugging-port=0 about:blank >"$profile/log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || :; wait "$pid" || :; rm -rf "$profile"' EXIT
# The first start on a cold machine takes a while.
for _ in {1..600}; do [[ -s "$profile/DevToolsActivePort" ]] && break; sleep 0.05; done
if [[ ! -s "$profile/DevToolsActivePort" ]]; then echo "Chromium did not start" >&2; cat "$profile/log" >&2; exit 1; fi
node --input-type=module - "$(head -1 "$profile/DevToolsActivePort")" <<'CDP'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createServer} from 'node:http'
import {readFileSync,writeFileSync} from 'node:fs'
import {once} from 'node:events'
import {setTimeout as delay} from 'node:timers/promises'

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
let seq=0, width, keys, signed, username, passkeys, calls=[]
const pending=new Map(), errors=[]
function send(method,params={}) {
  return new Promise((resolve,reject)=>{
    pending.set(++seq,{resolve,reject})
    ws.send(JSON.stringify({id:seq,method,params}))
  })
}
const me=()=>({person:{id:'a',username,name:'Alice',is_admin:true,is_disabled:false,created_at:1700000000000},passkeys,sessions:[{is_this:true,seen_at:1700000000000,created_at:1700000000000}]})
const issuer='Faber College', format='SD-JWT VC', title='University degree'
const degree={name:'degree',label:'Degree',kind:'text',sample:'Biology',is_suggested:true}
const course={id:'diploma',title,about:'A degree from Faber College.',format,ways:['openid','didcomm'],claims:[degree],can_be_revoked:true}
const question={id:'study',title:'Do you have a degree?',about:'Check a graduate’s degree.',languages:['dcql','pex'],ways:['openid'],claims:[degree,{name:'name',label:'Given name',is_suggested:false}],proves:[]}
const claim={name:'degree',label:'Degree',value:degree.sample}
const card={id:'credential',shelf:'sd',format,title,issuer,claims:[claim],status:'valid'}
const request={verifier:'Acme',is_verified:true,purpose:'Confirm a graduate’s qualification.',can_answer:true,asks:[{id:'a',title:'Degree',is_needed:true,options:[{...card,shows:[claim],proves:[]}]}]}
let cards,offers,requests,dids
let messages
let disabled
const requestLink='openid4vp:request?request_uri=https://acme.example/'+('q'.repeat(240))
const peer={id:'peer',name:'Faber College',version:'v2',state:'connected',is_ready:true,created_at:1700000000000}
function api(path,b) {
  switch(path) {
    case 'me': return signed?me():{error:'signed_out',message:'Sign in first.'}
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
    case 'sign-up/start': username=b.username; return create()
    case 'passkeys/start': return create()
    case 'sign-up/finish': case 'passkeys/finish':
      assert(b.answer.response.attestationObject); signed=true; passkeys.push({id:b.answer.id,label:b.label,created_at:1700000000000,used_at:0,has_backup:false}); return
    case 'sign-out': signed=false; return
    case 'sign-in/start': return {challenge:'AAAAAAAAAAAAAAAAAAAAAA',userVerification:'required'}
    case 'sign-in/finish': assert(b.answer.response.signature); signed=true; return
    case 'passkeys/remove': passkeys=passkeys.filter(k=>k.id!==b.id); return
    case 'people': return {people:[{id:'b',username:'bob',name:'Bob',is_admin:false,is_disabled:disabled}]}
    case 'people/disable': assert.equal(b.id,'b'); disabled=true; return
    case 'dids': return {dids}
    case 'dids/create': assert.equal(b.method,'key'); dids.push({did:'did:key:demo'}); return {didState:dids[0]}
    case 'dids/resolve': return {didDocument:{id:b.id,verificationMethod:[]}}
    default: throw Error('Unhandled '+path)
  }
}
function create(){return {challenge:'AAAAAAAAAAAAAAAAAAAAAA',rp:{name:'Oath'},user:{id:Buffer.from(username).toString('base64url'),name:username,displayName:'Alice'},pubKeyCredParams:[{type:'public-key',alg:-7}],authenticatorSelection:{residentKey:'required',userVerification:'required'}}}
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
  for(const domain of ['Page','Runtime','WebAuthn','Network']) await send(domain+'.enable')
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
async function shot(name){
  await delay(260)
  const {data}=await send('Page.captureScreenshot')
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
  await delay(60)
}
async function locate(name,role='button'){
  let list
  for(let i=0;i<135;i++){
    list=await controls()
    const c=list.find(c=>matches(c.name,name) && c.role===role && c.h>=24)
    if(c)return c
    if(i%13===12) await scroll(i<65)
    await delay(30)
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
  for(let i=0;i<100;i++){
    if(pattern.test(await reading()))return
    await controls()
    await delay(60)
  }
  throw Error('Missing text: '+pattern)
}
async function fill(name,text){await use(name,'textbox'); await send('Input.insertText',{text})}
const authenticator=()=>send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',ctap2Version:'ctap2_1',transport:'internal',hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}})
async function go(name){
  await use('Menu')
  await use(name)
}
async function register(person){
  const {authenticatorId}=await authenticator()
  await send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:false})
  let start=url+'/'
  if(live && process.env.IRIS_COMPOSE && person==='Alice'){
    const link=execFileSync('docker',['compose','-p',process.env.IRIS_COMPOSE,'exec','-T','demo-1','oath-demo','invite-admin'],{encoding:'utf8'}).trim()
    if(!link.startsWith(start+'#enroll='))throw Error('Expected an enrollment link for this local demo')
    start=link
  }
  await send('Page.navigate',{url:start})
  await locate('Register with a passkey')
  await delay(160)
  if(person==='Alice')await shot('welcome')
  await fill('Username',person.toLowerCase()+Date.now())
  await fill('Display name (optional)',person)
  await use('Register with a passkey')
  await locate('Get a credential')
  if(person==='Alice')await shot('empty')
  return authenticatorId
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
  for(let attempt=0;attempt<5;attempt++){
    await use(/^Check .*approval/)
    await expectText(/Saved to your wallet|Waiting for the issuer/)
    if(/Saved to your wallet/.test(await reading()))break
    await delay(1500)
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
  await register('Bob')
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
    await delay(18)
  }
  await shot('hover')
  for(let i=0;i<10;i++){
    await send('Input.dispatchMouseEvent',{type:'mouseWheel',x:Math.round(width*.65),y:450,deltaX:0,deltaY:64})
    await delay(24)
  }
  const times=await evaluate('window.irisFrames.slice()')
  times.sort((a,b)=>a-b)
  assert(times.length>=10)
  console.log('30 cards, pointer and scroll event through host paint (ms)', {samples:times.length,median:times[Math.floor(times.length/2)],p95:times[Math.floor(times.length*.95)]})
}
async function test(){
  signed=false; passkeys=[]; calls=[]; cards=[]; offers=[]; requests=[]
  messages=[]; dids=[]; disabled=false; card.status='valid'
  let authenticatorId=await register('Alice')
  await use('Menu'); await locate('Close'); await shot('navigation'); await use('Close')
  await use('Get a credential')
  await locate('Offer University degree'); await shot('faber')
  await use('Offer University degree')
  await locate('Degree','textbox'); await shot('offer-form')
  await use('Create offer')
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
  await go('Account'); await locate('Add a passkey'); await shot('account')
  await go('Sign out'); await use('Sign in'); await locate(/^View University degree/)
  await go('Account')
  await send('WebAuthn.removeVirtualAuthenticator',{authenticatorId})
  ;({authenticatorId}=await authenticator())
  await fill('Passkey name','Second device'); await use('Add a passkey')
  await use(/^× +Remove My passkey/); await use('Confirm')
  await locate('Add a passkey')
  assert(calls.includes('passkeys/remove'))
  if(!live){
    await go('People'); await locate('Manage @bob'); await shot('people')
    await use('Manage @bob'); await use('Disable account'); await locate('Enable account')
    await frameCost()
  } else if(process.env.IRIS_COMPOSE){
    await go('People'); await locate(/^Manage @/); await shot('people')
  }
  await go('DIDs'); await locate('New DID'); await shot('dids')
  await use('New DID'); await use('Create DID'); await locate('Copy JSON')
  await shot('document')
  await use('Back to identifiers'); await locate(/^View document/); await shot('identifiers')
  if(live)await chat()
  else {
    await go('Connections'); await locate(/^Talk to/); await shot('connections')
    await use('Invite someone'); await choose('DIDComm v1'); await choose('Connections 1.0'); await use('Create invitation')
    await locate('Copy invitation'); await use('Back to connections'); await use(/^Talk to/)
    await fill('Message','Hello'); await use('Send message'); await locate('Send message')
    assert.equal(messages[0].text,'Hello'); await shot('chat')
    await choose('Questions'); await use('Answer 1: Yes'); await choose('Action menu'); await use('Choose Get help')
    await choose('Remote calls'); await locate('Send call')
    await choose('Delivery and connection'); await use('Request mediation')
    await locate(/^× +End connection/)
    assert(calls.includes('connections/mediate'))
  }
  await go('Sign out'); await locate('Register with a passkey')
  await send('WebAuthn.removeVirtualAuthenticator',{authenticatorId})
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
