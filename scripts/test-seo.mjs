import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const site='https://www.beyond-reality.online';
const routes=new Map([['/','index.html'],['/about','about/index.html'],['/how-to-play','how-to-play/index.html'],['/advertise','advertise/index.html'],['/privacy.html','privacy.html'],['/terms.html','terms.html']]);
const titles=new Set();
for(const [route,file] of routes){
 const html=read('dist/'+file);
 const canonical=/<link\s+rel="canonical"\s+href="([^"]+)"/.exec(html)?.[1];
 assert.equal(canonical,site+route,'Every indexable page must canonicalize to its actual public URL');
 assert(!/<meta[^>]*name="robots"[^>]*noindex/.test(html),'Public content must remain indexable');
 const title=/<title>(.*?)<\/title>/.exec(html)?.[1];assert(title&& !titles.has(title),'Public pages need descriptive unique titles');titles.add(title);
 assert(/<meta\s+name="description"\s+content="[^"]{50,}"/.test(html));
 for(const match of html.matchAll(/<a\b[^>]*href="([^"]+)"/g)){
  if(!match[1].startsWith('/')||match[1].startsWith('//'))continue;
  const linked=new URL(match[1].replaceAll('&amp;','&'),site);
  assert(routes.has(linked.pathname),`Broken public navigation: ${route} → ${linked.pathname}`);
  if(linked.hash){const target=read('dist/'+routes.get(linked.pathname));assert(target.includes(`id="${linked.hash.slice(1)}"`),'Public fragment links need a real target');}
 }
 if(['/', '/about','/how-to-play','/advertise'].includes(route)){
  const json=/<script type="application\/ld\+json">(.*?)<\/script>/s.exec(html)?.[1];assert(json,'Structured data must be in the initial HTML');
  const data=JSON.parse(json);assert.equal(data['@context'],'https://schema.org');
  const graph=data['@graph'],game=graph.find(n=>n['@type']==='VideoGame');assert(game&&game.name.includes('Beyond Reality Online'));assert.equal(game.gameLocation.length,5);assert.equal(game.isAccessibleForFree,true);
  assert(!graph.some(n=>n.aggregateRating||n.review),'Do not fabricate ratings or reviews');
  assert.equal(new Set(graph.filter(n=>n['@id']).map(n=>n['@id'])).size,graph.filter(n=>n['@id']).length);
  assert(html.includes('property="og:url" content="'+site+route+'"'));
  assert(html.includes('property="og:image" content="'+site+'/art/bro-logo.png"'));
 }
 if(route!=='/'&&!route.endsWith('.html')){
  assert(/<main\b/.test(html)&&/<h1>[^<]+<\/h1>/.test(html),'Guides need real semantic content without running game scripts');
  assert(!html.includes('type="module"')&&!html.includes('src/startup.js'),'Public guides must not depend on WebGL or game startup');
  assert(html.replace(/<[^>]+>/g,' ').split(/\s+/).length>200,'Public guides need useful original content');
 }
}
const home=read('dist/index.html');assert(!home.includes('<!-- BRO SEO -->'));assert(home.includes('<noscript>')&&home.includes('A free 3D multiplayer browser game inspired by Gandhinagar'));
const sitemap=read('dist/sitemap.xml'),urls=[...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1]);
assert.deepEqual(new Set(urls),new Set([...routes.keys()].map(p=>site+p)),'Only canonical public pages belong in the sitemap');
assert(!/account=|\/api\/|\/admin|token=/.test(sitemap));
const robots=read('dist/robots.txt');assert(robots.includes('User-agent: *'));assert(robots.includes('Allow: /'));assert(!/^Disallow:\s*\/\s*$/m.test(robots));assert(robots.includes('Sitemap: '+site+'/sitemap.xml'));
const config=JSON.parse(read('vercel.json'));
for(const pattern of ['/api/:path*','/admin','/admin/:path*'])assert(config.headers.some(rule=>rule.source===pattern&&rule.headers.some(h=>h.key==='X-Robots-Tag'&&h.value.includes('noindex'))));
for(const route of ['/about','/how-to-play','/advertise'])assert(config.rewrites.some(rule=>rule.source===route&&rule.destination===route+'/index.html'));
assert(read('dist/admin/index.html').includes('noindex, nofollow'));
assert(read('dist/llms.txt').includes(site+'/about'));
assert.equal(read('dist/google7b34c43d2e3beb6d.html').trim(),'google-site-verification: google7b34c43d2e3beb6d.html','Google ownership verification must be served without changing the user-provided file');
console.log('SEO PASS: 6 canonical public pages, readable guides, valid game/organization/site JSON-LD, real internal links, absolute social images, sitemap/crawler access, private-route exclusions and independent account/admin entry.');
