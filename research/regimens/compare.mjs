import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
const root=path.resolve(process.argv[2]),output=path.resolve(process.argv[3]);
const req=createRequire(path.join(root,'package.json'));
if(process.argv[4])for(const [k,v] of Object.entries(req('dotenv').parse(fs.readFileSync(process.argv[4]))))if(k.startsWith('OLLAMA_'))process.env[k]=v;
const base=new URL(process.env.OLLAMA_BASE_URL||'http://localhost:11434');if(!['localhost','127.0.0.1'].includes(base.hostname))throw Error('Local Ollama required');
const {extractSubmissionFromUrl}=await import(pathToFileURL(path.join(root,'src/ollama.js')));
const papers=JSON.parse(fs.readFileSync(new URL('articles.json',import.meta.url)));
const native=globalThis.fetch;const result={};
for(const [id,p] of Object.entries(papers)){
 if(process.argv[5] && p.split!==process.argv[5])continue;
 let generator;
 globalThis.fetch=async (u,o)=>{const url=new URL(u);
 if(url.hostname==='eutils.ncbi.nlm.nih.gov'&&url.searchParams.get('id')===id)return new Response('PMID- '+id+'\nAB  - '+p.abstract+'\n',{headers:{'content-type':'text/plain'}});
 if(url.origin!==base.origin||url.pathname!=='/api/generate')throw Error('Unexpected URL');
 const res=await native(u,o);if(!res.ok)throw Error('Ollama HTTP '+res.status);
 const raw=await res.clone().json();generator={model:raw.model,parsed:JSON.parse(raw.response)};return res;};
 try{result[id]={rows:await extractSubmissionFromUrl(p.reference,{multiple:true})};}catch(error){if(error.name!=='SourceError'&&!/не подтверждено/.test(error.message))throw error;result[id]={error:error.message,rows:[]};}
 result[id].generator=generator;
 console.log(id,result[id].rows.length);
}
fs.writeFileSync(output,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
