---
id: cs101-01
title: Which updates deserve a look?
course: CS101
build: Scout
concepts: [running-a-program:L2, values:L2, booleans:L2, if-else:L2, reading-errors:L1]
stages: [R]
---

## Six updates just landed

Six startups posted updates this week. You've got time to dig into two.

```cards fixtures/updates.json
```

Made-up companies for now. Real founders come at the end of this course.

---

## Your call

Pick the two you'd actually look into.

```choose fixtures/updates.json pick=2 save=gut_picks
```

---

## Why those two?

One sentence. What made them worth your time?

```write save=gut_rule placeholder="They're worth a look because..."
```

---

## That sentence is a program

You just ran a rule in your head. A computer can run the same rule once it's spelled out, value by value.

Here's update 1, the way Python sees it:

```python
company = "Tallyhaus"
headline = "Launches self-serve plan for teams under 20"
has_source = True
is_repost = False
```

```deeper
Each line stores a value under a name. `=` means "store this here", not "equals", which trips up almost everyone at
first. Text goes in quotes. `True` and `False` are their own kind of value, called booleans.
```

---

## Run it

Those four lines are the top of `scout.py`, in your Scout folder. Open a terminal and run:

```shell
cd ~/builds/scout
python3 scout.py
```

```predict
Below the values there's one more line: `print(headline)`. What shows up?
```

```deeper
`cd` moves the terminal into a folder. `python3` is the program that reads Python, and `scout.py` is the file you're
telling it to run. It reads top to bottom, one line at a time.
```

---

## The fork in the road

Type this at the bottom of `scout.py`, under `# Your rule goes below this line.`

```python
if has_source:
    print("Worth a look")
else:
    print("Skip for now")
```

`if` checks a True-or-False value. The indented line runs only when it's True. `else` catches everything else.

```predict
`has_source` is True for update 1. Which line will print?
```

Now run it and see.

---

## Flip it

Change `has_source = True` to `has_source = False`, and run it again.

```predict
What prints now?
```

Seen it? Flip it back to `True`.

```deeper
Nothing else changed: same company, same headline. One value flipped and the program took the other branch. That's
what a decision in code is: the output depends on the data.
```

---

## Break it on purpose

Change `if has_source:` to `if has_source = True:` and run it.

```predict
Python will refuse to run it. What do you think it's complaining about?
```

Read the **last line** of the error first. It names the problem, and the line number says where. Then put the line
back.

```deeper
`=` stores a value. `==` asks "are these the same?". An `if` needs a question, so Python suggests `==`. Most errors
you'll meet are this friendly once you read the last line.
```

---

## Your rule, in code

Back to your sentence. Pick the **one** signal in it that matters most, and replace the example under the line with
your own `if`/`else`. It should print exactly `Worth a look` or `Skip for now`.

Scout only knows four things about an update so far: `company`, `headline`, `has_source` and `is_repost`. If your
signal isn't one of them (say, "they raised money"), use the closest one. Scout learns to read headlines in lesson 5.

```task hands file=scout.py
Write this one yourself, no AI. Reading and writing rules like this is how you'll catch Claude's mistakes later.
```

---

## Scout vs your gut

Press **Check**. Scout runs your rule on all six updates and compares its picks with yours.

```check decides gut_agreement
```

If they disagree, that's the interesting part. Either your gut used a signal your code doesn't have yet, or your
code caught something your gut missed. Look at updates 4 and 5 again.

```deeper
How it works: for each update, Scout swaps that update's four values in above the line, then runs your rule. Six
runs, one rule. In lesson 4 you'll write that loop yourself.
```

---

## Where this goes

Your gut and Scout don't fully agree yet. The next four lessons close that gap. By lesson 15, Scout reads real
founders' pages and hands you something like this:

```text
Worth a look (2)
  Mossgrid     $4M seed to automate procurement   news article · 3 days ago
  Quillmate    hiring its first ML engineer       jobs page · 5 days ago
Needs a source (1)
  Velvetloop   rumoured pivot into healthcare     screenshot only
Skipped: 1 repost, 2 not for you
```

Every line of it will be code you wrote.

```map light=values,booleans,if-else
```
