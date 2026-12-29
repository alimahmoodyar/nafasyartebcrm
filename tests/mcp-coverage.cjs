// Run from the isolated MCP integration harness after discovering the actual catalog.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8').replace(/\r\n/g,'\n');
const digest=text=>crypto.createHash('sha256').update(text).digest('hex');
// Browser-only flows, internal transports and duplicated entry points. Never
// expose credential issuance, biometrics or external signature links to a model.
const exceptions={
 'online-support':'attended browser support, per-session consent and single-use native handoff only',
 'board-station/installer':'interactive private transfer of one pinned Windows installer for station users only',
 'board-station':'interactive physical device authorization, short-lived ticket and device-only firmware exchange',
 'mcp-info':'MCP connection instructions','mcp-tokens':'credential administration',
 'public-warranty':'public challenge and SMS gateway, internal use via get_phone_activation',
 'role-preview':'interactive session cookies, use execute_role_profile_action',
 session:'get_session uses the authenticated principal',training:'isolated browser training',
 'training/[...path]':'isolated training proxy','transport/handover':'recipient signed link',
 'subcontracts/handover':'external contractor signed link','system-reset/backup':'authenticated browser via get_system_reset_backup_links',
 'role-profiles/warehouse-setup':'retired HTTP 410','print/contractor-receipt':'print shell for external recipient',
 'personnel/stations/faces':'biometric station protocol','personnel/stations/link':'device pairing credentials',
 'personnel/stations/sync':'device-authenticated attendance sync','personnel/stations/audio/sound':'device playback',
 'integrations/bale/poll':'provider poll worker','integrations/bale/safir':'provider credentials',
 'inbox/live':'notification stream','inbox/push':'browser push subscription','daily-work/signal':'browser activity telemetry',
 'auth/login':'authentication','auth/logout':'session termination','auth/passkeys':'WebAuthn',
 'auth/recovery':'account recovery','assistant/forms':'browser wrapper around MCP calls',
 'assets/confirm':'recipient signature link','admin/sms-panel':'provider credentials and live SMS test',
 'admin/test-sales-orders':'test data cleanup only'
};
function snapshot(tools){
 const source=read('lib/mcp/tools.ts');
 const routes={},catalog={};
 for(const f of fs.readdirSync(path.join(root,'app/api'),{recursive:true}).map(f=>f.replaceAll('\\','/')).sort()){
  if(!/(^|\/)route\.[cm]?[jt]sx?$/.test(f))continue;
  const route=path.posix.dirname(f),body=read('app/api/'+f);
  const binding=[...source.matchAll(/import\s+\*\s+as\s+(\w+)\s+from\s+['"]@\/app\/api\/([^'"]+)\/route['"]/g)].find(m=>m[2]===route);
  if(!binding&&!exceptions[route])throw Error('Missing MCP handler or documented exception: '+route);
  if(binding&&exceptions[route])throw Error('Remove obsolete exception: '+route);
  if(binding&&!new RegExp('\\b'+binding[1]+'\\s*[.,}\\[]').test(source))throw Error('Unreferenced handler '+route);
  routes[route]=[binding?.[1]||exceptions[route],digest(body)];
 }
 for(const r of Object.keys(exceptions))if(!routes[r])throw Error('Obsolete exception: '+r);
 for(const tool of [...tools].sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)){
  if(Object.hasOwn(catalog,tool.name))throw Error('Duplicate tool '+tool.name);
  catalog[tool.name]=[tool.annotations.readOnlyHint?'read':'write',digest(JSON.stringify(tool))];
 }
 return {routes,catalog};
}
module.exports=tools=>{
 const actual=snapshot(tools),file='tests/mcp-reviewed.json';
 if(process.argv.includes('--record-reviewed')){
  fs.writeFileSync(path.join(root,file),JSON.stringify(actual,null,2)+'\n');
  console.log('Review the catalog and route diff before committing '+file);
  return;
 }
 const expected=JSON.parse(read(file));
 const changes=[];
 for(const key of ['routes','catalog']){
  for(const name of new Set([...Object.keys(actual[key]),...Object.keys(expected[key])])){
   if(JSON.stringify(actual[key][name])!==JSON.stringify(expected[key][name]))changes.push(key+': '+name);
  }
 }
 if(changes.length)throw Error('MCP review required. Compare UI, permissions, operations and schemas. See docs/MCP-AND-LLM.md.\n'+changes.join('\n'));
 console.log('MCP coverage:',Object.keys(actual.routes).length,'routes,',tools.length,'tools,',Object.keys(exceptions).length,'documented exceptions');
};
