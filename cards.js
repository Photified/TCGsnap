"use strict";

// Rules and inventory for the three card shows.
const BINDER_DATA = (() => {
  const cards = BINDER_CARD_CATALOG.map(([id,name,type,set,number,printedRarity,rarity,species,imageBase,alternate]) => ({
    id,name,type,set,number,printedRarity,rarity,species,printing:`${set} #${number}`,
    images:[`${imageBase}/low.webp`,alternate]
  }));
  const byId = new Map(cards.map(card=>[card.id,card]));
  const rarityText = {1:"Standard",2:"Rare",3:"Showpiece"};
  const points = {1:100,2:150,3:220};
  const scoringYear=new Date().getUTCFullYear();
  const specialIllustration=/^(?:special[\s-]+illustration(?:[\s-]+rare)?|sir)$/i;
  const confirmedSirs=new Set(cards.filter(card=>specialIllustration.test(card.printedRarity)).map(card=>card.id));

  function releaseYear(card) {
    const setId=card.setId || card.id.slice(0,card.id.lastIndexOf("-"));
    return card.releaseYear || BINDER_SET_RELEASE_YEARS[setId];
  }

  function vintageBonus(card) {
    const year=releaseYear(card);
    if(!year) return 0;
    const age=Math.max(0,scoringYear-year-3);
    return 5*Math.round(Math.min(180,4*age**1.18)/5);
  }

  function sirBonus(card) {
    return confirmedSirs.has(card.id)||specialIllustration.test(card.printedRarity?.trim())?50:0;
  }

  function cardPoints(card) {
    const sir=sirBonus(card);
    return points[sir?3:card.rarity]+vintageBonus(card)+sir;
  }

  const shows = [
    {name:"Local Trade Night",place:"The community hall",focus:"Type binders",count:54,vendors:6,seconds:10,shoppers:8,slowCharges:2,
      story:"A local collector hands you an empty binder. Fill a page in one pass to earn a spot at the regional show.",
      names:["First Pull","Sleeve Shop","Kanto Corner","Trade Table","Binder Club","Last Call"],
      altNames:["Pocket Pulls","Foil House","Card Cabin","Rare & Ready","The Trainer Table","Print Club"],
      colors:["#d46b53","#5688a9","#796cac","#578d7f","#c69a5d","#a35a77"],
      challenges:[
        {id:"water",name:"Water Type Binder",brief:"Six different Water cards",kind:"type",target:"Water",slots:6,stock:24,icon:"≈",color:"#8ad5f5"},
        {id:"electric",name:"Electric Type Binder",brief:"Six different Lightning cards",kind:"type",target:"Lightning",slots:6,stock:24,icon:"ϟ",color:"#ffdc59"},
        {id:"fire",name:"Fire Type Binder",brief:"Six different Fire cards",kind:"type",target:"Fire",slots:6,stock:24,icon:"✹",color:"#ff9b7a"},
        {id:"psychic",name:"Psychic Type Binder",brief:"Six different Psychic cards",kind:"type",target:"Psychic",slots:6,stock:24,icon:"✦",color:"#c2a5fa"}
      ]},
    {name:"Regional Expo",place:"The exhibition hall",focus:"Pokémon hunts",count:72,vendors:7,seconds:9,shoppers:14,slowCharges:1,
      story:"The expo crew saw your binder. Track down four different printings of your assigned Pokémon to earn a convention pass.",
      names:["Expo Singles","Night Market","Wave Traders","The Card Bar","Rare Supply","Prism Cards","Lobby Trades"],
      altNames:["Holo Exchange","Route 25 Cards","Gold Leaf","Shiny Shelf","Indigo Trades","Card Atlas","Toploader Shop"],
      colors:["#586fb7","#c96a6e","#508c9b","#9674b5","#bd9161","#5f9a7b","#905a91"],
      challenges:[
        {id:"pikachu-hunt",name:"Pikachu Hunt",brief:"Four distinct Pikachu printings",kind:"name",target:"Pikachu",slots:4,stock:8,icon:"ϟ",color:"#ffdc59"},
        {id:"eevee-hunt",name:"Eevee Hunt",brief:"Four distinct Eevee printings",kind:"name",target:"Eevee",slots:4,stock:8,icon:"✧",color:"#f5c490"},
        {id:"magikarp-hunt",name:"Magikarp Hunt",brief:"Four distinct Magikarp printings",kind:"name",target:"Magikarp",slots:4,stock:8,icon:"≋",color:"#9bdedc"}
      ]},
    {name:"Grand Card Convention",place:"The main floor",focus:"Scarce Pokémon hunts",count:100,vendors:8,seconds:8,shoppers:22,slowCharges:1,
      story:"The convention floor is packed. Check both sides to find your target Pokémon and hunt down its highest-scoring printings.",
      names:["Main Stage","Silver Cases","Arcade Cards","The Holo Room","Card Society","Late Trade","Private Stock","The Vault"],
      altNames:["Crown Collectibles","Collectors Row","Full Art House","Prize Corner","Evolution Exchange","Crystal Cards","Archive Singles","Master Trade"],
      colors:["#cf6b57","#658ca9","#9663a0","#508f8a","#b98956","#697dbe","#b6586a","#897150"],
      challenges:[
        {id:"mewtwo-hunt",name:"Mewtwo Hunt",brief:"Four distinct Mewtwo printings",kind:"name",target:"Mewtwo",slots:4,stock:8,icon:"✦",color:"#c2a5fa"},
        {id:"charizard-hunt",name:"Charizard Hunt",brief:"Four distinct Charizard printings",kind:"name",target:"Charizard",slots:4,stock:8,icon:"✹",color:"#ff9b7a"}
      ]}
  ];
  const modernIllustrations="Modern IR & SIR";
  const vendorSpecialties={
    "Kanto Corner":"Vintage", "Trade Table":"Promos", "Foil House":"Full Arts", "Rare & Ready":modernIllustrations,
    "Holo Exchange":"Vintage", "Night Market":"Vintage", "Prism Cards":"Full Arts", "Lobby Trades":"Promos",
    "Rare Supply":modernIllustrations,
    "Silver Cases":"Vintage", "Archive Singles":"Vintage", "Full Art House":"Full Arts", "Prize Corner":"Promos",
    "Crystal Cards":"Full Arts", "Arcade Cards":modernIllustrations, "The Vault":modernIllustrations
  };
  const specialties={
    [modernIllustrations](card) {
      return sirBonus(card)>0||/^illustration(?:[\s-]+rare)?$/i.test(card.printedRarity?.trim());
    },
    Vintage(card) {
      const year=releaseYear(card);
      return year>0&&year<=2016;
    },
    "Full Arts"(card) {
      const rarity=card.printedRarity || "";
      const setId=card.setId || card.id.slice(0,card.id.lastIndexOf("-"));
      return sirBonus(card)>0 || /illustration|full art|^rare ultra$|trainer gallery|galarian gallery/i.test(rarity)
        || (/^ultra rare$/i.test(rarity)&&/^(sv|me)/.test(setId));
    },
    Promos(card) {
      return /\bpromo\b/i.test(card.printedRarity) || /\bpromos?\b/i.test(card.set);
    }
  };

  function specialtyStock(cards,label,count) {
    const options=cards.filter(specialties[label]);
    if(label!==modernIllustrations) return options.slice(0,count);
    const featuredCount=Math.ceil(count/3);
    const sirs=options.filter(card=>sirBonus(card)).slice(0,featuredCount);
    const irs=options.filter(card=>!sirBonus(card)).slice(0,Math.min(featuredCount,count-sirs.length));
    const remaining=options.filter(card=>!sirs.includes(card)&&!irs.includes(card));
    return [...sirs,...irs,...remaining.slice(0,count-sirs.length-irs.length)];
  }
  function rng(seed) {
    return () => {
      seed = (Math.imul(1664525,seed) + 1013904223) >>> 0;
      return seed/4294967296;
    };
  }
  const favoriteIds = {
    water:["sv03.5-200","sv02-203","sv01-225"],
    electric:["sv03.5-173","swsh7-51","sv08-238"],
    fire:["sv03.5-199","sv03.5-186","sv02-258"],
    psychic:["sv03.5-193","swsh10.5-086","sv03.5-201"]
  };

  function shuffle(items,random=Math.random) {
    const order=Array.from(items);
    for(let i=order.length-1;i>0;i--) {
      const index=Math.floor(random()*(i+1));
      [order[i],order[index]]=[order[index],order[i]];
    }
    return order;
  }

  function vendorLayout(showIndex,seed) {
    const {names,altNames,colors}=shows[showIndex];
    const vendors=names.flatMap((name,i)=>[
      {name,color:colors[i]}, {name:altNames[i],color:colors[(i+2)%colors.length]}
    ]);
    return seed===undefined?vendors:shuffle(vendors,rng(seed^0x426f6f74));
  }

  function fits(challenge,card) {
    if(challenge.kind==="type") return (card.types || [card.type]).includes(challenge.target);
    const name=card.name
      .replace(/^.*?[’']s /,"")
      .replace(/^(?:(?:Dark|Light|Shining|Radiant|Flying|Surfing|Detective) )+/i,"");
    const target=challenge.target;
    return name===target || name.startsWith(target+" ") || name.startsWith(target+"-");
  }

  function featured(challenge) {
    if(challenge.kind!=="type") return [];
    return (favoriteIds[challenge.id]||[]).map(id=>byId.get(id))
      .filter(card=>card && card.rarity===3 && fits(challenge,card));
  }

  function selectTargets(pool,challenge,favorites) {
    const matches=pool.filter(card=>fits(challenge,card));
    if(!matches.length) return [];
    const ranked=[...matches].sort((a,b)=>cardPoints(b)-cardPoints(a));
    const ids=new Set(matches.map(card=>card.id));
    const planned=new Map();
    const reserveNonSirs=matches.filter(card=>!sirBonus(card)).length>=challenge.slots;
    let sirCount=0;
    for(const card of [...favorites,ranked[0],ranked[ranked.length-1],...matches]) {
      if(!ids.has(card.id)||planned.has(card.id)) continue;
      const isSir=Boolean(sirBonus(card));
      if(isSir&&reserveNonSirs&&sirCount>=challenge.stock-challenge.slots) continue;
      planned.set(card.id,card);
      if(isSir) sirCount++;
      if(planned.size===challenge.stock) break;
    }
    return [...planned.values()];
  }

  function makeStock(showIndex,pool,challenge,favorites,seed,vendorOrder=vendorLayout(showIndex,seed)) {
    const {vendors,count}=shows[showIndex];
    const random=rng(seed);
    const booths=Array.from({length:vendors*2},()=>Array(count).fill(null));
    const targets=selectTargets(shuffle(pool,random),challenge,favorites);
    const otherCards=pool.filter(card=>!fits(challenge,card));
    const allBooths=Array.from({length:vendors*2},(_,i)=>i);
    const sideOrder=shuffle(Array.from({length:vendors},(_,i)=>i%2),random);
    const firstPass=sideOrder.map((side,i)=>i*2+side);
    const secondPass=sideOrder.map((side,i)=>i*2+1-side);
    const targetBooths=challenge.kind==="type"?allBooths:[...shuffle(firstPass,random),...shuffle(secondPass,random)];
    targets.forEach((card,i)=>{
      const booth=booths[targetBooths[i%booths.length]];
      const slots=booth.slice(0,24).flatMap((value,index)=>value===null?[index]:[]);
      booth[slots[Math.floor(random()*slots.length)]]=card;
    });
    const filler=shuffle(challenge.kind==="type"?[...otherCards,...targets]:otherCards,random);
    const visits=new Map(targets.map(card=>[card.id,1]));
    const boothIds=booths.map(booth=>new Set(booth.filter(Boolean).map(card=>card.id)));
    function compareFor(i) {
      const opposite=boothIds[i^1];
      const prev=boothIds[i-2];
      const next=boothIds[i+2];
      const previousAlongSide=boothIds[(i^1)-2];
      const nextAlongSide=boothIds[(i^1)+2];
      const nearby=card=>6*Number(opposite.has(card.id))
        +2*Number(prev?.has(card.id)||next?.has(card.id)||false)
        +Number(previousAlongSide?.has(card.id)||nextAlongSide?.has(card.id)||false);
      return (a,b)=>nearby(a)-nearby(b) || (visits.get(a.id)||0)-(visits.get(b.id)||0);
    }
    for(const [i,booth] of booths.entries()) {
      const specialty=vendorSpecialties[vendorOrder[i].name];
      if(!specialty) continue;
      const present=boothIds[i],opposite=boothIds[i^1];
      const frontSlots=shuffle(booth.slice(0,12).flatMap((card,index)=>card?[]:[index]),random).slice(0,6);
      const available=filler.filter(card=>!present.has(card.id)&&!opposite.has(card.id)).sort(compareFor(i));
      const display=specialtyStock(available,specialty,frontSlots.length);
      display.forEach((card,index)=>{
        booth[frontSlots[index]]=card;
        present.add(card.id);
        visits.set(card.id,(visits.get(card.id)||0)+1);
      });
    }
    for(const [i,booth] of booths.entries()) {
      const present=boothIds[i];
      const compare=compareFor(i);
      const distinct=filler.filter(card=>!present.has(card.id)).sort(compare);
      const slots=shuffle(booth.flatMap((card,index)=>card?[]:[index]),random);
      let repeats;
      slots.forEach((slot,i)=>{
        let card=distinct[i];
        if(!card) {
          // Reuse scans only after exhausting the distinct stock for this table.
          repeats ||= [...filler].sort(compare);
          card=repeats[(i-distinct.length)%repeats.length];
        }
        booth[slot]=card;
        present.add(card.id);
        visits.set(card.id,(visits.get(card.id)||0)+1);
      });
    }
    return booths;
  }

  function gradeTarget(challenge,stock) {
    const matches=new Map();
    for(const booth of stock) {
      for(const card of booth) {
        if(fits(challenge,card)) matches.set(card.id,card);
      }
    }
    const sorted=[...matches.values()].sort((a,b)=>cardPoints(a)-cardPoints(b));
    const sum=values=>values.reduce((total,value)=>total+value,0);
    const low=sum(sorted.slice(0,challenge.slots).map(cardPoints));
    const high=sum(sorted.slice(-challenge.slots).map(cardPoints));
    const target=Math.ceil((low+(high-low)*.8)/5)*5;
    const withoutSirs=sorted.filter(card=>!sirBonus(card)).slice(-challenge.slots);
    return withoutSirs.length===challenge.slots?Math.min(target,sum(withoutSirs.map(cardPoints))):target;
  }

  function chooseChase(challenge,stock,seed,badges) {
    if(seed%2!==0) return null;
    const matches=new Map();
    for(const card of stock.flat()) {
      if(!badges.has(card.id)&&fits(challenge,card)&&cardPoints(card)>=220) matches.set(card.id,card);
    }
    const options=[...matches.values()].sort((a,b)=>cardPoints(b)-cardPoints(a)).slice(0,3);
    return options[Math.floor(rng(seed^0x536e6170)()*options.length)]??null;
  }

  function letterGrade(matching,slots,score,target) {
    if(matching===slots) return score>=target?"A":"B";
    if(matching/slots>=.75) return "C";
    if(matching/slots>=.5) return "D";
    return "F";
  }

  function testPick(challenge, pick, seen) {
    if (!pick) return {label:"Empty slot",points:0};
    const card = pick.face;
    if(!fits(challenge,card)) return {label:`Needs ${challenge.target}`,points:0};
    if(seen.has(card.id)) return {label:"Duplicate printing",points:0};
    seen.add(card.id);
    return {label:"Fits the brief",points:cardPoints(card),vintage:vintageBonus(card),sir:sirBonus(card)};
  }
  return {cards,byId,shows,rarityText,vendorSpecialties,vendorLayout,specialties,specialtyStock,cardPoints,vintageBonus,sirBonus,rng,shuffle,fits,featured,selectTargets,makeStock,gradeTarget,chooseChase,letterGrade,testPick};
})();
