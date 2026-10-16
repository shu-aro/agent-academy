# Mission 1a · First light

**Course:** CS101 · How software works
**Concepts:** Running a file, the terminal, reading a failing check, a first commit
**Time:** about 30–40 minutes. Stopping halfway is fine.
**You write code:** one line, and you'll know exactly which one.

## What you'll be able to do after this
- Open a terminal, go to a folder and run a Python file.
- Read a failing check: what it expected, and what it got.
- Change one line, run it again, and see the check pass.
- Save your work as a commit.

## Worked example first (read it, don't type yet)
A **terminal** is a window where you type commands instead of clicking. Each command is a word plus some details:
```
cd ~/company-research-lab      ← "change directory": go into your project folder
python3 first_light.py         ← run the program in first_light.py, using Python
```
`python3` is the program that reads Python code. `first_light.py` is the file it should read. Python runs the
file from top to bottom, one line at a time. When it reaches `print(...)`, the words appear in your terminal.

Here's the whole file you'll run:
```python
COMPANY = "????"   # TODO(human): put the company's name here, inside the quotes

print("The first brief is about:", COMPANY)
```
`COMPANY = "????"` creates a **variable**, a name that points to a value. The value is the text between the
quotes. On the next line, `print` shows a sentence followed by whatever `COMPANY` points to.

## 1 · Run it
Open Terminal, go to your project, and run the file:
```
cd ~/company-research-lab
python3 first_light.py
```
You should see `The first brief is about: ????`. That line came from `print`, on the last line of your file.

## 2 · Run the check
Press **Run check**. It fails, and that's the point. Read what it says: the check expected the company from your
brief, and got `????`.

## 3 · Fix one line
Open `first_light.py` in your editor and replace `????` with the company's name. You read it in Mission 0. Keep the
quotes, then save the file.

## 4 · Run it again
Run the file, then press **Run check** again. *Runs* and *Company* should pass now. *Committed* waits for step 6.

## 5 · Break it on purpose
Delete the closing quote, save, and run the file. Python prints a **traceback**, an error report. Read it from the
bottom up:
- the last line says what kind of mistake it is (`SyntaxError`)
- the lines above show which file and line it's on

Put the quote back and run it once more.

## 6 · Save your work as a commit
A commit is a saved snapshot of your code, with a note saying what changed. Every commit records who made it, so
the first time you commit on a computer, tell git your name and email. You only do this once:
```
git config --global user.name "Your Name"
git config --global user.email "you@example.com"
```
Use your own name and email. Then save the snapshot:
```
git add first_light.py
git commit -m "First light"
```
Run `git log` to see it: your commit sits on top of the one the Academy made when it set up the folder. Press
**Run check** one last time. It confirms the commit holds your fix, and your lantern lights.

## If you're stuck
Ask for a hint in the panel. Hints come in steps, from a nudge to the full answer, and using them never costs you
anything. They're recorded, so later you can see how far you've come on your own.

## Words you'll meet
terminal · command · run · variable · string · print · traceback · commit
