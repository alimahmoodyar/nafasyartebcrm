import {sha256} from './firmware';

type AudioRecord={objectKey:string;byteSize:number;sha256:string};
type ByteRange={offset:number;length:number};

function readRange(header:string|null,size:number):ByteRange|'unsatisfiable'|null{
 if(!header)return null;
 const parts=/^bytes=(\d*)-(\d*)$/i.exec(header);
 if(!parts||(!parts[1]&&!parts[2]))return null;
 const first=Number(parts[1]),last=parts[2]?Number(parts[2]):size-1;
 if(!parts[1]){
  const length=Math.min(last,size);
  return length>0?{offset:size-length,length}:'unsatisfiable';
 }
 if(first>=size||first>last)return 'unsatisfiable';
 return {offset:first,length:Math.min(last,size-1)-first+1};
}
function storedHash(object:R2Object,file:AudioRecord){
 if(object.size!==undefined&&object.size!==file.byteSize)throw Error('audio size mismatch');
 const checksum=object.checksums?.sha256;
 if(!checksum)return false;
 const hex=Array.from(new Uint8Array(checksum),byte=>byte.toString(16).padStart(2,'0')).join('');
 if(hex!==file.sha256)throw Error('audio checksum mismatch');
 return true;
}
async function verifiedBytes(bucket:R2Bucket,file:AudioRecord,object?:R2ObjectBody){
 const full=object||await bucket.get(file.objectKey);
 if(!full)throw Error('missing audio');
 const bytes=await full.arrayBuffer();
 if(bytes.byteLength!==file.byteSize||await sha256(bytes)!==file.sha256)throw Error('audio integrity mismatch');
 return bytes;
}
export async function respondInboxAudio(bucket:R2Bucket,file:AudioRecord,request:Request,headers:Headers){
 const size=file.byteSize;
 if(!Number.isSafeInteger(size)||size<=0||!/^[a-f0-9]{64}$/.test(file.sha256))throw Error('invalid audio metadata');
 const etag='"'+file.sha256+'"';
 headers.set('ETag',etag);
 headers.set('Accept-Ranges','bytes');
 const head=request.method==='HEAD',condition=request.headers.get('If-Range');
 const range=head||condition&&condition!==etag?null:readRange(request.headers.get('Range'),size);
 if(range==='unsatisfiable'){
  headers.set('Content-Range','bytes */'+size);
  return new Response(null,{status:416,headers});
 }
 const length=range?.length||size;
 headers.set('Content-Length',String(length));
 if(range)headers.set('Content-Range','bytes '+range.offset+'-'+(range.offset+length-1)+'/'+size);
 if(head){
  const metadata=await bucket.head(file.objectKey);
  if(!metadata)throw Error('missing audio');
  if(!storedHash(metadata,file))await verifiedBytes(bucket,file);
  return new Response(null,{headers});
 }
 const object=await bucket.get(file.objectKey,range?{range}:undefined);
 if(!object)throw Error('missing audio');
 const status=range?206:200;
 if(storedHash(object,file)&&object.body){
  const returned=object.range;
  if(range&&(!returned||!('offset' in returned)||returned.offset!==range.offset||returned.length!==range.length))
   throw Error('audio range mismatch');
  if(typeof FixedLengthStream!=='undefined'){
   const stream=new FixedLengthStream(length);
   void object.body.pipeTo(stream.writable).catch(()=>{});
   return new Response(stream.readable,{status,headers});
  }
  return new Response(object.body,{status,headers});
 }
 // Older storage adapters may omit the checksum. Validate the original object before slicing.
 if(range)void object.body?.cancel().catch(()=>{});
 const bytes=await verifiedBytes(bucket,file,range?undefined:object);
 return new Response(range?bytes.slice(range.offset,range.offset+length):bytes,{status,headers});
}
