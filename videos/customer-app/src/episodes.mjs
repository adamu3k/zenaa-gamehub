// The customer-app series: one entry per video.
// Each step shows one phone screen:
//   img   = a screenshot in assets/shots (390 px wide CSS layout, 2x pixels)
//   mock  = an HTML screen from mocks.mjs (install / remove, speaker…)
//   cap   = the words on screen (keep short)
//   say   = what the voice says ("Zena" is how the voice pronounces ZENAA)
//   tap   = true → use the tap box saved with the screenshot, or {x,y,w,h} in screen px
//   ring  = true → highlight the box saved with the screenshot, or {x,y,w,h}
//   scroll = for whole-page screenshots: how far down (0–1 of the page, or px)
//   zoom  = push the camera in on the ring/tap box
export const SERIES = 'Customer app';
export const SITE = 'zenaamegagames.online';

export const EPISODES = [
  {
    slug: 'welcome',
    title: 'Welcome to the ZENAA app',
    say: 'Welcome to the Zena Game Hub app.',
    steps: [
      { img: 'home-2', cap: 'Your wallet, bookings and games — on your phone', say: 'Your wallet, your bookings and your games, all on your phone.' },
      { img: 'book-4', cap: 'Book a station before you come', say: 'Book a station before you come.', ring: true },
      { img: 'momo-1', cap: 'Top up with MoMo', say: 'Top up your wallet with mobile money.' },
      { img: 'ranks-2', cap: 'Climb the rankings', say: 'Win matches and climb the rankings.' },
      { img: 'cups-6', cap: 'Join tournaments', say: 'Join tournaments and play for cash prizes.' },
      { img: 'pkg-1', cap: 'Earn bonuses and free play', say: 'And earn bonuses and free play. Let’s go!', ring: true },
    ],
  },
  {
    slug: 'open-the-app',
    title: 'Open the app',
    say: 'How to open the app.',
    steps: [
      { mock: 'browser-url', cap: 'Open your browser and go to zenaamegagames.online', say: 'Open the browser on your phone and go to zena mega games dot online. Or scan the QR code at the counter.' },
      { img: 'open-1', scroll: 0, cap: 'Our website', say: 'This is our website.' },
      { img: 'open-1', scroll: 0.22, cap: 'Games, prices and how it works', say: 'See our games, prices, and how it all works.' },
      { img: 'open-1', scroll: 0, cap: 'Tap Create free account — or Sign in', say: 'Tap Create free account, or Sign in.', tap: { x: 16, y: 390, w: 358, h: 51 } },
      { img: 'open-3', cap: 'The players app opens', say: 'The players app opens. That’s your customer area.' },
    ],
  },
  {
    slug: 'install-android',
    title: 'Install on Android',
    say: 'Install the app on Android.',
    steps: [
      { img: 'android-1', cap: 'Open the app in Chrome and tap Install', say: 'Open the app in Chrome, and tap Install.', tap: true, zoom: true },
      { mock: 'android-dialog', cap: 'Tap Install to confirm', say: 'Chrome asks if you want to install it. Tap Install.', tap: { x: 244, y: 488, w: 96, h: 40 } },
      { mock: 'android-home', cap: 'The ZENAA icon is on your home screen', say: 'The Zena icon is now on your home screen.', tap: { x: 207, y: 378, w: 78, h: 92 } },
      { img: 'home-2', cap: 'It opens full screen — no Play Store needed', say: 'Tap it, and the app opens full screen. No Play Store needed.' },
      { img: 'android-2', cap: 'No Install button? Chrome menu ⋮ → Add to Home screen', say: 'No Install button? Open the Chrome menu, and choose Add to Home screen.' },
    ],
  },
  {
    slug: 'install-iphone',
    title: 'Install on iPhone',
    say: 'Install the app on iPhone.',
    steps: [
      { mock: 'ios-safari', cap: 'Open the app in Safari', say: 'On iPhone, open the app in Safari.' },
      { mock: 'ios-safari', cap: 'Tap the Share button', say: 'Tap the Share button at the bottom.', tap: { x: 175, y: 788, w: 40, h: 36 } },
      { mock: 'ios-sheet', cap: 'Choose “Add to Home Screen”', say: 'Choose Add to Home Screen.', tap: { x: 14, y: 593, w: 362, h: 52 } },
      { mock: 'ios-add', cap: 'Tap Add', say: 'Then tap Add, at the top right.', tap: { x: 318, y: 58, w: 60, h: 36 } },
      { mock: 'ios-home', cap: 'Done! Open ZENAA from your home screen', say: 'Done! Open Zena from your home screen, like any app.', ring: { x: 207, y: 378, w: 78, h: 92 } },
      { img: 'ios-2', cap: 'Forgot the steps? Tap Install in the app', say: 'Forgot the steps? Tap Install in the app, and it shows you.' },
    ],
  },
  {
    slug: 'remove-the-app',
    title: 'Remove the app',
    say: 'How to remove the app.',
    steps: [
      { mock: 'android-longpress', cap: 'Android: press and hold the ZENAA icon', say: 'On Android, press and hold the Zena icon.', ring: { x: 207, y: 262, w: 78, h: 92 } },
      { mock: 'android-longpress', cap: 'Tap Uninstall, then OK', say: 'Tap Uninstall, then OK.', tap: { x: 150, y: 470, w: 200, h: 46 } },
      { mock: 'ios-longpress', cap: 'iPhone: press and hold the icon', say: 'On iPhone, press and hold the icon.', ring: { x: 207, y: 262, w: 78, h: 92 } },
      { mock: 'ios-longpress', cap: 'Tap Remove (or Delete Bookmark), then confirm', say: 'Tap Remove, or Delete Bookmark, and confirm.', tap: { x: 152, y: 512, w: 206, h: 52 } },
      { mock: 'account-safe', cap: 'Your account, money and saved time stay safe', say: 'Don’t worry. Your account, money and saved time stay safe. Just sign in again any time.' },
    ],
  },
  {
    slug: 'create-an-account',
    title: 'Create an account',
    say: 'Create your free account.',
    steps: [
      { img: 'signup-1', cap: 'Tap Create account', say: 'Tap Create account.', tap: true },
      { img: 'signup-2', cap: 'Type your full name', say: 'Type your full name.', ring: true },
      { img: 'signup-3', cap: 'Add your phone number', say: 'Add your phone number. The plus two three three is added for you.', ring: true },
      { img: 'signup-4', cap: 'Choose a password → Create my account', say: 'Choose a password, type it again, and tap Create my account.', tap: true },
      { img: 'signup-5', cap: 'You’re in! 🎉', say: 'You’re in. Welcome to Zena Game Hub!' },
    ],
  },
  {
    slug: 'sign-in',
    title: 'Sign in',
    say: 'How to sign in.',
    steps: [
      { img: 'login-1', cap: 'Type your phone number or email', say: 'Type your phone number, or your email.', ring: true },
      { img: 'login-2', cap: 'Type your password → Sign in', say: 'Type your password, and tap Sign in.', tap: true },
      { img: 'login-3', cap: 'Welcome back!', say: 'Welcome back! Everything is right where you left it.' },
    ],
  },
  {
    slug: 'i-have-a-code',
    title: 'Signed up at the counter? Use your code',
    say: 'Signed up at the counter, or forgot your password?',
    steps: [
      { img: 'code-1', cap: 'Tap “I have a code”', say: 'Tap I have a code.', tap: true },
      { img: 'code-2', cap: 'Phone number + the 6-digit code from staff', say: 'Type your phone number, and the six digit code staff gave you.', ring: true },
      { img: 'code-2', cap: 'Choose a password → Activate', say: 'Choose a password, and tap Activate and sign in.', tap: true },
      { img: 'code-3', cap: 'Done — you’re signed in', say: 'Done. You’re signed in.' },
    ],
  },
  {
    slug: 'home-screen',
    title: 'Your home screen',
    say: 'A tour of your home screen.',
    steps: [
      { img: 'home-1', scroll: 0, cap: 'Hello, you!', say: 'This is your home screen.' },
      { img: 'home-1', scroll: 520, cap: 'Wallet, points and saved time', say: 'See your wallet, your points, and your saved time.' },
      { img: 'home-1', scroll: 1050, cap: 'Free stations and your bookings', say: 'How many stations are free right now, and your bookings.' },
      { img: 'home-1', scroll: 1, cap: 'Recent games and our prices', say: 'Then your recent games, and our prices.' },
      { img: 'more-1', cap: 'Everything else is under More', say: 'Everything else is under More.', tap: { x: 312, y: 784, w: 78, h: 60 } },
    ],
  },
  {
    slug: 'your-profile',
    title: 'Your profile',
    say: 'Set up your profile.',
    steps: [
      { img: 'profile-3', cap: 'Add a profile picture', say: 'In Profile, add a picture so friends can find you.', tap: true },
      { img: 'profile-2', cap: 'Pick a gamertag', say: 'Pick a gamertag. It shows on the leaderboard, and in Find match.', ring: true },
      { img: 'profile-1', scroll: 1, cap: 'Add your PSN or EA ID → Save', say: 'Add your P S N or E A I D for online matches, then tap Save.' },
    ],
  },
  {
    slug: 'book-pick-a-time',
    title: 'Book a station · part 1: the time',
    say: 'Book a station. Part one: the time.',
    steps: [
      { img: 'book-0', cap: 'Tap Book a station', say: 'Tap Book a station.', tap: true },
      { img: 'book-1', cap: 'Tap Pick a time', say: 'Tap Pick a time.', tap: true },
      { img: 'book-2', cap: 'Choose the day', say: 'Choose the day,', ring: true },
      { img: 'book-3', cap: 'How long you’ll play', say: 'how long you want to play,', ring: true },
      { img: 'book-4', cap: 'And the start time', say: 'and the start time.', ring: true },
    ],
  },
  {
    slug: 'book-choose-and-pay',
    title: 'Book a station · part 2: station & payment',
    say: 'Book a station. Part two: the station, and paying.',
    steps: [
      { img: 'book-5', cap: 'Tap a free station', say: 'Tap a free station.', tap: true },
      { img: 'book-7b', cap: 'Choose how to pay', say: 'Choose how to pay. From your wallet, with saved time, or at the counter.', ring: true },
      { img: 'book-8', cap: 'Pay now from your wallet', say: 'We’ll pay now, from the wallet.', tap: true },
      { img: 'book-9', cap: 'Tap Pay & book', say: 'Tap Pay and book.', tap: true },
      { img: 'book-10', cap: 'Booked! ✅', say: 'Booked! Your station is reserved.', ring: true },
    ],
  },
  {
    slug: 'book-now',
    title: 'Play right now: Book now',
    say: 'Want to play right now?',
    steps: [
      { img: 'now-1', cap: 'Tap ⚡ Book now', say: 'Tap Book now.', tap: true },
      { img: 'now-2', cap: 'It starts this minute — choose how long', say: 'It starts this minute. Choose how long.', ring: true },
      { img: 'now-3', cap: 'Pick a free station', say: 'Pick a free station,', tap: true },
      { img: 'now-4', cap: 'Tap Book — then go to your station', say: 'and tap Book. Then go to your station.', tap: true },
    ],
  },
  {
    slug: 'your-bookings',
    title: 'Your bookings',
    say: 'Find and manage your bookings.',
    steps: [
      { img: 'mybook-1', cap: 'Your bookings are on Home', say: 'Your bookings show on the home screen,', ring: true },
      { img: 'mybook-2', cap: 'And on the Book page', say: 'and on the Book page, with the station, the time, and if it’s paid.', ring: true },
      { img: 'book-11', cap: 'Plans changed? Tap Cancel', say: 'Plans changed? Tap Cancel. Time you paid for goes back on your saved time.', ring: true },
    ],
  },
  {
    slug: 'play-now',
    title: 'Start playing with saved time',
    say: 'Start playing, without queueing at the counter.',
    steps: [
      { img: 'play-1', cap: 'At the centre? Tap Play now', say: 'At the centre, with saved time? Tap Play now.', tap: true },
      { img: 'play-3', cap: 'Pick a free station', say: 'Pick a free station.', tap: true },
      { img: 'play-4', cap: 'Tap Start', say: 'Tap Start. Your station turns on, and your clock begins.', tap: true },
      { img: 'live-1', cap: 'You’re playing! 🎮', say: 'You’re playing!', ring: true },
    ],
  },
  {
    slug: 'your-game-clock',
    title: 'Your game clock',
    say: 'Your game clock.',
    steps: [
      { img: 'live-1', cap: 'Your time left, live', say: 'Your home screen shows your time left, live.', ring: true, zoom: true },
      { img: 'live-2', cap: 'Need a break? Pause', say: 'Need a break? Tap Pause.', tap: true },
      { img: 'live-3', cap: 'The clock stops until you Continue', say: 'The clock stops, until you tap Continue.', tap: true },
      { img: 'live-3', cap: 'Stop early? Time left goes back to saved time', say: 'Stop early, and the time left goes back on your saved time.' },
    ],
  },
  {
    slug: 'saved-time',
    title: 'Saved time',
    say: 'What is saved time?',
    steps: [
      { img: 'saved-1', cap: 'Play time you already own', say: 'Saved time is play time you already paid for. Like a package.', ring: true },
      { img: 'saved-2', cap: 'See it in your Wallet', say: 'See how much you have on your wallet page.', ring: true },
      { img: 'book-7', cap: 'Use it to book — or Play now at the centre', say: 'Use it when you book, or tap Play now at the centre.' },
    ],
  },
  {
    slug: 'wallet',
    title: 'Your wallet & history',
    say: 'Your wallet.',
    steps: [
      { img: 'wallet-2', cap: 'Your balance and points', say: 'Your wallet shows your balance, and your loyalty points.', ring: true },
      { img: 'wallet-1', scroll: 0.55, cap: 'Your saved time', say: 'Your saved time,' },
      { img: 'wallet-1', scroll: 1, cap: 'Every top-up, game and bonus', say: 'and every top-up, game and bonus. Nothing is hidden.' },
    ],
  },
  {
    slug: 'top-up-momo-code',
    title: 'Top up with MoMo · part 1: your code',
    say: 'Top up with MoMo. Part one: get your code.',
    steps: [
      { img: 'momo-1', cap: 'In Wallet, choose your network', say: 'In your wallet, choose your network.', tap: true },
      { img: 'momo-2', cap: 'Pick an amount → Get my MoMo code', say: 'Pick an amount, and tap Get my MoMo code.', tap: true },
      { img: 'momo-3', cap: 'Our number, the amount, and your code', say: 'You get our number, the amount, and your own code.' },
    ],
  },
  {
    slug: 'top-up-momo-send',
    title: 'Top up with MoMo · part 2: send it',
    say: 'Top up with MoMo. Part two: send it.',
    steps: [
      { img: 'momo-4', cap: 'Send the MoMo — use the code as the Reference', say: 'Send the MoMo, and type this code as the reference. That’s very important.', ring: true, zoom: true },
      { img: 'momo-3', cap: 'Wait — the page updates by itself', say: 'Then wait a moment. The page updates by itself.' },
      { img: 'momo-5', cap: 'The money is in your wallet ✅', say: 'As soon as we receive it, the money is in your wallet.' },
    ],
  },
  {
    slug: 'pay-what-you-owe',
    title: 'Pay what you owe',
    say: 'Clear what you owe.',
    steps: [
      { img: 'owe-1', cap: 'Games not paid yet show here', say: 'Played on credit? Your home screen shows what you owe.', ring: true },
      { img: 'owe-2', cap: 'Pay from your wallet…', say: 'Pay it from your wallet with one tap,', tap: true },
      { img: 'owe-3', cap: '…or Pay with MoMo', say: 'or tap Pay with MoMo.', tap: true },
      { img: 'owe-4', cap: 'Get your code and send the MoMo', say: 'Get your code, and send the MoMo.', ring: true },
      { img: 'owe-5', cap: 'Always see what’s left to pay', say: 'You always see exactly what’s left to pay.', ring: true },
    ],
  },
  {
    slug: 'points-and-membership',
    title: 'Points & membership',
    say: 'Points and membership.',
    steps: [
      { img: 'points-1', cap: 'Every game earns points', say: 'Every game earns you loyalty points.', ring: true },
      { img: 'profile-1', scroll: 0.12, cap: 'Gold members get 10% off', say: 'Members get a discount on every game. Gold is ten percent off.' },
      { img: 'wallet-2', cap: 'Ask at the counter about membership', say: 'Ask at the counter how to become a member.', ring: true },
    ],
  },
  {
    slug: 'rewards-follow',
    title: 'Rewards: follow us, get free play',
    say: 'Get free play from Rewards.',
    steps: [
      { img: 'rewards-1', scroll: 0, cap: 'Open Rewards', say: 'Open Rewards.' },
      { img: 'rewards-2', cap: 'Follow us — tap Open', say: 'Follow us. Tap Open, and follow the page.', tap: true },
      { img: 'rewards-2', cap: 'Come back — staff confirm your bonus', say: 'Then come back. Staff check it, and the bonus goes into your wallet.' },
    ],
  },
  {
    slug: 'bonus-codes',
    title: 'Bonus codes',
    say: 'Use a bonus code.',
    steps: [
      { img: 'rewards-3', cap: 'Got a code from our videos or posters?', say: 'Got a bonus code from our videos, posters, or WhatsApp status?', ring: true },
      { img: 'rewards-4', cap: 'Type it → Redeem', say: 'Type it, and tap Redeem.', tap: true },
      { img: 'rewards-5', cap: 'Bonus added to your wallet 🎁', say: 'The bonus is added to your wallet, right away.', ring: true },
    ],
  },
  {
    slug: 'play-more-get-more',
    title: 'Play more, get more',
    say: 'Play more, get more.',
    steps: [
      { img: 'pkg-1', cap: 'Play packages', say: 'Spend or play a set amount this week or month, and get a bonus.', ring: true },
      { img: 'pkg-1', cap: 'The bar shows how close you are', say: 'The bar shows how close you are.', ring: true, zoom: true },
      { mock: 'speaker', cap: '🔊 The counter calls your name', say: 'When you reach it, the bonus is added by itself, and the counter speaker calls your name.', say2: 'Kwame, your promo bonus has been added. Thank you!' },
    ],
  },
  {
    slug: 'rankings',
    title: 'Rankings',
    say: 'The rankings.',
    steps: [
      { img: 'ranks-2', cap: 'Top players at the centre', say: 'Win matches to climb the rankings.' },
      { img: 'ranks-3', cap: 'Your rank, rating and form', say: 'See your rank, your rating, and your last games.', ring: true },
      { img: 'ranks-1', scroll: 1, cap: 'Goals, big wins and streaks', say: 'Plus top scorers, biggest wins, and streaks.' },
    ],
  },
  {
    slug: 'join-a-tournament',
    title: 'Join a tournament',
    say: 'Join a tournament.',
    steps: [
      { img: 'cups-1', cap: 'Open Cups and pick a tournament', say: 'Open Cups, and pick a tournament.', tap: true },
      { img: 'cups-3', cap: 'Check prizes and entry → Sign me up', say: 'Check the prizes and the entry fee, then tap Sign me up.', tap: true },
      { img: 'cups-4', cap: 'You’re registered! 🏆', say: 'You’re registered. Good luck!' },
    ],
  },
  {
    slug: 'follow-the-bracket',
    title: 'Follow a tournament live',
    say: 'Follow a tournament, live.',
    steps: [
      { img: 'cups-6', cap: 'Live tournaments', say: 'When the cup starts, follow it live.' },
      { img: 'cups-5', scroll: 0.35, cap: 'The bracket and your next game', say: 'See the bracket, your next game, and every result.' },
    ],
  },
  {
    slug: 'find-a-match',
    title: 'Find a match',
    say: 'Find someone to play.',
    steps: [
      { img: 'match-2', cap: 'Where and when you want to play', say: 'Looking for an opponent? Choose where, and when, you want to play.', ring: true },
      { img: 'match-3', cap: 'Tap Find me a match', say: 'Tap Find me a match.', tap: true },
      { img: 'match-4', cap: 'Or accept someone already looking', say: 'Or accept a player who’s already looking. Results count on the leaderboard.', ring: true },
    ],
  },
  {
    slug: 'chat',
    title: 'Chat',
    say: 'Chat with other players.',
    steps: [
      { img: 'chat-2', cap: 'The Lobby: everyone at the centre', say: 'Talk with everyone at the centre in the Lobby.', tap: true },
      { img: 'chat-1', scroll: 1, cap: 'Staff post news here too', say: 'Staff post announcements here too.' },
      { img: 'chat-3', cap: 'Find a player to send a private message', say: 'Search a player’s name to send a private message.', ring: { x: 10, y: 260, w: 370, h: 44 } },
    ],
  },
  {
    slug: 'news',
    title: 'News & events',
    say: 'News and events.',
    steps: [
      { img: 'news-1', scroll: 0, cap: 'Promos, events and tournaments', say: 'News shows our promos, events and tournaments.' },
      { img: 'news-1', scroll: 1, cap: 'Tap Register to join a cup', say: 'Some posts have a button, like Register for a cup.' },
    ],
  },
  {
    slug: 'notifications-and-settings',
    title: 'Notifications, light mode & sign out',
    say: 'Notifications, light mode, and signing out.',
    steps: [
      { img: 'notif-1', cap: 'Turn on notifications', say: 'Turn on notifications to know when your time is nearly up, or when someone challenges you.', tap: true },
      { img: 'more-2', cap: 'Light or dark — in More', say: 'In More, switch between dark,', ring: true },
      { img: 'more-3', cap: 'Light mode ☀️', say: 'and light.', ring: true },
      { img: 'more-1', cap: 'Sign out when you’re done', say: 'And sign out when you’re done. See you at Zena!', tap: true },
    ],
  },
];
