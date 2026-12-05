import {storage} from './storage';

const passportUrl=(id:string)=>'/api/assets/photos?id='+encodeURIComponent(id);
const legacyUrl=(id:string)=>'/api/assets/files?id='+encodeURIComponent(id)+'&view=preview';

/** Call with asset IDs taken from an already-authorized result. The image routes still check access. */
export async function assetListPhotos(assetIds:string[]){
 const ids=[...new Set(assetIds.filter(Boolean))];
 if(!ids.length)return new Map<string,string>();
 const {results}=await storage().prepare(`
  SELECT a.id,
   (SELECT f.id FROM flow_entities f
    WHERE f.type='asset_file' AND json_extract(f.data,'$.assetId')=a.id
      AND json_extract(f.data,'$.purpose')='asset_photo'
      AND coalesce(json_extract(f.data,'$.staged'),0)=0
    ORDER BY f.created,f.id LIMIT 1) AS passport,
   old.id AS legacy
  FROM flow_entities a
  LEFT JOIN flow_entities old ON old.id=json_extract(a.data,'$.photoFileId') AND old.type='asset_file'
   AND json_extract(old.data,'$.assetId')=a.id
   AND coalesce(json_extract(old.data,'$.custodyId'),'')=coalesce(json_extract(a.data,'$.custodyId'),'')
   AND coalesce(json_extract(old.data,'$.purpose'),'custody')='custody'
   AND json_extract(old.data,'$.mime') IN ('image/jpeg','image/png','image/webp')
  WHERE a.type='asset_item' AND a.id IN (SELECT value FROM json_each(?))
 `).bind(JSON.stringify(ids)).all<{id:string;passport:string|null;legacy:string|null}>();
 const photos=new Map<string,string>();
 for(const row of results){
  if(row.passport)photos.set(row.id,passportUrl(row.passport));
  else if(row.legacy)photos.set(row.id,legacyUrl(row.legacy));
 }
 return photos;
}
