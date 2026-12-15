// Local fixtures only. Sequential execution keeps memory bounded on release laptops.
import {spawnSync} from 'node:child_process';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const coverage = {
  'Inventory, receiving, scanning and movement': ['material-flow','warehouse-movements','workflow-scan'],
  'Warehouse rights, placement and opening labels behind IIS': [
    'warehouse-profile-roles','warehouse-helpers','warehouse-dossier-ui','warehouse-helper-home-ui',
    'warehouse-receipt-ui','warehouse-workspace-ui','batch-labels','batch-number','direct-label-browser --opening'
  ],
  'Representative accounts and sales terms': [
    'representative-accounts','sales-terms-ui','sales-role-navigation-ui','sales-template-flow'
  ],
  'Desktop and mobile role workflows': ['role-quality-browser']
};
function check(...args){
  console.log('[quality]',...args);
  const result=spawnSync(process.execPath,args,{stdio:'inherit',timeout:240000,windowsHide:true});
  if(result.error || result.status!==0)throw Error('Release blocked at '+args[0]+' '+(result.error?.code||result.signal||result.status));
}
const dir=mkdtempSync(join(tmpdir(),'hamnafas-qa-'));
try{
  check('node_modules/typescript/bin/tsc','--noEmit','--pretty','false','--incremental','--tsBuildInfoFile',join(dir,'check.tsbuildinfo'));
  for(const [area,tests] of Object.entries(coverage)){
    console.log('[quality]',area);
    for(const entry of tests){
      const [name,...args]=entry.split(' ');
      check('tests/'+name+'.cjs',...args);
    }
  }
  console.log('[quality] All selected regressions passed');
}finally{rmSync(dir,{recursive:true,force:true})}
