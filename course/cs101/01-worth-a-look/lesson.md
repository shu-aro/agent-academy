---
id: cs101-01
title: Which updates deserve a look?
course: CS101
build: Scout
concepts: [running-a-program:L2, values:L2, booleans:L2, if-else:L2, reading-errors:L1]
stages: [R]
---

## Six updates just landed

Six startups posted updates this week. Which ones are worth your time?

```cards fixtures/updates.json
```

Made-up companies for now. Real founders come at the end of this course.

---

## Your call

Everything starts as a skip. Mark the ones you'd actually dig into.

```choose fixtures/updates.json save=gut_picks min_each=1
```

---

## Why?

One sentence. What made your picks worth it?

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

Each line stores a value under a name: `=` means "store this here". Quotes mean text. `True` and `False` are
yes-or-no values, called booleans.

```deeper
`=` doesn't mean "equals", which trips up almost everyone at first. Names can't have spaces, which is why it's
`has_source`. And Python is fussy about capitals: `True` works, `true` doesn't.
```

---

## Run it

```setup scout.py
```

Those four lines are the top of `scout.py`, in your Scout folder. Under them is one more line, `print(headline)`.
`print` shows a value on screen.

```predict
What shows up when you run it?
```

Run it here, or in your own terminal:

```shell
cd ~/builds/scout
python3 scout.py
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

Run it. Then change `has_source` to `False`, run it again, and flip it back.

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

Read the **last line** of the error first: it says what's wrong, and the line number says where. Then put the line
back.

```deeper
`=` stores. `==` compares: "are these the same?". An `if` needs a question, so Python suggests `==`.
`if has_source == True:` would work too, but `if has_source:` already asks it.
```

---

## Your rule, in code

Back to your sentence. Pick the **one** signal in it that matters most. If it's `has_source` or `is_repost`, use it.
If it isn't, add it: give it a name and mark which updates have it.

```signal fixtures/updates.json save=my_signal
```

Then replace the example under the line with your own `if`/`else`. It should print exactly `Worth a look` or
`Skip for now`.

```task hands file=scout.py
Write this one yourself, no AI. Reading and writing rules like this is how you'll catch Claude's mistakes later.
```

---

## Scout vs your gut

Press **Check**. Scout runs your rule on all six updates and compares its calls with yours.

```check decides gut_agreement
```

If they disagree, one of three things happened: your gut used a signal your rule doesn't have, your rule caught
something your gut missed, or your rule has a bug. Worth finding out which.

```deeper
How it works: for each update, Scout swaps that update's values in above the line, then runs your rule. Six runs,
one rule. In lesson 4 you'll write that loop yourself.
```

---

## Where this goes

By lesson 15, Scout reads real founders' pages and hands you something like this:

```text
Worth a look (2)
  Mossgrid     $4M seed to automate procurement   news article · 3 days ago
  Quillmate    hiring its first ML engineer       jobs page · 5 days ago
Needs a source (1)
  Velvetloop   rumoured pivot into healthcare     screenshot only
Skipped: 1 repost, 2 not for you
```

Every line of it will be code you wrote.

---

## Which rule wins?

Update 5 has a source, and it's a repost. Worth a look or not? Two signals, pulling opposite ways. Next lesson, you
decide which one wins.

```map practised=values,booleans,if-else
```
