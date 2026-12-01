# 31 — Score keepers and rankings admin

Choose trusted players to enter match results themselves, then check their results, fix mistakes, and remove matches that were never played.

## Who can do what

| Who | Can |
|---|---|
| **Score keeper** (a player you choose) | In the players app (**More → Score keeper**): enter the score of any friendly or any match of a live tournament, including penalties and walkovers ("X goes through" when someone doesn't show up). They can correct their own entry until staff make it final. |
| **Staff** with *Record match results, run tournaments…* (`competitions.manage`, cashiers have it) | Record and correct results, and clear results that nothing depends on yet. A result that is already **final** can only be changed by the person who entered it, or by a rankings admin. |
| **Rankings admin** (`competitions.admin`; administrators and managers have it, and you can give it to anyone under **Users & roles**) | Everything below: To check, make final, clear later results, reopen finished tournaments, adjust rankings, choose score keepers. |

## Choosing score keepers

**Leaderboard → Score keepers.** Search the player (they need a players-app account), then **Make score keeper**. **Remove** takes the right away again. The player sees **Score keeper** under **More** the next time the app loads.

## Results to check

Results entered by a score keeper, and friendlies the two players reported and confirmed themselves, **count straight away** on the rankings and in the tournament (the next round fills in as usual). They also go into **Leaderboard → To check**. The button turns orange and shows how many are waiting.

For each result:
- **Make final:** it is correct. It is locked, so the score keeper can no longer change it.
- **Edit:** correct the score. Saving a correction also makes it final.
- **Remove:** delete a friendly that was never really played.

**Make all final** checks the whole list at once. In **Latest results** and on a player's page, unchecked results show *to check*.

Results entered by staff are final at once.

## Matches that were not played, and wrong results

| Situation | What to do |
|---|---|
| A friendly was entered but never played | Leaderboard → click the result → **Delete match** (or **Remove** in To check). |
| A tournament match was not played (no-show) | Tournament → click the match → **X wins by walkover**. A walkover never changes ratings or stats. |
| A wrong tournament score, and the next round has already been played | Tournament → click the match → **Clear this + later results**. It clears this result and every result that depended on it (the next rounds, the third-place match). For a group match it removes the knockout draw, which is drawn again when the groups are finished. Then enter the right results again. |
| The tournament is already finished | Tournament → **Reopen to correct**. The champion and final places are worked out again when the final is entered. You cannot reopen once a prize was paid: undo that payment first. |

## Adjusting the rankings

Click a player on the leaderboard → **Adjust rankings**:
- **Rating + / −:** for example `50` or `-50`. Added to the rating the matches give (and to the tier).
- **Points + / −:** added to the all-time points. Weekly and monthly boards keep match points only.
- **Take off the rankings:** the player disappears from every leaderboard (staff still see them under *Taken off the rankings* below the table). Their matches still count for their opponents.
- **Reason:** staff only, never shown to players.

Set everything back to 0 and untick the box to remove the adjustment. To fix a single match, edit or remove the match instead of adjusting the rating.

Every change (make final, clear, reopen, adjust, score keeper added or removed) is written to the **Audit trail**.

## Upgrading

The update adds migration `0015_scores_admin` (it runs on its own when the server starts). Results that were already in the system are marked final, so **To check** starts empty.
