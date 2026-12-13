// Install only this repository's hook. Never overwrite another team's hook.
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdirSync,existsSync,chmodSync} from 'node:fs';
import {join} from 'node:path';
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
if(git('config','--get-regexp','^core[.]hookspath$|^core[.]repositoryformatversion$').toLowerCase().includes('core.hookspath'))throw Error('Custom hooksPath in use. Chain the MCP pre-push check explicitly.');
const dir=git('rev-parse','--git-path','hooks');
mkdirSync(dir,{recursive:true});
const target=join(dir,'pre-push');
const code=readFileSync(new URL('../.githooks/pre-push',import.meta.url),'utf8').replace(/\r\n/g,'\n');
if(existsSync(target)){
 if(readFileSync(target,'utf8')!==code)throw Error('Existing pre-push differs. Review and chain the hooks instead of overwriting.');
}else writeFileSync(target,code,{flag:'wx',mode:0o755});
chmodSync(target,0o755);
console.log('Installed Hamnafas MCP pre-push check.');
