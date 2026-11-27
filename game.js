"use strict";

const $ = id => document.getElementById(id);
const data = BINDER_DATA;
const scene = BinderScene;
const source = CARD_SOURCE;
const fmt = new Intl.NumberFormat();
const collectionDate = new Intl.DateTimeFormat(undefined,{dateStyle:"medium"});
const collectionPageSize = 6;
const saveKey = "pokemon-binder-challenge-v1";
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const slowDuration = 5;
function loadProgress() {
  try {
    const saved = JSON.parse(localStorage.getItem(saveKey));
    return {
      unlocked:Math.max(0,Math.min(data.shows.length-1,Number(saved?.unlocked)||0)),
      owned:Array.isArray(saved?.owned)?saved.owned:[],
      legacyOwned:Array.isArray(saved?.legacyOwned)?saved.legacyOwned:null,
      collectionPages:Array.isArray(saved?.collectionPages)?saved.collectionPages.filter(page=>
        Array.isArray(page?.cards)&&page.cards.length>0&&page.cards.length<=collectionPageSize&&
        typeof page.challenge==="string"&&typeof page.show==="string"&&Number.isFinite(new Date(page.date).getTime())&&
        Number.isFinite(page.score)&&/^[ABCDF]$/.test(page.grade)):[],
      chaseBadges:Array.isArray(saved?.chaseBadges)?saved.chaseBadges:[],
      best:saved?.best&&typeof saved.best==="object"?saved.best:{},
      live:Array.isArray(saved?.live)?saved.live:[],
      sound:saved?.sound!==false
    };
  } catch {
    return {unlocked:0,owned:[],legacyOwned:null,collectionPages:[],chaseBadges:[],best:{},live:[],sound:true};
  }
}
const save=loadProgress();
const builtIn=new Set(data.byId.keys());
let savedLive=new Map();
for(const card of save.live) {
  if(card?.id && typeof card.name==="string" && typeof card.printing==="string" &&
    Array.isArray(card.images) && card.images.length && card.images.every(url=>typeof url==="string"&&url.startsWith("https://assets.tcgdex.net/")) &&
    !builtIn.has(card.id)) {
    savedLive.set(card.id,card);
    data.byId.set(card.id,card);
  }
}
const legacyOwned=[...new Set(save.legacyOwned??save.owned)].filter(id=>data.byId.has(id));
legacyOwned.sort((a,b)=>data.byId.get(a).name.localeCompare(data.byId.get(b).name)||a.localeCompare(b));
let owned=new Set([...legacyOwned,...save.collectionPages.flatMap(page=>page.cards)].filter(id=>data.byId.has(id)));
const chaseBadges=new Set(save.chaseBadges.filter(id=>typeof id==="string"));
let showIndex=0, route=null, run=null, mode="menu", isRaised=false;
let collectionIndex=0, collectionArt;
let ready=false, prepared=null, briefController=null, photoSaving=false;
const lastChallenge=new Map();
let installEvent=null, audio, frameTime=0, toastTimer=0, lastStep=0;
let manualLook=false, pitchOffset=0, followUntil=0, mouse=null, activePointer=null;

function persist(collectionPages=save.collectionPages,cardIds=owned,liveCards=savedLive) {
  try {
    localStorage.setItem(saveKey,JSON.stringify({
      ...save,owned:[...cardIds],legacyOwned,collectionPages,chaseBadges:[...chaseBadges],live:[...liveCards.values()]
    }));
    return true;
  } catch {
    return false;
  }
}
function show() { return data.shows[showIndex]; }
function el(tag,text,className) {
  const node=document.createElement(tag);
  if(text!==undefined) node.textContent=text;
  if(className) node.className=className;
  return node;
}
function faceImage(card) {
  const image=el("img");
  const source=scene.cardFaces.get(card.id);
  if(source) image.src=source;
  image.alt=`${card.name}, ${card.printing}`;
  image.draggable=false;
  image.width=128;
  image.height=180;
  return image;
}
function playTone(kind) {
  if(!save.sound || !window.AudioContext) return;
  try {
    audio ||= new AudioContext();
    if(audio.state==="suspended") audio.resume().catch(()=>{});
    const t=audio.currentTime;
    const notes={pick:[523,783],start:[392,523,659],success:[523,659,783],end:[366,293]}[kind];
    notes.forEach((note,index) => {
      const osc=audio.createOscillator(), gain=audio.createGain(), when=t+index*.073;
      osc.type="triangle";
      osc.frequency.value=note;
      gain.gain.setValueAtTime(.0001,when);
      gain.gain.exponentialRampToValueAtTime(.10,when+.015);
      gain.gain.exponentialRampToValueAtTime(.0001,when+.155);
      osc.connect(gain);
      gain.connect(audio.destination);
      osc.start(when);
      osc.stop(when+.16);
    });
  } catch {}
}
function playStep() {
  if(!save.sound || audio?.state!=="running") return;
  const now=audio.currentTime;
  const tone=audio.createOscillator(), level=audio.createGain();
  tone.type="sine";
  tone.frequency.setValueAtTime(111,now);
  tone.frequency.exponentialRampToValueAtTime(48,now+.085);
  level.gain.setValueAtTime(.022,now);
  level.gain.exponentialRampToValueAtTime(.0001,now+.093);
  tone.connect(level);
  level.connect(audio.destination);
  tone.start(now);
  tone.stop(now+.10);
}
function updateSound() {
  $("soundBtn").textContent=save.sound?"Sound on":"Sound off";
  $("soundBtn").setAttribute("aria-pressed",String(save.sound));
}
function renderMenu() {
  const picked=show();
  $("chapter").textContent=`${picked.name} · ${picked.place}`;
  $("story").textContent=picked.story;
  $("showTime").textContent=`${picked.seconds}s per stop`;
  $("showStock").textContent=`${picked.vendors*2} booths · ${picked.count} cards per booth`;
  $("startBtn").disabled=!ready;
  $("collectionCount").textContent=owned.size;
  $("showNav").replaceChildren(...data.shows.map((entry,index) => {
    const button=el("button");
    button.type="button";
    button.disabled=index>save.unlocked || !ready;
    if(index===showIndex) button.setAttribute("aria-current","true");
    const label=el("span");
    label.append(el("strong",entry.name),el("small",entry.focus));
    button.append(label);
    if(index>save.unlocked) button.append(el("span","Locked","show-lock"));
    button.addEventListener("click",() => openMenu(index));
    return button;
  }));
  updateSound();
}
function openMenu(index=showIndex) {
  showIndex=index;
  mode="menu";
  run=null;
  activePointer=null;
  setBinder(false);
  $("hud").hidden=true;
  $("hoverCard").hidden=true;
  $("results").hidden=true;
  $("menu").hidden=false;
  if(ready) {
    const plan=prepared?.showIndex===showIndex?prepared:null;
    route=scene.setShow(showIndex,plan?.stock,plan?.vendorOrder);
    Object.assign(scene.camera,{x:0,y:1.66,z:.48,yaw:.35,pitch:.16});
    scene.draw();
  }
  renderMenu();
}
function startRun(plan) {
  if(!ready || !plan || plan.showIndex!==showIndex) return;
  const venue=show();
  route=scene.setShow(showIndex,plan.stock,plan.vendorOrder);
  mode="run";
  run={picks:Array(plan.challenge.slots).fill(null),elapsed:0,sceneTime:0,
    slowCharges:venue.slowCharges,slowRemaining:0,length:venue.vendors*venue.seconds,
    session:plan.challenge,chase:plan.chase,gradeTarget:plan.gradeTarget,lastBooth:-1,pan:null,swapCard:null};
  Object.assign(scene.camera,{x:0,y:1.66,z:0,yaw:.45,pitch:.29});
  lastStep=0;
  manualLook=false;
  pitchOffset=0;
  followUntil=0;
  mouse=null;
  activePointer=null;
  $("menu").hidden=true;
  $("results").hidden=true;
  $("hud").hidden=false;
  $("hudShow").textContent=show().name;
  $("hudChallenge").textContent=run.session.name;
  $("hudBrief").textContent=run.session.brief;
  $("pickupToast").hidden=true;
  $("sideCue").hidden=true;
  $("binderName").textContent=run.session.name;
  $("binderShow").textContent=show().name;
  isRaised=false;
  refreshSlots();
  setBinder(true);
  $("progress").value=0;
  $("routeCount").textContent=`1 / ${show().vendors}`;
  renderSlowDown();
  $("status").textContent=`Run started. ${run.session.brief}. ${run.session.slots} binder slots.`;
  playTone("start");
}
function refreshSlots() {
  const {session,picks,chase}=run;
  const label=`${picks.filter(Boolean).length} of ${session.slots} slots filled`;
  $("slotCount").textContent=label;
  $("binderSlots").textContent=label;
  $("slotDots").replaceChildren(...picks.map(card=>el("i",undefined,card?"filled":"")));
  $("hudChase").hidden=!chase;
  if(chase) {
    const kept=picks.some(pick=>pick?.face.id===chase.id);
    $("hudChase").classList.toggle("chase-found",kept);
    $("hudChase").textContent=`${kept?"Chase found":"Chase"} · ${chase.name} · ${chase.printing}`;
  }
  if(isRaised) renderBook();
  return label;
}
function renderBook() {
  const candidate=run.swapCard;
  $("swapPreview").hidden=!candidate;
  if(candidate) {
    $("swapArt").replaceChildren(faceImage(candidate.face));
    $("swapCardName").textContent=`${candidate.face.name} · ${candidate.face.printing}`;
  }
  const count=run.session.slots;
  const split=Math.ceil(count/2);
  const pockets=Array.from({length:count},(_,i) => {
    const pocket=el("div",undefined,"pocket");
    if (run.picks[i]) {
      const {face}=run.picks[i];
      const button=el("button",undefined,"binder-card");
      button.type="button";
      const action=candidate?"Replace":"Discard";
      button.title=`${action} ${face.name}`;
      button.setAttribute("aria-label",`${action} ${face.name}, ${face.printing}, in slot ${i+1}`);
      button.append(faceImage(face));
      if(!candidate) {
        const remove=el("span","×","discard-mark");
        remove.setAttribute("aria-hidden","true");
        button.append(remove);
      }
      button.addEventListener("click",()=>useSleeve(i));
      pocket.append(button);
    } else {
      pocket.append(el("span",String(i+1)));
    }
    return pocket;
  });
  $("leftPockets").style.setProperty("--pocket-cols",split);
  $("rightPockets").style.setProperty("--pocket-cols",split);
  $("leftPockets").replaceChildren(...pockets.slice(0,split));
  $("rightPockets").replaceChildren(...pockets.slice(split));
}
function setBinder(raised) {
  isRaised=raised;
  $("binder").classList.toggle("raised",raised);
  $("binder").inert=!raised;
  $("binder").setAttribute("aria-hidden",String(!raised));
  $("binderBtn").setAttribute("aria-expanded",String(raised));
  $("hoverCard").hidden=true;
  if(raised && run) {
    renderBook();
  } else {
    if(run) run.swapCard=null;
    $("swapPreview").hidden=true;
  }
}
function notifyPickup(message,slots) {
  $("pickupToast").textContent=message;
  $("pickupToast").hidden=false;
  $("status").textContent=`${message}. ${slots}.`;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>{$("pickupToast").hidden=true;},1000);
}
function pick(card) {
  if(mode!=="run"||!card||card.taken||$("pauseDialog").open) return;
  const slot=run.picks.indexOf(null);
  if(slot>=0) {
    collectInSlot(slot,card);
    return;
  }
  run.swapCard=card;
  setBinder(true);
  $("pickupToast").hidden=true;
  $("status").textContent=`Binder full. Choose a card to replace with ${card.face.name}, ${card.face.printing}.`;
}
function changeSlot(slot,card) {
  const previous=run.picks[slot];
  if(previous) previous.taken=false;
  run.picks[slot]=card;
  if(card) card.taken=true;
  return refreshSlots();
}
function collectInSlot(slot,card) {
  const swapping=Boolean(run.picks[slot]);
  run.swapCard=null;
  const slots=changeSlot(slot,card);
  notifyPickup(`${swapping?"Swapped in ":""}${card.face.name} · ${card.face.printing}`,slots);
  if(!reducedMotion) {
    $("flash").classList.remove("blink");
    void $("flash").offsetWidth;
    $("flash").classList.add("blink");
  }
  playTone("pick");
}
function useSleeve(slot) {
  if(mode!=="run"||!isRaised||$("pauseDialog").open) return;
  const card=run.picks[slot];
  if(!card) return;
  if(run.swapCard) {
    collectInSlot(slot,run.swapCard);
  } else {
    const slots=changeSlot(slot,null);
    notifyPickup(`Discarded ${card.face.name}`,slots);
  }
}
function cancelSwap() {
  if(mode!=="run"||!run.swapCard) return;
  run.swapCard=null;
  renderBook();
  $("status").textContent="Swap cancelled.";
}
function review() {
  if(mode!=="run") return;
  mode="results";
  const {session,picks,chase}=run;
  const seen=new Set();
  const verdicts=Array.from({length:session.slots},(_,i) => data.testPick(session,picks[i],seen));
  const matching=verdicts.filter(item=>item.points).length;
  const score=verdicts.reduce((total,item)=>total+item.points,0);
  const complete=matching===session.slots;
  const grade=data.letterGrade(matching,session.slots,score,run.gradeTarget);
  const key=`${showIndex}/${session.id}`;
  const best=Math.max(Number(save.best[key])||0,score);
  const record=score>(Number(save.best[key])||0);
  save.best[key]=best;
  const advance=complete&&showIndex<data.shows.length-1;
  const unlocked=advance&&showIndex===save.unlocked;
  if(unlocked) save.unlocked++;
  const chaseComplete=chase&&seen.has(chase.id);
  const newBadge=chaseComplete&&!chaseBadges.has(chase.id);
  if(chaseComplete) chaseBadges.add(chase.id);
  persist();
  const saveButton=$("saveCollectionBtn");
  saveButton.hidden=!picks.some(Boolean);
  saveButton.disabled=false;
  saveButton.textContent="Save to collection";
  $("collectionSaveError").hidden=true;
  run.collectionPage={challenge:session.name,show:show().name,grade,score,date:Date.now(),cards:picks.map(pick=>pick?.face.id??null)};
  setBinder(false);
  $("hud").hidden=true;
  $("hoverCard").hidden=true;
  $("results").hidden=false;
  $("resultShow").textContent=`${show().name} · ${session.name}`;
  $("resultsTitle").textContent=complete?"Binder complete":"Binder review";
  $("resultSummary").textContent=`${matching} of ${session.slots} slots met the challenge.`;
  $("grade").textContent=grade;
  $("grade").dataset.letter=grade;
  $("grade").setAttribute("aria-label",`Grade ${grade}`);
  $("score").textContent=`${fmt.format(score)} points`;
  $("resultGradeTarget").textContent=`A target · ${fmt.format(run.gradeTarget)} points`;
  $("best").textContent=record?"New personal best":`Best ${fmt.format(best)}`;
  $("unlock").textContent=unlocked?`${data.shows[showIndex+1].name} unlocked`:
    complete&&showIndex===2?"Card show circuit complete":"";
  $("nextBtn").hidden=!advance;
  $("resultChase").hidden=!chaseComplete;
  if(chaseComplete) $("resultChase").textContent=`${newBadge?"Chase badge earned":"Chase complete"} · ${chase.name} · ${chase.printing}`;
  const rows=verdicts.map((verdict,i) => {
    const box=el("article",undefined,"review-card"), item=picks[i];
    if(item) {
      const {face}=item;
      const rarity=data.sirBonus(face)?"Special Illustration Rare":face.printedRarity||data.rarityText[face.rarity];
      box.append(faceImage(face),el("strong",face.name),el("small",face.printing),
        el("small",`${face.types?.length?face.types.join(" / "):face.type} · ${rarity}`));

    } else {
      box.append(el("div",`Slot ${i+1}`,"review-empty"));
    }
    box.append(el("small",verdict.points?`${verdict.label} · +${verdict.points}`:verdict.label,
      verdict.points?"verdict good":"verdict"));
    if(verdict.vintage) box.append(el("small",`Includes +${verdict.vintage} vintage`,"vintage-score"));
    if(verdict.sir) box.append(el("small",`Includes +${verdict.sir} SIR`,"sir-score"));
    return box;
  });
  $("reviews").replaceChildren(...rows);
  $("status").textContent=`Grade ${grade}. ${matching} of ${session.slots} slots met the challenge. ${score} points.${newBadge?" Chase badge earned.":""}`;
  (saveButton.hidden?$("retryBtn"):saveButton).focus({preventScroll:true});
  playTone(complete?"success":"end");
}
function saveRunToCollection() {
  if(mode!=="results"||!run.collectionPage||!run.picks.some(Boolean)) return;
  const newOwned=new Set(owned);
  const newLive=new Map(savedLive);
  for(const pick of run.picks) {
    if(!pick) continue;
    const {face}=pick;
    newOwned.add(face.id);
    if(!builtIn.has(face.id)) newLive.set(face.id,face);
  }
  const pages=[run.collectionPage,...save.collectionPages];
  if(!persist(pages,newOwned,newLive)) {
    $("collectionSaveError").hidden=false;
    return;
  }
  save.collectionPages=pages;
  owned=newOwned;
  savedLive=newLive;
  for(const pick of run.picks) {
    if(pick&&!builtIn.has(pick.face.id)) data.byId.set(pick.face.id,pick.face);
  }
  run.collectionPage=null;
  $("collectionSaveError").hidden=true;
  $("saveCollectionBtn").textContent="Saved to collection";
  $("saveCollectionBtn").disabled=true;
  $("collectionCount").textContent=owned.size;
  $("status").textContent="Binder page saved to your collection.";
}
function pause() {
  if(mode!=="run"||$("pauseDialog").open) return;
  activePointer=null;
  $("hoverCard").hidden=true;
  $("pauseDialog").returnValue="";
  $("pauseDialog").showModal();
}
function renderSlowDown() {
  const {slowCharges,slowRemaining}=run;
  const active=slowRemaining>0;
  $("slowBtn").disabled=active||slowCharges===0;
  $("slowBtn").classList.toggle("slowing",active);
  $("slowLabel").textContent=active?`Slow · ${Math.ceil(slowRemaining)}s`:slowCharges?`Slow Down ×${slowCharges}`:"Slow used";
}
function slowDown() {
  if(mode!=="run"||$("pauseDialog").open||run.slowRemaining>0||run.slowCharges===0) return;
  run.slowCharges--;
  run.slowRemaining=slowDuration;
  renderSlowDown();
  $("status").textContent="Walking at half speed for five seconds.";
}
function clamp(x,min,max) { return Math.max(min,Math.min(max,x)); }
function wrapAngle(angle) { return Math.atan2(Math.sin(angle),Math.cos(angle)); }
function stationIndex() {
  return Math.min(Math.floor(run.elapsed/show().seconds),route.stations.length-1);
}
function steer(direction) {
  if(mode!=="run"||$("pauseDialog").open) return;
  run.pan={station:stationIndex(),side:direction,at:performance.now()};
  manualLook=false;
  pitchOffset=0;
  followUntil=0;
  mouse=null;
}
function hover(card) {
  const label=$("hoverCard");
  label.hidden=!card;
  if(!card) return;
  const {face}=card;
  label.textContent=`${face.name} · ${face.printing}`;
  label.style.left=`${clamp(mouse.x+13,6,innerWidth-label.offsetWidth-7)}px`;
  label.style.top=`${clamp(mouse.y-40,5,innerHeight-39)}px`;
}
function tableYaw(booth,z) {
  const follow=clamp(z+.68,booth.z-.70,booth.z+2.65);
  return booth.side*Math.atan2(1.95,follow-z);
}

function aisleYaw(stations,index,z,side=0) {
  const {primary,opposite}=stations[index];
  const currentYaw=tableYaw(opposite.side===side?opposite:primary,z);
  const next=stations[index+1]?.primary;
  if(!next||side) return currentYaw;
  const local=z-index*scene.aisle;
  const t=clamp((local-(scene.aisle-1.3))/1.3,0,1);
  return currentYaw+(tableYaw(next,z)-currentYaw)*t*t*(3-2*t);
}

function tick(time) {
  const delta=(time-(frameTime||time))/1000;
  const dt=Math.min(delta,.05);
  frameTime=time;
  requestAnimationFrame(tick);
  if(mode!=="run"||$("pauseDialog").open) return;
  const walkingTime=Math.min(delta,.35);
  const slowedTime=Math.min(walkingTime,run.slowRemaining);
  run.elapsed+=walkingTime-slowedTime*.5;
  run.sceneTime+=walkingTime;
  if(run.slowRemaining>0) {
    const before=Math.ceil(run.slowRemaining);
    run.slowRemaining-=slowedTime;
    if(Math.ceil(run.slowRemaining)!==before) renderSlowDown();
  }
  const fraction=clamp(run.elapsed/run.length,0,1);
  scene.camera.z=fraction*route.end;
  const index=stationIndex();
  const station=route.stations[index];
  const side=run.pan?.station===index?run.pan.side:0;
  const booth=side===station.opposite.side?station.opposite:station.primary;
  if(booth.index!==run.lastBooth) {
    run.lastBooth=booth.index;
    $("routeCount").textContent=`${index+1} / ${route.stations.length}`;
    const specialty=data.vendorSpecialties[booth.name];
    const label=specialty?`${booth.name} · ${specialty}`:booth.name;
    $("sideCue").textContent=booth.side>0?`${label}  ›`:`‹  ${label}`;
    $("turnL").setAttribute("aria-pressed",String(booth.side<0));
    $("turnR").setAttribute("aria-pressed",String(booth.side>0));
  }
  $("progress").value=fraction;
  if(time>followUntil&&!activePointer) {
    manualLook=false;
    pitchOffset*=1-Math.min(dt*.85,1);
  }
  const showCue=side&&time-run.pan.at<1500;
  $("sideCue").hidden=manualLook||(!showCue&&scene.camera.z-index*scene.aisle>1.15);
  if(!manualLook) {
    const yaw=aisleYaw(route.stations,index,scene.camera.z,side);
    const turn=wrapAngle(yaw-scene.camera.yaw);
    scene.camera.yaw=wrapAngle(scene.camera.yaw+turn*Math.min(dt*(side?11:8),1));
  }
  const stride=scene.camera.z/.76;
  const step=Math.floor(stride);
  const gait=stride*Math.PI;
  const tilt=reducedMotion?0:Math.sin(gait*2)*.008;
  scene.camera.pitch+=(.32+pitchOffset+tilt-scene.camera.pitch)*Math.min(dt*10,1);
  scene.camera.y=1.66+(reducedMotion?0:Math.sin(gait*2)*.024);
  scene.camera.x=reducedMotion?0:Math.sin(gait)*.025;
  if(step>lastStep) {
    lastStep=step;
    playStep();
  }
  const canHover=mouse&&!activePointer&&!binderCovers(mouse.x,mouse.y);
  const highlighted=canHover?scene.hit(mouse.x,mouse.y):null;
  hover(highlighted);
  scene.draw(highlighted,run.sceneTime);
  if(fraction>=1) review();
}

const course=$("course");
function binderCovers(x,y) {
  if(!isRaised) return false;
  const box=document.querySelector(".book-cover").getBoundingClientRect();
  return x>=box.left&&x<=box.right&&y>=box.top&&y<=box.bottom;
}
course.addEventListener("pointerdown",event => {
  if(mode!=="run"||$("pauseDialog").open||event.button>0||activePointer) return;
  const x=event.clientX,y=event.clientY;
  const card=binderCovers(x,y)?null:scene.hit(x,y);
  activePointer={id:event.pointerId,x,y,lastX:x,lastY:y,moved:false,card};
  course.setPointerCapture(event.pointerId);
});
course.addEventListener("pointermove",event => {
  const {clientX:x,clientY:y}=event;
  if(event.pointerType==="mouse") mouse={x,y};
  if(!activePointer||event.pointerId!==activePointer.id) return;
  const distance=Math.hypot(x-activePointer.x,y-activePointer.y);
  if(distance>5||activePointer.moved) {
    const radiansPerPixel=Math.PI/Math.min(course.clientWidth*.65,480);
    scene.camera.yaw=wrapAngle(scene.camera.yaw+(activePointer.lastX-x)*radiansPerPixel);
    manualLook=true;
    pitchOffset=clamp(pitchOffset+(y-activePointer.lastY)*.004,-.52,.56);
    activePointer.moved=true;
    followUntil=performance.now()+4000;
  }
  activePointer.lastX=x;
  activePointer.lastY=y;
});
course.addEventListener("pointerup",event => {
  if(!activePointer||event.pointerId!==activePointer.id) return;
  const {moved,card}=activePointer;
  activePointer=null;
  if(moved) followUntil=performance.now()+4000;
  if(!moved&&mode==="run"&&!$("pauseDialog").open) pick(card);
});
course.addEventListener("lostpointercapture",event => { if(activePointer?.id===event.pointerId) activePointer=null; });
course.addEventListener("pointerleave",() => { mouse=null; });
document.addEventListener("keydown",event => {
  if(mode!=="run"||$("pauseDialog").open) return;
  const slowKey=event.code==="KeyS"&&!event.ctrlKey&&!event.metaKey&&!event.altKey;
  if(slowKey||["ArrowLeft","ArrowRight","KeyB","Escape","KeyP"].includes(event.code)) event.preventDefault();
  if(["ArrowLeft","ArrowRight"].includes(event.code)&&!event.repeat) {
    steer(event.code==="ArrowLeft"?-1:1);
  } else if(event.code==="KeyB"&&!event.repeat) {
    setBinder(!isRaised);
  } else if(slowKey&&!event.repeat) {
    slowDown();
  } else if(["Escape","KeyP"].includes(event.code)&&!event.repeat) {
    if(event.code==="Escape"&&run.swapCard) cancelSwap();
    else pause();
  }
});
document.addEventListener("visibilitychange",() => { if(document.hidden&&mode==="run") pause(); });
window.addEventListener("resize",() => { if(ready&&mode!=="run") scene.draw(); });
$("startBtn").addEventListener("click",()=>openBrief());
$("binderBtn").addEventListener("click",() => setBinder(!isRaised));
$("cancelSwap").addEventListener("click",cancelSwap);
$("turnL").addEventListener("click",() => steer(-1));
$("turnR").addEventListener("click",() => steer(1));
$("pauseBtn").addEventListener("click",pause);
$("slowBtn").addEventListener("click",slowDown);
$("pauseDialog").addEventListener("close",() => {
  if($("pauseDialog").returnValue==="quit") review();
});
$("retryBtn").addEventListener("click",()=>openBrief(true));
$("saveCollectionBtn").addEventListener("click",saveRunToCollection);
$("resultMenuBtn").addEventListener("click",() => openMenu());
$("nextBtn").addEventListener("click",() => openMenu(showIndex+1));
$("soundBtn").addEventListener("click",() => {
  save.sound=!save.sound;
  persist();
  updateSound();
  if(save.sound) playTone("pick");
});
function collectionPageCount() {
  return save.collectionPages.length+Math.ceil(legacyOwned.length/collectionPageSize);
}
function renderCollection() {
  collectionArt?.abort();
  const controller=new AbortController();
  collectionArt=controller;
  const {signal}=controller;
  const count=collectionPageCount();
  const bookmarks=chaseBadges.size?` · ${chaseBadges.size} chase ${chaseBadges.size===1?"badge":"badges"}`:"";
  $("collectionSummary").textContent=`${owned.size} unique ${owned.size===1?"printing":"printings"}${bookmarks}`;
  $("collectionBook").hidden=count===0;
  $("collectionEmpty").hidden=count!==0;
  if(!count) return;
  const page=save.collectionPages[collectionIndex];
  const legacyStart=(collectionIndex-save.collectionPages.length)*collectionPageSize;
  const ids=page?.cards??legacyOwned.slice(legacyStart,legacyStart+collectionPageSize);
  $("collectionPageTitle").textContent=page?.challenge??"Earlier cards";
  $("collectionPageMeta").textContent=page?`${page.show} · ${collectionDate.format(new Date(page.date))} · Grade ${page.grade} · ${fmt.format(page.score)} pts`:"Cards collected before run pages were added.";
  $("collectionPageNumber").textContent=`Page ${collectionIndex+1} of ${count}`;
  $("collectionPrev").disabled=collectionIndex===0;
  $("collectionNext").disabled=collectionIndex===count-1;
  const missing=[];
  const size=page?ids.length:collectionPageSize;
  const split=Math.ceil(size/2);
  const slots=Array.from({length:split*2},(_,i)=>{
    const card=data.byId.get(ids[i]);
    if(!card) return el("div",undefined,"collection-card collection-empty-sleeve");
    const tile=el("article",undefined,"collection-card"), image=faceImage(card);
    image.loading="lazy";
    if(!image.getAttribute("src")) missing.push([card,image]);
    tile.append(image,el("strong",card.name),el("small",card.printing));
    if(chaseBadges.has(card.id)) tile.append(el("span","Chase badge","collection-badge"));
    return tile;
  });
  $("collectionLeft").replaceChildren(...slots.slice(0,split));
  $("collectionRight").replaceChildren(...slots.slice(split));
  $("collectionSpread").style.setProperty("--collection-columns",split);
  let index=0;
  async function fillMissing() {
    while(!signal.aborted&&$("collectionDialog").open&&index<missing.length) {
      const [card,image]=missing[index++];
      const entry=await source.decodeScan(card,{signal});
      if(!entry) continue;
      if(!signal.aborted&&image.isConnected) {
        scene.rememberScan(card,entry.blob);
        image.src=scene.cardFaces.get(card.id);
      }
      entry.bitmap.close();
    }
  }
  for(let i=0;i<Math.min(6,missing.length);i++) fillMissing().catch(()=>{});
}
function turnCollectionPage(direction) {
  const index=collectionIndex+direction;
  if(index<0||index>=collectionPageCount()) return;
  collectionIndex=index;
  renderCollection();
}
function renderArtTargets() {
  const cards=[...data.byId.values()].sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
  $("artTarget").replaceChildren(...cards.map(card => {
    const option=el("option",`${card.name} · ${card.printing}`);
    option.value=card.id;
    return option;
  }));
}
$("collectionBtn").addEventListener("click",() => {
  collectionIndex=0;
  renderArtTargets();
  $("collectionDialog").showModal();
  renderCollection();
});
$("closeCollection").addEventListener("click",() => $("collectionDialog").close());
$("collectionDialog").addEventListener("close",()=>collectionArt?.abort());
$("collectionPrev").addEventListener("click",()=>turnCollectionPage(-1));
$("collectionNext").addEventListener("click",()=>turnCollectionPage(1));
$("collectionDialog").addEventListener("keydown",event=>{
  if(event.target.closest("input,select")||!["ArrowLeft","ArrowRight"].includes(event.code)) return;
  event.preventDefault();
  turnCollectionPage(event.code==="ArrowLeft"?-1:1);
});

function openPhotoDB() {
  return new Promise((resolve,reject) => {
    const request=indexedDB.open("pokemon-binder-challenge-card-art",1);
    request.onupgradeneeded=() => request.result.createObjectStore("faces");
    request.onsuccess=() => resolve(request.result);
    request.onerror=() => reject(request.error);
  });
}
async function loadPhotos() {
  const db=await openPhotoDB();
  try {
    const items=await new Promise((resolve,reject) => {
      const rows=[];
      const request=db.transaction("faces","readonly").objectStore("faces").openCursor();
      request.onsuccess=() => {
        const cursor=request.result;
        if(!cursor) return resolve(rows);
        rows.push([cursor.primaryKey,cursor.value]);
        cursor.continue();
      };
      request.onerror=() => reject(request.error);
    });
    for(const [id,blob] of items) {
      const card=data.byId.get(id);
      if(!card) continue;
      try {
        const bitmap=await createImageBitmap(blob);
        source.setPhoto(id,blob);
        scene.rememberScan(card,blob);
        bitmap.close();
      } catch {}

    }
    if(mode==="menu") scene.draw();
    if($("collectionDialog").open) renderCollection();
  } finally {
    db.close();
  }
}
$("artPicker").addEventListener("change",async event => {
  const input=event.currentTarget,file=input.files[0],card=data.byId.get($("artTarget").value);
  if(!file||!ready||!card||photoSaving) return;
  photoSaving=true;
  input.disabled=true;
  const status=$("artStatus");
  status.textContent="";
  let db,bitmap;
  try {
    bitmap=await createImageBitmap(file);
    const crop=scene.addPhoto(card,bitmap);
    const blob=await new Promise(resolve => crop.toBlob(resolve,"image/jpeg",.91));
    db=await openPhotoDB();
    await new Promise((resolve,reject) => {
      const tx=db.transaction("faces","readwrite");
      tx.objectStore("faces").put(blob,card.id);
      tx.oncomplete=resolve;
      tx.onerror=()=>reject(tx.error);
      tx.onabort=()=>reject(tx.error);
    });
    source.setPhoto(card.id,blob);
    status.textContent="Photo saved for this printing.";
    if(mode==="menu") scene.draw();
    renderCollection();
  } catch {
    status.textContent="The photo couldn’t be saved. Try a supported image file.";
  } finally {
    bitmap?.close();
    db?.close();
    photoSaving=false;
    input.disabled=false;
    input.value="";
  }
});
function renderBriefTips(cards) {
  $("briefTips").hidden=cards.length===0;
  $("briefCards").style.setProperty("--brief-columns",Math.max(1,cards.length));
  $("briefCards").replaceChildren(...cards.map(card=>{
    const tile=el("div",undefined,"brief-pick");
    const art=scene.cardFaces.has(card.id)?faceImage(card):el("div",undefined,"card-loading");
    tile.append(art,el("strong",card.name),el("small",card.printing),el("span",`+${data.cardPoints(card)} points`));
    return tile;
  }));
}
function successfulBrief(plan) {
  $("briefStart").disabled=false;
  $("briefProgress").value=1;
  $("briefStatus").textContent=plan.message;
  if(plan.challenge.kind==="name") {
    const copies=plan.stock.flat().filter(card=>data.fits(plan.challenge,card)).length;
    $("briefGoal").textContent=`${plan.challenge.brief}. ${copies} matching cards on the floor.`;
  }
  $("briefGrade").textContent=`Fill the binder and score ${fmt.format(plan.gradeTarget)} points to earn an A.`;
  $("briefGrade").hidden=false;
  const chase=plan.chase;
  $("briefChase").hidden=!chase;
  if(chase) {
    $("briefChaseArt").replaceChildren(faceImage(chase));
    $("briefChaseCard").textContent=`${chase.name} · ${chase.printing}`;
  }
  renderBriefTips(plan.favorites.filter(card=>card.id!==chase?.id));
}
function openBrief(retry=false) {
  if(!ready||$("briefDialog").open) return;
  const showChallenges=show().challenges;
  const options=showChallenges.filter(item=>item.id!==lastChallenge.get(showIndex));
  const isRetry=retry&&prepared?.showIndex===showIndex;
  const challenge=isRetry?prepared.challenge:options[Math.floor(Math.random()*options.length)];
  if(!isRetry) lastChallenge.set(showIndex,challenge.id);
  $("briefShow").textContent=show().name;
  $("briefTitle").textContent=challenge.name;
  $("briefIcon").textContent=challenge.icon;
  $("briefIcon").style.setProperty("--brief-color",challenge.color);
  const availability=showIndex>0?` ${challenge.stock} matching cards on the floor.`:"";
  $("briefGoal").textContent=`${challenge.brief}.${availability}`;
  $("briefGrade").hidden=true;
  $("briefChase").hidden=true;
  $("briefStart").disabled=true;
  $("briefProgress").removeAttribute("value");
  $("briefStatus").textContent="Opening the Pokémon TCG catalog…";
  renderBriefTips(data.featured(challenge));
  $("briefDialog").returnValue="";
  $("briefDialog").showModal();
  if(isRetry) {
    successfulBrief(prepared);
    return;
  }
  briefController?.abort();
  const controller=new AbortController();
  briefController=controller;
  prepareRun(showIndex,challenge,controller.signal).catch(()=>{
    if(controller.signal.aborted) return;
    $("briefProgress").value=0;
    $("briefStatus").textContent="The card scans couldn’t finish loading. Go back and try again.";
  });
}
$("briefBack").addEventListener("click",()=>{
  briefController?.abort();
  $("briefDialog").close("back");
});
$("briefDialog").addEventListener("cancel",()=>briefController?.abort());
$("briefStart").addEventListener("click",()=>{
  if(!prepared||$("briefStart").disabled) return;
  $("briefDialog").close("walk");
  startRun(prepared);
});

function sampledPool(cards,index,challenge,favorites,limit,random) {
  const shuffled=data.shuffle(cards,random);
  const included=new Map();
  function add(card) { if(card&&included.size<limit&&!included.has(card.id)) included.set(card.id,card); }
  for(const card of data.selectTargets(shuffled,challenge,favorites)) add(card);
  const reserve=data.shows[index].challenges.filter(item=>item!==challenge);
  for(const target of reserve) {
    const matches=shuffled.filter(card=>!data.fits(challenge,card)&&data.fits(target,card));
    for(const card of matches.slice(0,target.slots+4)) {
      if(included.size>=limit) break;
      add(card);
    }
  }
  const specialtyQuota=Math.ceil(limit*.075);
  for(const label of Object.keys(data.specialties)) {
    const options=shuffled.filter(card=>!data.fits(challenge,card)&&!included.has(card.id));
    for(const card of data.specialtyStock(options,label,specialtyQuota)) add(card);
  }
  for(const card of shuffled) {
    if(included.size>=limit) break;
    if(!data.fits(challenge,card)) add(card);
  }
  return [...included.values()];
}

async function prepareRun(index,challenge,signal) {
  const {cards:catalog,live}=await source.catalog();
  if(signal.aborted) return;
  const seed=Math.floor(Math.random()*2**32);
  const random=data.rng(seed);
  const favorites=data.featured(challenge);
  const favoriteIds=new Set(favorites.map(card=>card.id));
  const cachedOnly=navigator.onLine===false;
  const total=[120,160,208][index];
  const eligible=new Map(catalog.map(card=>[card.id,card]));
  for(const card of [...favorites,...data.cards]) {
    if(!eligible.has(card.id)) eligible.set(card.id,card);
  }
  let candidates=[...eligible.values()];
  if(cachedOnly) candidates=await source.cachedCards(candidates);
  if(signal.aborted) return;
  const attempted=new Set();
  const entries=new Map();
  try {
    async function load(cards) {
      const batch=cards.filter(card=>!attempted.has(card.id));
      let cursor=0,done=0;
      const expected=entries.size+batch.length;
      $("briefProgress").value=expected ? entries.size/expected : 0;
      $("briefStatus").textContent=`Loading card scans · ${entries.size}/${expected}`;
      async function worker() {
        while(cursor<batch.length&&!signal.aborted) {
          const card=batch[cursor++];
          attempted.add(card.id);
          const entry=await source.decodeScan(card,{signal,cacheOnly:cachedOnly});
          if(entry) entries.set(card.id,entry);
          if(signal.aborted) return;
          if(entry&&favoriteIds.has(card.id)) {
            scene.rememberScan(card,entry.blob);
            renderBriefTips(favorites);
          }
          done++;
          if(done%3===0||done===batch.length) {
            $("briefProgress").value=expected ? (expected-batch.length+done)/expected : 0;
            $("briefStatus").textContent=`Loading card scans · ${entries.size}/${expected}`;
          }
        }
      }
      await Promise.all(Array.from({length:Math.min(18,batch.length)},worker));
    }
    function enough() {
      const available=[...entries.values()].map(entry=>entry.card);
      const minimumMatches=cachedOnly?challenge.slots+1:challenge.stock;
      const minScans=cachedOnly?48:data.shows[index].count+(challenge.kind==="name"?challenge.stock:0);
      return available.length>=minScans&&available.filter(card=>data.fits(challenge,card)).length>=minimumMatches;
    }
    const planned=sampledPool(candidates,index,challenge,favorites,total,random);
    await load(planned);
    if(!signal.aborted&&!enough()&&!cachedOnly) {
      const backup=data.cards.filter(card=>!attempted.has(card.id));
      const room=Math.min(total-entries.size,56);
      await load(sampledPool(backup,index,challenge,favorites,room,random));
    }
    if(signal.aborted) return;
    if(!enough()) {
      $("briefProgress").value=0;
      $("briefStatus").textContent="There aren’t enough card scans to fill this show. Connect to the internet, then try again.";
      return;
    }
    const order=new Map(planned.map((card,i)=>[card.id,i]));
    const loaded=[...entries.values()].sort((a,b)=>(order.get(a.card.id)??Infinity)-(order.get(b.card.id)??Infinity));
    const available=loaded.map(entry=>entry.card);
    const featured=favorites.filter(card=>entries.has(card.id));
    const vendorOrder=data.vendorLayout(index,seed);
    const stock=data.makeStock(index,available,challenge,featured,seed,vendorOrder);
    const chase=data.chooseChase(challenge,stock,seed,chaseBadges);
    scene.useArt(loaded);
    prepared={showIndex:index,challenge,favorites:featured,stock,vendorOrder,chase,gradeTarget:data.gradeTarget(challenge,stock),message:cachedOnly?`Ready with ${available.length} saved printings.`:
      `Ready · ${available.length} distinct printings from the ${live?"TCGdex":"built-in"} catalog.`};
    if(mode==="menu") {
      route=scene.setShow(index,stock,vendorOrder);
      scene.draw();
    }
    successfulBrief(prepared);
  } finally {
    for(const {bitmap} of entries.values()) bitmap.close();
  }
}
async function loadBackdropArt() {
  const ids=["sv03.5-199","sv03.5-200","sv03.5-166","sv08-238","sv03.5-193","swsh7-51",
    "sv02-203","sv03.5-170","swsh10.5-086","sv02-258","base1-63","xy12-52"];
  const cards=ids.map(id=>data.byId.get(id)).filter(Boolean);
  const decoded=await Promise.allSettled(cards.map(card=>source.decodeScan(card,{cacheOnly:navigator.onLine===false})));
  const pictures=decoded.flatMap(result=>result.status==="fulfilled"&&result.value?[result.value.bitmap]:[]);
  try {
    scene.decorateBanners(pictures);
    if(mode!=="run") scene.draw();
  } finally {
    for(const picture of pictures) picture.close();
  }
}
window.addEventListener("beforeinstallprompt",event => {
  event.preventDefault();
  installEvent=event;
  $("installBtn").hidden=false;
});
$("installBtn").addEventListener("click",async () => {
  const event=installEvent;
  if(!event) return;
  installEvent=null;
  $("installBtn").hidden=true;
  try { await event.prompt(); } catch {}
});
window.addEventListener("appinstalled",() => {
  installEvent=null;
  $("installBtn").hidden=true;
});
if("serviceWorker" in navigator && ["http:","https:"].includes(location.protocol)) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
try {
  ready=scene.init(course);
} catch(error) {
  console.error(error);
}
if(!ready) $("error").hidden=false;
openMenu(0);
if(ready) {
  loadPhotos().catch(()=>{});
  loadBackdropArt().catch(()=>{});
}
requestAnimationFrame(tick);
