// Derive links from the content file so each relationship is maintained in one place.
export const paperPath = p => '/publications/'+p.id+'/';
export const areaPath = a => '/research/'+a.id+'/';
export const personPath = p => '/people/'+p.id+'/';
export const doiFor = p => p.doi || p.url.match(/10\.\d{4,9}\/[^?#\s]+/)?.[0];
export const areaIds = a => [...a.publication_ids,...(a.related_ids || [])];
export const areasFor = (d,p) => d.research.areas.filter(a=>areaIds(a).includes(p.id));
export const authorsFor = (d,p) => p.authors.split(',').map(value=>{
  const name=value.trim();
  const person=d.people.find(x=>x.name===name || x.aliases?.includes(name));
  return {name,person};
});
export const projectPapers = (pubs,project) => pubs.filter(p=>p.code===project.url || project.method_papers?.includes(p.id));
export const citationDetails = p => {
  const locator=p.article_number || [p.first_page,p.last_page].filter(Boolean).join('–');
  const volume=p.volume ? String(p.volume)+(p.issue?'('+p.issue+')':'') : '';
  return [p.venue,volume,locator].filter(Boolean).join(', ');
};
export const searchTerms = (d,p) => [
  doiFor(p),p.url,p.preprint,...(p.datasets||[]).map(x=>x.name+' '+x.url),
  ...authorsFor(d,p).flatMap(({person})=>person?[person.name,...(person.aliases||[]),person.orcid]:[]),
  ...areasFor(d,p).map(a=>a.title)
].filter(Boolean).join(' ');
export const relatedPapers = (pubs,p) => pubs.filter(x=>
  p.related_papers?.includes(x.id) || x.related_papers?.includes(p.id));
