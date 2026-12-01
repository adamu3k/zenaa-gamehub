# 32 — Home page: sliding banners, gallery, live & videos, and fixing old matches

Everything on this page is set in **Settings → Public home page**. Pictures and videos are uploaded straight away, but they only appear on the home page after you press **Save settings**.

## Top banners (slide left / right)

The top of the home page changes banner by itself every few seconds. Visitors can swipe on a phone, or use the arrows and dots on a computer.

- **Welcome banner:** your headline, intro and the join / sign-in buttons. Tick or untick **Start with the welcome banner**. Use **Upload** to change its background picture. If you leave it empty, the ZMG picture is used.
- **+ Add banner:** add a picture (best size 1920 × 1080), and a short silent video if you want one.
  - **With a headline:** the picture fills the background and your text and button sit on top of it.
  - **Without a headline:** the picture is shown whole. Use this for a finished flyer. If you fill in **Button goes to**, the whole banner becomes a link.
- **Button goes to:**
  - `/portal/cups` opens tournaments.
  - `/portal/book` opens booking.
  - `/portal?signup` opens the create-account page.
  - `#gallery` and `#live` jump to those sections.
  - Any `https://` link opens in a new tab.
- **Next banner every … seconds:** set it to 0 so banners change only when visitors swipe.
- **↑ / ↓** change the order of the banners. **Remove** takes a banner away.

If there are no banners and no welcome picture, the home page looks the same as before.

## Gallery

Add pictures and videos of your players, team, tournaments and events.

- **Put new items under:** choose a group, for example Players, Team or Events, before you upload. Visitors can filter the gallery by group.
- **Upload pictures / videos:** you can choose several files at once.
  - Pictures can be up to 10 MB. Big phone photos are made smaller automatically before upload.
  - Videos can be up to 60 MB (MP4, WebM or MOV). Put longer videos on YouTube and add the link instead.
- **YouTube link → Add YouTube video:** adds a YouTube video or Short to the gallery.
- Each item can have a caption and a group. **↑ / ↓** change the order. The first item is shown big.
- Visitors tap an item to see it full screen. They can swipe or use the arrow keys to move between items.

The Gallery section and its menu link stay hidden until something is in the gallery.

Files you remove are deleted from the server a day after you save. The files are kept in the database, so the nightly backups include them. In the one-file backup they are a separate part called "Home page pictures & videos".

## Live & videos

- **YouTube channel:** paste your channel address, for example `https://www.youtube.com/@yourname`.
  - The newest videos appear on the home page automatically. Choose how many under **How many newest videos**.
  - With the auto-live box ticked, the home page also checks every 2 minutes whether the channel is streaming. If it is, the stream plays at the top of the section and a red **LIVE** button appears in the top bar.
  - Press **Check the channel** after saving to make sure the channel can be read.
  - No YouTube key is needed. ZENAA reads YouTube's public channel feed and live page. If YouTube changes those pages, the automatic live check could stop working; use **We are live now** below instead.
- **We are live now + Live stream link:** use this for a stream on any platform.
  - YouTube, Facebook and Twitch streams play on the page.
  - TikTok, Instagram and other links show a **Watch the live stream** button.
  - Untick the box when the stream ends.
- **Videos you pick:** any YouTube links you want to show first, including videos from other channels.

The section and its menu link stay hidden until there is a stream or at least one video.

## Fixing results that were entered wrongly (Match history)

Go to **Leaderboard → Match history**, or **All matches** next to "Latest results". It lists every played match, newest first.

You can narrow the list by:
- player: name, gamertag, phone number or customer code;
- game;
- type: friendlies, Find match, tournament, or "Not final yet";
- date.

Click a match to open it:

| Problem | What to do |
|---|---|
| Wrong score, for example a win that was really a draw | Change the scores and press **Save correction**. The window shows the outcome before you save, for example "Draw". |
| A friendly or Find-match game that was never played | **Delete match**. It leaves the rankings. |
| A tournament match that was never played | **Clear result**. A rankings admin also clears the later rounds that depended on it. Then enter the right result, or give a walkover in the tournament. A finished tournament must be reopened first (see guide 31). |

The rankings are worked out again from all matches, so a correction changes ratings and points straight away. Every change is written to the **Audit trail**.

## Upgrading

Migration `0016_site_media` runs by itself when the server starts. Nothing else is needed.
