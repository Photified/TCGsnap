"use strict";

const BinderScene = (() => {
  const width = 128;
  const height = 180;
  const aisle = 8.8;
  const exitLight=[1,.974,.875];
  const camera = {x:0,y:1.66,z:0,yaw:0,pitch:.21};
  const cardFaces = new Map();
  const boothsBranding=BINDER_DATA.shows.flatMap((_,i)=>BINDER_DATA.vendorLayout(i));
  const bannerSlots=new Map();
  let illustrated=false;
  const artSlots=new Map();
  const atlas = document.createElement("canvas");
  const atlasCtx = atlas.getContext("2d");
  let tile,tilesPerRow,signOffset,exitSlot,doorwayZ;
  let gl,software,canvas,program,texture,uniforms,staticBuffer,cardBuffer,personBuffer;
  let softwareGeometry;
  let booths = [], sections = [], people = [];
  let poses = [];
  let zoom = [1,1];

  function configureAtlas(compact) {
    atlas.width=compact?2048:4096;
    atlas.height=2048;
    tile=compact?128:176;
    tilesPerRow=Math.floor(atlas.width/tile);
    signOffset=tilesPerRow*Math.floor(atlas.height/tile)-boothsBranding.length-1;
    exitSlot=signOffset+boothsBranding.length;
    boothsBranding.forEach(({name},i)=>bannerSlots.set(name,signOffset+i));
  }

  function bounds(id) {
    const x=(id%tilesPerRow)*tile;
    const y=Math.floor(id/tilesPerRow)*tile;
    return [(x+2)/atlas.width,(y+2)/atlas.height,(x+tile-2)/atlas.width,(y+tile-2)/atlas.height];
  }

  function addToAtlas(id,image) {
    const x=(id%tilesPerRow)*tile;
    const y=Math.floor(id/tilesPerRow)*tile;
    atlasCtx.drawImage(image,x,y,tile,tile);
  }

  function drawExitLight() {
    const x=(exitSlot%tilesPerRow)*tile,y=Math.floor(exitSlot/tilesPerRow)*tile;
    const glow=atlasCtx.createRadialGradient(x+tile*.51,y+tile*.39,tile*.08,x+tile*.51,y+tile*.45,tile*.72);
    glow.addColorStop(0,"#fffdf1");
    glow.addColorStop(.62,"#fff5d5");
    glow.addColorStop(1,"#b9d5e3");
    atlasCtx.fillStyle=glow;
    atlasCtx.fillRect(x,y,tile,tile);
  }

  function drawBoothBanners(pictures=[]) {
    const art=document.createElement("canvas");
    art.width=840;
    art.height=238;
    const ctx=art.getContext("2d");
    boothsBranding.forEach(({name,color},i)=>{
      ctx.fillStyle="#192235";
      ctx.fillRect(0,0,art.width,art.height);
      const image=pictures[i%pictures.length];
      if(image) {
        const cropWidth=image.width*.89;
        const cropHeight=cropWidth*art.height/art.width;
        const left=(image.width-cropWidth)/2;
        const top=image.height*.34-cropHeight/2;
        ctx.drawImage(image,left,top,cropWidth,cropHeight,0,0,art.width,art.height);
      }
      const shade=ctx.createLinearGradient(0,0,0,art.height);
      shade.addColorStop(0,"#0d142c20");
      shade.addColorStop(.37,"#080c1b4f");
      shade.addColorStop(1,"#080c1bde");
      ctx.fillStyle=shade;
      ctx.fillRect(0,0,art.width,art.height);
      ctx.fillStyle=color;
      ctx.fillRect(0,art.height-9,art.width,9);
      const specialty=BINDER_DATA.vendorSpecialties[name];
      const titleY=specialty?104:136;
      ctx.font="900 84px system-ui";
      ctx.textAlign="center";
      ctx.textBaseline="middle";
      ctx.lineJoin="round";
      ctx.lineWidth=13;
      ctx.strokeStyle="#13172a";
      ctx.fillStyle="#fff8ea";
      ctx.save();
      ctx.shadowColor="#070a12";
      ctx.shadowBlur=17;
      ctx.shadowOffsetY=9;
      ctx.strokeText(name.toUpperCase(),art.width/2,titleY,art.width-75);
      ctx.restore();
      ctx.strokeText(name.toUpperCase(),art.width/2,titleY,art.width-75);
      ctx.fillText(name.toUpperCase(),art.width/2,titleY,art.width-75);
      if(specialty) {
        ctx.font="900 46px system-ui";
        ctx.lineWidth=8;
        ctx.fillStyle="#ffdf7b";
        ctx.strokeText(specialty.toUpperCase(),art.width/2,186);
        ctx.fillText(specialty.toUpperCase(),art.width/2,186);
      }
      addToAtlas(bannerSlots.get(name),art);
    });
  }

  function decorateBanners(pictures) {
    if(!pictures.length) return;
    drawBoothBanners(pictures);
    illustrated=true;
    uploadAtlas();
  }

  function uploadAtlas() {
    if (!gl) return;
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,atlas);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  function rememberScan(card,blob) {
    if(cardFaces.has(card.id)) return;
    while(cardFaces.size>=360) {
      const [id,source]=cardFaces.entries().next().value;
      if(source.startsWith("blob:")) URL.revokeObjectURL(source);
      cardFaces.delete(id);
    }
    cardFaces.set(card.id,URL.createObjectURL(blob));
  }

  function useArt(entries) {
    artSlots.clear();
    if(entries.length>signOffset) throw Error("This route has too many textures.");
    entries.forEach(({card,bitmap,blob},index)=>{
      artSlots.set(card.id,index);
      addToAtlas(index,bitmap);
      rememberScan(card,blob);
    });
    if(!illustrated&&entries.length) {
      drawBoothBanners(entries.slice(0,12).map(entry=>entry.bitmap));
      illustrated=true;
    }
    uploadAtlas();
  }

  function addPhoto(card,image) {
    const face=document.createElement("canvas");
    face.width=width;
    face.height=height;
    const c=face.getContext("2d");
    const ratio=Math.max(width/image.width,height/image.height);
    const w=image.width*ratio, h=image.height*ratio;
    c.drawImage(image,(width-w)/2,(height-h)/2,w,h);
    if(artSlots.has(card.id)) addToAtlas(artSlots.get(card.id),face);
    const previous=cardFaces.get(card.id);
    if(previous?.startsWith("blob:")) URL.revokeObjectURL(previous);
    cardFaces.set(card.id,face.toDataURL("image/jpeg",.91));
    uploadAtlas();
    return face;
  }

  const shaders = {
    vertex:`
      attribute vec3 p;
      attribute vec3 color;
      attribute vec2 uv;
      uniform vec3 eye;
      uniform vec4 rotation;
      uniform vec2 zoom;
      varying vec3 vColor;
      varying vec2 vUv;
      varying float vDist;
      void main() {
        vec3 d=p-eye;
        vec2 horizontal=vec2(d.x*rotation.x-d.z*rotation.y,d.x*rotation.y+d.z*rotation.x);
        vec2 vertical=vec2(d.y*rotation.z+horizontal.y*rotation.w,horizontal.y*rotation.z-d.y*rotation.w);
        vColor=color;
        vUv=uv;
        vDist=vertical.y;
        gl_Position=vec4(horizontal.x*zoom.x,vertical.x*zoom.y,1.0014*vertical.y-.11,vertical.y);
      }`,
    fragment:`
      precision mediump float;
      uniform sampler2D atlas;
      uniform bool textured;
      varying vec3 vColor;
      varying vec2 vUv;
      varying float vDist;
      void main() {
        vec3 base=vColor;
        if (textured) base *= texture2D(atlas,vUv).rgb;
        float fog=smoothstep(10.0,50.0,vDist)*0.93;
        gl_FragColor=vec4(mix(base,vec3(.105,.119,.171),fog),1.0);
      }`
  };

  function init(element) {
    canvas=element;
    gl=canvas.getContext("webgl",{alpha:false,antialias:true});
    configureAtlas(gl&&gl.getParameter(gl.MAX_TEXTURE_SIZE)<4096);
    drawExitLight();
    if (!gl) {
      software=canvas.getContext("2d",{alpha:false});
      if (!software) return false;
      drawBoothBanners();
      return true;
    }
    function compile(kind,source) {
      const shader=gl.createShader(kind);
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      return shader;
    }
    program=gl.createProgram();
    const uvPrecision=gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER,gl.HIGH_FLOAT)?.precision?"highp":"mediump";
    const declareUv=source=>source.replace("varying vec2 vUv",`varying ${uvPrecision} vec2 vUv`);
    gl.attachShader(program,compile(gl.VERTEX_SHADER,declareUv(shaders.vertex)));
    gl.attachShader(program,compile(gl.FRAGMENT_SHADER,declareUv(shaders.fragment)));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    uniforms=Object.fromEntries(["eye","rotation","zoom","textured","atlas"].map(key => [key,gl.getUniformLocation(program,key)]));
    gl.uniform1i(uniforms.atlas,0);
    texture=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    const anisotropy=gl.getExtension("EXT_texture_filter_anisotropic")||
      gl.getExtension("WEBKIT_EXT_texture_filter_anisotropic")||
      gl.getExtension("MOZ_EXT_texture_filter_anisotropic");
    if(anisotropy) {
      const max=gl.getParameter(anisotropy.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
      gl.texParameterf(gl.TEXTURE_2D,anisotropy.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(8,max));
    }
    drawBoothBanners();
    uploadAtlas();
    staticBuffer=gl.createBuffer();
    cardBuffer=gl.createBuffer();
    personBuffer=gl.createBuffer();
    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(.105,.119,.171,1);
    return true;
  }

  const rgbCache=new Map();
  function rgb(hex,shade=1) {
    if (!rgbCache.has(hex)) {
      const val=parseInt(hex.slice(1),16);
      rgbCache.set(hex,[(val>>16)/255,((val>>8)&255)/255,(val&255)/255]);
    }
    return rgbCache.get(hex).map(value => Math.min(value*shade,1));
  }

  function quad(out,a,b,c,d,color,uv=[0,0,1,1]) {
    const [u0,v0,u1,v1]=uv;
    function vertex(point,u,v) {
      out.push(point[0],point[1],point[2],color[0],color[1],color[2],u,v);
    }
    vertex(a,u0,v0);vertex(b,u1,v0);vertex(c,u1,v1);
    vertex(a,u0,v0);vertex(c,u1,v1);vertex(d,u0,v1);
  }

  function box(out,x1,y1,z1,x2,y2,z2,hex,light=0) {
    const a=[x1,y1,z1], b=[x2,y1,z1], c=[x2,y2,z1], d=[x1,y2,z1];
    const e=[x1,y1,z2], f=[x2,y1,z2], g=[x2,y2,z2], h=[x1,y2,z2];
    const color=shade=>{
      const base=rgb(hex,shade);
      return light?base.map((value,i)=>value+(exitLight[i]-value)*light):base;
    };
    quad(out,a,b,c,d,color(.84));quad(out,b,f,g,c,color(.67));
    quad(out,f,e,h,g,color(.74));quad(out,e,a,d,h,color(.75));
    quad(out,d,c,g,h,color(1.10));quad(out,e,f,b,a,color(.47));
  }

  function sideBox(out,side,x1,y1,z1,x2,y2,z2,color) {
    box(out,Math.min(side*x1,side*x2),y1,z1,Math.max(side*x1,side*x2),y2,z2,color);
  }

  function floor(out,textured,length,index) {
    const floorColor=["#3d3b4c","#393a50","#333b50"][index];
    box(out,-10,-.12,-5,10,-.005,length+12,floorColor);
    const carpet=["#373446","#353649","#30394d"][index];
    box(out,-1.10,-.006,-4,1.10,.011,length+8,carpet);
    for(let z=-3;z<length+8;z+=2.35) {
      const panel=Math.floor((z+4)/2.35);
      const inset=panel%2===0?.43:.13;
      box(out,-1.095,.012,z,inset,.014,z+2.33,index===2?"#364156":"#3b3a4d");
      box(out,inset+.012,.012,z+.012,1.095,.014,z+2.34,index===2?"#333d51":"#3a3949");
    }
    box(out,-10,0,-5,-5.75,6.6,length+12,"#313245");
    box(out,5.75,0,-5,10,6.6,length+12,"#313245");
    box(out,-6,5.8,-5,6,6,length+12,"#252b3d");
    const door=doorwayZ;
    const jamb=1.43,lintel=2.87;
    box(out,-6,-.02,door,-jamb,6,door+.30,"#424355");
    box(out,jamb,-.02,door,6,6,door+.30,"#424355");
    box(out,-jamb,lintel,door,jamb,6,door+.30,"#424355");
    box(out,-jamb-.12,0,door-.10,-jamb+.025,lintel+.14,door+.36,"#aaa5a3");
    box(out,jamb-.025,0,door-.10,jamb+.12,lintel+.14,door+.36,"#aaa5a3");
    box(out,-jamb,lintel-.04,door-.10,jamb,lintel+.14,door+.36,"#aaa5a3");
    box(out,-jamb+.027,.016,door-.10,jamb-.027,.031,door+.43,"#b9ae99");
    quad(out,[-1.48,.019,door-.55],[1.48,.019,door-.55],
      [1.82,.019,door+3.45],[-1.82,.019,door+3.45],rgb("#d9c9a4"));
    const outside=door+3.45;
    quad(textured,[-3.2,4.35,outside],[3.2,4.35,outside],[3.2,0,outside],[-3.2,0,outside],
      [1,1,1],bounds(exitSlot));
    for (let z=-3;z<length+8;z+=4.4) {
      box(out,-5.75,5.05,z,5.75,5.19,z+.23,"#575b6b");
      box(out,-2.6,5.02,z+.07,-.9,5.052,z+.18,"#f6dba4");
      box(out,.9,5.02,z+.07,2.6,5.052,z+.18,"#eddba9");
      box(out,-5.6,0,z,-5.48,5.1,z+.21,"#5e6070");
      box(out,5.48,0,z,5.6,5.1,z+.21,"#5e6070");
    }
    for (let z=0;z<length+9;z+=aisle) {
      box(out,-5.7,.31,z,-5.4,.38,z+5.5,"#8d627d");
      box(out,5.4,.31,z,5.7,.38,z+5.5,"#8d627d");
    }
  }

  const layouts=[
    [{cols:4,rows:3},{cols:6,rows:3},{cols:4,rows:3},{cols:4,rows:3}],
    [{cols:5,rows:3},{cols:6,rows:3},{cols:7,rows:3},{cols:6,rows:3}],
    [{cols:6,rows:4},{cols:6,rows:3},{cols:7,rows:4},{cols:8,rows:4,cap:30}]
  ];
  const skinColors=["#c28a6c","#8f5d53","#e2ac8f","#ab7563","#d19b77"];
  const hairColors=["#463a4a","#302d3e","#70504a","#423a42","#4a3c43"];
  const shopperColors=["#5c829b","#a25768","#a48768","#636ca1","#7b987f","#a86357","#877293"];

  const accessoryColors=["#d4bb88","#a85e56","#7f9abc","#4b5f54","#824e74","#423c49"];

  function actorBox(out,pose,left,y,back,right,top,front,color) {
    const {x,z,side,direction,light}=pose;
    const a=(side?-side:direction)*back;
    const b=(side?-side:direction)*front;
    if(side) {
      box(out,x+Math.min(a,b),y+pose.y,z+left,x+Math.max(a,b),top+pose.y,z+right,color,light);
    } else {
      box(out,x+left,y+pose.y,z+Math.min(a,b),x+right,top+pose.y,z+Math.max(a,b),color,light);
    }
  }

  function person(out,pose) {
    const {index,shirt,walking,phase,gesture,tall}=pose;
    const woman=index%5<2;
    const hairstyle=Math.floor(index/5)%4;
    const skin=skinColors[(index*3)%skinColors.length];
    const hair=hairColors[(index*7)%hairColors.length];
    const accent=accessoryColors[(index*5+1)%accessoryColors.length];
    const step=walking?Math.sin(phase)*.16:0;
    const swing=walking?Math.sin(phase)*.105:0;
    const pants=["#38394a","#3f4359","#423b46"][index%3];
    const body=(a,b,c,d,e,f,color)=>actorBox(out,pose,a,b,c,d,e,f,color);
    for(const side of [-1,1]) {
      const x=side*.104,d=step*side;
      body(x-.073,.06,d-.084,x+.073,.78,d+.084,pants);
      body(x-.081,.018,d-.10,x+.081,.096,d+.129,"#272a35");
      const arm=side*(woman?.208:.219);
      const reach=walking?-swing*side:side>0?gesture*.24:0;
      const elbow=.94+tall+(walking||side<0?0:gesture*.13);
      body(arm-.062,elbow-.023,-.067,arm+.062,1.36+tall,.065,shirt);
      body(arm-.059,elbow-.074,Math.min(-.055,reach-.047),
        arm+.059,elbow+.031,Math.max(.064,reach+.037),shirt);
      body(arm-.055,elbow-.137,reach-.045,arm+.055,elbow-.035,reach+.072,skin);
    }
    const shoulder=woman?.161:.176;
    body(-shoulder,.75,-.122,shoulder,1.38+tall,.122,shirt);
    body(-.168,.75,-.128,.168,.81,.126,pants);
    if(index%3===0) {
      body(-.129,.91,-.217,.129,1.28+tall,-.126,accent);
      body(-.139,1.12+tall,.123,-.096,1.34+tall,.140,"#44475a");
      body(.096,1.12+tall,.123,.139,1.34+tall,.140,"#44475a");
    } else if(index%3===1) {
      body(-.053,1.15+tall,.121,.053,1.30+tall,.138,accent);
      body(-.024,1.18+tall,.137,.020,1.26+tall,.143,"#f4eee0");
    }
    const headWidth=index%4===0?.128:.114;
    body(-.071,1.32+tall,-.062,.071,1.46+tall,.065,skin);
    body(-headWidth,1.39+tall,-.104,headWidth,1.68+tall,.104,skin);
    body(-headWidth-.010,1.63+tall,-.115,headWidth+.010,1.72+tall,.111,hair);
    if(woman&&hairstyle===0) {
      body(-headWidth-.024,1.285+tall,-.128,headWidth+.024,1.665+tall,-.050,hair);
      body(-headWidth-.023,1.304+tall,-.065,-headWidth+.015,1.637+tall,.076,hair);
      body(headWidth-.015,1.319+tall,-.067,headWidth+.023,1.633+tall,.058,hair);
    } else if(woman&&hairstyle===1) {
      body(-headWidth,1.507+tall,-.129,headWidth,1.661+tall,-.056,hair);
      body(-.056,1.507+tall,-.160,.056,1.596+tall,-.100,accent);
      body(-.062,1.347+tall,-.204,.062,1.561+tall,-.147,hair);
    } else if(woman&&hairstyle===2) {
      body(-headWidth-.020,1.407+tall,-.124,headWidth+.020,1.665+tall,-.050,hair);
      body(-headWidth-.018,1.409+tall,-.069,-headWidth+.017,1.647+tall,.091,hair);
      body(headWidth-.017,1.409+tall,-.069,headWidth+.018,1.647+tall,.091,hair);
      body(-headWidth,1.584+tall,.099,.034,1.673+tall,.122,hair);
    } else if(index%4===0) {
      body(-headWidth-.015,1.41+tall,-.118,headWidth+.015,1.66+tall,-.050,hair);
    } else if(index%4===1) {
      body(-headWidth-.007,1.54+tall,.092,-.030,1.67+tall,.121,hair);
    }
    if(woman&&hairstyle===3) {
      body(-.144,1.668+tall,-.128,.144,1.723+tall,.166,accent);
      body(-.113,1.713+tall,-.104,.113,1.783+tall,.098,accent);
    } else if(!woman&&index%5===0) {
      body(-.148,1.676+tall,-.130,.148,1.748+tall,.175,accent);
      body(-.116,1.738+tall,-.109,.116,1.806+tall,.105,accent);
    } else if(index%5===2) {
      body(-.132,1.644+tall,-.113,.132,1.724+tall,.117,accent);
      body(-.105,1.71+tall,-.096,.105,1.790+tall,.100,accent);
    }
    if(index%4===1||index%7===0) {
      body(-.097,1.509+tall,.104,-.016,1.562+tall,.125,"#273047");
      body(.016,1.509+tall,.104,.097,1.562+tall,.125,"#273047");
      body(-.018,1.537+tall,.116,.018,1.548+tall,.126,"#273047");
      body(-.079,1.522+tall,.125,-.034,1.548+tall,.133,"#a3bfd0");
      body(.034,1.522+tall,.125,.079,1.548+tall,.133,"#a3bfd0");
    } else {
      body(-.072,1.522+tall,.101,-.041,1.549+tall,.112,"#332a35");
      body(.041,1.522+tall,.101,.072,1.549+tall,.112,"#332a35");
    }
    body(-.022,1.473+tall,.102,.022,1.521+tall,.130,skin);
    if(woman&&index%2===0) {
      body(-headWidth-.013,1.420+tall,.037,-headWidth+.005,1.445+tall,.064,"#d6b779");
      body(headWidth-.005,1.420+tall,.037,headWidth+.013,1.445+tall,.064,"#d6b779");
    } else if(!woman&&index%6===3) {
      body(-.067,1.392+tall,.102,.067,1.465+tall,.117,hair);
    }
    body(-.038,1.433+tall,.116,.038,1.449+tall,.127,"#6f3e40");
  }

  function vendorGesture(seconds,index) {
    const period=9+index%4;
    const phase=(seconds+index*2.16)%period;
    return phase<1.6 ? Math.sin(phase*Math.PI/1.6)**2 : 0;
  }

  function crowdGeometry(seconds) {
    const out=[];
    poses=[];
    const cy=Math.cos(camera.yaw),sy=Math.sin(camera.yaw);
    for(const actor of people) {
      const {index,side,shirt}=actor;
      let x,z,direction=0,phase=0,gesture=0,light=0;
      if(side) {
        gesture=vendorGesture(seconds,index);
        x=side*(3.31-gesture*.07);
        z=actor.z+.08*Math.sin(seconds*.41+index);
      } else {
        const travel=actor.offset+actor.speed*seconds;
        const cycle=travel%(2*actor.span);
        direction=cycle<actor.span?1:-1;
        z=Math.min(cycle,2*actor.span-cycle)-8;
        light=Math.max(0,(z-doorwayZ+.08)/2.42);
        if(light>=1) continue;
        light=light*light*(3-2*light);
        x=actor.lane*(.64+.13*Math.sin(seconds*.71+actor.phase));
        phase=seconds*actor.speed*10+actor.phase;
      }
      const dx=x-camera.x,dz=z-camera.z;
      const depth=dx*sy+dz*cy;
      const horizontal=dx*cy-dz*sy;
      if(depth<-.72||depth>43||Math.abs(horizontal)>(Math.max(0,depth)+.7)/zoom[0]+.9) continue;
      const walking=!side;
      const y=walking?Math.abs(Math.sin(phase))*.025:0;
      const tall=(Math.floor(index/3)%5-1)*.027-(index%5<2?.048:0);
      const pose={index,side,shirt,x,y,z,walking,phase,direction,gesture,light,tall};
      poses.push(pose);
      person(out,pose);
    }
    return out;
  }

  function table(out,textured,booth,layout,stock) {
    const {side,z,index,name,color}=booth;
    const near=1.18, far=2.66, tableY=.94, start=z-3.63, end=z+3.63;
    sideBox(out,side,near,.14,start,far,tableY-.04,end,color);
    sideBox(out,side,near-.03,tableY-.06,start-.045,far+.04,tableY,end+.045,"#d9c9bb");
    sideBox(out,side,near-.062,.62,start+.17,near-.03,.69,end-.17,"#e7af8a");
    for (let zLeg=start+.18;zLeg<end;zLeg+=1.44) {
      sideBox(out,side,near-.035,.19,zLeg,near-.034,.59,zLeg+.036,"#494052");
    }
    const back=4.29;
    sideBox(out,side,back,0,start-.23,4.43,1.065,end+.23,color);
    sideBox(out,side,back,2.747,start-.23,4.43,2.90,end+.23,color);
    sideBox(out,side,back,1.06,start-.23,4.43,2.75,z-2.94,color);
    sideBox(out,side,back,1.06,z+2.94,4.43,2.75,end+.23,color);
    const [u1,v1,u2,v2]=bounds(bannerSlots.get(name));
    for(let i=0;i<6;i++) {
      const left=z+side*(2.94-i*.98),right=z+side*(2.94-(i+1)*.98);
      const from=u1+(u2-u1)*i/6,to=u1+(u2-u1)*(i+1)/6;
      quad(textured,[side*4.261,2.75,left],[side*4.261,2.75,right],
        [side*4.261,1.06,right],[side*4.261,1.06,left],[1,1,1],[from,v1,to,v2]);
    }
    people.push({side,z:z-.14,index:index+layout*11,shirt:color});
    if(layout===2&&index%3===0) {
      people.push({side,z:z+2.10,index:index+47,shirt:accessoryColors[index%accessoryColors.length]});
    }

    const boothCards=[];
    const groupWidth=1.72;
    let position=0;
    layouts[layout].forEach((group,g) => {
      const zMid=start+.78+g*1.91;
      const widthStep=Math.min(.253,groupWidth/group.cols);
      const zStart=zMid-group.cols*widthStep/2;
      const xStart=near+.13;
      const depthStep=.289;
      const slope=.46+(g===0?.13:0);
      const trayBase=tableY+.075+(g===0?.1:0);
      const nearX=xStart-.066;
      const farX=xStart+group.rows*depthStep+.06;
      const nearY=trayBase+(nearX-xStart)*slope;
      const farY=trayBase+(farX-xStart)*slope;
      const z1=zStart-.06,z2=zStart+group.cols*widthStep+.06;
      const trayColor=g===0?"#5c536a":g===1?"#654e49":"#3e485b";
      quad(out,[side*nearX,nearY,z1],[side*nearX,nearY,z2],[side*farX,farY,z2],[side*farX,farY,z1],rgb(trayColor));
      sideBox(out,side,nearX-.021,tableY,z1,nearX,nearY+.023,z2,g===0?"#a997a9":"#8d7c82");
      sideBox(out,side,farX,tableY,z1,farX+.035,farY+.018,z2,"#746879");
      for(const edge of [z1,z2]) {
        quad(out,[side*nearX,tableY,edge],[side*farX,tableY,edge],
          [side*farX,farY,edge],[side*nearX,nearY,edge],rgb(trayColor,.79));
      }
      if(g===1) {
        const seam=zStart+3*widthStep;
        quad(out,[side*nearX,nearY+.009,seam-.014],[side*nearX,nearY+.009,seam+.014],
          [side*farX,farY+.009,seam+.014],[side*farX,farY+.009,seam-.014],rgb("#b29e83"));
      }
      for (let r=0;r<group.rows;r++) {
        for (let c=0;c<group.cols;c++) {
          if(!stock.length || r*group.cols+c >= (group.cap ?? Infinity)) continue;
          const x1=xStart+r*depthStep+.017, x2=x1+.247;
          const y1=trayBase+(x1-xStart)*slope+.013,y2=y1+(x2-x1)*slope;
          const front=zStart+c*widthStep+.017, back=front+widthStep-.036;
          boothCards.push({face:stock[position++],booth:index,x1:x1*side,x2:x2*side,y1,y2,z1:front,z2:back,side,taken:false});
        }
      }
    });
    return boothCards;
  }

  function setShow(index,stock=[],vendorOrder=BINDER_DATA.vendorLayout(index)) {
    const show=BINDER_DATA.shows[index];
    const out=[],textured=[];
    booths=[];
    people=[];
    const length=show.vendors*aisle;
    doorwayZ=length+8;
    floor(out,textured,length,index);
    const stations=[];
    for(let i=0;i<show.vendors;i++) {
      const z=5+i*aisle, side=i%2===0?1:-1;
      const entry={...vendorOrder[2*i],z,side,index:2*i};
      const opposite={...vendorOrder[2*i+1],z,side:-side,index:2*i+1};
      for(const booth of [entry,opposite]) {
        booth.cards=table(out,textured,booth,index,stock[booth.index]||[]);
        booths.push(booth);
      }
      stations.push({primary:entry,opposite});
    }
    const span=doorwayZ+3.25+8;
    const random=BINDER_DATA.rng(411+index*878);
    for(let i=0;i<show.shoppers;i++) {
      const offset=span*(i+.55+(random()-.5)*.5)/show.shoppers;
      people.push({side:0,index:i+64,span,
        offset:i%2===0?offset:span*2-offset,
        lane:i%2===0?1:-1,speed:.48+random()*.44,
        phase:random()*Math.PI*2,shirt:shopperColors[i%shopperColors.length]});
    }
    if (gl) {
      gl.bindBuffer(gl.ARRAY_BUFFER,staticBuffer);
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([...out,...textured]),gl.STATIC_DRAW);
      sections=[out.length/8,textured.length/8];
    } else {
      softwareGeometry=[...toFaces(out,false),...toFaces(textured,true)];
    }
    return {end:length,booths,stations};
  }

  function drawBuffer(buffer,offset,count,textured) {
    if (!count) return;
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    for (const [key,size,offset] of [["p",3,0],["color",3,12],["uv",2,24]]) {
      const loc=gl.getAttribLocation(program,key);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc,size,gl.FLOAT,false,32,offset);
    }
    gl.uniform1i(uniforms.textured,textured);
    gl.drawArrays(gl.TRIANGLES,offset,count);
  }

  function visibleCardGeometry(highlight) {
    const geometry=[];
    const forward=Math.cos(camera.yaw),across=Math.sin(camera.yaw);
    for(const booth of booths) {
      const distance=booth.z-camera.z;
      const depth=(booth.side*1.9-camera.x)*across+distance*forward;
      if(Math.abs(distance)>37||depth<-4.2) continue;
      for(const card of booth.cards) {
        if(card.taken) continue;
        const selected=highlight===card;
        const front=card.side>0 ? card.z2 : card.z1;
        const back=card.side>0 ? card.z1 : card.z2;
        const n=1.04+(card.face.rarity===3?.09:0);
        quad(geometry,[card.x2,card.y2,front],[card.x2,card.y2,back],
          [card.x1,card.y1,back],[card.x1,card.y1,front],selected?[1.58,1.47,1.18]:[n,n,n],bounds(artSlots.get(card.face.id)));
      }
    }
    return geometry;
  }

  function toFaces(vertices,textured) {
    const faces=[];
    for(let i=0;i<vertices.length;i+=48) {
      const points=[0,8,16,40].map(offset=>vertices.slice(i+offset,i+offset+3));
      const zs=points.map(point=>point[2]);
      const minZ=Math.min(...zs),maxZ=Math.max(...zs);
      const uv=textured?[vertices[i+6],vertices[i+7],vertices[i+22],vertices[i+23]]:null;
      const flatDisplay=!textured&&points.every(point=>point[1]>.85&&point[1]<1.85);
      const lowShell=points.every(point=>point[1]<.13);
      let bias=0;
      if(maxZ-minZ>40) bias=100-(lowShell?points[0][1]*27:0);
      else if(flatDisplay) bias=(maxZ-minZ)*.7+.12;
      faces.push({points,minZ,maxZ,uv,color:vertices.slice(i+3,i+6),bias});
    }
    return faces;
  }

  function clipNear(points) {
    const near=.14, clipped=[];
    for(let i=0;i<points.length;i++) {
      const a=points[i],b=points[(i+1)%points.length];
      if(a[2]>=near) clipped.push(a);
      if((a[2]>=near)===(b[2]>=near)) continue;
      const t=(near-a[2])/(b[2]-a[2]);
      clipped.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,near]);
    }
    return clipped;
  }

  function polygon(ctx,points) {
    ctx.beginPath();
    ctx.moveTo(points[0][0],points[0][1]);
    for(let i=1;i<points.length;i++) ctx.lineTo(points[i][0],points[i][1]);
    ctx.closePath();
  }

  function drawAtlasFace(ctx,points,uv) {
    const sx=uv[0]*atlas.width,sy=uv[1]*atlas.height;
    const sw=(uv[2]-uv[0])*atlas.width,sh=(uv[3]-uv[1])*atlas.height;
    const [a,b,c,d]=points;
    const across=[a[0]+c[0]-b[0],a[1]+c[1]-b[1]];
    function paint(end,side,mask) {
      ctx.save();
      polygon(ctx,mask);
      ctx.clip();
      ctx.transform((end[0]-a[0])/sw,(end[1]-a[1])/sw,
        (side[0]-a[0])/sh,(side[1]-a[1])/sh,a[0],a[1]);
      ctx.drawImage(atlas,sx,sy,sw,sh,0,0,sw,sh);
      ctx.restore();
    }
    if(Math.hypot(d[0]-across[0],d[1]-across[1])<.55) {
      paint(b,d,points);
      return;
    }
    // Overlap the two clips at their shared edge to avoid a hairline in the art.
    const dx=c[0]-a[0],dy=c[1]-a[1],length=Math.hypot(dx,dy);
    if(!length) return;
    const direction=Math.sign(dx*(d[1]-a[1])-dy*(d[0]-a[0]));
    const shiftX=-dy/length*direction,shiftY=dx/length*direction;
    ctx.save();
    polygon(ctx,points);
    ctx.clip();
    paint(b,across,[a,b,c,[c[0]+shiftX,c[1]+shiftY],[a[0]+shiftX,a[1]+shiftY]]);
    paint([a[0]+c[0]-d[0],a[1]+c[1]-d[1]],d,[a,c,d]);
    ctx.restore();
  }

  function drawSoftware(w,h,rotation,geometry,crowd) {
    const ctx=software;
    const sky=[27,30,44];
    ctx.fillStyle="#1b1e2c";
    ctx.fillRect(0,0,w,h);
    const [cy,sy,cp,sp]=rotation;
    const fx=w*zoom[0]/2,fy=h*zoom[1]/2;
    const list=[];
    const faces=softwareGeometry.concat(toFaces(crowd,false),toFaces(geometry,true));
    for(const face of faces) {
      if(face.maxZ<camera.z-43||face.minZ>camera.z+43) continue;
      let rotated=face.points.map(point => {
        const dx=point[0]-camera.x,dy=point[1]-camera.y,dz=point[2]-camera.z;
        const z=dx*sy+dz*cy;
        return [dx*cy-dz*sy,dy*cp+z*sp,z*cp-dy*sp];
      });
      if(rotated.every(point=>point[2]<.14)) continue;
      const depth=rotated.reduce((sum,point)=>sum+point[2],0)/4;
      if(rotated.some(point=>point[2]<.14)) {
        if (face.uv) continue;
        rotated=clipNear(rotated);
      }
      const points=rotated.map(([x,y,z])=>[w/2+x/z*fx,h/2-y/z*fy]);
      if(points.every(point=>point[0]<0)||points.every(point=>point[0]>w)||
        points.every(point=>point[1]<0)||points.every(point=>point[1]>h)) continue;
      const fog=Math.min(.93,Math.max(0,(depth-10)/40)*.93);
      list.push({points,uv:face.uv,color:face.color,fog,order:face.bias+depth});
    }
    list.sort((a,b)=>b.order-a.order);
    for(const face of list) {
      const {points,uv,color,fog}=face;
      if(uv) {
        drawAtlasFace(ctx,points,uv);
        if(fog>.04 || color[0]>1.25) {
          polygon(ctx,points);
          ctx.fillStyle=color[0]>1.25?"#ffdf842e":`rgba(27,30,44,${fog})`;
          ctx.fill();
        }
      } else {
        polygon(ctx,points);
        ctx.fillStyle=`rgb(${color.map((value,i)=>Math.round(value*255*(1-fog)+sky[i]*fog)).join(",")})`;
        ctx.fill();
      }
    }
  }

  function draw(highlight,seconds=0) {
    const cssWidth=canvas.clientWidth,cssHeight=canvas.clientHeight;
    const pixelBudget=gl?2900000:1600000;
    const ratio=Math.min(window.devicePixelRatio||1,gl?2.75:1.8,Math.sqrt(pixelBudget/(cssWidth*cssHeight)));
    const w=Math.round(cssWidth*ratio),h=Math.round(cssHeight*ratio);
    if(!w||!h) return;
    if(canvas.width!==w||canvas.height!==h) {
      canvas.width=w;canvas.height=h;
    }
    const a=w/h;
    zoom=[1.50/Math.max(.92,a),1.50*a/Math.max(.92,a)];
    const rotation=[Math.cos(camera.yaw),Math.sin(camera.yaw),Math.cos(camera.pitch),Math.sin(camera.pitch)];
    const geometry=visibleCardGeometry(highlight);
    const crowd=crowdGeometry(seconds);
    if(!gl) {
      drawSoftware(w,h,rotation,geometry,crowd);
      return;
    }
    gl.viewport(0,0,w,h);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform3f(uniforms.eye,camera.x,camera.y,camera.z);
    gl.uniform4fv(uniforms.rotation,rotation);
    gl.uniform2fv(uniforms.zoom,zoom);
    drawBuffer(staticBuffer,0,sections[0],false);
    drawBuffer(staticBuffer,sections[0],sections[1],true);
    gl.bindBuffer(gl.ARRAY_BUFFER,personBuffer);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(crowd),gl.DYNAMIC_DRAW);
    drawBuffer(personBuffer,0,crowd.length/8,false);
    gl.bindBuffer(gl.ARRAY_BUFFER,cardBuffer);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(geometry),gl.DYNAMIC_DRAW);
    drawBuffer(cardBuffer,0,geometry.length/8,true);
  }

  function hit(clientX,clientY) {
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h) return null;
    const x=(clientX/w*2-1)/zoom[0],y=(1-clientY/h*2)/zoom[1];
    const sp=Math.sin(camera.pitch),cp=Math.cos(camera.pitch),sy=Math.sin(camera.yaw),cy=Math.cos(camera.yaw);
    const depth=cp+y*sp;
    const dx=x*cy+depth*sy,dy=y*cp-sp,dz=depth*cy-x*sy;
    let result=null, best=16;
    for(const {cards,z} of booths) {
      if(Math.abs(z-camera.z)>18) continue;
      for(const card of cards) {
        if(card.taken) continue;
        const slope=(card.y2-card.y1)/(card.x2-card.x1);
        const t=(card.y1+slope*(camera.x-card.x1)-camera.y)/(dy-slope*dx);
        if(t<.07 || t>=best || !Number.isFinite(t)) continue;
        const xx=camera.x+dx*t, zz=camera.z+dz*t;
        if(xx<Math.min(card.x1,card.x2) || xx>Math.max(card.x1,card.x2) || zz<card.z1 || zz>card.z2) continue;
        best=t;
        result=card;
      }
    }
    if(result) {
      for(const pose of poses) {
        if(!pose.walking || Math.abs(dz)<.001) continue;
        const at=(pose.z-camera.z)/dz;
        if(at<=.13 || at>=best) continue;
        const x=camera.x+dx*at,y=camera.y+dy*at-pose.y;
        const height=pose.tall;
        const shoulder=y>=.77 && y<=1.36+height && Math.abs(x-pose.x)<.18;
        const head=y>1.36+height && y<=1.71+height && Math.abs(x-pose.x)<.115;
        if(shoulder||head) return null;
      }
    }
    return result;
  }

  return {init,setShow,draw,hit,camera,cardFaces,useArt,decorateBanners,rememberScan,addPhoto,aisle};
})();
