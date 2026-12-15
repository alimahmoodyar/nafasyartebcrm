// Produce a reviewable reverse patch only. Never change working files, data or remote refs.
import {execFileSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
const git=(...args)=>execFileSync('git',args,{maxBuffer:32*1024*1024});
if(git('status','--porcelain').length)throw Error('Use a clean checkout before preparing rollback');
const base=process.argv[2];
if(!/^[a-f0-9]{40}$/.test(base||''))throw Error('Expected full previous release SHA');
git('merge-base','--is-ancestor',base,'HEAD');
const changes=git('diff','--name-only',base,'HEAD').toString();
if(/^drizzle\//m.test(changes))throw Error('Database changes require a separate recovery review');
const patch=git('diff','--binary','--no-ext-diff','HEAD',base,'--','.',':(exclude)lib/release-number.ts');
execFileSync('git',['apply','--check','-'],{input:patch});
const dest=join(git('rev-parse','--absolute-git-dir').toString().trim(),'rollback-'+Date.now()+'.patch');
writeFileSync(dest,patch,{flag:'wx'});
console.log('Checked reverse patch for review only:',dest);
