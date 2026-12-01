# 33 — Game types, races, series, heats tournaments and signing up from the website

## 1. Game types (Leaderboard → Games)

Each game has its own leaderboard. When you add a game, pick its **type**:

| Type | Examples | How a result is entered |
|---|---|---|
| Football | EA SPORTS FC, eFootball | 1 v 1, goals, draws allowed |
| Basketball | NBA 2K | 1 v 1, points, no draws |
| Fighting 1 v 1 | Mortal Kombat, Tekken | 1 v 1, rounds, no draws |
| Shooter 1 v 1 | Call of Duty | 1 v 1, kills or rounds, no draws |
| Wrestling | WWE 2K | 1 v 1, no draws |
| Racing | Gran Turismo, F1, Mario Kart | 2–8 players, finishing places |
| Fighting 3–4 players | Smash, 4-player brawl | 3–4 players, places |
| Battle royale | Fortnite, Warzone | up to 8 players, places (+ kills) |
| One player, best score | adventure, arcade, time trial | one player at a time, highest score |

You can change everything afterwards with **Edit**: 1 v 1 or several players, how many players, draws, what the score is (goals, points, rounds, kills, score), and the **points per place** (empty means 10, 6, 4, 3, 2 and 1 for 1st to 6th).

Games on your home page (Settings → Public home page → Games) that are not on the leaderboard yet are listed in the same window. You can add them one by one or all at once. The type is guessed from the name, so check it with **Edit**.

## 2. Recording results (Leaderboard → Record result)

- **1 v 1 games, One match:** two players and their scores, as before.
- **1 v 1 games, Many matches (series):** two players and one line per game, for example 20 games of FC with each game's goals. Every game counts on its own: played, wins, draws, losses, goals and rating. Use **+ 1 more game** or **+ 5 more** for more lines (up to 50).
- **Race and free-for-all games:** add the players (2–8), then choose each player's **place**. You can also type the scores and press **Places from the scores**.
- **One-player games:** add each player who had a run, with their score. Players entered together are ranked against each other.

A race leaderboard shows wins, top-3 finishes, points for places, average place and rating. Every race counts for the rating: finishing ahead of a player is like beating them. A one-player game is ranked by best score.

Mistakes: open the race from **Latest results** or **Match history**, change the places and save, or **Delete** it.

## 3. Tournament formats

**Tournaments → New tournament**. With a race or one-player game, only the formats for several players are offered:

- **Heats knockout:** choose the **players in each heat** (2–8) and how many **go through from each heat** (only the winner, top 2, top 3 and so on).
  - The form shows the plan, for example *16 players: 4 heats → 2 heats → final of 4*.
  - The best players of each round go into the next heats until one final heat is left. Its places are 1st, 2nd, 3rd and 4th.
  - Players knocked out in the same round share the next place.
- **Points rounds:** everyone plays a set number of **rounds**.
  - With **2–8 per heat**, the heats are mixed each round and points are given per place.
  - With **1 per heat**, everyone plays alone and the best total score wins.
  - The **Table** tab shows the standings.
- **Knockout, League and Groups + knockout** stay as they were, for 1 v 1 games.

Click a heat to enter the places or scores. A heat from an earlier round can't be changed after the next round has been drawn. A rankings admin can use **Clear result**, which also removes the later rounds.

**Banner picture:** upload a wide picture (about 1600 × 900). It shows on the home page and in the app.

## 4. Signing up for a tournament

When registration is open, the tournament appears in the new **Tournaments** section of the home page, with its banner, prizes and free places.

- **Free tournament:** visitors press **Sign up free** and enter their name, phone and an optional gamertag. No account is needed.
  - If the phone number already belongs to a customer, that customer is signed up.
  - Otherwise a new customer is made. They can activate the players app later with the same number.
- **Tournament with an entry fee:** the button says **Create account to join**.
  - The player creates an account (or signs in), tops up the wallet with mobile money, and taps **Sign up · pay** in the app.
  - The entry fee comes out of the wallet straight away, and staff see it as paid ("Wallet").
  - If the wallet is too low, the app shows **Top up to sign up**.
  - A player who withdraws before the start gets the fee back in their wallet. The fee is also refunded when staff remove a player who paid from their wallet.
- Staff can still add players and mark cash payments on the Players tab, as before.

## Upgrading

Migration `0017_field_games` runs by itself when the server starts. Existing games keep working as 1 v 1 games. Their category is set from how they are scored.
