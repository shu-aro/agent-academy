---
id: cs101-02
title: Rules that compete
course: CS101
build: Scout
concepts: [and-or-not:L2, elif:L2, numbers:L2, comparisons:L2, precedence:L2]
stages: [R]
---

## Two signals, pulling apart

Update 5 has a source, and it's a repost from three weeks ago. Your first rule looked at one signal. Real calls
weigh several, and sometimes they pull in opposite directions.

```cards fixtures/updates.json
```

---

## Your policy

For each kind of update, pick what Scout should say. There's a third verdict now: **Needs a source**, for news
worth chasing that nobody has backed up yet. Then set how old is too old.

```policy save=policy rows=has_source cols=is_repost verdicts="Worth a look|Needs a source|Skip for now" fresh=days_ago
```

That table is your policy. The rest of this lesson is making Scout follow it exactly.

---

## Joining signals

`and`, `or` and `not` combine True-or-False values into one. `and` is True only when both sides are. `or` is
True when either side is. `not` flips a value.

```python
has_source and not is_repost
```

```predict
For update 5, `has_source` is True and `is_repost` is True. Is `has_source and not is_repost` True or False?
```

```deeper
Python works out `not` first, then `and`, then `or`. So `has_source and not is_repost` means
`has_source and (not is_repost)`. When in doubt, add brackets. They cost nothing and make your meaning obvious.
```

---

## Three ways out

`elif` means "else, if". Python tests each condition from the top and runs the first one that's True. Everything
after it is skipped.

```python
if has_source and not is_repost:
    print("Worth a look")
elif not has_source:
    print("Needs a source")
else:
    print("Skip for now")
```

```predict
Update 4 has no source and isn't a repost. Which line prints?
```

---

## How old is too old?

Numbers don't go in quotes: `days_ago = 21` stores the number 21. Compare numbers with `<`, `<=`, `>`, `>=`,
`==` and `!=`. Each comparison gives True or False, so it can sit in an `if` like any other signal.

```python
days_ago = 21
print(days_ago > 7)
```

```predict
What does that print?
```

```deeper
It prints `True`, because 21 is more than 7. `days_ago > 7` and `days_ago >= 8` mean the same thing for whole
numbers. Off-by-one slips live right here, so say your limit out loud: "older than 7 days" is `days_ago > 7`.
```

---

## Order decides

Your policy skips anything older than your limit, no matter what else is true. Where that rule sits in the chain
decides whether it actually wins.

```python
if has_source and not is_repost:
    print("Worth a look")
elif days_ago > 7:
    print("Skip for now")
else:
    print("Needs a source")
```

```predict
An update 30 days old, with a source, not a repost. What does this chain print?
```

```deeper
Check your guess: it prints `Worth a look`. The first branch was already True, so Python never reached the age
rule. The rule that must win goes first. That's precedence, and it's a decision you make, not a detail.
```

---

## Add the new value

Update 1 is 2 days old. Make sure this line sits under the other values at the top of `scout.py` (add it if it
isn't there), then run it to check nothing broke.

```python
days_ago = 2
```

```shell
cd ~/builds/scout
python3 scout.py
```

---

## Your policy, in code

Replace your old rule under the line with an `if`/`elif`/`else` that follows your table exactly, age limit
included. It should print exactly `Worth a look`, `Needs a source` or `Skip for now`.

```task hands file=scout.py
Write this one yourself, no AI. One branch per verdict, and the rule that must win goes first.
```

---

## Does Scout follow your policy?

Press **Check**. Scout tries your rule on every kind of update in your table, fresh and stale, then on the six
real ones, and compares its calls with your gut from lesson 1.

```check follows_policy decides gut_meter
```

```deeper
How it works: for each box in your table, Scout makes a test update of that kind, once fresh and once right past
your age limit, then runs your rule on it. If your code and your table disagree on any of them, you'll see which.
```

---

## Next: one update, one record

Look at the meter. Whatever gap is left between Scout and your gut is probably in the headlines, and Scout can't
read those yet. That's lesson 5.

Right now an update is five loose names at the top of a file. Next lesson, you keep them together in one record.

```map practised=and-or-not,elif,numbers,comparisons,precedence
```
