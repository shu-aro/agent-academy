---
id: cs101-03
title: An update is a record
course: CS101
build: Scout
concepts: [dictionaries:L2, keys:L2, missing-keys:L2, changing-records:L2]
stages: [O]
---

## Five names, one update

Right now one update is five loose names at the top of `scout.py`. To judge update 2 you'd retype all five. For
500 updates that's 2,500 names, and one typo away from judging the wrong company.

What belongs together should travel together. And look at update 4: a screenshot, with no date at all.

```cards fixtures/updates.json
```

---

## One update, one record

A dictionary keeps an update's fields together, each under a name called a key.

```python
update = {
    "company": "Tallyhaus",
    "headline": "Launches self-serve plan for teams under 20",
    "has_source": True,
    "is_repost": False,
    "days_ago": 2,
}
print(update["company"])
```

Curly braces hold the record. Each line is a key in quotes, a colon, then its value.

```predict
What does `print(update["company"])` show?
```

---

## Ask for a field

`update["days_ago"]` reads one value out of the record, and you use it exactly like the loose name before.

```python
update["has_source"] and update["days_ago"] > 7
```

```predict
For update 5 (it has a source and is 21 days old), is that True or False?
```

---

## A field that isn't there

Update 4 is a screenshot. Nobody knows when it was posted, so its record has no `days_ago` at all.

```python
update = {"company": "Velvetloop", "has_source": False, "is_repost": False}
print(update["days_ago"])
```

```predict
What happens when you ask for a key the record doesn't have?
```

```deeper
Python stops with `KeyError: 'days_ago'`. The last line names the key it couldn't find. Real data is full of
missing fields, so this is one of the errors you'll meet most.
```

---

## Ask politely

`.get` asks for a key without crashing. If the key is missing you get `None`, or a default you choose.

```python
update.get("days_ago")       # None
update.get("days_ago", 999)  # 999
```

So `update.get("days_ago", 999) > 7` treats an undated update as ancient, and a default of `0` treats it as brand
new. A default is a decision. And `"days_ago" in update` simply asks whether the key is there: True or False.

---

## Your call: no date

What should Scout do with an update that has no date?

```decide save=no_date options="Too old to bother: skip it|Judge it by my table anyway|Mark it Needs a source"
```

```deeper
There's no right answer here, only a policy you can defend. A screenshot with no date could be a scoop or a
year-old rumour. Whatever you pick, Scout will do it every time, which is the point.
```

---

## Write into a record

Records can change. Put a value under a new key and the record grows.

```python
update["verdict"] = "Worth a look"
print(update)
```

```predict
What does `print(update)` show now?
```

```deeper
It prints the whole record, now ending with `'verdict': 'Worth a look'`. Writing to a key that already exists
replaces its value. This is how Scout will remember its call for each update.
```

---

## Your Scout, as a record

Reshape your own `scout.py`:

1. Replace the five loose values at the top with one `update = {...}` holding update 1, and change
   `print(headline)` to `print(update["headline"])` (the loose name `headline` is gone now).
2. Make your rule read from the record, like `update["has_source"]`, and handle a missing date the way you decided.
3. Store the call in the record with `update["verdict"] = ...`, then `print(update["verdict"])`.

```task hands file=scout.py
Write this one yourself, no AI. Keep your policy from lesson 2: only the shape of the data changes.
```

```shell
cd ~/builds/scout
python3 scout.py
```

---

## Does Scout still follow your policy?

Press **Check**. Scout hands your rule one record at a time, dated and undated, and checks both what it prints
and what it writes into the record.

```check follows_policy writes_verdict decides gut_meter
```

```deeper
How it works: above the marker line, Scout swaps in `update = {...}` for each test case, runs your code, then
looks inside `update` for the verdict you stored.
```

---

## Next: the whole inbox

Scout keeps one update together now. Next lesson it gets a list of them, and judges the whole inbox in one run.

```map practised=dictionaries,keys,missing-keys,changing-records
```
