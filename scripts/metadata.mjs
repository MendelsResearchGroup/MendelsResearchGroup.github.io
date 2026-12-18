import {relatedPapers,doiFor,authorsFor,areasFor,areaIds,areaPath,paperPath,personPath,projectPapers} from './discovery.mjs';
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tag = (name,value) => `<meta name="${name}" content="${escape(value)}">`;
const plain = entity => { const {'@context':context,...rest}=entity; return rest; };

export function pageMetadata({data:d,base,path,title,description,entity}) {
  const canonical=base+path;
  const homeTitle=`${d.lab.name} | ${d.lab.group} | ${d.lab.institution.split('—')[0].trim()}`;
  const documentTitle=path==='/'?homeTitle:`${title} · ${d.lab.name}`;
  const indexable=!['/search/','/404/','/vote/'].includes(path);
  const labId=base+'/#lab', siteId=base+'/#website', pageId=canonical+'#webpage';
  const lab={'@type':'ResearchOrganization','@id':labId,name:d.lab.full_name,alternateName:[d.lab.name,d.lab.group],url:base+'/',logo:base+d.lab.logo,description:d.lab.description,email:d.lab.email,location:{'@type':'Place',name:d.lab.location},parentOrganization:{'@type':'CollegeOrUniversity',name:d.lab.institution},sameAs:[d.lab.original_site,d.lab.github]};
  const site={'@type':'WebSite','@id':siteId,url:base+'/',name:d.lab.name,alternateName:d.lab.group,publisher:{'@id':labId},inLanguage:'en'};
  let webPage={'@type':'WebPage','@id':pageId,url:canonical,name:documentTitle,description,isPartOf:{'@id':siteId},about:{'@id':labId},inLanguage:'en'};
  const graph=[lab,site];
  const paper=d.publications.find(p=>path===`/publications/${p.id}/`);
  const person=d.people.find(p=>path===`/people/${p.id}/`);
  const area=d.research.areas.find(a=>path===areaPath(a));
  const paperRef=p=>({'@type':'ScholarlyArticle','@id':base+paperPath(p)+'#paper',name:p.title,url:base+paperPath(p)});
  const topicRef=a=>({'@type':'WebPage','@id':base+areaPath(a)+'#webpage',name:a.title,url:base+areaPath(a)});
  const softwareRef=project=>({'@type':'SoftwareSourceCode','@id':project.url+'#software',name:project.name,codeRepository:project.url});
  let citation='';
  if(paper) {
    const articleId=canonical+'#paper',doi=doiFor(paper),o=paper.overview;
    const authors=authorsFor(d,paper).map(({name,person:p})=>({
      '@type':'Person',name,
      ...(p?{'@id':base+personPath(p)+'#person',url:base+personPath(p),...(p.orcid?{sameAs:[p.orcid]}:{})}:{})
    }));
    const venue={'@type':paper.type==='Article'?'Periodical':'CreativeWorkSeries',name:paper.venue,issn:paper.issn};
    const volume=paper.volume?{'@type':'PublicationVolume',volumeNumber:paper.volume,isPartOf:venue}:venue;
    const issue=paper.issue?{'@type':'PublicationIssue',issueNumber:paper.issue,isPartOf:volume}:volume;
    const project=d.software.projects.find(x=>x.url===paper.code);
    const resources=(paper.datasets||[]).map(x=>({'@type':'Dataset','@id':x.url,name:x.name,url:x.url,citation:{'@id':articleId}}));
    if(paper.code)resources.push(project?softwareRef(project):{'@type':'SoftwareSourceCode',codeRepository:paper.code});
    const article={...paperRef(paper),headline:paper.title,mainEntityOfPage:{'@id':pageId},
      datePublished:paper.published||String(paper.year),author:authors,isPartOf:issue,
      pageStart:paper.first_page,pageEnd:paper.last_page,pagination:paper.article_number?.toString(),
      description:o?.abstract_version==='Lab summary'?o.abstract:description,about:areasFor(d,paper).map(topicRef),
      ...(doi?{identifier:{'@type':'PropertyValue',propertyID:'DOI',value:doi}}:{}),
      sameAs:[...new Set([paper.url,doi&&'https://doi.org/'+doi,paper.preprint].filter(Boolean))],
      ...(resources.length?{subjectOf:resources}:{})};
    if(o) {
      if(o.figure) article.image={'@type':'ImageObject',contentUrl:base+o.figure.image,caption:o.figure.caption,creditText:o.figure.credit,license:o.figure.license_url,isBasedOn:o.figure.source};
      // A preprint abstract must not be represented as the final journal abstract.
      if(o.abstract_version==='Published article'||paper.type==='Preprint'&&o.abstract_version==='arXiv preprint') article.abstract=o.abstract;
      webPage.isBasedOn=o.abstract_source;
    }
    graph.push(article);
    webPage.mainEntity={'@id':articleId};
    webPage.relatedLink=relatedPapers(d.publications,paper).map(p=>base+paperPath(p));
    citation=tag('citation_title',paper.title)+paper.authors.split(',').map(name=>tag('citation_author',name.trim())).join('')+tag('citation_publication_date',paper.published?.replaceAll('-','/')||paper.year);
    if(paper.type==='Article')citation+=tag('citation_journal_title',paper.venue);
    if(doi)citation+=tag('citation_doi',doi);
    for(const [key,meta] of [['volume','citation_volume'],['issue','citation_issue'],['first_page','citation_firstpage'],['last_page','citation_lastpage']])if(paper[key])citation+=tag(meta,paper[key]);
    if(paper.issn)citation+=tag('citation_issn',paper.issn);
    if(paper.article_number) citation+=tag('citation_firstpage',paper.article_number);
    citation+=tag('citation_abstract_html_url',canonical);
  } else if(person) {
    const personId=canonical+'#person';
    const sameAs=[person.website,person.orcid].filter(Boolean);
    graph.push({'@type':'Person','@id':personId,name:person.name,alternateName:person.aliases,description:person.bio,url:canonical,...(person.status==='alumni'?{alumniOf:{'@id':labId}}:{jobTitle:person.role,image:base+person.image,affiliation:{'@id':labId}}),...(sameAs.length?{sameAs}:{})});
    webPage['@type']='ProfilePage';
    webPage.mainEntity={'@id':personId};
    webPage.mentions=d.publications.filter(p=>authorsFor(d,p).some(a=>a.person===person)).map(paperRef);
  } else if(area){
    webPage['@type']='CollectionPage';
    webPage.keywords=area.methods;
    webPage.mainEntity={'@type':'ItemList',itemListElement:areaIds(area).map((id,i)=>({
      '@type':'ListItem',position:i+1,item:paperRef(d.publications.find(p=>p.id===id))
    }))};
    webPage.mentions=area.person_ids.map(id=>({'@id':base+'/people/'+id+'/#person'}));
  } else if(path==='/research/'){
    webPage['@type']='CollectionPage';
    webPage.hasPart=d.research.areas.map(topicRef);
  } else if(path==='/software/'){
    webPage['@type']='CollectionPage';
    webPage.mentions=d.software.projects.map(x=>({...softwareRef(x),citation:projectPapers(d.publications,x).map(paperRef)}));
  } else if(entity && entity['@type']!=='ResearchOrganization') {
    webPage={...webPage,...plain(entity),'@id':pageId,isPartOf:{'@id':siteId}};
  }
  graph.push(webPage);
  const socialImage=paper?.overview?.figure?base+paper.overview.figure.image:base+d.lab.logo;
  const verification=path==='/'&&d.lab.google_site_verification?tag('google-site-verification',d.lab.google_site_verification):'';
  const head=`<title>${escape(documentTitle)}</title>${tag('description',description)}<link rel="canonical" href="${escape(canonical)}">${indexable?'':tag('robots','noindex, follow')}${tag('theme-color','#123a5b')}<meta property="og:type" content="${paper?'article':'website'}"><meta property="og:site_name" content="${escape(d.lab.name)}"><meta property="og:title" content="${escape(documentTitle)}"><meta property="og:description" content="${escape(description)}"><meta property="og:url" content="${escape(canonical)}"><meta property="og:image" content="${escape(socialImage)}"><meta property="og:image:alt" content="${escape(paper?.overview?.figure?.alt||d.lab.full_name)}">${tag('twitter:card','summary_large_image')}${citation}`;
  return {head:head+verification,structured:{'@context':'https://schema.org','@graph':graph},indexable};
}
