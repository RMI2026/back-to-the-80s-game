'use strict';
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const ROOT=__dirname, DIR=path.resolve(process.env.DATA_DIR||path.join(ROOT,'data')), STATIC=path.join(ROOT,'public');
fs.mkdirSync(DIR,{recursive:true});
const PORT=Number(process.env.PORT||3000);
const HOST_KEY=process.env.HOST_KEY||'change-this-host-password';
const TEAM_PIN=process.env.TEAM_PIN||'1986';
const qsFile=path.join(DIR,'questions.json');
if(!fs.existsSync(qsFile))fs.copyFileSync(path.join(ROOT,'data','questions.json'),qsFile);
const stateFile=path.join(DIR,'game-state.json');
const readJson=(p,fallback)=>{try{return JSON.parse(fs.readFileSync(p,'utf8'))}catch{return fallback}};
let questions=readJson(qsFile,[]);
let s=readJson(stateFile,null)||freshState();
if(!s.soundCue)s.soundCue={id:0,kind:''};
let sessions=new Map();
let streams=new Set();
function freshState(){return {questionIndex:0,phase:'lobby',scores:[0,0,0],winner:null,locked:[],deadline:null,answerRevealed:false,teamNames:['Team 1','Team 2','Team 3'],seats:[null,null,null],history:[],soundCue:{id:0,kind:''},settings:{correctPoints:100,finalPoints:200,graceSeconds:5}}}
function save(){fs.writeFileSync(stateFile,JSON.stringify(s,null,2));}
function broadcast(){save();let out=JSON.stringify(view(false));for(let res of [...streams]){try{res.write('data: '+out+'\n\n')}catch{streams.delete(res)}}}
function isHost(req){return req.headers['x-host-key']===HOST_KEY}
function getToken(req){const h=req.headers.authorization||'';return h.startsWith('Bearer ')?h.slice(7):''}
function isTeam(req){const token=getToken(req);const t=sessions.get(token)||(s.seats.indexOf(token)+1);return t&&s.seats[t-1]===token?t:null}
function question(){return questions[s.questionIndex]||null}
function view(admin){const q=question();return {questionIndex:s.questionIndex,total:questions.length,phase:s.phase,scores:s.scores,winner:s.winner,locked:s.locked,deadline:s.deadline,answerRevealed:s.answerRevealed,teamNames:s.teamNames,teamConnected:s.seats.map(Boolean),settings:s.settings,soundCue:s.soundCue,question:q?(admin||s.answerRevealed?q:{...q,correct:null,answer:null,source:null}):null,questions:admin?questions:undefined,history:admin?s.history:undefined}}
function json(res,code,data){res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data))}
async function body(req){let data='';for await(const c of req){data+=c;if(data.length>350000)throw Error('Request too large')}return data?JSON.parse(data):{}}
function fail(res,code,msg){json(res,code,{error:msg})}
function nextOpen(){s.phase='buzz';s.winner=null;s.deadline=null;s.answerRevealed=false}
function correct(){if(s.phase!=='discuss'&&s.phase!=='grace')throw Error('No team is answering');const amount=s.questionIndex>=20?s.settings.finalPoints:s.settings.correctPoints;s.scores[s.winner-1]+=amount;s.history.push({question:s.questionIndex+1,team:s.winner,correct:true,points:amount});s.phase='result';s.deadline=null;s.answerRevealed=true;s.soundCue={id:s.soundCue.id+1,kind:'correct'}}
function wrong(){if(s.phase!=='discuss'&&s.phase!=='grace')throw Error('No team is answering');s.history.push({question:s.questionIndex+1,team:s.winner,correct:false,points:0});s.locked.push(s.winner);s.winner=null;s.deadline=null;s.soundCue={id:s.soundCue.id+1,kind:'wrong'};if(s.locked.length>=3){s.phase='result';s.answerRevealed=true}else{s.phase='buzz';s.answerRevealed=false}}
function hostAction(cmd,p){switch(cmd){
case 'start':if(!questions.length)throw Error('No questions');s.phase='question';break;
case 'open':if(!['question','buzz'].includes(s.phase))throw Error('Question not ready');nextOpen();break;
case 'close':if(s.phase!=='buzz')throw Error('Buzzers not open');s.phase='question';break;
case 'correct':correct();break;
case 'wrong':wrong();break;
case 'reveal':s.phase='result';s.deadline=null;s.answerRevealed=true;break;
case 'next':if(s.questionIndex+1>=questions.length){s.phase='finished';s.answerRevealed=true;break;}s.questionIndex++;s.phase='question';s.winner=null;s.locked=[];s.deadline=null;s.answerRevealed=false;break;
case 'previous':s.questionIndex=Math.max(0,s.questionIndex-1);s.phase='question';s.winner=null;s.locked=[];s.deadline=null;s.answerRevealed=false;break;
case 'pause':if(s.phase==='discuss'||s.phase==='grace'){s.phase='hold';s.deadline=null}break;
case 'resume':if(s.phase==='hold'){s.phase='discuss';s.deadline=Date.now()+20000}break;
case 'addtime':if(s.phase==='discuss'||s.phase==='grace')s.deadline+=Math.min(60,Math.max(1,Number(p.seconds)||10))*1000;break;
case 'score':{let t=Number(p.team),v=Number(p.delta);if(![1,2,3].includes(t)||!Number.isFinite(v)||Math.abs(v)>5000)throw Error('Invalid score adjustment');s.scores[t-1]=Math.max(0,s.scores[t-1]+v);break;}
case 'teamNames':{if(!Array.isArray(p.names)||p.names.length!==3)throw Error('Three team names required');s.teamNames=p.names.map((x,i)=>String(x||`Team ${i+1}`).slice(0,32));break;}
case 'resetSeats':s.seats=[null,null,null];sessions=new Map();break;
case 'resetGame':{const oldNames=s.teamNames,oldSeats=s.seats;s=freshState();s.teamNames=oldNames;s.seats=oldSeats;break;}
case 'question':{const idx=Number(p.index);if(!Number.isInteger(idx)||idx<0||idx>=questions.length)throw Error('Bad question index');const q=p.question||{};if(!String(q.question||'').trim())throw Error('Question required');const choices=Array.isArray(q.choices)?q.choices.slice(0,4).map(x=>String(x||'')):[];if(choices.length!==4)throw Error('Need four answer choices');const answerIndex=Number(q.correct);if(!Number.isInteger(answerIndex)||answerIndex<0||answerIndex>3)throw Error('Correct choice must be 1-4');questions[idx]={...questions[idx],question:String(q.question).slice(0,300),choices,correct:answerIndex,answer:choices[answerIndex],type:['text','audio','video','image','puzzle','progressive'].includes(q.type)?q.type:'text',round:String(q.round||questions[idx].round),duration:q.type==='puzzle'?30:Math.min(90,Math.max(5,Number(q.duration)||20)),mediaUrl:String(q.mediaUrl||'').slice(0,500),mediaStart:Math.max(0,Number(q.mediaStart)||0),clues:Array.isArray(q.clues)?q.clues.slice(0,5).map(x=>String(x).slice(0,160)):[]};fs.writeFileSync(qsFile,JSON.stringify(questions,null,2));break;}
case 'jump':{const idx=Number(p.index);if(!Number.isInteger(idx)||idx<0||idx>=questions.length)throw Error('Invalid question index');s.questionIndex=idx;s.phase='question';s.winner=null;s.locked=[];s.deadline=null;s.answerRevealed=false;break;}
default:throw Error('Unknown action');}}
const safePath=urlPath=>{try{const clean=decodeURIComponent(urlPath).split('?')[0];const abs=path.resolve(STATIC,'.'+clean);return abs===STATIC?path.join(STATIC,'index.html'):abs.startsWith(STATIC+path.sep)?abs:null}catch{return null}};
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.svg':'image/svg+xml'};
const server=http.createServer(async(req,res)=>{
 try{
 const u=new URL(req.url,'http://localhost');
 if(req.method==='GET'&&u.pathname==='/api/events'){res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache,no-transform','Connection':'keep-alive','X-Accel-Buffering':'no'});res.write('data: '+JSON.stringify(view(false))+'\n\n');streams.add(res);req.on('close',()=>streams.delete(res));return;}
 if(req.method==='GET'&&u.pathname==='/api/state'){return json(res,200,view(isHost(req)))}
 if(req.method==='POST'&&u.pathname==='/api/join'){const p=await body(req);if(p.pin!==TEAM_PIN)return fail(res,403,'Incorrect game PIN');let team=Number(p.team),old=p.token;if(![1,2,3].includes(team))return fail(res,400,'Choose Team 1, 2, or 3');if(s.seats[team-1]&&s.seats[team-1]!==old)return fail(res,409,'This team already has a registered captain. Ask the host to reset team seats.');const token=s.seats[team-1]||crypto.randomBytes(24).toString('hex');s.seats[team-1]=token;sessions.set(token,team);broadcast();return json(res,200,{token,team})}
 if(req.method==='POST'&&u.pathname==='/api/buzz'){const team=isTeam(req);if(!team)return fail(res,403,'Join the team again');if(s.phase!=='buzz')return fail(res,409,'Buzzers are locked');if(s.locked.includes(team))return fail(res,409,'Your team already attempted this question');s.winner=team;s.phase='discuss';s.deadline=Date.now()+(question()?.duration||20)*1000;broadcast();return json(res,200,{winner:team})}
 if(req.method==='POST'&&u.pathname==='/api/host'){if(!isHost(req))return fail(res,401,'Incorrect host password');const p=await body(req);hostAction(p.action,p);broadcast();return json(res,200,view(true))}
 if(req.method==='GET'&&(u.pathname==='/'||u.pathname.startsWith('/public/'))){const filepath=u.pathname==='/'?path.join(STATIC,'index.html'):safePath(u.pathname.slice('/public'.length));if(!filepath||!fs.existsSync(filepath))return fail(res,404,'Not found');const stat=fs.statSync(filepath);res.writeHead(200,{'Content-Type':mime[path.extname(filepath)]||'application/octet-stream','Content-Length':stat.size,'Cache-Control':'no-store'});return fs.createReadStream(filepath).pipe(res)}
 return fail(res,404,'Not found');
 }catch(e){fail(res,e.message==='Request too large'?413:400,e.message||'Request failed')}
});
const timer=setInterval(()=>{if(!s.deadline)return;const now=Date.now();if(s.phase==='discuss'&&now>=s.deadline){s.phase='grace';s.deadline=now+s.settings.graceSeconds*1000;broadcast()}else if(s.phase==='grace'&&now>=s.deadline){wrong();broadcast()}},250);
const heartbeat=setInterval(()=>{for(const res of [...streams]){try{res.write(': keepalive\n\n')}catch{streams.delete(res)}}},20000);
if(require.main===module)server.listen(PORT,'0.0.0.0',()=>console.log(`80s game running at http://localhost:${PORT}`));
module.exports={server,close:()=>{clearInterval(timer);clearInterval(heartbeat);server.close()}};
