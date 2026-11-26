"use strict";

// TCGdex supplies the complete English index and serves the original scans.
const CARD_SOURCE = (() => {
  const data=BINDER_DATA;
  const catalogKey="https://api.tcgdex.net/v2/graphql#binder-challenge-english-cards";
  const catalogQuery="{sets{id releaseDate} cards{id name category localId image types rarity set{id name}}}";
  const catalogAge=7*24*60*60*1000;
  const customPhotos=new Map();
  let catalogPromise;

  async function openCache(name) {
    try { return await caches.open(name); }
    catch { return null; }
  }

  const scanCache=openCache("binder-challenge-card-scans-v1");
  const indexCache=openCache("binder-challenge-index-v2");

  function rarityTier(value) {
    if(/illustration|secret|rainbow|amazing|ultra|hyper|gold|ace spec|radiant|rare shiny|vmax|vstar/i.test(value)) return 3;
    if(/rare|promo/i.test(value)) return 2;
    return 1;
  }

  function fromTCGdex(item,setYears) {
    if(!item?.category || !item.id || !item.name || !item.localId || !item.set?.name) return null;
    if(typeof item.image!=="string" || !/^https:\/\/assets\.tcgdex\.net\/en\/[a-z0-9]/i.test(item.image) ||
      /\/tcgp\//i.test(item.image)) return null;
    const known=data.byId.get(item.id);
    const {id,name}=item;
    const types=Array.isArray(item.types)?item.types.filter(Boolean):[];
    const type=types[0]||item.category;
    const printedRarity=item.rarity||known?.printedRarity||"";
    const set=item.set.name,number=item.localId,setId=item.set.id;
    const releaseYear=setYears.get(setId);
    const species=name==="Magikarp"?"Magikarp":/^Mewtwo(?:$|[ -])/i.test(name)?"Mewtwo":name;
    const rarity=data.sirBonus({id,printedRarity})?3:rarityTier(printedRarity);
    return {id,name,type,types,set,setId,releaseYear,number,printedRarity,species,rarity,
      printing:`${set} #${number}`,images:known&&data.cards.includes(known)?known.images:[`${item.image}/low.webp`]};
  }

  async function readIndex() {
    const cache=await indexCache;
    let cached=null;
    try { cached=await cache?.match(catalogKey); } catch {}
    const storedAt=Number(cached?.headers.get("X-Catalog-Time"))||0;
    if(!cached || (navigator.onLine!==false && Date.now()-storedAt>catalogAge)) {
      try {
        const response=await fetch("https://api.tcgdex.net/v2/graphql",{
          method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({query:catalogQuery}),
          signal:AbortSignal.timeout(18000)
        });
        if(!response.ok) throw Error("Card catalog unavailable");
        const result=await response.json();
        const setYears=new Map((result.data?.sets||[]).map(set=>[set.id,Number(set.releaseDate?.slice(0,4))]));
        const unique=new Map();
        for(const entry of result.data?.cards||[]) {
          const card=fromTCGdex(entry,setYears);
          if(card) unique.set(card.id,card);
        }
        if(unique.size<data.cards.length) throw Error("Incomplete card catalog");
        const cards=[...unique.values()];
        if(cache) {
          const snapshot=new Response(JSON.stringify(cards),{headers:{
            "Content-Type":"application/json","X-Catalog-Time":String(Date.now())
          }});
          await cache.put(catalogKey,snapshot).catch(()=>{});
        }
        return {cards,live:true};
      } catch {}
    }
    if(cached) {
      try { return {cards:await cached.json(),live:true}; }
      catch {}
    }
    return {cards:data.cards,live:false};
  }

  function catalog() {
    if(!catalogPromise) {
      catalogPromise=readIndex().then(index=>{
        if(!index.live) catalogPromise=null;
        return index;
      });
    }
    return catalogPromise;
  }

  function scanSignal(signal) {
    const timeout=AbortSignal.timeout(8500);
    return signal?AbortSignal.any([signal,timeout]):timeout;
  }

  async function decodeScan(card,{signal,cacheOnly=false}={}) {
    const custom=customPhotos.get(card.id);
    if(custom) return {card,blob:custom,bitmap:await createImageBitmap(custom)};
    const cache=await scanCache;
    for(const url of card.images) {
      if(signal?.aborted) break;
      const request=new Request(url,{mode:"cors",credentials:"omit"});
      try {
        const hit=await cache?.match(request);
        if(!hit && cacheOnly) continue;
        const response=hit||await fetch(request,{signal:scanSignal(signal)});
        if(!response.ok) continue;
        const blob=await response.blob();
        const bitmap=await createImageBitmap(blob);
        if(bitmap.width<65||bitmap.height<90) {
          bitmap.close();
          continue;
        }
        if(!hit&&cache) {
          await cache.put(request,new Response(blob,{headers:{"Content-Type":blob.type}})).catch(()=>{});
        }
        return {card,blob,bitmap};
      } catch {}
    }
    return null;
  }

  async function cachedCards(cards) {
    const urls=new Set();
    try {
      const cache=await scanCache;
      for(const request of (await cache?.keys())||[]) urls.add(request.url);
    } catch {}
    return cards.filter(card=>customPhotos.has(card.id)||card.images.some(url=>urls.has(url)));
  }

  function setPhoto(id,blob) { customPhotos.set(id,blob); }

  return {catalog,decodeScan,cachedCards,setPhoto};
})();
