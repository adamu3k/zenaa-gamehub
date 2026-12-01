# 30 — How-to videos (customer app)

Short vertical videos (1080 × 1920, the size for phones, WhatsApp status, TikTok, Reels and YouTube Shorts) showing customers how to use the players app.

There are **32 parts** of about 14–28 seconds each. Each part has:
- the ZENAA MEGA GAMES intro;
- a phone showing the real app, with tap and highlight animations;
- a caption for every step and a spoken voice-over;
- a "Next part" ending.

The finished videos come in two shapes, with the same parts, file names and voice-over:

| Folder | Shape | Use it for |
|---|---|---|
| **`docs/videos/customer-app/`** | Upright 1080 × 1920 | Phones: WhatsApp status, TikTok, Reels, Shorts |
| **`docs/videos/customer-app-landscape/`** | Wide 1920 × 1080 (phone on the right, steps on the left) | YouTube, Facebook, the website, a TV or screen at the venue |

In each folder, `00-full-series.mp4` is every part joined into one long video.

| Part | File | What it shows |
|---|---|---|
| 01 | `01-welcome.mp4` | What the app does |
| 02 | `02-open-the-app.mp4` | Open zenaamegagames.online (or scan the QR) → the players app |
| 03 | `03-install-android.mp4` | Install on Android (Chrome → Install) |
| 04 | `04-install-iphone.mp4` | Install on iPhone (Safari → Share → Add to Home Screen) |
| 05 | `05-remove-the-app.mp4` | Remove the app on Android and iPhone; the account stays safe |
| 06 | `06-create-an-account.mp4` | Create an account |
| 07 | `07-sign-in.mp4` | Sign in |
| 08 | `08-i-have-a-code.mp4` | Signed up at the counter or forgot the password: the 6-digit code |
| 09 | `09-home-screen.mp4` | Tour of the home screen |
| 10 | `10-your-profile.mp4` | Picture, gamertag, PSN/EA ID |
| 11 | `11-book-pick-a-time.mp4` | Booking 1: day, length, start time |
| 12 | `12-book-choose-and-pay.mp4` | Booking 2: station and how to pay |
| 13 | `13-book-now.mp4` | Book now, to play straight away |
| 14 | `14-your-bookings.mp4` | See and cancel bookings |
| 15 | `15-play-now.mp4` | Start a station with saved time (no queue) |
| 16 | `16-your-game-clock.mp4` | Live clock, Pause, Continue, Stop |
| 17 | `17-saved-time.mp4` | What saved time is |
| 18 | `18-wallet.mp4` | Wallet, points and history |
| 19 | `19-top-up-momo-code.mp4` | MoMo top-up 1: get your code |
| 20 | `20-top-up-momo-send.mp4` | MoMo top-up 2: send with the code as the reference |
| 21 | `21-pay-what-you-owe.mp4` | Clear a debt from the wallet or with MoMo |
| 22 | `22-points-and-membership.mp4` | Points and membership discount |
| 23 | `23-rewards-follow.mp4` | Follow us to earn free play |
| 24 | `24-bonus-codes.mp4` | Redeem a bonus code |
| 25 | `25-play-more-get-more.mp4` | Play packages and the speaker calling your name |
| 26 | `26-rankings.mp4` | Rankings |
| 27 | `27-join-a-tournament.mp4` | Sign up for a cup |
| 28 | `28-follow-the-bracket.mp4` | Follow a cup live |
| 29 | `29-find-a-match.mp4` | Find an opponent |
| 30 | `30-chat.mp4` | Lobby and private messages |
| 31 | `31-news.mp4` | News and events |
| 32 | `32-notifications-and-settings.mp4` | Notifications, light/dark and sign out |

## The demo data in the videos

The screens come from a **demo copy** of the app with made-up players (Kwame Asante "KwameGG", Esi, Kofi, Ama and others), demo stations and demo money. No real customer appears. The MoMo number shown (0550000000) is a placeholder.

## Changing or adding a video

The source is in `videos/customer-app/`:

| File | What it is |
|---|---|
| `src/episodes.mjs` | The list of parts. For each step: screen, caption (`cap`) and spoken line (`say`). Edit the words here. |
| `src/mocks.mjs` | Screens drawn in HTML (browser, install pop-ups, home screens, speaker). |
| `src/build.mjs` | Makes the voice-over and one HyperFrames page per part (`episodes/epNN.html`, or `episodes-landscape/` for the wide version). |
| `src/render.mjs` | Renders every part to `docs/videos/customer-app/` (or `customer-app-landscape/`) and joins the full series. |
| `assets/shots/` | Phone screenshots of the demo app, plus `meta.json` with the tap and highlight positions. |

What you need on the PC:
- Node.js 22 or newer.
- FFmpeg: `winget install Gyan.FFmpeg`.
- HyperFrames: `npm install -g hyperframes`.
- The Kokoro voice container running on port 8880 (`ghcr.io/remsky/kokoro-fastapi-cpu`).

```bash
cd videos/customer-app
node src/build.mjs          # all parts (or: node src/build.mjs 12 13)
node src/render.mjs         # renders everything (~45 min), or: node src/render.mjs 12
```

- **Wide version:** run both commands with `LAYOUT=landscape` in front (for example `LAYOUT=landscape node src/build.mjs`). The pages go to `episodes-landscape/` and the videos to `docs/videos/customer-app-landscape/`.
- **Voice:** set `VOICE=bf_emma` (or another Kokoro voice) before `build.mjs`. The default is `af_heart`. Voice files are cached in `assets/vo/`, so only changed lines are made again.
- **Name:** in the `say` lines the voice reads "Zena" for ZENAA. Change the spelling if it sounds wrong.
- **Preview one part in the browser:** copy `episodes/epNN.html` to `index.html`, then run `npx hyperframes preview`.

## Sharing

- Post a part as a WhatsApp status, on TikTok or Instagram Reels, or as a YouTube Short.
- Link the full series from the website or a pinned post.
- Show the matching part to a customer at the counter when they ask "how do I…?".
