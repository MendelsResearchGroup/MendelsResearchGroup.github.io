import {authorsFor,personPath,doiFor,areaIds,areaPath,paperPath,projectPapers,relatedPapers} from './discovery.mjs';
import { readdir, readFile, access } from 'node:fs/promises';
import { resolve, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import {parse} from 'yaml';
const root=fileURLToPath(new URL('../dist',import.meta.url));
const content=parse(await readFile(new URL('../content/lab.yml',import.meta.url),'utf8'));
const {people}=content;
async function walk(dir){const entries=await readdir(dir,{withFileTypes:true});return (await Promise.all(entries.map(x=>x.isDirectory()?walk(resolve(dir,x.name)):resolve(dir,x.name)))).flat();}
const files=(await walk(root)).filter(f=>f.endsWith('.html'));
const errors=[];let references=0;
for(const file of files){
  const html=await readFile(file,'utf8'),label=relative(root,file);
  const logicalLabel=label.startsWith('classic'+sep)?label.split(sep).slice(2).join(sep):/^(fieldnotes|contemporary|modern)[\\/]/.test(label)?label.split(sep).slice(1).join(sep):label;
  if(logicalLabel==='people'+sep+'index.html'){
    const alumni=html.match(/<section class="alumni-section"[\s\S]*?<\/section>/)?.[0]||'';
    const current=html.replace(alumni,'');
    if(/<img\b/.test(alumni))errors.push(`${label}: alumni directory should not contain photos`);
    for(const person of people){
      const section=person.status==='alumni'?alumni:current;
      if(!section.includes('/people/'+person.id+'/'))errors.push(`${label}: ${person.name} missing from their directory section`);
      if(person.status==='alumni'&&current.includes('id="'+person.id+'"'))errors.push(`${label}: alumnus listed as a current member`);
    }
  }
  const profile=people.find(p=>logicalLabel==='people'+sep+p.id+sep+'index.html');
  if(profile?.status==='alumni'&&/<img\b[^>]+src="\/assets\/people\//.test(html))errors.push(`${label}: alumni profile should not contain a portrait`);
  if((html.match(/<h1[ >]/g)||[]).length!==1)errors.push(`${label}: expected one primary heading`);
  if(!/<meta name="description" content="[^"]+"/.test(html))errors.push(`${label}: missing description`);
  if(!/<link rel="canonical" href="https:\/\//.test(html))errors.push(`${label}: missing canonical URL`);
  for(const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g))try{
    const data=JSON.parse(m[1]);
    if(!data['@graph']?.some(entity=>entity['@type']==='WebSite'))errors.push(`${label}: missing website identity`);
    const pageLabel=logicalLabel;
    if(pageLabel.startsWith('publications'+sep)&&pageLabel!=='publications'+sep+'index.html'){
      for(const name of ['citation_title','citation_author','citation_publication_date'])if(!html.includes(`name="${name}"`))errors.push(`${label}: missing ${name}`);
      if(!data['@graph']?.some(entity=>entity['@type']==='ScholarlyArticle'&&entity.mainEntityOfPage))errors.push(`${label}: missing paper identity`);
    }
  }catch{errors.push(`${label}: invalid structured data`);}
  const isPreview=/^(fieldnotes|classic|contemporary|modern)[\\/]/.test(label);
  if(isPreview&&!html.includes('name="robots" content="noindex, follow"'))errors.push(`${label}: preview should not be indexed`);
  if(!isPreview){
    if(!html.includes('<body class="ct-page">'))errors.push(`${label}: main site should use the Contemporary theme`);
    if(html.includes('data-design-preview="true"')||html.includes('aria-label="Design preview"'))errors.push(`${label}: main site should not be a design preview`);
    if(!['search'+sep+'index.html','404'+sep+'index.html','404.html','vote'+sep+'index.html'].includes(label)&&html.includes('name="robots" content="noindex'))errors.push(`${label}: public content should be indexable`);
  }
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
  if(new Set(ids).size!==ids.length)errors.push(`${label}: duplicate HTML IDs`);
  for(const m of html.matchAll(/\b(?:href|src)="([^"<]+)"/g)){
    const raw=m[1].replace(/&amp;/g,'&');
    if(!raw.startsWith('/')||raw.startsWith('//'))continue;
    const url=new URL(raw,'https://example.org');let target=resolve(root,'.'+decodeURIComponent(url.pathname));
    if(target!==root&&!target.startsWith(root+sep)){errors.push(`${label}: path outside website`);continue;}
    if(url.pathname.endsWith('/'))target=resolve(target,'index.html');
    try{await access(target);references++;if(url.hash&&target.endsWith('.html')){const linked=await readFile(target,'utf8');if(!linked.includes(`id="${decodeURIComponent(url.hash.slice(1))}"`))errors.push(`${label}: missing fragment ${raw}`);}}
    catch{errors.push(`${label}: broken reference ${raw}`);}
  }
  for(const tag of html.matchAll(/<img\b[^>]*>/g))if(!/\balt="[^"]*"/.test(tag[0]))errors.push(`${label}: image without alternative text`);
}
for(const name of ['sitemap.xml','robots.txt','search-index.json','404.html'])try{await access(resolve(root,name));}catch{errors.push(`Missing ${name}`);}
const index=JSON.parse(await readFile(resolve(root,'search-index.json'),'utf8'));
for(const path of ['search/index.html','404.html','vote/index.html'])if(!(await readFile(resolve(root,path),'utf8')).includes('name="robots" content="noindex, follow"'))errors.push(`${path}: should not be indexed`);
if((await readFile(resolve(root,'sitemap.xml'),'utf8')).includes('/search/'))errors.push('Internal search should not be in the sitemap');
if((await readFile(resolve(root,'sitemap.xml'),'utf8')).match(/\/(?:fieldnotes|classic|contemporary|modern)\//))errors.push('Design previews should not be in the sitemap');
for(const item of index){const url=new URL(item.url,'https://example.org');let target=resolve(root,'.'+url.pathname);if(url.pathname.endsWith('/'))target=resolve(target,'index.html');try{await access(target);}catch{errors.push(`Search result points to a missing page: ${item.url}`);}}
// Inspect the static files as a crawler would, without running client scripts.
const base=content.lab.site_url.replace(/\/$/,'');
const sitemap=await readFile(resolve(root,'sitemap.xml'),'utf8');
const pages=new Map();
for(const item of index){
  const path=item.url;
  const html=await readFile(resolve(root,'.'+path,'index.html'),'utf8');
  if(pages.has(path)||path.includes('#'))errors.push(path+': expected a unique page URL');
  pages.set(path,html);
  if(!sitemap.includes('<loc>'+base+path+'</loc>'))errors.push(path+': missing sitemap URL');
  if(!html.includes('rel="canonical" href="'+base+path+'"'))errors.push(path+': wrong canonical URL');
}
const requireLink=(from,to)=>{
  if(!pages.get(from)?.includes('href="'+to.replaceAll('&','&amp;')+'"'))errors.push(from+': missing link to '+to);
};
for(const area of content.research.areas){
  const path=areaPath(area);
  requireLink('/research/',path);
  requireLink('/',path);
  for(const id of areaIds(area)){
    const paper='/publications/'+id+'/';
    requireLink(path,paper);
    requireLink(paper,path);
  }
  for(const id of area.person_ids){
    const profile='/people/'+id+'/';
    requireLink(path,profile);
    requireLink(profile,path);
  }
}
for(const p of content.publications){
  const path=paperPath(p),html=pages.get(path);
  requireLink('/publications/',path);
  if(!html){errors.push(path+': missing publication page');continue;}
  const graph=JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph'];
  const article=graph.find(x=>x['@type']==='ScholarlyArticle');
  const doi=doiFor(p);
  if(doi){
    requireLink(path,'https://doi.org/'+doi);
    if(article?.identifier?.value!==doi||!index.find(i=>i.url===path)?.text.includes(doi))errors.push(path+': DOI missing in metadata or search');
  }
  for(const [tag,value] of Object.entries({doi,issn:p.issn,volume:p.volume,issue:p.issue,firstpage:p.first_page||p.article_number,lastpage:p.last_page})){
    if(value&&!html.includes('name="citation_'+tag+'" content="'+value+'"'))errors.push(path+': incorrect citation_'+tag);
  }
  if(p.overview){
    const start=html.indexOf('class="abstract-text"');
    if(start<0||p.overview.figure&&html.indexOf('class="paper-figure"')<start)errors.push(path+': expected text before the figure');
    requireLink(path,p.overview.abstract_source);
    if(p.overview.abstract_version==='Lab summary'&&article?.abstract)errors.push(path+': summary presented as original abstract');
  }
  const authors=authorsFor(content,p);
  if((html.match(/name="citation_author"/g)||[]).length!==authors.length)errors.push(path+': incorrect author count');
  for(const [i,{person}] of authors.entries()){
    if(!person)continue;
    const profile=personPath(person);
    requireLink(path,profile);
    requireLink(profile,path);
    if(article?.author[i]?.['@id']!==base+profile+'#person')errors.push(path+': incorrect author identity for '+person.name);
  }
  for(const x of relatedPapers(content.publications,p))requireLink(path,paperPath(x));
  for(const x of p.datasets||[])requireLink(path,x.url);
  if(p.code)requireLink(path,p.code);
}
for(const project of content.software.projects){
  for(const p of projectPapers(content.publications,project)){
    requireLink('/software/',paperPath(p));
    requireLink(paperPath(p),project.url);
  }
}

if(errors.length){console.error(errors.join('\n'));process.exitCode=1;}else console.log(`Verified ${files.length} HTML files, ${references} internal references, and ${index.length} search entries. No broken local links or missing metadata.`);
