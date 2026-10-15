# Mission 0 · The first brief

**Course:** CS101 · How software works
**Concepts:** How programs run (the six stages, seen in one real system)
**Time:** about 30 minutes, and it's fine to stop halfway. Your place is saved.
**You write code:** no. This mission is about seeing a whole working system before you touch any of its parts.

## Why this comes first
Before you write a line of Python, you'll take apart something real that already works: a research brief
on Farza and HeyClicky, built by the academy from three public web pages. Every later mission rebuilds a piece of
it with your own code.

## 1 · Read the brief (5 min)
Open the Archive. The brief has a handful of notes. Each note is either:
- an **observation**: something a source actually says, with the exact words and where they came from, or
- a **proposal**: a possible connection between observations that the agent suggests and you judge.

## 2 · Follow one fact back to its source (10 min)
Click the note *"Farza is the founder of HeyClicky"*. Then follow the chain:
1. **The observation:** the claim, plus the exact words it's based on: *"im currently the founder of heyclicky"*.
2. **The snapshot:** the saved copy of farza.com it came from, with the time it was fetched. A snapshot never changes
   after it's saved, so the evidence can't quietly shift underneath you.
3. **The quote check:** the words really do appear in that saved page. If an agent had paraphrased instead of
   quoting, the note would carry a cracked seal ("unverified model claim") and couldn't support anything.

## 3 · See the six stages (10 min)
The brief was made in six steps. Each one is a real file you'll eventually understand and change:

| Stage | What happened | Where it lives |
|---|---|---|
| Get | Downloaded three public pages, only from allowed sites | `research/fetcher.py` |
| Organize | Turned page code into readable text and split the changelog into dated entries | `research/text.py`, `research/changelog.py` |
| Store | Saved each page once, unchangeable, plus a row describing it | the snapshot store and the database |
| Reason | Proposed possible connections between notes | an agent, under your judgement |
| Act | You decide what's worth doing. Nothing is sent for you | your decisions |
| Verify | Checked quotes against pages and kept every date with its own entry | the quote check and per-entry dates |

## 4 · Exercise: observation or interpretation? (checked)
Sort each statement. An **observation** comes from a source. An **interpretation** is someone's reading of it.
1. Farza is the founder of HeyClicky.
2. HeyClicky was in Y Combinator's Spring 2026 batch.
3. Content creators use HeyClicky to learn programs like After Effects and DaVinci Resolve.
4. Farza would enjoy talking about colour grading.
5. Farza generally answers emails under 300 characters that have a clear ask.
6. HeyClicky is struggling to grow.

## 5 · Say it back (saved; feedback is advisory)
In two or three sentences, in your own words: how did the brief come to say that Farza founded HeyClicky?
There's no wrong style. Plain words are the point.

## 6 · Words you met
fetch · snapshot · hash · observation · interpretation · source · pipeline

Each one appears in the place you met it. Your coach can explain any of them, but only when you ask.
