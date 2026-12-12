'use strict';
function makeWire(){
  const SERVICE="F17A0001-AB12-4E80-91C3-37DCE5291001", NONCE="F17A0002-AB12-4E80-91C3-37DCE5291001", BODY="F17A0003-AB12-4E80-91C3-37DCE5291001", AUTH="F17A0004-AB12-4E80-91C3-37DCE5291001", ACK="F17A0005-AB12-4E80-91C3-37DCE5291001";
  const K=[0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
  const ascii=s=>Uint8Array.from(s,c=>c.charCodeAt(0));
  const hex=a=>Array.from(a,b=>b.toString(16).padStart(2,"0")).join("");
  function unhex(s){if(typeof s!=="string"||s.length%2||!/^[0-9a-f]+$/i.test(s))throw Error("十六进制格式错误");return Uint8Array.from(s.match(/../g),b=>parseInt(b,16));}
  function concat(...arrays){const out=new Uint8Array(arrays.reduce((s,a)=>s+a.length,0));let p=0;arrays.forEach(a=>{out.set(a,p);p+=a.length;});return out;}
  const rr=(x,n)=>(x>>>n)|(x<<(32-n));
  function sha256(message){
    const bytes=new Uint8Array(Math.ceil((message.length+9)/64)*64);bytes.set(message);bytes[message.length]=128;
    const dv=new DataView(bytes.buffer);dv.setUint32(bytes.length-8,Math.floor(message.length/0x20000000));dv.setUint32(bytes.length-4,message.length*8);
    const h=new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]),w=new Uint32Array(64);
    for(let p=0;p<bytes.length;p+=64){
      for(let i=0;i<16;i++)w[i]=dv.getUint32(p+4*i);
      for(let i=16;i<64;i++){const a=w[i-15],b=w[i-2];w[i]=w[i-16]+(rr(a,7)^rr(a,18)^(a>>>3))+w[i-7]+(rr(b,17)^rr(b,19)^(b>>>10));}
      let [a,b,c,d,e,f,g,j]=h;
      for(let i=0;i<64;i++){const t1=(j+(rr(e,6)^rr(e,11)^rr(e,25))+((e&f)^(~e&g))+K[i]+w[i])>>>0;const t2=((rr(a,2)^rr(a,13)^rr(a,22))+((a&b)^(a&c)^(b&c)))>>>0;j=g;g=f;f=e;e=(d+t1)>>>0;d=c;c=b;b=a;a=(t1+t2)>>>0;}
      [a,b,c,d,e,f,g,j].forEach((v,i)=>h[i]+=v);
    }
    const out=new Uint8Array(32),view=new DataView(out.buffer);h.forEach((v,i)=>view.setUint32(i*4,v));return out;
  }
  function hmac(key,msg){if(key.length>64)key=sha256(key);const i=new Uint8Array(64).fill(0x36),o=new Uint8Array(64).fill(0x5c);for(let n=0;n<key.length;n++){i[n]^=key[n];o[n]^=key[n];}return sha256(concat(o,sha256(concat(i,msg))));}
  function keyFromHex(s){if(typeof s!=="string"||!/^[0-9a-f]{64}$/i.test(s))throw Error("请输入设备的 64 位十六进制密钥");return unhex(s);}
  function pack(s){
    const phases=["progress","bottleneck","ready","max"],phase=phases.indexOf(s.phase);
    const ok=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
    if(!ok(s.realm,0,7)||!ok(phase,0,3)||!ok(s.practice,0,4)||!ok(s.tier,0,3)||!ok(s.rev,0,0xffffffff)||!ok(s.xp,0,0xffffffff)||!/^[0-9a-f]{16}$/.test(s.id)||s.id==="0000000000000000")throw Error("灵鱼状态无效");
    const out=new Uint8Array(20),v=new DataView(out.buffer);
    out[0]=1;out[1]=3;out[2]=s.realm|(phase<<3);out[3]=s.practice|(s.tier<<3);v.setUint32(4,s.rev,true);v.setUint32(8,s.xp,true);out.set(unhex(s.id),12);return out;
  }
  function unpack(p){if(p.length!==20||p[0]!==1||p[1]!==3||(p[2]&224)||(p[3]&224))throw Error("快照格式错误");const v=new DataView(p.buffer,p.byteOffset,p.byteLength);return {realm:p[2]&7,phase:["progress","bottleneck","ready","max"][(p[2]>>3)&3],practice:p[3]&7,tier:(p[3]>>3)&3,rev:v.getUint32(4,true),xp:v.getUint32(8,true),id:hex(p.slice(12))};}
  function tag(key,nonce,payload){if(nonce.length!==16||payload.length!==20)throw Error("包长度错误");return hmac(key,concat(ascii("CF1-WRITE"),nonce,payload)).slice(0,16);}
  function ackTag(key,nonce,payload,status){return hmac(key,concat(ascii("CF1-ACK"),nonce,payload,Uint8Array.of(status))).slice(0,16);}
  function verifyAck(key,nonce,payload,ack){if(ack.length!==17)throw Error("回执长度错误");const expect=ackTag(key,nonce,payload,ack[0]);let mismatch=0;for(let i=0;i<16;i++)mismatch|=expect[i]^ack[i+1];if(mismatch)throw Error("设备回执认证失败");return ack[0];}
  return {SERVICE,NONCE,BODY,AUTH,ACK,sha256,hmac,hex,unhex,ascii,concat,keyFromHex,pack,unpack,tag,ackTag,verifyAck};
}
module.exports=makeWire();
