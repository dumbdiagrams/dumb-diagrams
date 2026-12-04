# I Didn't Become a Solutions Architect to Move Rectangles

![Dumb Diagrams: A little opinionated. A lot clearer. A social card featuring an AWS factory IoT telemetry architecture diagram.](article-assets/title-card.svg)

The diagram was supposed to be the easy part.<br />Well, drawing it, at least.

Anyone who's ever designed a system even slightly more complex than three boxes and two arrows knows that the real work happens before you draw anything. Dozens of hours in meetings (some of which surely could've been emails), figuring out the constraints, trying to understand the business domain. That's not something you can vibe code: you need to understand what the client wants. And, obviously, at the start they never know what they want.

So once all that fun was over, I'd usually end up with a pile of notes and an idea of the system that was mature enough to know most of what belonged on the board. And here's the annoying part: I didn't become a solutions architect to spend 30% of my time drawing diagrams like it's a primary school computer science lesson.

What I wanted was easy to describe. A picture I could put in front of another engineer, with account boundaries in the right places, services you can identify at a glance, and one obvious main path through it. Something that locks in the design decisions so we can get on with building the first version of the system.

Trying to get that picture made is how I ended up building [Dumb Diagrams](https://dumbdiagrams.com). So I'm not a neutral party in what follows, and most of this post is about it. BUT when I started writing, I promised myself I wouldn't produce another bland advertisement for my tool. I'd rather tell the story of the problem I'm trying to solve.

Some context on me, since I'm about to have opinions. I've spent a little over seven years mostly on backend and cloud systems, from Fortune 150 companies to a well-funded trading startup and one of the biggest gaming platforms around. I'm an AWS Certified Solutions Architect Associate, and more recently I passed the Claude Solutions Architect Professional exam. That second one happened because my employer is an Anthropic partner and offered a very nice cash bonus for passing. I'd like to say curiosity was the main reason. It surely wasn't the only one, that I can tell you.

## The MCP experiment

Drawing the diagram by hand felt like transcription, since the notes already said what talked to what. So I handed them to an LLM connected over MCP to one of the most popular drawing tools out there (you surely know which one), asked for AWS icons, and thought I'd make a cup of coffee, call it a day and put some nice, snazzy diagrams into the next client demo.

Well, it didn't do the job. After a lot of back and forth and, by my estimate, a couple of million tokens, this is the sort of thing I had:

![An anonymised MCP-generated diagram with a pale yellow background, tiny labels, large empty areas, a huge decision diamond, and connections crossing across the canvas.](article-assets/mcp-before.png)
*Real output from an LLM driving a general-purpose drawing tool over MCP, before Dumb Diagrams existed. I've anonymised the text and left the layout alone.*

The first thing you notice is that it's ugly as hell and barely readable. The boxes sit in small clusters separated by acres of pale yellow, and the labels are so small that reading them means zooming in until you can't see where any of the arrows go. I asked for AWS icons and got none. A later attempt managed exactly one, surrounded by plain rectangles.

It burnt millions of tokens and got me absolutely nowhere. I didn't want the LLM to one-shot all my work (what would be the point of that?), but I hoped it would at least drag most of the icons into place and take away the biggest pain of drawing architecture diagrams. It didn't. To be fair, MCP did what it promises: **it gave the model hands. What it didn't give anyone was responsibility for the layout**, so that fell to whoever was most annoyed. Which was me. Again.

## From notes to repeatable diagrams

Then I started thinking about what the model is actually being asked to do. It has to choose the services, name them, decide how they group, size everything, invent sensible arrow paths, and handle plenty more that isn't obvious to a model at all. Most of these tools don't give it any rules or guidelines that could take it by the hand and lead it through the valley of icons and arrows.

That made me realise a couple of things.

Reading a pile of notes and working out the components, how they connect, which boundary each one sits in and what the main flow is: that's language work, and models are good at it. **Deciding where a box goes so the lines don't tangle is a different kind of problem. Ordinary code does it better, more cheaply, and the same way every time.** The two only need to meet at a text file.

Before writing that code I had to decide what the output should look like, and here I'm biased. I like how AWS architecture diagrams look when they're done well, using the [AWS architecture icons and conventions](https://aws.amazon.com/architecture/icons/). Nested boundaries tell you which account owns something, which region it lives in and where the network edge is. Service icons mean a queue and a database don't look identical. The flow gives your eye somewhere to start. You can learn a lot about a system from one of these before reading a single label.

I looked at [Azure](https://learn.microsoft.com/en-us/azure/well-architected/architect-role/design-diagrams) and [Google Cloud](https://developers.google.com/style/images) as well. Both publish diagramming guidance and official icon sets, but the examples I went through varied a lot in how they handled grouping, spacing and flow, and I couldn't pull one consistent recipe out of them the way I could with AWS. So AWS became the reference style. The engine supports Azure, GCP and cloud-agnostic diagrams too, but those are experimental, and AWS is clearly the most mature. A very opinionated choice, I know: I wanted every diagram to look as good as a proper AWS diagram.

So there it was: yet another system design in front of me, and I approached it the same way I'd approach any other. The core of it was determinism, which is exactly what LLMs are inherently bad at. I needed an engine that could harness any model, current or future, and ideally the cheapest ones, because why not? I didn't want to repeat the mistake of burning millions of tokens on a frontier model. So I wrote down everything the engine had to nail to be deterministic enough that the LLM never had to wander around guessing what's good or bad.

That meant routing algorithms that find the best path from icon to icon, control the overall flow (usually left to right), and avoid clashing arrows, icons crammed too close together, and many, many more problems. After A LOT of hours poured into this pet project, it worked. The engine gives me more or less the same output no matter which LLM I use. I'm not always 100% happy with the result, but it gets me 80% of the way through the pain of finding all the icons, dragging them onto the canvas and positioning them correctly.

Being deterministic doesn't make anything pretty, of course. A deterministic engine will happily draw the same ugly route forever if you let it. That's why the repository has geometry checks, routing checks and frozen example outputs, and why I still look at the rendered pictures myself before trusting them, tweaking them to my liking.

## When a tidy diagram is still wrong

There's one problem none of this touches: **a diagram can be tidy and wrong.** Suppose the notes say an API puts a job on a queue and a worker picks it up later, and the model, trying to simplify, draws the API calling the worker directly. The lines are straight, the spacing is lovely, and the diagram now describes a synchronous system that doesn't exist.

To catch that kind of thing, the agent writes a second file before it writes the diagram. It's a requirements contract listing the components, connections, counts and boundaries the diagram has to contain, and `dumbdiagrams validate` checks the source against it by stable ID. The contract is written first and doesn't change during layout repairs, so the model can't quietly lose the queue while it's fixing something else and drift away from what was agreed. The initial notes stay the source of truth; they're mapped into an architecture brief that organises the relationships between the pieces.

## What the output looks like

Small examples show the idea best, because the prompt can be as short as the system. This is the whole prompt for one of the checked-in examples:

> Create an AWS image thumbnail pipeline. An uploader submits an image through an API; the upload handler stores the original and queues a thumbnail job; a processor creates a thumbnail; a content delivery service serves both original and thumbnail images.

![An AWS image thumbnail pipeline showing the upload path, original storage, queued processing, thumbnail storage, and content delivery.](article-assets/aws-thumbnail-pipeline.png)

A handful of boxes, a boundary, numbered steps, the right icons, and I didn't mention layout once. I could spot right away if anything was off and move things around if I wanted to, but the most time-consuming part, getting everything onto the canvas, was done. I was happy. It looked like I'd finally be freed from my role as a glorified senior diagram creator.

I didn't want to stop at AWS, though. I wanted the tool to be cloud agnostic, so it supports all the major providers, plus generic cloud-agnostic icons for when you just want to present the high-level idea without signing a pact with the dev... with a cloud provider.

Here's Webhook Processing, the cloud-agnostic example from the website. An external partner sends events through a gateway and an ingress function. The events go onto a queue, and a processor stores their status in a database and archives the payloads in object storage:

![A cloud-agnostic webhook-processing diagram showing an external partner, API gateway, ingress function, event queue, processor, event database, and payload archive, with nested cloud, account, region, and private network boundaries.](article-assets/cloud-agnostic-webhook-processing.png)

I don't want to suggest every result looks like these. The [examples directory](examples/README.md) has the prompts I used, the requirements and the validation results for 16 diagrams across all the major cloud providers, plus a few cloud-agnostic ones. Some of the harder cases have routing warnings, and so does one of the medium AWS cases in the featured run, but those are the very complex systems I deliberately asked the LLM to build. I'd probably have spent a couple of hours drawing each of them by hand. Now I can clean them up in ten minutes, tops.

## What a first draft costs

Cost was the other thing I wanted to know before committing to this. I did most of the work on a subscription, but I also ran separate API tests with Sonnet, Composer 2.5 and a few other cheap, fast models to get a rough figure. The Sonnet runs behind the documentation examples are below: eight entries on low reasoning, between $0.12 and $0.19 each, about fifteen cents on average. With Composer 2.5 you can roughly halve that, with almost the same result.

![Eight usage entries for Claude Sonnet 5.5 with low reasoning, showing reported costs between twelve and nineteen cents.](article-assets/sonnet-usage-costs.png)

*Costs as reported by the platform and covered by my subscription's included usage. The API tests were run separately.*

For a routine diagram, a decent first draft for around fifteen cents is a trade I'll happily make.

## Where the architect comes in

Automatic layout surely has its limits, and complex diagrams find them. Once you have several levels of boundaries, feedback loops, long labels and paths competing for the same space, something eventually comes out awkward. Sometimes that's the engine. Quite often it's the diagram trying to say too much, and the honest fix is two or three views instead of one.

So that's pretty much the flow. You run `dumbdiagrams init` to set up a Git-versioned project for all your future diagrams, then ask your LLM to build something, following the engine's opinionated rules and style. There's no model built into Dumb Diagrams, so you bring the coding agent you already use (literally any: Codex, Claude Code, Qwen, whatever you prefer), and the layout and rendering happen on your machine.

After that you can open the result in Dumb Diagrams Studio, either the hosted one on the website or the local one. In either case nothing leaves your machine, because we don't send anything to our servers. And if you don't trust me, the code is fully open source, so you can check for yourself. Everything runs in the browser, and the files are saved only on your machine.

**That leaves you with the part that should stay human: the responsibility, your own taste and judgement.** Checking that the diagram matches the real system, that the boundaries are right, that the failure paths are there and the assumptions hold.

So yeah, if you're tired of being a glorified diagram creator, give it a try. I usually aim to get about 80% of the way there quickly and let my own judgement do the rest. Small diagrams often need nothing. Dense ones can still take real work, but it's work on top of a sensible starting point rather than an empty canvas.

I'm aware that writing a diagram compiler to avoid drawing diagrams is a roundabout way to solve the problem. I still think the problem is real. Architects already write down how their systems fit together, in notes and decision records and long messages to each other, and turning that into something you can review with a colleague should be quick.

**When I sit down for that review, I want to talk about whether the retry policy will hold up, whether the account boundary is in the right place, and what actually happens in the Bedrock part of the flow that nobody has explained yet. Not about why two arrows are sitting on top of each other, or why I moved the wrong icons again because I forgot to group the right elements. I didn't become a solutions architect to move rectangles.**
