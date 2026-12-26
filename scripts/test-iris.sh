#!/usr/bin/env bash
# Run after scripts/build-iris.sh. Set IRIS_URL to exercise live accounts and DIDs.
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
server.listen(0,'127.0.0.1')
await once(server,'listening')
const url = process.env.IRIS_URL || 'http://localhost:'+server.address().port
const targets = await (await fetch(`http://127.0.0.1:${process.argv[2]}/json/list`)).json()
const ws = new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl)
await once(ws,'open')
let seq=0, width, keys, signed, username, passkeys, calls=[]
const pending=new Map(), errors=[]
function send(method,params={}) {
  return new Promise((resolve,reject)=>{
    pending.set(++seq,{resolve,reject})
    ws.send(JSON.stringify({id:seq,method,params}))
  })
}
const me=()=>({person:{id:'a',username,name:'Alice',is_admin:true,is_disabled:false,created_at:1700000000000},passkeys,sessions:[{is_this:true,seen_at:1700000000000,created_at:1700000000000}]})
const issuer='Faber College', format='SD-JWT VC', title='College diploma'
const degree={name:'degree',label:'Degree',kind:'text',sample:'Biology'}
const course={id:'diploma',title,about:'A degree from Faber College.',format,ways:['openid','didcomm'],claims:[degree],can_be_revoked:true}
const question={id:'study',title:'What did you study?',about:'Check a graduate’s degree.',languages:['dcql','pex'],ways:['openid'],claims:[degree],proves:[]}
const claim={name:'degree',label:'Degree',value:degree.sample}
const card={id:'credential',shelf:'sd',format,title,issuer,claims:[claim],status:'valid'}
const request={verifier:'Acme',is_verified:true,purpose:'Confirm a graduate’s qualification.',can_answer:true,asks:[{id:'a',title:'Degree',is_needed:true,options:[{...card,shows:[claim],proves:[]}]}]}
let cards,offers,requests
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
    case 'wallet/read':
      if(b.text===requestLink)return {kind:'request',request}
      assert.equal(b.text,'openid-credential-offer:degree')
      return {kind:'offer',offer:{issuer,credentials:[{title,format}],asks_first:false}}
    case 'wallet/accept-offer':
      assert.equal(b.text,offers[0].link)
      cards=[card]; offers[0].state='accepted'; offers[0].can_revoke=true; return {cards,waiting:0}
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
    case 'dids': return {dids:[]}
    case 'dids/create': assert.equal(b.method,'key'); return {didState:{did:'did:key:demo'}}
    case 'dids/resolve': return {didDocument:{id:b.id,verificationMethod:[]}}
    default: throw Error('Unhandled '+path)
  }
}
function create(){return {challenge:'AAAAAAAAAAAAAAAAAAAAAA',rp:{name:'Oath'},user:{id:Buffer.from(username).toString('base64url'),name:username,displayName:'Alice'},pubKeyCredParams:[{type:'public-key',alg:-7}],authenticatorSelection:{residentKey:'required',userVerification:'required'}}}
async function route({requestId,request}) {
  const path=new URL(request.url).pathname.slice('/demo/api/'.length)
  calls.push(path)
  if(process.env.IRIS_URL && /^(me|link|sign-|passkeys|people|return|dids)/.test(path)) return send('Fetch.continueRequest',{requestId})
  const result=api(path,JSON.parse(request.postData||'{}'))
  await send('Fetch.fulfillRequest',{requestId,responseCode:result===undefined?204:result.error?401:200,responseHeaders:[{name:'Content-Type',value:'application/json'}],body:Buffer.from(JSON.stringify(result)||'').toString('base64')})
}
ws.onmessage=({data})=>{
  const {id,result,error,method,params}=JSON.parse(data)
  if(id){const p=pending.get(id);pending.delete(id); if(error)p.reject(Error(error.message)); else p.resolve(result)}
  if(method==='Fetch.requestPaused') route(params).catch(e=>errors.push(e.stack))
  if(method==='Runtime.exceptionThrown' || (method==='Runtime.consoleAPICalled' && params.type==='error')) errors.push(JSON.stringify(params))
}
for(const domain of ['Page','Runtime','WebAuthn']) await send(domain+'.enable')
await send('Fetch.enable',{patterns:[{urlPattern:'*/demo/api/*'}]})
const evaluate=async expression=>(await send('Runtime.evaluate',{expression,returnByValue:true})).result.value
async function shot(name){
  const {data}=await send('Page.captureScreenshot')
  writeFileSync(`.tmp/iris/${name}-${width}.png`,Buffer.from(data,'base64'))
}
async function controls(){
  const error=await evaluate('document.querySelector("#error")?.textContent')
  if(error)errors.push(error)
  assert.deepEqual(errors,[])
  return evaluate(`Array.from(document.querySelectorAll('#access button,#access input')).map(e=>{
    const {x,y,width:w,height:h}=e.getBoundingClientRect();
    return {role:e.role||(e.tagName==='INPUT'?'textbox':'button'),name:e.ariaLabel,focus:e===document.activeElement,x:x+w/2,y:y+h/2,h}
  })`)
}
async function key(key){
  for(const type of ['keyDown','keyUp']) await send('Input.dispatchKeyEvent',{type,key,code:key,windowsVirtualKeyCode:{Tab:9,Enter:13,PageDown:34,PageUp:33,Escape:27}[key]})
}
async function locate(name,role){
  let list
  for(let i=0;i<60;i++){
    list=await controls()
    assert(list.every(c=>c.name),'Control without name')
    const c=list.find(c=>c.name===name && c.role===role && c.h>=20)
    if(c)return c
    if(i===12||i===23||i===34) {
      if(keys){await key('Escape'); await key('PageDown')}
      else await send('Input.dispatchMouseEvent',{type:'mouseWheel',x:width/2,y:440,deltaX:0,deltaY:520})
    }
    await delay(30)
  }
  throw Error(`Missing ${role} ${name}: ${JSON.stringify(list)}; calls ${calls}`)
}
async function use(name,role='button'){
  const c=await locate(name,role)
  if(keys){
    for(let i=0;i<36;i++){
      if((await controls()).some(a=>a.name===name && a.role===role && a.focus)){
        if(role==='button')await key('Enter')
        return
      }
      await key('Tab')
    }
    throw Error('Cannot tab to '+name)
  }
  for(const type of ['mouseMoved','mousePressed','mouseReleased']) await send('Input.dispatchMouseEvent',{type,x:c.x,y:c.y,button:'left',clickCount:1})
}
async function fill(name,text){await use(name,'textbox'); await send('Input.insertText',{text})}
const authenticator=()=>send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',ctap2Version:'ctap2_1',transport:'internal',hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}})
async function test(){
  signed=false; passkeys=[]; calls=[]; cards=[]; offers=[]; requests=[]
  messages=[]; disabled=false; card.status='valid'
  let {authenticatorId}=await authenticator()
  await send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:false})
  await send('Page.navigate',{url:url+'/'})
  await locate('Register with a passkey','button'); await delay(180); await shot('welcome')
  await fill('Username','alice'+Date.now()); await use('Register with a passkey')
  await use('Get a credential')
  await locate('Offer SD-JWT VC','button'); await shot('faber')
  await use('Offer SD-JWT VC'); await use('Create offer')
  await locate('Open in my wallet','button'); await shot('offer')
  await use('Open in my wallet'); await use('Accept offer')
  await locate('View credential','button'); await shot('wallet')
  await use('View credential'); await locate('Check status','button'); await shot('credential')
  await use('Back to wallet'); await use('Show proof to Acme')
  await locate('Choose question','button'); await shot('acme')
  await use('Choose question'); await use('Create request'); await locate('Open in my wallet','button'); await shot('request')
  await use('Open in my wallet')
  await use('Use this credential'); await shot('consent'); await use('Share selected details')
  await locate('View credential','button')
  assert.equal(requests[0].state,'verified')
  await go('Acme'); await use('Requests'); await locate('Remove request','button'); await shot('verified')
  assert.match(await evaluate('document.getElementById("reading").textContent'),/Verified[\s\S]*Passed: Signature/)
  await go('Faber College'); await use('Offers'); await use('Revoke credential'); await use('Confirm')
  await locate('Remove offer','button'); assert.equal(card.status,'revoked')
  await go('Acme'); await use('Choose question'); await use('Create request'); await use('Open in my wallet')
  await use('Use this credential'); await use('Share selected details')
  await locate('View credential','button'); assert.equal(requests[0].state,'refused')
  await go('Acme'); await use('Requests'); await locate('Remove request','button'); await shot('refused')
  assert.match(await evaluate('document.getElementById("reading").textContent'),/Failed: Status/)
  await go('Account')
  await locate('Add a passkey','button'); await shot('account')
  if(width<840) await use('Menu')
  await use('Sign out'); await use('Sign in'); await locate('View credential','button')
  await go('Account')
  await send('WebAuthn.removeVirtualAuthenticator',{authenticatorId})
  ;({authenticatorId}=await authenticator())
  await fill('Passkey name','Second device'); await use('Add a passkey')
  await use('Remove passkey'); await use('Confirm')
  await locate('Add a passkey','button')
  assert(calls.includes('passkeys/remove'))
  if(!process.env.IRIS_URL) {
    await go('People')
    await locate('Manage @bob','button'); await shot('people')
    await use('Manage @bob'); await use('Disable account'); await locate('Enable account','button')
  }
  await go('DIDs'); await locate('New DID','button'); await shot('dids')
  await use('New DID'); await use('Create DID'); await locate('Copy JSON','button')
  await go('Connections')
  await locate('Open conversation','button'); await shot('connections')
  await use('Invite someone'); await use('DIDComm v1'); await use('Connections 1.0'); await use('Create invitation')
  await locate('Copy invitation','button'); await use('Back to connections'); await use('Open conversation')
  await fill('Message','Hello'); await use('Send message'); await locate('Send message','button')
  assert.equal(messages[0].text,'Hello'); await shot('chat')
  await use('Questions'); await use('Yes'); await use('Action menu'); await use('Get help')
  await use('Remote calls'); await locate('Send call','button')
  await use('Delivery and connection'); await use('Request mediation')
  await locate('End connection','button')
  assert(calls.includes('connections/mediate'))
  await go('Sign out'); await locate('Register with a passkey','button')
  await send('WebAuthn.removeVirtualAuthenticator',{authenticatorId})
}
async function go(name){
  if(width<840) await use('Menu')
  await use(name)
  await delay(160)
}
try {
  for(width of [390,1280]) for(keys of [false,true]) {await test(); console.log(width,keys?'keyboard':'pointer','passed')}
  assert.deepEqual(errors,[])
} catch(e){await shot('failure');throw e}
finally{await send('Browser.close');ws.close();server.close()}
CDP
