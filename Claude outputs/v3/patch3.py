import pathlib, re, sys, shutil
root = pathlib.Path(sys.argv[1]); w = root/'packages/website'; up = root/'Claude outputs/v3'
docs = w/'src/content/docs'
(docs/'quick-start.md').rename(docs/'quick-start.mdx')
(docs/'quick-start.mdx').write_text((up/'quick-start.mdx').read_text())
shutil.copyfile(up/'QuickStartModes.astro', w/'src/components/docs/QuickStartModes.astro')
shutil.copyfile(up/'agent-demo-poster.webp', w/'src/assets/agent-demo-poster.webp')
# reveal.ts: replace only if unchanged from the snapshot shape
r = w/'src/scripts/reveal.ts'; s = r.read_text()
assert 'video[data-autoplay]' not in s
new = (up/'reveal.ts').read_text()
block = new[new.index('// Demo videos'):new.index('\nreduced.addEventListener("change"')]
s = s.replace('\nreduced.addEventListener("change"', '\n' + block + '\nreduced.addEventListener("change"', 1)
r.write_text(s)
i = w/'src/pages/index.astro'; s = i.read_text()
s, n = re.subn(r'\n      <script>\n        // Play only while visible.*?</script>', '', s, flags=re.S); assert n == 1
s = s.replace('<video data-manual-demo ', '<video data-manual-demo data-autoplay '); i.write_text(s)
t = w/'scripts/site.test.mjs'; s = t.read_text()
old = r"assert.match(html, /Or skip the LLM and do it yourself\. <em>Beautifully\.<\/em>/);"
assert old in s
t.write_text(s.replace(old, r"assert.match(html, /Rather drag the boxes yourself\? <em>Fair enough\.<\/em>/);"))
m = root/'README.md'; s = m.read_text()
m.write_text(s.replace('packages/website/src/content/docs/quick-start.md)', 'packages/website/src/content/docs/quick-start.mdx)'))
print('ok')
