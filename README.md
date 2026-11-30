# Clock or Chance

This is a page that lets you rerun an experiment from 1988. The experimenter, Katie Dunbar, is a character in the novel *Weaving Wonder*. The question she worked on is real, and so is the method. The lab's ledger on the page is not. The computer made it up, and the page labels it SYNTHETIC.

You can read this file without knowing any biology or statistics. The last part covers how to run the code.

## The question

Human skin cells called fibroblasts grow well in a flask. They divide again and again. After about fifty divisions they stop for good. They stay alive, but they never divide again. Leonard Hayflick showed this in 1961.

Why do they stop? In 1988 there were two simple answers.

**The clock.** Every cell carries a count of the divisions it has left. Each division uses one up. When the count reaches zero, the cell stops. Sister cells get nearly the same count, so a family of cells stops at about the same time.

**Chance.** Each time a cell is born, it has a small chance of being one that will never divide. Call that chance p. A cell that gets the bad draw stops. A cell that escapes divides, and each of its daughters takes the same chance again. Nothing is counted. Some families stop early by bad luck, and others go on for a long time.

Both rules can give the same average lifespan. They differ in the spread. That is why the experiment looks at many single cells, not one flask.

## The experiment

The lab put one cell in each well of a plastic plate with 96 wells. Each cell had two weeks to grow into a colony. Then a person looked at every well under a microscope and wrote down one word for it:

- **EMPTY**: no cell attached. Some cells never stick to the plastic.
- **STOPPED**: there are cells, and none of them is dividing.
- **SMALL**: fewer than 8 cells.
- **LARGE**: more than 1,000 cells. Past that, no one counts.

The page adds one more word the story does not name, **MEDIUM (still growing)**, for a colony of 8 to 1,000 cells that is still dividing. See the open choices below.

That ledger was all the lab had. It does not say how many divisions a colony made. A colony of 1,001 cells and a colony of 50,000 cells both get the word LARGE.

## Why the scoring matters

Katie's two programs each grow pretend colonies, one by the clock rule and one by the chance rule. A program knows the exact size of every colony. The lab does not. If you compare exact sizes from a program with words in a ledger, the comparison is not fair. The program can see things the person at the microscope could not.

So the page does what Katie did. It scores every pretend colony with the same words and the same cutoffs the lab used. Only then does it compare. If you change the cutoffs on the page to values the lab did not use, the page warns you that the comparison is no longer fair.

The page also keeps a finer record for each well: how many times the colony doubled, read off its size. A colony of 2 or 3 cells has doubled once, 4 to 7 cells twice, and so on. Anything over 1,000 cells goes in one last bin, because it was too large to count. This is the most a careful person at the microscope could write down.

## What the two rules predict

At the default settings, here is how 5,000 pretend wells come out for each rule.

| | EMPTY | STOPPED | SMALL | MEDIUM | LARGE |
|---|---|---|---|---|---|
| Clock | 20.3% | 0.4% | 0.0% | 0.0% | 79.3% |
| Chance | 19.7% | 4.2% | 0.0% | 0.0% | 76.1% |

About one well in five is empty under both rules. That comes from the share of cells that attach, which both rules share.

Under the clock, almost every colony that attaches grows past 1,000 cells in two weeks. A colony stops early only if its starting count happens to be very low.

Under the chance rule, about one well in twenty-five holds a colony that stopped early. Almost all of these are a single cell that had already stopped before it was plated. The cell was born in a division in the stock flask, so it took its chance once already.

If you plot the exact number of doublings instead of the words, the clock gives one narrow hump. The chance rule gives two: a small one at zero doublings and a large one near the top. The tests in the code check this.

## How many wells it takes

The difference between 0.4% and 4.2% is real, but it is small. With a few wells, chance alone can hide it. The last chart on the page asks: if the chance rule is the truth, how often does a plate of N wells let you reject the clock?

To answer, the page grows a plate of N chance wells, tests it against the clock's prediction, and records whether the clock was rejected. It repeats this 200 times for each N, and plots the share of repeats in which the clock was rejected. That share is called the power of the test.

Read the chart this way:

- The dashed line is at 5%. A test that knows nothing still rejects 5% of the time, by the way it is built. A point near the dashed line means the plate size tells you nothing.
- A point near 100% means a plate of that size almost always gets the right answer.
- Somewhere in between, a careful lab would say it needs more wells.

At the defaults, the results are:

| Wells per plate | 25 | 50 | 100 | 200 | 500 | 1,000 | 2,000 |
|---|---|---|---|---|---|---|---|
| KS test rejects the clock | 10% | 14% | 20% | 32% | 58% | 92% | 99% |
| Chi-square test rejects the clock | about 5% | about 5% | about 5% | about 5% | about 5% | 100% | 100% |

With a hundred wells, the two rules look alike. With a thousand, they can be told apart. That matches the story.

The two tests behave very differently, and the reason is worth knowing. The chi-square test needs each bin to expect at least 5 wells. When a bin expects fewer, it gets merged with its neighbor. The clock expects STOPPED in only 0.4% of wells, so STOPPED does not get its own bin until a plate has about 1,000 wells. Before that, STOPPED is merged into EMPTY, and the difference between the rules is hidden inside the merged bin. Once STOPPED stands alone, the test sees it at once. The clock expects STOPPED in so few wells that 1,000 wells sits right at the edge of the 5-well rule. Each run grows new random wells, so on some runs the jump comes at 1,000 wells and on others at 2,000. The numbers in the table above are from one run. The jump from 5% to 100% is caused by that merging rule, not by anything in the cells. The page says so in its caption.

The KS test uses the doublings record and has no merging step, so its power rises smoothly.

## The lab's ledger (SYNTHETIC)

In the story, the lab writes its scores in a ledger. The page compares the models with a made-up ledger of ten plates of 96 wells. They were grown by the chance rule at the default settings, with seed 1988, and scored with the lab's cutoffs, with no scoring mistakes. You can compare against the first plate, the first five, or all ten. The ledger never changes when you change the settings, the same way a real one would not.

With the default models:

- 1 plate (96 wells) rejects neither rule.
- 5 plates (480 wells) and 10 plates (960 wells) reject the clock by the KS test, and do not reject the chance rule.

This ledger was made by the chance rule, so this is the right answer. It says nothing about real cells.

## The microscope

Click any well to see its colony. The page grows that one colony again from the same random numbers, so you see the same colony that was scored. Spindle shapes are dividing cells. A cell rounds up just before it splits. Cells that have stopped spread out flat over two days, with a dark center. Up to 600 cells are drawn.

The way the cells are arranged is a drawing choice. It is not a model of how cells move.

## 1988 mode

The 1988 display adds two panels. The modern charts stay.

- **The program's output.** An amber screen shows what Katie's two programs would print as each plate is scored, one line per clone:
  `RUN 0001  CLONE   37  DOUBLINGS  9  STOPPED`.
  A clone too large to count prints its doublings with a > sign.
- **The printout.** The same tallies as a dot-matrix printer would show them, on fanfold paper with tractor-feed holes. Each # is 2.5% of wells.

A computer program needs random numbers to play out the chance rule. A lab PC in 1988 got them from a short formula. The page lets you choose:

| Generator | Rule | Repeats after |
|---|---|---|
| Modern | mulberry32 | 2^32 draws |
| 32-bit LCG | x = 134775813 x + 1 mod 2^32, the form Borland's Pascal compilers used | 2^32 draws |
| 16-bit LCG | x = 25173 x + 13849 mod 65536 | 65,536 draws |

One colony uses hundreds to thousands of random numbers. So the 16-bit formula runs out within a few hundred wells and starts over. From then on, every new well is a copy of an earlier one. With seed 1988 and 3,000 wells, the chance program grew only 113 different colonies and the clock program 576. Rare outcomes thin out: the clock's STOPPED share fell from 0.5% to 0.1%. A run of thousands of wells is really a run of about a hundred, repeated. The page tells you when this happens, at which well, and which earlier well it copies.

The 32-bit formula gave the same results as the modern one in every check.

## Choices made with the author

Two settings are not fixed by the brief and were decided with the author. Both change the results a lot.

**Under the chance rule, the founder may already have stopped.** The plated cell was born in a division in the stock flask, so it took its chance p once already, before it was plated. Almost all of the chance rule's STOPPED wells come from this. If the founder could not already have stopped, the chance rule's STOPPED share would drop from 4.2% to 0.3%, close to the clock's 0.4%, and the two rules would be much harder to tell apart at p = 0.05. The page has a switch for this under Chance model, so you can see the difference.

**p = 0.05.** The brief gave a range of 0.1 to 0.3. At those values the chance rule makes so many early stoppers that 25 wells are enough, and the story's point about a hundred versus a thousand does not hold. The lower value was chosen for that reason. It is a choice made to fit the story, and the page lets you change it.

## Choices that are still open

These are the page's own choices. They have not been checked with the author.

1. **A fifth word, MEDIUM (still growing).** The story names four groups. The code needs a word for a colony of 8 to 1,000 cells that is still dividing, so it adds MEDIUM. At the defaults no well lands there, or in SMALL: two weeks is long enough that any colony still dividing has passed 1,000 cells. A shorter assay fills it. CSV files that use the older name GROWING still load.
2. **The share of cells that attach**, set to 0.8. This is a placeholder. It sets the EMPTY share for both rules equally, so it changes how many wells carry information, not which rule wins.
3. **N counts wells, empty ones included.** A plate of 100 wells holds about 80 colonies.
4. **The founder starts partway through its cycle.** Its first division comes after a random fraction of one cell cycle, since it came from a growing culture.

## The default settings

| Setting | Value | Where it came from |
|---|---|---|
| Assay length | 14 days | the brief |
| Cell cycle | Normal(24 h, 4 h), cut off at 12 h and 36 h | the brief; the cutoffs, 3 sd each side, are mine |
| Share of cells that attach | 0.8 | placeholder, not from the brief |
| Clock: divisions left | Normal(12, 1), rounded | the brief |
| Chance: p | 0.05 | chosen with the author |
| Chance: founder may already have stopped | yes, with chance p | chosen with the author |
| Chance: hard ceiling on divisions | none | the brief makes it optional |
| SMALL cutoff | fewer than 8 cells | the brief |
| LARGE cutoff | more than 1,000 cells | the brief |
| Scoring mistakes | off | the brief makes them optional |
| Largest colony simulated | 1,001 cells | equal to the LARGE cutoff, so no colony grows past what can be scored |

## How the statistics work

For readers who want the details.

**Model predictions.** Each rule's expected shares come from 20,000 simulated wells, scored with the cutoffs set on the page.

**Chi-square.** It uses the five bins in order: EMPTY, STOPPED, SMALL, MEDIUM, LARGE. Walking in that order, a bin is merged into the next until the merged group expects at least 5 wells. A short last group joins the one before it. With fewer than two groups left, there is no test, and the page says so.

**KS.** It uses the doublings record as the scorer writes it: empty, then each whole doubling, then too many to count. Because the record is coarse and cut off at the top, the usual KS table does not apply. The p-value comes from simulation instead: 1,000 plates of the same size are drawn from the model's own prediction, and the observed gap is ranked among theirs.

**Power.** For each plate size, 200 repeats. By default each repeat draws its wells from a pool of 50,000 chance wells grown in advance. A test checks that this gives the same answer as growing every well from scratch.

**Scoring mistakes.** When turned on, each well has a set chance of being written down as the bin next to its true one.

## Your own counts

Choose "My own counts" under The ledger, then paste or upload a CSV with one row per bin:

    bin,count
    EMPTY,19
    STOPPED,4
    SMALL,0
    MEDIUM,0
    LARGE,73

Rows D0 to D9 and DLARGE, the doublings record, are optional. Without them only the chi-square test runs. The page offers a template filled with Katie's ten plates.

## Running it

You need Node.js.

    npm install
    npm test          # the unit tests
    npm run dev       # the page at http://localhost:5173
    npm run build     # a static site in dist/, no server needed
    npm run sweep -- --sweep            # histograms for p from 0.05 to 0.3
    npm run sweep -- --power 0.05       # the power curve for one p (add --full for the slow exact method)
    npx tsx scripts/rng-check.ts        # the three random number generators side by side
    npm run deploy    # build the page and publish it to GitHub Pages

The page is online at https://oshaer.github.io/clock-or-chance/. It is served from the gh-pages branch. After a change, run `npm run deploy` to update it.

Each press of Run starts the random numbers from a new seed, so every run is a fresh experiment with new luck. The seed is not shown on the page. It is kept with the run, so a clicked well can be grown again exactly, and it is part of the name of the CSV export. In the code and tests every random number comes from a seeded generator, so a given seed always gives the same plates. The simulations run in a background worker so the page stays responsive.

**Where things are.** `src/model.ts` grows one colony by either rule. `src/scoring.ts` turns a colony into a word and a doublings bin. `src/stats.ts` has the two tests. `src/experiment.ts` runs plates, predictions and the power analysis. `src/live.ts` and `src/ui/` draw the page. The tests are in `tests/`.

**Exports.** Each chart, plate and the printout can be saved as a PNG. The scored wells can be downloaded as a CSV.

## The real answer

In 1990 a short paper in *Nature* showed that the tips of chromosomes, called telomeres, get shorter each time a cell divides ([Harley, Futcher and Greider, 1990](https://doi.org/10.1038/345458a0)). That is a kind of clock. But they shorten unevenly, so chance plays a part too. It turned out to be a little of both.
