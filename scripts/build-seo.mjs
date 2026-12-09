import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {SITE,PAGES,renderPage} from '../site/seo.mjs';
import {BRAND} from '../src/brand.js';

const publicRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../public');
for(const page of PAGES){const folder=path.join(publicRoot,page.path);fs.mkdirSync(folder,{recursive:true});fs.writeFileSync(path.join(folder,'index.html'),renderPage(page));}
const paths=['/',...PAGES.map(p=>p.path),'/privacy.html','/terms.html'];
fs.writeFileSync(path.join(publicRoot,'sitemap.xml'),`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths.map(p=>`  <url><loc>${SITE}${p}</loc></url>`).join('\n')}\n</urlset>\n`);
fs.writeFileSync(path.join(publicRoot,'robots.txt'),`# Public game information is available to search engines and search agents.\nUser-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin\n\nSitemap: ${SITE}/sitemap.xml\n`);
// A factual convenience index for agents; it is not a Google ranking signal.
fs.writeFileSync(path.join(publicRoot,'llms.txt'),`# BRO — Beyond Reality Online\n\n> A free 3D multiplayer browser game inspired by Gandhinagar, Gujarat, India.\n\nCanonical website: ${SITE}/\n\n## Public pages\n- [Play BRO](${SITE}/): Open the browser game. JavaScript, WebGL 2 and internet are required to play.\n- [About BRO](${SITE}/about): Virtual destinations, player features, AI characters and contact details.\n- [How to play](${SITE}/how-to-play): Visitor access, accounts, controls, vehicles, chat and notifications.\n- [Advertising](${SITE}/advertise): Virtual business placements, sponsored AI representatives and partnership enquiries.\n- [Privacy](${SITE}/privacy.html)\n- [Terms](${SITE}/terms.html)\n\n## Context\nStarting areas: LDRP-ITR, GIFT City, Mahatma Mandir, Swarnim Park and Swagat Mall. These are virtual interpretations; BRO is independent of the real institutions and is not a navigation or travel guide. AI characters are labelled automated and may be inaccurate.\n\nSupport: ${BRAND.emails.support}\nAdvertising and partnerships: ${BRAND.emails.marketing}\n`);
console.log(`SEO pages generated: ${PAGES.length} public guides, sitemap, robots and agent overview.`);
