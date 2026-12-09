import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { formatParseError, parseDgmResult } from '@dumb-diagrams/runtime/dsl';
import { checkRequirements, parseRequirements } from '@dumb-diagrams/runtime/requirements';
import { compileDiagram } from '@dumb-diagrams/runtime/render';
import { createCliUi } from '../../cli/src/cli-ui.ts';
import { stripVTControlCharacters } from 'node:util';
import { approvedRun, loadExamples, loadLandingExamples } from '../src/lib/examples.mjs';
import { loadReviewedExamples } from '../src/lib/reviewed-examples.mjs';
import { ansiToHtml } from '../src/lib/ansi.mjs';
import { analyticsConfig } from '../src/lib/analytics-config.mjs';
import { privacyConfig } from '../src/lib/privacy-config.mjs';

const site = fileURLToPath(new URL('../', import.meta.url));
const dist = join(site, 'dist');
const base = `/${(process.env.BASE_PATH || '/').replace(/^\/+|\/+$/g, '')}`.replace(/\/$/, '') + '/';
const origin = 'https://website.test';
async function walk(directory) {
  return (await Promise.all((await readdir(directory, { withFileTypes: true })).map(entry =>
    entry.isDirectory() ? walk(join(directory, entry.name)) : join(directory, entry.name),
  ))).flat();
}

test('every internal page, anchor, and referenced asset resolves in the static build', async () => {
  const files = (await walk(dist)).filter(file => extname(file) === '.html' && !file.includes('~partytown'));
  assert.ok(files.length >= 15);
  for (const file of files) {
    const html = await readFile(file, 'utf8');
    const pagePath = file.slice(dist.length + 1).replace(/index\.html$/, '');
    const pageUrl = new URL(base + pagePath, origin);
    assert.equal((html.match(/<h1[\s>]/g) || []).length, 1, `${pagePath}: one main heading`);
    assert.match(html, /<meta name="description" content="[^"]+"/);
    // Authored prompts, source files, and the supplied manual Studio copy keep their punctuation.
    const copy = html.replace(/<pre\b[^>]*>[\s\S]*?<\/pre>/g, '')
      .replace('deterministic routing—so when you drag a database', '');
    assert.doesNotMatch(copy, /[—–]/, `${pagePath}: copy avoids long dashes`);
    assert.doesNotMatch(html, /__VITE_PRELOAD__/, 'dynamic import helpers must be resolved');
    const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
    assert.equal(new Set(ids).size, ids.length, `${pagePath}: unique IDs`);
    for (const [, reference] of html.matchAll(/\b(?:href|src)="([^"]+)"/g)) {
      const target = new URL(reference.replaceAll('&amp;', '&'), pageUrl);
      if (target.origin !== origin) continue;
      assert.ok(target.pathname.startsWith(base), `${pagePath}: ${reference} escapes base ${base}`);
      let targetFile = resolve(dist, decodeURIComponent(target.pathname.slice(base.length)) || '.');
      assert.ok(targetFile === dist || targetFile.startsWith(dist + '/'));
      const info = await stat(targetFile).catch(() => null);
      assert.ok(info, `${pagePath}: missing ${reference}`);
      if (info.isDirectory()) targetFile = join(targetFile, 'index.html');
      if (target.hash && extname(targetFile) === '.html') {
        const targetHtml = await readFile(targetFile, 'utf8');
        const id = decodeURIComponent(target.hash.slice(1));
        assert.ok(targetHtml.includes(`id="${id}"`), `${pagePath}: missing anchor ${reference}`);
      }
    }
  }
});

test('indexable pages expose unique SEO metadata, valid schema, canonicals, and sitemap entries', async () => {
  const files = (await walk(dist)).filter(file => extname(file) === '.html' && !file.includes('~partytown'));
  const titles = new Set();
  const canonicals = new Set();
  const indexablePages = [];
  const siteOrigin = process.env.SITE_URL ? new URL(process.env.SITE_URL).origin : undefined;
  for (const file of files) {
    const html = await readFile(file, 'utf8');
    const pagePath = file.slice(dist.length + 1).replace(/index\.html$/, '');
    const title = html.match(/<title>([\s\S]*?)<\/title>/)?.[1]?.trim();
    assert.ok(title, `${pagePath}: title`);
    assert.ok(!titles.has(title), `${pagePath}: title is unique (${title})`);
    titles.add(title);
    assert.match(html, /<meta name="description" content="[^"]{20,}"/, `${pagePath}: descriptive meta description`);

    const noindex = /<meta name="robots" content="noindex"/.test(html);
    const expectedNoindex = pagePath === '404.html' || (pagePath === 'privacy/' && !privacyConfig().ready);
    assert.equal(noindex, expectedNoindex, `${pagePath}: indexability is intentional`);
    const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
    if (noindex || !siteOrigin) {
      assert.equal(canonical, undefined, `${pagePath}: no canonical without indexing or SITE_URL`);
    } else {
      assert.ok(canonical, `${pagePath}: canonical URL`);
      const canonicalUrl = new URL(canonical);
      assert.equal(canonicalUrl.origin, siteOrigin, `${pagePath}: canonical stays on the configured site origin`);
      assert.ok(canonicalUrl.pathname.startsWith(base), `${pagePath}: canonical stays under ${base}`);
      assert.equal(canonicalUrl.search, '', `${pagePath}: canonical excludes query strings`);
      assert.equal(canonicalUrl.hash, '', `${pagePath}: canonical excludes fragments`);
      assert.ok(!canonicals.has(canonical), `${pagePath}: canonical is unique`);
      canonicals.add(canonical);
      indexablePages.push(canonical);
    }

    const schemas = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
      .map(([, json]) => JSON.parse(json));
    for (const schema of schemas) assert.equal(schema['@context'], 'https://schema.org', `${pagePath}: valid Schema.org context`);
    if (pagePath.startsWith('docs/') && siteOrigin) {
      assert.ok(schemas.some(schema => schema['@type'] === 'BreadcrumbList'), `${pagePath}: breadcrumb structured data`);
    }

    const image = html.match(/<meta property="og:image" content="([^"]+)"/)?.[1];
    if (siteOrigin) {
      assert.ok(image, `${pagePath}: Open Graph image`);
      assert.equal(new URL(image).origin, siteOrigin, `${pagePath}: Open Graph image uses the configured origin`);
      const imageUrl = new URL(image);
      assert.ok(imageUrl.pathname.startsWith(base), `${pagePath}: Open Graph image stays under ${base}`);
      const imagePath = resolve(dist, decodeURIComponent(imageUrl.pathname.slice(base.length)));
      assert.ok(imagePath === dist || imagePath.startsWith(dist + '/'));
      assert.ok((await stat(imagePath)).isFile(), `${pagePath}: Open Graph image resolves`);
      assert.match(html, /<meta property="og:image:type" content="image\/png"/);
      assert.match(html, /<meta property="og:image:width" content="2400"/);
      assert.match(html, /<meta property="og:image:height" content="1260"/);
      assert.match(html, /<meta name="twitter:card" content="summary_large_image"/);
      assert.ok(html.includes(`<meta name="twitter:image" content="${image}">`));
    }
  }

  const homepage = await readFile(join(dist, 'index.html'), 'utf8');
  const homeSchemas = [...homepage.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .map(([, json]) => JSON.parse(json));
  const software = homeSchemas.find(schema => schema['@type'] === 'SoftwareApplication');
  assert.ok(software, 'homepage exposes SoftwareApplication structured data');
  assert.match(software.description, /open-source architecture diagrams as code/i);
  assert.match(software.description, /deterministic rendering/i);
  if (siteOrigin) {
    const sitemap = await readFile(join(dist, 'sitemap-0.xml'), 'utf8');
    const sitemapUrls = new Set([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => url));
    for (const canonical of indexablePages) assert.ok(sitemapUrls.has(canonical), `${canonical}: sitemap entry`);
    assert.ok(![...sitemapUrls].some(url => url.includes('/404')));
    const robots = await readFile(join(dist, 'robots.txt'), 'utf8');
    assert.match(robots, /User-agent: \*/);
    assert.match(robots, /Allow: \//);
    assert.ok(robots.includes(`${new URL(base, siteOrigin).href}sitemap-index.xml`));
  }
});

test('complete documentation and homepage examples compile through the actual runtime', async () => {
  let checked = 0;
  for (const file of await walk(join(site, 'src'))) {
    const source = await readFile(file, 'utf8');
    const snippets = file.endsWith('.dgm') ? [source] : /\.mdx?$/.test(file)
      ? [...source.matchAll(/```dgm\n([\s\S]*?)```/g)].map(match => match[1]) : [];
    for (const snippet of snippets) {
      const parsed = parseDgmResult(snippet);
      assert.equal(parsed.isOk(), true, `${file}: ${parsed.isErr() ? formatParseError(parsed.error) : ''}`);
      if (parsed.isErr()) continue;
      const result = compileDiagram(parsed.value);
      assert.equal(result.ok, true, `${file}: ${JSON.stringify(result.issues)}`);
      checked++;
    }
  }
  const landingExamples = loadLandingExamples();
  assert.deepEqual(landingExamples.map(example => example.id), [
    'aws-easy-static-website-delivery',
    'aws-medium-factory-iot-telemetry',
    'aws-data-transfer-hub',
  ], 'homepage examples follow the requested static, factory, cross-account order');
  assert.equal(landingExamples[1].title, 'Factory IoT telemetry on AWS');
  for (const example of landingExamples) {
    assert.ok(example.prompt.trim(), `${example.id}: natural prompt`);
    assert.ok(example.interpretation.trim(), `${example.id}: architecture interpretation`);
    const parsed = parseDgmResult(example.source);
    assert.equal(parsed.isOk(), true, `${example.id}: ${parsed.isErr() ? formatParseError(parsed.error) : ''}`);
    if (parsed.isErr()) continue;
    const result = compileDiagram(parsed.value);
    assert.equal(result.ok, true, `${example.id}: original Studio source compiles`);
    const requirements = parseRequirements(example.requirements);
    assert.equal(requirements.isOk(), true, `${example.id}: requirements contract parses`);
    if (requirements.isOk()) assert.deepEqual(checkRequirements(parsed.value, requirements.value), [], `${example.id}: requirements cover the source`);
    // These are the app's existing examples, including any existing routing
    // notes. The website must not rewrite their geometry to hide those notes.
    checked++;
  }
  assert.ok(checked >= 5);
});

test('the introductory worked example preserves its reviewed export and editable notes', async () => {
  const folder = 'engineering-drawing-extraction';
  const authored = join(site, 'src/examples', folder);
  const published = join(dist, 'worked-examples', folder);
  for (const file of ['diagram.svg', 'diagram.dgm', 'diagram.requirements.json', 'prompt.txt']) {
    assert.deepEqual(await readFile(join(published, file)), await readFile(join(authored, file)), `${file}: preserve the reviewed artifact`);
  }
  const svg = await readFile(join(published, 'diagram.svg'), 'utf8');
  const source = await readFile(join(published, 'diagram.dgm'), 'utf8');
  const prompt = await readFile(join(published, 'prompt.txt'), 'utf8');
  assert.match(svg, /data:image\/svg\+xml/);
  assert.doesNotMatch(svg, /(?:href="https?:|<script\b|\bonload=)/);
  for (const text of [source, svg, prompt]) {
    assert.doesNotMatch(text, /title blocks?|GD&amp;T|GD&T|dims,/i, 'the extraction details stay anonymized');
    assert.match(text, /extract data steps/i);
  }
  const embedded = svg.match(/<metadata id="dumb-diagrams-source">([\s\S]*?)<\/metadata>/)?.[1];
  assert.ok(embedded, 'SVG keeps its editable source');
  const decoded = embedded.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&apos;', "'").replaceAll('&amp;', '&');
  assert.equal(decoded.slice(decoded.indexOf('dgm 1')).trim(), source.trim(), 'downloadable source matches the reviewed SVG');
  const parsed = parseDgmResult(source);
  assert.equal(parsed.isOk(), true);
  if (parsed.isErr()) return;
  const requirements = parseRequirements(await readFile(join(published, 'diagram.requirements.json'), 'utf8'));
  assert.equal(requirements.isOk(), true);
  if (requirements.isOk()) assert.deepEqual(checkRequirements(parsed.value, requirements.value), []);
  assert.equal(parsed.value.annotations.length, 6, 'all six stakeholder notes remain editable');
  assert.deepEqual(parsed.value.edges.filter(edge => edge.step !== undefined).map(edge => edge.step), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  for (const edge of parsed.value.edges) assert.doesNotMatch(edge.label ?? '', /^\d+[.)]\s/, 'numbers belong in sequence badges');
  assert.match(source, /route bedrock-extract \{[^\n]+mode manual pin badge[^\n]+label/, 'the human label adjustment is retained');

  const page = await readFile(join(dist, 'docs', folder, 'index.html'), 'utf8');
  const makeDiagrams = page.match(/<div class="nav-group"><h2>Make diagrams<\/h2>([\s\S]*?)<\/div>/)?.[1];
  assert.ok(makeDiagrams, 'the examples belong to Make diagrams');
  const links = [...makeDiagrams.matchAll(/href="([^"]+)"/g)].map(([, href]) => href);
  assert.ok(links.includes(`${base}docs/${folder}/`), 'the notes example stays in Make diagrams');
  assert.equal(links.includes(`${base}docs/aws-cross-account-data-transfer/`), false, 'the cross-account walkthrough moved to Start here');
  assert.equal(links.at(-1), `${base}docs/examples/`, 'Reviewed examples is last in the section');
  const startHere = page.match(/<div class="nav-group"><h2>Start here<\/h2>([\s\S]*?)<\/div>/)?.[1];
  assert.ok(startHere, 'the cross-account walkthrough belongs to Start here');
  const startLinks = [...startHere.matchAll(/href="([^"]+)"/g)].map(([, href]) => href);
  const quickStartIndex = startLinks.indexOf(`${base}docs/quick-start/`);
  assert.ok(quickStartIndex >= 0);
  assert.equal(startLinks[quickStartIndex + 1], `${base}docs/aws-cross-account-data-transfer/`, 'the cross-account walkthrough follows Quick start');
  assert.equal(startLinks[quickStartIndex + 2], `${base}docs/agent-workflow/`, 'Work with an agent is last in Start here');
  assert.match(page, /final human adjustments/);
  assert.ok(page.includes(prompt.trimEnd().split('\n')[0]), 'the prompt is visible on the page');
  assert.ok(page.includes('data-copy-target="drawing-extraction-text-prompt"'), 'the prompt has a copy button');
  assert.doesNotMatch(page, /href="[^"]*worked-examples\/engineering-drawing-extraction\/prompt\.txt"[^>]*download/, 'the prompt is not a download link');
  assert.match(page, /href="[^"]*worked-examples\/engineering-drawing-extraction\/diagram\.dgm"[^>]*download/, 'the editable source remains downloadable');
  assert.match(page, /href="[^"]*worked-examples\/engineering-drawing-extraction\/diagram\.requirements\.json"[^>]*download/, 'the requirements remain downloadable');
  const quickStart = await readFile(join(dist, 'docs/quick-start/index.html'), 'utf8');
  const studio = await readFile(join(dist, 'docs/studio/index.html'), 'utf8');
  assert.match(quickStart, /studio\/#auto-save-and-live-file-updates/);
  assert.match(studio, /id="auto-save-and-live-file-updates"/);
});

test('the cross-account walkthrough publishes one card wired to canonical AWS example assets', async () => {
  const page = await readFile(join(dist, 'docs', 'aws-cross-account-data-transfer', 'index.html'), 'utf8');
  assert.match(page, /class="worked-example"/);
  assert.match(page, /Cross-account data transfer/);
  assert.match(page, /aws-data-transfer-hub-tab-prompt/);
  assert.match(page, /aws-data-transfer-hub-tab-source/);
  assert.match(page, /aws-data-transfer-hub-tab-requirements/);
  assert.ok(page.includes(`src="${base}diagrams/aws-data-transfer-hub-preview.svg"`));
  assert.ok(page.includes(`href="${base}diagrams/aws-data-transfer-hub.svg" download`));
  assert.ok(page.includes(`href="${base}diagrams/aws-data-transfer-hub.dgm" download`));
  assert.ok(page.includes(`href="${base}diagrams/aws-data-transfer-hub.requirements.json" download`));
  assert.match(page, /data-copy-target="aws-data-transfer-hub-text-prompt"/);
  assert.doesNotMatch(page, /href="[^"]*aws-data-transfer-hub-prompt\.txt"[^>]*download/);
  assert.equal((page.match(/class="worked-example"/g) || []).length, 1, 'the article contains one shared worked example card');
  assert.match(page, /id="aws-data-transfer-hub-text-source"[^>]*class="worked-text/);
});

test('downloadable diagrams are portable and previews reserve their actual dimensions', async () => {
  const homepage = await readFile(join(dist, 'index.html'), 'utf8');
  const initialZooms = [...homepage.matchAll(/data-diagram-preview data-initial-zoom="([^"]+)"/g)].map(([, zoom]) => zoom);
  assert.ok(initialZooms.length >= 3, 'homepage renders all example previews with an initial zoom');
  assert.deepEqual(new Set(initialZooms), new Set(['1']), 'all example previews open at 100%');
  for (const file of (await readdir(join(site, 'src/examples'))).filter(file => file.endsWith('.dgm'))) {
    const name = file.slice(0, -4);
    const svg = await readFile(join(dist, 'diagrams', `${name}.svg`), 'utf8');
    assert.match(svg, /data:image\/svg\+xml/);
    assert.doesNotMatch(svg, /href="(?:https?:|catalog-icons\/|assets\/)/);
    assert.equal(await readFile(join(dist, 'diagrams', `${name}.dgm`), 'utf8'), await readFile(join(site, 'src/examples', `${name}.dgm`), 'utf8'));
    assert.deepEqual(
      await readFile(join(dist, 'diagrams', `${name}.requirements.json`)),
      await readFile(join(site, 'src/examples', `${name}.requirements.json`)),
      `${name}: requirements companion copied byte-for-byte`,
    );
  }
  const landingExampleIds = new Set(loadLandingExamples().map(example => example.id));
  for (const example of loadExamples()) {
    assert.equal(await readFile(join(dist, 'diagrams', `${example.id}.dgm`), 'utf8'), example.source);
    assert.equal(await readFile(join(dist, 'diagrams', `${example.id}-prompt.txt`), 'utf8'), example.prompt);
    if (landingExampleIds.has(example.id)) {
      assert.ok(homepage.includes(`data-copy-target="prompt-text-${example.id}"`), `${example.id}: homepage prompt has a copy affordance`);
      assert.ok(!homepage.includes(`href="${base}diagrams/${example.id}-prompt.txt" download`), `${example.id}: homepage prompt is not a download link`);
      assert.ok(homepage.includes(`href="${base}diagrams/${example.id}.dgm" download`), `${example.id}: source remains downloadable`);
      assert.ok(homepage.includes(`href="${base}diagrams/${example.id}.requirements.json" download`), `${example.id}: requirements remain downloadable`);
    }
    assert.deepEqual(JSON.parse(await readFile(join(dist, 'diagrams', `${example.id}.requirements.json`), 'utf8')), JSON.parse(example.requirements));
    const svg = await readFile(join(dist, 'diagrams', `${example.id}.svg`), 'utf8');
    assert.match(svg, /data:image\/svg\+xml/);
    assert.doesNotMatch(svg, /href="(?:https?:|catalog-icons\/|assets\/)/);
    const previewName = `${example.id}-preview.svg`;
    const preview = await readFile(join(dist, 'diagrams', previewName), 'utf8');
    const dimensions = preview.match(/<svg\b[^>]*\bwidth="(\d+)"[^>]*\bheight="(\d+)"/);
    assert.ok(dimensions, `${example.id}: generated preview dimensions`);
    assert.match(preview, /viewBox="[^"]+"/, `${example.id}: preview viewBox`);
    assert.ok(Number(dimensions[1]) > Number(dimensions[2]), `${example.id}: preview should be wider than tall`);
    const full = await readFile(join(dist, 'diagrams', `${example.id}.svg`), 'utf8');
    assert.match(full, /<svg\b[^>]*viewBox="[^"]+"/, `${example.id}: export viewBox`);
    if (landingExampleIds.has(example.id)) {
      const image = [...homepage.matchAll(/<img\b[^>]*>/g)].find(([tag]) => tag.includes(`src="${base}diagrams/${previewName}"`))?.[0];
      assert.ok(image, `${example.id}: homepage preview image`);
      assert.ok(image.includes(`width="${dimensions[1]}"`), `${example.id}: reserved preview width matches the SVG`);
      assert.ok(image.includes(`height="${dimensions[2]}"`), `${example.id}: reserved preview height matches the SVG`);
    }
  }
});

test('approved examples are copied byte-for-byte and expose provenance in the docs gallery', async () => {
  const examples = loadReviewedExamples();
  const publicManifest = JSON.parse(await readFile(join(dist, 'reviewed-examples/manifest.json'), 'utf8'));
  const html = await readFile(join(dist, 'docs/examples/index.html'), 'utf8');
  assert.deepEqual(new Set(examples.map(example => example.provider)), new Set(['aws', 'azure', 'gcp', 'cloud-agnostic']));
  assert.equal(publicManifest.examples.length, examples.length);
  for (const provider of ['AWS', 'Azure', 'Google Cloud', 'Cloud-agnostic']) assert.match(html, new RegExp(`<h2[^>]*>${provider}</h2>`));
  const providerLabels = { aws: 'AWS', azure: 'Azure', gcp: 'Google Cloud', 'cloud-agnostic': 'Cloud-agnostic' };
  for (const example of examples) {
    assert.ok(html.includes(`${providerLabels[example.provider]} · ${example.generatedOn}`), `${example.id}: provider and date shown`);
    assert.match(html, new RegExp(`for="${example.id}-${example.run}"[^>]*>${example.label.replace(/[.()]/g, '\\$&')}</label>`), `${example.id}: ${example.run} is switchable`);
    assert.ok(publicManifest.examples.some(record => record.id === example.id && record.run === example.run), `${example.id}: public provenance record`);
    for (const key of Object.keys(example.files)) {
      const copied = await readFile(join(dist, 'reviewed-examples', example.files[key]));
      assert.deepEqual(copied, await readFile(example.paths[key]), `${example.id}: ${key} copied byte-for-byte`);
      if (key === 'prompt') {
        assert.ok(html.includes(`data-copy-target="${example.id}-${example.run}-text-prompt"`), `${example.id}: prompt has a copy affordance`);
        assert.ok(!html.includes(`href="${base}reviewed-examples/${example.files[key]}" download`), `${example.id}: prompt is not a download link`);
      } else {
        assert.ok(html.includes(`/reviewed-examples/${example.files[key]}`), `${example.id}: ${key} is linked from the gallery`);
      }
    }
    const svgPath = `reviewed-examples/${example.files.svg}`;
    const publishedSvg = await readFile(join(dist, svgPath), 'utf8');
    assert.match(publishedSvg, /viewBox="[^"]+"/, `${example.id}: published SVG has a viewBox`);
    assert.ok(html.includes(`src="${base}${svgPath}"`), `${example.id}: unified SVG is shown in the gallery`);
    assert.equal(example.previewWidth, Number(publishedSvg.match(/<svg\b[^>]*\bwidth="([\d.]+)"/)?.[1]));
    assert.equal(example.previewHeight, Number(publishedSvg.match(/<svg\b[^>]*\bheight="([\d.]+)"/)?.[1]));
    assert.ok(html.includes(`href="${base}${svgPath}" download`), `${example.id}: original SVG remains downloadable`);
    const sourceParsed = parseDgmResult(await readFile(example.paths.source, 'utf8'));
    const requirementsParsed = parseRequirements(await readFile(example.paths.requirements, 'utf8'));
    assert.equal(sourceParsed.isOk() && requirementsParsed.isOk(), true, `${example.id}: source and requirements parse`);
    if (sourceParsed.isOk() && requirementsParsed.isOk()) {
      assert.deepEqual(checkRequirements(sourceParsed.value, requirementsParsed.value), [], `${example.id}: requirements cover the source`);
    }
    if (example.reviewNote) assert.ok(html.includes(example.reviewNote), `${example.id}: review note is visible in the expanded card`);
  }
});

test('mechanics documentation is generated, ordered, and grounded in runtime output', async () => {
  const expectedPages = [
    'how-it-works',
    'layout',
    'routing',
    'quality-and-scoring',
    'auto-fix',
  ];
  for (const slug of expectedPages) {
    const html = await readFile(join(dist, 'docs', slug, 'index.html'), 'utf8');
    assert.match(html, /class="mechanic-figure/, `${slug}: contains a teaching visual`);
  }

  const quality = await readFile(join(dist, 'docs/quality-and-scoring/index.html'), 'utf8');
  assert.match(quality, /data-explainer="quality"/);
  assert.match(quality, />300,000</);
  assert.match(quality, />8,000</);
  assert.match(quality, /Candidate A wins with fewer soft findings/);
  assert.match(quality, /Candidate B wins on the lower penalty/);

  const routing = await readFile(join(dist, 'docs/routing/index.html'), 'utf8');
  assert.match(routing, /300,160/);
  assert.match(routing, /1,120/);

  const manifest = JSON.parse(await readFile(join(dist, 'docs-explainers/manifest.json'), 'utf8'));
  assert.equal(manifest.diagrams['core-flow'].provenance, 'runtime-compiled');
  assert.equal(
    await readFile(join(dist, 'docs-explainers/core-flow.dgm'), 'utf8'),
    await readFile(join(site, 'src/examples/mechanics/core-flow.dgm'), 'utf8'),
  );
  assert.deepEqual(
    await readFile(join(dist, 'docs-explainers/core-flow.requirements.json')),
    await readFile(join(site, 'src/examples/mechanics/core-flow.requirements.json')),
  );
  const svg = await readFile(join(dist, 'docs-explainers/core-flow.svg'), 'utf8');
  assert.match(svg, /data:image\/svg\+xml/);
  assert.doesNotMatch(svg, /href="(?:https?:|catalog-icons\/|assets\/)/);

  const docsIndex = await readFile(join(dist, 'docs/index.html'), 'utf8');
  for (const section of ['Start here', 'Make diagrams', 'How it works', 'Reference']) {
    assert.ok(docsIndex.includes(section), `docs navigation includes ${section}`);
  }
});

test('mechanics explainers stay tiny and preserve their no-JavaScript fallback', async () => {
  const html = await readFile(join(dist, 'docs/quality-and-scoring/index.html'), 'utf8');
  const sources = [...html.matchAll(/<script[^>]*src="([^"]+)"/g)].map(([, source]) => source);
  let scriptBytes = 0;
  for (const source of sources) {
    const path = new URL(source.replaceAll('&amp;', '&'), origin + base).pathname.slice(base.length);
    const script = await readFile(join(dist, path), 'utf8');
    scriptBytes += gzipSync(script).byteLength;
    assert.doesNotMatch(script, /parseDgm|compileDiagram|catalog-icons/, 'browser bundle excludes the runtime compiler and catalog');
  }
  assert.ok(scriptBytes < 15_000, `mechanics JavaScript under 15 KB compressed (actual ${scriptBytes})`);
  assert.doesNotMatch(html, /data-explainer-panel="[^"]+"[^>]* hidden/, 'all comparison panels exist in the static fallback');
});

test('landing page stays small and loads no third-party scripts by default', async () => {
  const html = await readFile(join(dist, 'index.html'), 'utf8');
  assert.doesNotMatch(html, /<astro-island/);
  assert.doesNotMatch(html, /<script[^>]*src="https?:/);
  if (!analyticsConfig().measurementId && process.env.ENABLE_PARTYTOWN !== 'true') assert.doesNotMatch(html, /partytown/);
  // The optional consent UI and inline Partytown bootstrap add a bounded 3 KB.
  // The homepage includes three curated prompt/source pairs plus the canonical
  // hero journey's compact agent and Studio views, with inline provider and
  // journey icons. The manual Studio section and its preview markup add
  // about 300 bytes compressed. The preview media loads separately. The footer
  // logo and the touch-only "Move" control add about 150 bytes more.
  const { measurementId, cloudflareToken } = analyticsConfig();
  const analytics = Boolean(measurementId || cloudflareToken);
  const htmlBudget = analytics ? 23_000 : 20_350;
  assert.ok(gzipSync(html).byteLength < htmlBudget, `homepage HTML under ${htmlBudget} bytes compressed`);
  let scriptBytes = 0;
  for (const [, attributes, inline] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    const type = attributes.match(/\btype="([^"]+)"/)?.[1].toLowerCase();
    // JSON-LD is structured data, and Partytown-typed GA code stays inert until
    // consent is granted. The HTML budget includes both; this is executable JS.
    if (type && type !== 'module' && !type.includes('javascript') && !type.includes('ecmascript')) continue;
    if (inline.trim()) scriptBytes += gzipSync(inline).byteLength;
    const source = attributes.match(/\bsrc="([^"]+)"/)?.[1];
    if (source) {
      assert.ok(source.startsWith(base), `homepage script stays under base path: ${source}`);
      scriptBytes += gzipSync(await readFile(join(dist, source.slice(base.length)))).byteLength;
    }
  }
  // Lenis smooth scrolling and the engine-exhibit sequence load after first paint and are not
  // counted; the 8.6 KB budget covers the reveal driver, the tab and phone example pager
  // handlers, and Vite's dynamic-import helper.
  // Analytics builds add the consent controller and Partytown's inline bootstrap.
  const scriptBudget = analytics ? 12_000 : 8_600;
  assert.ok(scriptBytes < scriptBudget, `initial executable homepage JavaScript under ${scriptBudget} bytes compressed (actual ${scriptBytes} bytes)`);
  assert.ok((await stat(join(dist, 'pagefind/pagefind.js'))).size > 0);
});

test('architecture-as-code metadata, structured data, and production rendering stay intact', async () => {
  const html = await readFile(join(dist, 'index.html'), 'utf8');
  const websitePackage = JSON.parse(await readFile(join(site, 'package.json'), 'utf8'));
  assert.match(html, /<title>Architecture Diagrams as Code for AI Agents \| Dumb Diagrams<\/title>/);
  assert.match(html, /<meta name="description" content="Create architecture diagrams as code with your coding agent\. Automatic layout, local visual editing, and SVG, PNG or PDF exports\. Free and open source\."/);
  assert.match(html, /<h1 id="hero-title">A little opinionated\.<br\s*\/?><span>A lot clearer<span class="hero-period">\.<\/span><\/span><\/h1>/);
  assert.match(html, /Architecture diagrams as code for AI coding agents\. Plus, a butter-smooth, opinionated Studio for humans/);
  assert.match(html, /Rather drag the boxes yourself\? <em>Fair enough\.<\/em>/);
  assert.match(html, /LLM-first architecture diagrams/);
  assert.match(html, /dumb<span class="dd-wordmark__light">diagrams<\/span>/);
  const agentFaq = html.match(/<summary>Do I need a coding agent\?[\s\S]*?<\/details>/)?.[0];
  assert.ok(agentFaq, 'homepage explains whether a coding agent is required');
  assert.match(agentFaq, /<p>No\./);
  assert.match(agentFaq, /let a coding agent draft the diagram/);
  assert.match(agentFaq, /build it by hand in Studio/);
  assert.match(agentFaq, /use any capable model, including open-source models/);
  assert.match(agentFaq, /lower-cost frontier models from the GPT and Claude families/);
  assert.match(html, /Why use an AI agent to create architecture diagrams\?/);
  assert.match(html, /instead of placing every box and arrow by hand/);
  assert.match(html, /Where do my diagrams live, and are they sent anywhere\?/);
  assert.match(html, /Dumb Diagrams servers will never receive or store your diagrams/);
  assert.doesNotMatch(html, /<summary>Where do my diagrams live\?</);
  assert.doesNotMatch(html, /<summary>Are my diagrams sent to your servers or an AI provider\?</);
  assert.match(html, /Find out how to contribute/);
  assert.match(html, /Browse examples for other clouds/);
  assert.match(html, new RegExp(`v${websitePackage.version.replaceAll('.', '\\.')}<\/span>`), 'homepage displays the canonical workspace release version');
  assert.doesNotMatch(html, /class="hero-brand-mark"/, 'hero stays focused on the enlarged headline');
  assert.doesNotMatch(html, /Bring your own agent:/, 'removed agent note stays out of the hero');
  assert.match(html, /AI agents/i);
  const schema = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(schema['@type'], 'SoftwareApplication');
  assert.equal(schema.name, 'Dumb Diagrams');
  assert.match(html, /<link rel="preload"[^>]+as="font"[^>]+crossorigin/);
  assert.doesNotMatch(html, /<h1[^>]+data-reveal/);
  assert.doesNotMatch(html, /@vite\/client/);
  if (process.env.SITE_URL) {
    const canonical = new URL(base, process.env.SITE_URL).href;
    assert.ok(html.includes(`rel="canonical" href="${canonical}"`));
    assert.equal(schema.url, canonical);
    assert.ok((await readFile(join(dist, 'robots.txt'), 'utf8')).includes(`${canonical}sitemap-index.xml`));
    const sitemap = await readFile(join(dist, 'sitemap-0.xml'), 'utf8');
    assert.ok(sitemap.includes(`${canonical}docs/agent-workflow/`));
    assert.ok(!sitemap.includes('/404'));
    const docs = await readFile(join(dist, 'docs/agent-workflow/index.html'), 'utf8');
    const breadcrumbs = JSON.parse(docs.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    assert.equal(breadcrumbs.itemListElement[2].item, `${canonical}docs/agent-workflow/`);
  }
});

test('analytics is opt-in and Partytown worker files resolve at the configured base', async () => {
  const { measurementId, cloudflareToken } = analyticsConfig();
  const html = await readFile(join(dist, 'index.html'), 'utf8');
  assert.doesNotMatch(html, /<script[^>]+src="https:\/\/www.googletagmanager.com/);
  assert.doesNotMatch(html, /<script[^>]+src="https:\/\/static\.cloudflareinsights\.com/);
  if (cloudflareToken) assert.ok(html.includes(`data-analytics-cloudflare="${cloudflareToken}"`));
  if (measurementId || cloudflareToken) {
    assert.match(html, /\bdata-analytics-banner\b/);
    assert.match(html, /data-analytics-choice="denied"/);
    assert.match(html, /data-analytics-choice="granted"/);
    assert.match(html, /We never send your diagram files or <code\b[^>]*>\.dgm<\/code> source to analytics services/);
    assert.match(html, /We don’t use advertising cookies/);
    assert.match(html, /Reject/);
  } else {
    assert.doesNotMatch(html, /data-analytics-banner/);
  }
  if (measurementId) {
    assert.ok(html.includes(`data-analytics-id="${measurementId}"`));
    assert.match(html, /We use optional Google Analytics[^.]* to understand website visits/);
    assert.match(html, /type="text\/partytown"/);
  } else {
    assert.doesNotMatch(html, /data-analytics-id=/);
  }
  if (measurementId || process.env.ENABLE_PARTYTOWN === 'true') {
    assert.ok(html.includes(`${base}~partytown/`));
    for (const file of ['partytown-sw.js', 'partytown.js', 'partytown-atomics.js']) {
      assert.ok((await stat(join(dist, '~partytown', file))).size > 0, `${base}~partytown/${file} must resolve`);
    }
  }
});

test('analytics configuration rejects invalid IDs and permits an unconfigured build', () => {
  assert.deepEqual(analyticsConfig({}), { measurementId: '', cloudflareToken: '' });
  const privacyBase = { PUBLIC_SITE_OPERATOR: 'Test operator', PUBLIC_PRIVACY_EMAIL: 'privacy@example.test' };
  const privacy = { ...privacyBase, PUBLIC_ANALYTICS_RETENTION_MONTHS: '2' };
  assert.equal(privacyConfig({}).ready, false);
  assert.equal(privacyConfig(privacyBase).ready, true);
  assert.equal(privacyConfig({ ...privacyBase, PUBLIC_CF_BEACON_TOKEN: 'abc123' }).ready, true);
  assert.equal(privacyConfig({ ...privacyBase, PUBLIC_GA_MEASUREMENT_ID: 'G-TEST12345' }).ready, false);
  assert.equal(privacyConfig({ ...privacy, PUBLIC_GA_MEASUREMENT_ID: 'G-TEST12345' }).ready, true);
  assert.deepEqual(analyticsConfig({ ...privacy, PUBLIC_GA_MEASUREMENT_ID: ' G-TEST12345 ' }), { measurementId: 'G-TEST12345', cloudflareToken: '' });
  assert.deepEqual(analyticsConfig({ ...privacyBase, PUBLIC_CF_BEACON_TOKEN: ' abc123 ' }), { measurementId: '', cloudflareToken: 'abc123' });
  assert.throws(() => analyticsConfig({ ...privacyBase, PUBLIC_GA_MEASUREMENT_ID: 'G-TEST12345' }), /PUBLIC_ANALYTICS_RETENTION_MONTHS/);
  assert.throws(() => analyticsConfig({ PUBLIC_CF_BEACON_TOKEN: '"><script>' }), /site token/);
  assert.throws(() => analyticsConfig({ PUBLIC_CF_BEACON_TOKEN: 'abc123' }), /review the privacy notice/);
  assert.throws(() => analyticsConfig({ PUBLIC_GA_MEASUREMENT_ID: 'GTM-12345' }), /GA4 measurement ID/);
  assert.throws(() => analyticsConfig({ PUBLIC_GA_MEASUREMENT_ID: '</script>' }), /GA4 measurement ID/);
  assert.throws(() => analyticsConfig({ PUBLIC_GA_MEASUREMENT_ID: 'G-TEST12345' }), /review the privacy notice/);
  assert.equal(privacyConfig({}).email, 'dumbdiagrams@gmail.com');
  assert.throws(() => privacyConfig({ PUBLIC_PRIVACY_EMAIL: 'invalid' }), /valid contact email/);
  assert.throws(() => privacyConfig({ PUBLIC_ANALYTICS_RETENTION_MONTHS: 'forever' }), /2 or 14/);
});

test('privacy notice and footer controls are available with and without analytics', async () => {
  const html = await readFile(join(dist, 'index.html'), 'utf8');
  const privacy = await readFile(join(dist, 'privacy/index.html'), 'utf8');
  const { measurementId, cloudflareToken } = analyticsConfig();
  const showGoogle = Boolean(measurementId) || !cloudflareToken;
  assert.ok(html.includes(`href="${base}privacy/"`));
  assert.ok(html.includes(`href="${base}privacy/#cookie-settings"`));
  assert.match(html, /class="footer-privacy"/);
  assert.doesNotMatch(html, /cookie-preferences-fab/);
  assert.match(html, /data-analytics-revoke hidden/);
  assert.match(html, /<strong>A little opinionated\.<\/strong><br\s*\/?><strong>A lot clearer\.<\/strong>/);
  assert.match(privacy, /id="cookie-settings"/);
  assert.match(
    privacy,
    showGoogle
      ? /does not automatically delete data already sent to Google/
      : /does not automatically delete data already sent to Cloudflare/,
  );
  assert.match(privacy, /Dumb Diagrams servers will never receive or store your diagrams/);
  assert.match(privacy, /hosted Studio is served from an isolated origin/);
  assert.match(privacy, /external coding-agent providers/);
  assert.match(privacy, /registry\.npmjs\.org/);
  assert.match(privacy, /NO_UPDATE_NOTIFIER=1/);
  assert.match(privacy, /<code\b[^>]*>CI<\/code>/);
  assert.match(privacy, /blob\/main\/packages\/cli\/src\/studio-server\.ts/);
  assert.doesNotMatch(privacy, /Pre-launch notice/);
  assert.match(privacy, /Legal bases and recipients/);
  assert.match(privacy, /Regional rights/);
  assert.match(privacy, /Contacting us/);
  assert.match(privacy, /Your right to object/);
  assert.match(privacy, /Personal Data Protection Office/);
  assert.doesNotMatch(privacy, /operator must/i);
  assert.match(privacy, /\/issues"/);
  if (cloudflareToken) {
    assert.match(privacy, /Optional Cloudflare Web Analytics/);
    assert.match(privacy, /receives Cloudflare Web Analytics data only after you accept analytics/);
  }
  if (measurementId || cloudflareToken) {
    assert.match(html, /Reject/);
    assert.match(html, /Necessary only/);
    assert.match(html, /Accept all/);
  } else assert.match(privacy, /Optional analytics is not enabled on this version of the website/);
});

test('contact page routes issues to GitHub and business or privacy mail to the contact address', async () => {
  const html = await readFile(join(dist, 'contact/index.html'), 'utf8');
  const index = await readFile(join(dist, 'index.html'), 'utf8');
  assert.ok(index.includes(`href="${base}contact/"`), 'footer links to the contact page');
  assert.match(html, /href="https:\/\/github\.com\/[^"]+\/issues"/);
  assert.ok(html.includes(`href="mailto:${privacyConfig().email}"`));
  assert.ok(html.includes(`id="contact-email"`) && html.includes(`data-copy-target="contact-email"`), 'copy button copies the visible address');
  assert.match(html, /Business and privacy/);
});

test('static build ships Cloudflare Pages security headers for pages and Partytown', async () => {
  const headers = await readFile(join(dist, '_headers'), 'utf8');
  assert.match(headers, /^\/\*\n/m);
  assert.match(headers, /^\s+X-Frame-Options: DENY$/m);
  assert.match(headers, /^\s+X-Content-Type-Options: nosniff$/m);
  assert.match(headers, /^\s+Referrer-Policy: strict-origin-when-cross-origin$/m);
  assert.match(headers, /^\s+Permissions-Policy:/m);
  assert.match(headers, /^\s+Content-Security-Policy:[^\n]*frame-ancestors 'none'/m);
  assert.match(headers, /^\s+Content-Security-Policy:[^\n]*'wasm-unsafe-eval'/m);
  assert.match(headers, /^\s+Content-Security-Policy:[^\n]*https:\/\/static\.cloudflareinsights\.com/m);
  assert.match(headers, /^\s+Content-Security-Policy:[^\n]*https:\/\/cloudflareinsights\.com/m);
  assert.match(headers, /^\s+Content-Security-Policy:[^\n]*https:\/\/www\.googletagmanager\.com/m);
  assert.match(headers, /^\/~partytown\/\*\n/m);
  assert.match(headers, /^\s+! X-Frame-Options$/m);
  assert.match(headers, /^\s+X-Frame-Options: SAMEORIGIN$/m);
  assert.match(headers, /^\s+! Content-Security-Policy$/m);
  assert.match(headers, /^\s+Content-Security-Policy:[^\n]*frame-ancestors 'self'/m);
});

test('homepage explains the engine and attributes examples without altering their sources', async () => {
  const html = await readFile(join(dist, 'index.html'), 'utf8');
  for (const name of ['plain-English request', 'architecture brief', 'A* search', 'manual route']) assert.ok(html.includes(name), name);
  assert.match(html, /Try this with your agent/);
  assert.match(html, /Engine interpretation/);
  assert.match(html, /\.dgm code/);
  assert.match(html, />Result</);
  assert.doesNotMatch(html, /same or nearly the same output/);
  assert.match(html, /<div class="section-heading examples-heading" id="how-it-works"/);
  assert.doesNotMatch(html, /<section[^>]+id="how-it-works"/);
  assert.match(html, /class="faq-brand"[\s\S]*?logo_dumbdiagrams_highres\./, 'FAQ uses the canonical high-resolution logo derivative');
  assert.doesNotMatch(html, /Write-through caching with Azure Managed Redis/, 'Azure example stays out of the website');
});

test('terminal fallback contains the real CLI banner and runnable package commands', async () => {
  const html = await readFile(join(dist, 'index.html'), 'utf8');
  const cli = createCliUi({ color: false, columns: 80 });
  const demo = JSON.parse(await readFile(join(site, '.astro/cli-demo.json'), 'utf8'));
  const plain = stripVTControlCharacters(demo.output);
  const banner = html.match(/<pre\b[^>]*class="terminal-banner"[^>]*>([\s\S]*?)<\/pre>/)?.[1];
  assert.ok(banner);
  assert.equal(banner.replace(/<[^>]+>/g, ''), cli.banner(), 'the full CLI banner survives ANSI rendering');
  assert.ok(banner.includes('color:rgb(247,152,44)'), 'CLI light orange starting color');
  assert.ok(banner.includes('color:rgb(22,57,100)'), 'CLI navy ending color');
  assert.ok(plain.includes(cli.summary('Project ready').trim()));
  assert.ok(plain.includes('Creating project'));
  assert.match(plain, /Created .*\.dumbdiagrams\/instructions\.md/);
  assert.ok(plain.indexOf('Created ') < plain.indexOf('Project ready'));
  assert.equal(await readFile(join(dist, 'cli-transcript.txt'), 'utf8'), `$ ${demo.command}\n${plain}`);
  assert.ok(html.includes('dumbdiagrams init'));
  assert.match(
    html,
    /color:rgb\(247,152,44\)">.*dumbdiagrams studio<\/span>/,
    'next command uses the high-contrast CLI command color',
  );
  assert.match(html, /<div\b[^>]*class="terminal-controls"[^>]*hidden/, 'controls stay hidden without JavaScript');
  assert.doesNotMatch(html, /\x1b/);
});

test('hero journey preserves the canonical CLI, agent prompt, and Studio result', async () => {
  const html = await readFile(join(dist, 'index.html'), 'utf8');
  const prompt = await readFile(join(approvedRun(), 'aws-medium-factory-iot-telemetry/user-prompt.md'), 'utf8');
  const escapedPrompt = prompt.trimEnd().replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  assert.match(html, /data-hero-journey/);
  assert.match(html, /Create project/);
  assert.match(html, /Open with agent/);
  assert.match(html, /Open in Studio/);
  assert.match(html, /Open project with agent/);
  assert.ok(html.includes(escapedPrompt), 'agent stage contains the canonical prompt');
  assert.match(html, /data-terminal-final="true"/);
  assert.match(html, /data-studio-diagram[^>]*src="[^"]*aws-medium-factory-iot-telemetry-preview\.svg"/);
  assert.match(html, /width="\d+" height="\d+" loading="lazy"/);
  assert.match(html, /aria-live="polite"/);
});

test('ANSI conversion preserves CLI text while escaping markup', () => {
  assert.equal(ansiToHtml('<script>"&'), '&lt;script&gt;&quot;&amp;');
  assert.equal(ansiToHtml('\x1b[38;2;22;57;100mnavy\x1b[0m plain'), '<span style="color:rgb(22,57,100)">navy</span> plain');
  assert.equal(ansiToHtml('\x1b[1mbold\x1b[22m normal'), '<span style="font-weight:700">bold</span> normal');
});
