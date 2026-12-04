# I Didn't Become a Solutions Architect to Move Rectangles

![Dumb Diagrams: A little opinionated. A lot clearer. A social card featuring an AWS factory IoT telemetry architecture diagram.](article-assets/title-card.svg)

The diagram was supposed to be the easy part. Well, drawing it, at least.

Because anyone who's ever had to design a system even slightly more complex than three boxes connected by arrows knows that the real work happens before you draw anything: dozens of hours spent in meetings (some of which surely could've been emails), figuring out the constraints, and trying to understand the business domain. That's something you cannot just vibe code, cause you need to understand what the client wants. And obviously, initially they never know what they want. So usually, once this entire fun part was over, I used to end up with a bunch of notes, and the idea of the system in my head was already mature enough that I knew most of the things that I wanted to put on the board. And here's the annoying part: I didn't become a solutions architect to spend 30% of my time drawing diagrams like in primary school during computer science lessons. Cause after all, what I wanted from it was easy to describe: a picture I could put in front of another engineer, with account boundaries in the right places, services you can identify at a glance, and one obvious main path through it. Something that would lock in the design decisions and could allow us to kick off with the development part of the first version of the system.

Trying to get that picture made is how I ended up building [Dumb Diagrams](https://dumbdiagrams.com), so I'm not a neutral party in what follows, and most of this post is about it, BUT when I started writing it, I promised myself that I wouldn't write another bland, boring advertisement for my tool and would rather tell a story about the problem that I'm trying to solve.

Some context on me, since I'm about to have opinions. I've worked mostly on backend and cloud systems for a little over seven years. I'm an AWS Certified Solutions Architect Associate, and more recently I passed the Claude Solutions Architect Professional exam. That second one happened because my employer is an Anthropic partner and offered a very nice cash bonus for passing. I'd like to say curiosity was the main reason. Well, it surely wasn't the only one, that I can tell you.


## The MCP experiment

Drawing the diagram by hand felt like transcription, since the notes already said what talked to what. So I gave them to an LLM model connected through MCP to one of the most popular drawing tools that we all surely know, asked for AWS icons, gave the notes about the architecture that I wanted to visualise and thought I'd make a cup of coffee, call it a day and put some nice and snazzy diagrams in the next client demo.

Well, it didn't do the job. After a lot of back and forth and, by my estimate, a couple of million tokens, this is the sort of thing I had:

![An anonymised MCP-generated diagram with a pale yellow background, tiny labels, large empty areas, a huge decision diamond, and connections crossing across the canvas.](article-assets/mcp-before.png)
*Real output from an LLM driving a general-purpose drawing tool over MCP, before Dumb Diagrams existed. I've anonymised the text and left the layout alone.*

What's visible at first glance is one thing - it's ugly as hell and barely readable. The boxes sit in small clusters separated by acres of pale yellow, and the labels are so small that reading them means zooming in until you can't see where any of the arrows go. I asked for AWS icons and got none. A later attempt managed exactly one, surrounded by plain rectangles. Futile attempt. It burnt millions of tokens and got me absolutely nowhere. I didn't want the LLM to one-shot all my work, cause what would be the point of that, but I hoped it would at least drag most of the icons and help me with the biggest pain of drawing architecture diagrams. But that approach failed. I mean, I guess MCP did what it promises: it gave the model hands. What it didn't give anyone was responsibility for the layout, so that fell to whoever was most annoyed, which was me. Again.

## From notes to repeatable diagrams

But then I started thinking about what the model is being asked to do - it has to choose the services, name them, decide how they group, adjust all the sizes, invent the proper arrow pathing and probably perform many other actions that for the model itself might not be straightforward, cause by default most of these tools don't give it any rules, any guidelines that could grab it by the hand and lead it through the valley of icons and arrows. It made me realise a couple of things:

Reading a pile of notes and working out the components, how they connect, which boundary each one sits in and what the main flow is: that's language work, and models are good at it. Deciding where a box goes so the lines don't tangle is a different kind of problem. Ordinary code does it better, more cheaply, and the same way every time. The two only need to meet at a text file.

Before writing that code I had to decide what the output should look like, and here I'm biased. I like how AWS architecture diagrams look when they're done well, using the [AWS architecture icons and conventions](https://aws.amazon.com/architecture/icons/). Nested boundaries tell you which account owns something, which region it lives in and where the network edge is. Service icons mean a queue and a database don't look identical. The flow gives your eye somewhere to start. You can learn a lot about a system from one of these before reading a single label.

Then I looked at [Azure](https://learn.microsoft.com/en-us/azure/well-architected/architect-role/design-diagrams) and [Google Cloud](https://developers.google.com/style/images) as well. Both publish diagramming guidance and official icon sets. The examples I went through varied a lot in how they handled grouping, spacing and flow, though, and I couldn't pull one consistent recipe out of them the way I could with AWS. So AWS became the reference style. The engine supports Azure, GCP and cloud-agnostic diagrams too, but those are experimental, and AWS is clearly the most mature, so I made a very opinionated choice here: I wanted all diagrams to look as pretty as proper AWS diagrams.

So that was the start - I realised that I was facing yet another design in front of me. I had to approach this new diagram creator the same way I was approaching other system problems. The core part was the notion of determinism - something that LLMs are inherently bad at. I needed to create a proper engine that could harness the power of any model - current ones and the future ones, ideally the cheapest ones, cause why not. Didn't want to repeat the same mistake and spend millions of tokens on a frontier model. I wrote down all the parts that I needed to nail to make the engine deterministic enough, so it wouldn't let the LLM wonder what's good or bad.
I needed to nail the algorithms that could find the best path from icon to icon, that would control the entire flow - usually from left to right - and avoid arrow clashes, icons being too close... and many, many more problems. After A LOT of hours poured into this pet project of mine, I succeeded. I created an engine that would give me more or less the same output no matter what LLM I used. I wasn't always 100% happy with the result, but at least it was getting me 80% through the pain of finding all the icons, dragging them onto the canvas and positioning them correctly.

Being deterministic doesn't make anything pretty, of course. A deterministic engine will draw the same ugly route forever if you let it. So, as I said before, the repository has geometry checks, routing checks and frozen example outputs, and I still look at the rendered pictures myself before trusting them and tweak them to my liking.

## When a tidy diagram is still wrong

There's one problem none of this touches: a diagram can be tidy and wrong. Suppose the notes say an API puts a job on a queue and a worker picks it up later, and the model, trying to simplify, draws the API calling the worker directly. The lines are straight, the spacing is lovely, and the diagram now describes a synchronous system that doesn't exist.

To catch that kind of thing, the agent writes a second file before it writes the diagram. It's a requirements contract listing the components, connections, counts and boundaries the diagram has to contain, and `dumbdiagrams validate` checks the source against it by stable ID. The contract is written first and doesn't change during layout repairs, so the model can't quietly lose the queue while it's fixing something else and just drift away, silently changing the core contract. The initial notes are the source of truth; they are mapped to the architecture brief that organises the relations between the items.

## What the output looks like

Small examples show the idea best, because the prompt can be as short as the system. This is the whole prompt for one of the checked-in examples:

> Create an AWS image thumbnail pipeline. An uploader submits an image through an API; the upload handler stores the original and queues a thumbnail job; a processor creates a thumbnail; a content delivery service serves both original and thumbnail images.

![An AWS image thumbnail pipeline showing the upload path, original storage, queued processing, thumbnail storage, and content delivery.](article-assets/aws-thumbnail-pipeline.png)

A couple of boxes, a boundary, numbered steps, the right icons, and I didn't mention layout once. I could spot if anything was off right away and just move things around if I wanted, but the most time-consuming part of getting most of the stuff onto the canvas was done. I was happy. It looked like I would finally be liberated from the role of being a glorified senior diagram creator.


The same approach works for cloud-agnostic diagrams too, cause I didn't want to stop at AWS only - I wanted my tool to be cloud agnostic, so I supported all the major cloud providers, plus the cloud agnostic icons themselves, just to be able to present the high-level idea itself, without any pact with the dev... with the cloud provider.

Here's Webhook Processing, the cloud-agnostic example from the website. An external partner sends events through a gateway and an ingress function. The events go onto a queue, and a processor stores their status in a database and archives the payloads in object storage:

![A cloud-agnostic webhook-processing diagram showing an external partner, API gateway, ingress function, event queue, processor, event database, and payload archive, with nested cloud, account, region, and private network boundaries.](article-assets/cloud-agnostic-webhook-processing.png)

I don't want to suggest every result looks like these. The [examples directory](examples/README.md) has the prompts that I used, requirements and validation results for 16 different diagrams overall across all the major cloud providers and some cloud agnostic ones as well. Some of the harder cases have routing warnings, and so does one of the medium AWS cases in the featured run, but that was the case for the very complex systems that I asked the LLM to build on purpose. I would probably spend a couple of hours drawing them - now I could clean them up in 10 minutes tops.

## What a first draft costs

Cost was the other thing I wanted to know before committing to this. I did most of the work on a subscription, but I also ran separate API tests with Sonnet, Composer 2.5 and a few other cheap, fast models to get a rough figure. The Sonnet runs behind the documentation examples are below: eight entries on low reasoning, between $0.12 and $0.19 each, about fifteen cents on average. And with Composer 2.5 you could even halve the cost of it, with almost the same result.

![Eight usage entries for Claude Sonnet 5.5 with low reasoning, showing reported costs between twelve and nineteen cents.](article-assets/sonnet-usage-costs.png)

*Costs as reported by the platform and covered by my subscription's included usage. The API tests were run separately.*

For a routine diagram, a decent first draft for around fifteen cents is a trade I'll happily make.

## Where the architect comes in

Automatic layout surely has its limits, and complex diagrams find them. Once you have several levels of boundaries, feedback loops, long labels and paths competing for the same space, something eventually comes out awkward. Sometimes that's the engine. Quite often it's the diagram trying to say too much, and the honest fix is sometimes to use two or three views instead of one and combine them neatly.

So yeah, that's pretty much the flow - you dumbdiagrams init your git-versioned project with all your future diagrams, and you ask the LLM to build something for you, based on the opinionated rules and style of the engine. There's no model built into Dumb Diagrams, so you need to bring the coding agent you already use (literally any - Codex, Claude Code, Qwen. Whatever you prefer), and the layout and rendering happen on your machine.
After that you can open the result in the Dumb Diagrams Studio - either the one hosted on the website or the local one. In either case, nothing ever leaves your machine, cause we don't send anything to our servers. And if you don't trust me, the code is fully open source, so you can check it yourself. Everything happens directly in the browser's logic and the files are saved only on your machine.

And that leaves you with the part that should stay human: the responsibility, your own taste and the judgement: checking that the diagram matches the real system, that the boundaries are right, that the failure paths are there and the assumptions hold.

So yeah, if you're tired of being a glorified diagram creator, give it a try. I'm usually aiming for about 80% of the way there quickly, with my own judgement doing the rest. Small diagrams often need nothing. Dense ones can still take real work, but it's work on top of a sensible starting point rather than an empty canvas.

I'm aware that writing a diagram compiler to avoid drawing diagrams is a roundabout way to solve the problem. I still think the problem is real. Architects already write down how their systems fit together, in notes and decision records and long messages to each other, and turning that into something you can review with a colleague should be quick. When I sit down for that review, I want to talk about whether the retry policy will hold up, whether the account boundary is in the right place, and what actually happens in the Bedrock part of the flow that nobody has explained yet.

Not about why two arrows are sitting on top of each other and why I accidentally moved the wrong icons again, cause I forgot to group the correct elements, because I didn't become a Solutions Architect to move rectangles.


