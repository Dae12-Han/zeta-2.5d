// Inspect bounded container bytes; never ask an image decoder for dimensions.
export const IMAGE_LIMITS=Object.freeze({bytes:10*1024*1024,pixels:16_000_000,side:16_384,downloadMs:15_000});
const invalid=()=>{throw new Error('PNG·JPEG·WebP 이미지의 헤더가 올바르지 않아요.');};
const animated=()=>{throw new Error('애니메이션 대신 정지 PNG·JPEG·WebP 이미지를 골라 주세요.');};
const ascii=(bytes,start,length)=>String.fromCharCode(...bytes.subarray(start,start+length));
export function checkDimensions(width,height){
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1)invalid();
 if(width>IMAGE_LIMITS.side||height>IMAGE_LIMITS.side||width*height>IMAGE_LIMITS.pixels)
  throw new Error('이미지는 1,600만 픽셀 이하, 한 변 16,384픽셀 이하로 골라 주세요.');
 return {width,height};
}
export function inspectImage(input){
 const bytes=input instanceof Uint8Array?input:new Uint8Array(input);
 if(!bytes.length||bytes.length>IMAGE_LIMITS.bytes)throw new Error('이미지는 한 장당 10MiB 이하로 골라 주세요.');
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const u16=(p,little=false)=>view.getUint16(p,little),u32=(p,little=false)=>view.getUint32(p,little);
 const u24=p=>bytes[p]+bytes[p+1]*256+bytes[p+2]*65536;
 let size,mime;
 if(bytes.length>=8&&bytes[0]===137&&ascii(bytes,1,3)==='PNG'&&ascii(bytes,4,4)==='\r\n\x1a\n'){
  mime='image/png';let p=8,ended=false,data=false;
  while(p+12<=bytes.length){
   const length=u32(p),type=ascii(bytes,p+4,4),end=p+12+length;
   if(end>bytes.length)invalid();
   if(p===8&&type!=='IHDR')invalid();
   if(type==='IHDR'){
    if(size||p!==8||length!==13)invalid();
    size=checkDimensions(u32(p+8),u32(p+12));
   }
   if(['acTL','fcTL','fdAT'].includes(type))animated();
   if(type==='IDAT')data=true;
   if(type==='IEND'){if(length||end!==bytes.length)invalid();ended=true;break;}
   p=end;
  }
  if(!size||!data||!ended)invalid();
 }else if(bytes.length>=4&&bytes[0]===255&&bytes[1]===216){
  mime='image/jpeg';let p=2,scan=false;
  if(bytes.at(-2)!==255||bytes.at(-1)!==217)invalid();
  while(p<bytes.length-2){
   if(bytes[p++]!==255)invalid();while(bytes[p]===255)p++;
   const marker=bytes[p++];if(marker===0||marker===216||marker===217||p+2>bytes.length)invalid();
   const length=u16(p);if(length<2||p+length>bytes.length)invalid();
   if(marker>=192&&marker<=207&&![196,200,204].includes(marker)){
    if(size||length<8||length!==8+3*bytes[p+7])invalid();
    size=checkDimensions(u16(p+5),u16(p+3));
   }
   if(marker===218){scan=true;break;}p+=length;
  }
  if(!size||!scan)invalid();
 }else if(bytes.length>=20&&ascii(bytes,0,4)==='RIFF'&&ascii(bytes,8,4)==='WEBP'){
  mime='image/webp';if(u32(4,true)+8!==bytes.length)invalid();
  let p=12,canvas=null;
  while(p+8<=bytes.length){
   const type=ascii(bytes,p,4),length=u32(p+4,true),start=p+8,end=start+length;
   if(end+(length%2)>bytes.length)invalid();
   if(type==='VP8X'){
    if(canvas||p!==12||length!==10)invalid();
    if(bytes[start]&2)animated();canvas=checkDimensions(u24(start+4)+1,u24(start+7)+1);
   }else if(type==='ANIM'||type==='ANMF')animated();
   else if(type==='VP8 '){
    if(size||length<10||bytes[start]&1||ascii(bytes,start+3,3)!=='\x9d\x01\x2a')invalid();
    size=checkDimensions(u16(start+6,true)&16383,u16(start+8,true)&16383);
   }else if(type==='VP8L'){
    if(size||length<5||bytes[start]!==47)invalid();const bits=u32(start+1,true);
    if(bits>>>29)invalid();size=checkDimensions((bits&16383)+1,((bits>>>14)&16383)+1);
   }
   p=end+(length%2);
  }
  if(p!==bytes.length||!size||canvas&&(canvas.width!==size.width||canvas.height!==size.height))invalid();
 }else invalid();
 return {...size,mime};
}
