import pathlib, sys, re
root = pathlib.Path(sys.argv[1])
p = root/'packages/website/src/pages/index.astro'; s = p.read_text()
old_p = "<p>Studio is the same engine with a mouse attached. Pick up a service, drop it somewhere else, and the arrows find their own way around. Same AWS-style rules, no prompt, no tokens.</p>"
new_p = "<p>Studio is the same engine with a mouse attached. Drag services onto the canvas, wrap them in boundaries, connect them, and the arrows route themselves. Same AWS-style rules, no prompt, no tokens.</p>"
assert old_p in s; s = s.replace(old_p, new_p)
s = re.sub(r'aria-label="In Dumb Diagrams Studio, the API Gateway[^"]*"', 'aria-label="Building a small AWS diagram by hand in Dumb Diagrams Studio: an AWS Cloud boundary and four services are dragged onto the canvas, Lambda and DynamoDB are grouped, and the services are connected with arrows."', s)
old_c = "<figcaption>A real Studio session, not a mockup. Drag a service and the routes rebuild when you let go.</figcaption>"
new_c = "<figcaption>A real Studio session, not a mockup: boundary, four services, a group and three arrows in about half a minute.</figcaption>"
assert old_c in s; s = s.replace(old_c, new_c)
p.write_text(s)

r = root/'README.md'; t = r.read_text()
old_intro = t[t.index("**Or skip the AI entirely.**"):t.index("[Open Studio](https://studio.dumbdiagrams.com) · [Quick start]")]
t = t.replace(old_intro, "**Or skip the AI entirely.** Open Studio and build the diagram by hand. It's the same engine with the same rules: drop in services, draw boundaries, connect them, and the arrows route themselves around everything else.\n\n")
start = t.index("## 15-second demo"); end = t.index("## How it works")
t = t[:start] + """## See it in action

Two ways to the same kind of diagram.

### With your coding agent

[![An illustrated agent drafts a .dgm file, then Studio renders the architecture and reroutes connections during a manual drag](assets/readme-demo.webp)](assets/readme-demo.mp4)

An agent drafts the `.dgm` source for the thumbnail pipeline. Studio then opens
an AWS web app diagram and re-routes the connections as an API Gateway node
moves. [Open the MP4](assets/readme-demo.mp4)

### By hand in Studio

[![Building a small AWS diagram by hand in Studio: an AWS Cloud boundary and four services are dragged in, Lambda and DynamoDB are grouped, and the services are connected](assets/studio-manual-demo.webp)](assets/studio-manual-demo.mp4)

No agent and no prompt. Drag an AWS Cloud boundary and four services onto the
canvas, group Lambda and DynamoDB, and draw the arrows. Recorded in the real
Studio. [Open the MP4](assets/studio-manual-demo.mp4)

""" + t[end:]
r.write_text(t)
print("ok")
