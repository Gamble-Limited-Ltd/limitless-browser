# Changelog

What changed, in plain language. Newest first.

## 1.15.0

All of these are built but not switched on yet, except the Sync fix.

- Sync: two devices saving the same thing in the same instant no longer overwrite each other; the second one merges and saves again.
- Workspaces: keep named sets of tabs (School, Games) and switch between them. With Sync you can choose to have them on your other devices too; it is off until you tick it. If two devices changed them, you keep the tabs from both.
- Cloud game saves (paid plans): carry your progress to another device. The first time a game on our list has progress to save, you are asked once. Nothing is uploaded before you say yes. Turn any game off or delete its saves on your account page.
- Before a save replaces the progress on a device, that progress is backed up first.
- Profiles: Separate sets of cookies and sign-ins, saved site data, favourites, history, settings and extensions on one device, so two accounts on one site can be signed in at once. The number of profiles depends on the plan.
- Built but not on yet: split view, two tabs side by side (Cardinal plan and up). Open it from a tab's right-click menu or the command bar.
- Fixed a way a page could slip its own content into the page inspector's box view.

## 1.14.4

- The address bar now follows you around inside a site. Before, sites that change pages without a full load could keep showing the first address, so reload, bookmarks and Copy link could take you to the wrong page.
- An ad or other box inside a page can no longer change the address shown.
- Search boxes and other forms that send to the page they are on work now instead of showing "Cannot open".
- Groundwork on the server for keeping sites apart from Limitless and from each other. Nothing changes for you yet.

## 1.14.2

- If the network changes while Limitless is opening (switching Wi-Fi, for example), it loads again by itself once instead of opening without its menu.
- More sites' background tasks (module workers) now start, and messages sent to a new one right away are no longer lost.
- Fonts that a site's script loads now come through Limitless. Before, some loaded straight from the site and others not at all.
- Sites now get the address of what they downloaded and can tell they were redirected, which fixes some sign-in and paging flows.
- Sites that read XML answers now get them.
- Sites now see their own picture addresses instead of Limitless's internal ones.
- Sending on a live connection before it is open now fails the way it does in Chrome, instead of silently losing the message.
- A menu opened again right after it closed, such as two quick right-clicks, no longer closes itself.
- Typing quickly in the command bar right after opening a new tab no longer sends the letters to the search box behind it.

## 1.14.1

- Sync no longer loses entries when two devices change favourites, bookmarks or ad block rules before syncing: both sets of changes are kept.
- Using two Limitless windows at once no longer erases what the other window saved, such as game progress or sign-ins.
- Pictures from image services that put commas in their addresses (common on news, blog and shop sites) load instead of showing as broken.
- Pages whose own scripts contain picture or video code now run correctly.
- Backgrounds and styles a page changes quickly no longer jump back to an older one a moment later.
- Live features such as chat and live scores work on more sites.
- A site that asked for a human check is now kept on one connection while the tab is open, so it should ask less often.
- On those sites Limitless uses your browser's real identity, even if you set a custom one.
- Sites now see the browser you really use. Before, pages were told it was Chrome on Windows, which could confuse sites and trigger human checks. A custom identity set in Settings still works.
- The check page says more about why, when the site tells us, and shows the site's Ray ID with a Copy button.
- Plans page: the launch price now reads "$15 the first year, then $20" (and the same way for Prime and 2 years), with no crossed-out price.
- Plans page: if the friend you name is not a Limitless member, you are told and can change the name. The friend month rule is spelled out.
- Plans page: the headline and "How it works" wording are more exact.
- Fewer short freezes on heavy sites and games, mostly on slower devices.
- Escape now closes every card and dialog, wherever the cursor is, and the Tab key stays inside the plan cards.
- Turning Sync on while offline now says it could not be turned on, instead of promising to try again.
- Labs no longer lists Sync as coming soon, and reads properly on a narrow screen.
- How asking for a plan works now says everything a request carries.
- Settings > Connection no longer shows a wrong default number of connections.
- Games and other pages that load many pictures no longer count each picture twice or draw it before it has arrived.
- Downloads inside pages, such as a game's loading bar, work with more sites.
- A missing file on a site no longer breaks the page's scripts, as happened on some game sites.

## 1.14.0

- Sync (Cardinal and up): keep your bookmarks, favorites and settings the same on all your devices. It is off until you turn it on in Settings, and you can delete what is stored there at any time.
- GitHub opens again instead of showing "Looks like something went wrong".
- Pages that add pictures while they run, such as the Steam store, no longer freeze for a long time on slow devices.
- Some pages were downloaded twice the first time you opened them. Now they are downloaded once, so they show sooner and use less data.
- Speed test: check pages ("are you a robot") are marked and no longer count as fast loads.
- Speed test: new Games only and Check only buttons.
- You can ask to buy a plan while you are trying it, once plans open.

## 1.13.0

- New Settings page: a search box finds any setting, and Privacy and data is sorted into Blocking, What we get and Clean up.
- New main menu: quick buttons on top, the rest in short groups, and everything else under More.
- New site menu: click the lock or the shield to see if the site is protected, allow its ads, turn on Game mode or Lite view, report it, or clear only that site's cookies.
- Labs: Prime and Executive members can try finished features before everyone else. First in: the command bar, private tabs and strict protection.
- "Allow ads on this site" now really lets that site's ads load. Before, most of them stayed blocked.
- Bot checks and the background helpers on a page now load through Limitless instead of straight from the site.
- Uploads work: files you attach on a site arrive as real files, large uploads get enough time, and cancelling an upload stops it.
- A form is never sent twice, and two saves right after each other both arrive.
- Empty ad boxes are hidden, and the hide rules you add yourself in Settings now work.
- Your membership has its own Account page with your card, your plan and your data use.
- Automatic problem reports now also tell us when a bot check gets stuck and roughly how long pages take to load, never who you are. You can turn them off in Settings, or choose to share details about your device to help us fix slow ones.
- Load times in the speed test and in your receipt are right for pages that cannot be streamed.
- The Plans and Account tabs show their own icon instead of an error mark.
- Security: a page's title, address or search text can never run as code inside Limitless.

## 1.12.1

- You can have more windows and devices open at the same time before a connection is refused.
- Kahoot and other sites that build their styles while running show their background pictures through Limitless.

## 1.12.0

- Pages start to show while they are still arriving, instead of all at once at the end.
- When a site goes quiet, Limitless tries a second time by itself. If its own connection gets stuck, it starts a new one without a reload.
- New switch in Settings, Connection: try the newer HTTP/3 connection to our relay. It is off until you turn it on. If your network does not allow it, Limitless goes back to the normal connection.
- Cardinal and up: game files from Poki and CrazyGames can now load from our own server.
- Gimkit opens again.
- More of what a page loads by itself now goes through Limitless instead of straight to the site.
- Fixed a crash that could happen some time after you stopped a page or a download, and the extra work it caused before that.
- More fixes from the browser Limitless is built on.
- Problem reports that Limitless sends by itself when a site fails now really reach us. You can turn them off in Settings.

## 1.11.11

- Behind the scenes groundwork for a connection engine that looks like your own Chrome. Nothing changes for you yet.

## 1.11.10

- Tumblr now shows an honest note that it may not open here, since it checks our server before it loads.

## 1.11.9

- Prime and Executive: a start page favourite now opens at once from a saved copy while the live page loads.

## 1.11.8

- Fixes from the browser Limitless is built on: some embedded pages and site analytics now work as they should.

## 1.11.7

- Some "are you human" checks can now be finished right inside Limitless.

## 1.11.6

- Fixes for single sites can now reach you without waiting for a full update.

## 1.11.5

- Ad and cookie-banner blocking lists now update every day.

## 1.11.4

- If your connection drops, Limitless shows your bookmarks and recent pages with a Retry button instead of an error.

## 1.11.3

- Faster repeat visits: pages you have seen show right away from your device while Limitless checks for a newer copy.

## 1.11.2

- Long sessions use less memory: style files a page no longer needs are cleared out.

## 1.11.1

- Game mode: on game sites Limitless puts your other tabs to sleep and pauses background work so games run smoother. The gamepad button in the toolbar turns it off for a site.
- Game files stay saved longer on your device, so games you play often start faster.
- Behind the scenes: a faster back button that keeps your last pages ready. It starts working when plans open.

## 1.11.0

- Behind the scenes, all switched off for now and turned on one at a time after testing: a connection that looks exactly like your own Chrome (fewer "are you a robot" checks), faster repeat visits from a smarter cache, ad and cookie-banner lists that refresh every day, small per-site fixes we can ship without a release, saved script work so repeat pages start faster, a page with your bookmarks and history when you lose connection, a memory leak fix for long sessions, and a quick Chromebook test kit.

## 1.10.0

- Faster new tabs: a page opened in a new tab now loads once. Before, it started loading, stopped and started over.
- The speed test (limitless://bench) is rebuilt: it shows what it is doing, moves on when a site gets stuck, sends results after every site, and has a 5-minute Quick test.
- Behind the scenes: site requests (ask us to fix a site), Labs (try new features early) and a weekly speed summary on the account page. All of it stays switched off until plans open.

## 1.9.0

- Behind the scenes: a launch price and a bring-a-friend month for when plans open. Both stay switched off until then.

## 1.8.0

- Plans page: the plan prices now match the new price list. Plans are still not open to buy.
- Prime's red is a little less pink.
- Behind the scenes: groundwork for buying a plan, plan and gift codes, a new account page, and a limit on how many devices can be signed in at once. All of it stays switched off until plans open.

## 1.7.1

- Fixed: a thin blue bar no longer sits over your tabs.
- Fixed: the speed test (for Executive members) no longer reconnects before it starts, which could stall every site it tried; if a site still stalls, the result now says why.
- Behind the scenes: groundwork for pages that show while they are still loading and for Google's "I'm not a robot" box inside Limitless. Both stay switched off until they pass our tests.

## 1.7.0

- Faster: videos start playing before the whole file arrives.
- Smoother: connection work moved off the page, so scrolling and typing stutter less while things load.
- Fewer "verify you are human" stops: Limitless quietly tries a blocked page once more before showing the check.
- Fixed: cookie popups are now hidden on the very first page after you open Limitless too.
- Fixed: installing Limitless as an app now shows a proper icon.
- Behind the scenes: groundwork for pages that show while they are still loading, instant start pages, a faster back button, game mode and human checks that complete inside Limitless. All are switched off until they pass our tests.

## 1.6.0

- New: cookie popups are hidden on most sites, so you see the page instead of a "we use cookies" banner. You can turn this off in Settings ("Hide cookie popups").
- Behind the scenes: groundwork for pages that show while they are still loading, videos that start before the whole file arrives, and moving connection work off the page so it stutters less. All are switched off until they pass our tests on real devices.

## 1.5.0

- New: when you type the address of a site that is known not to work well inside Limitless, a quiet line under the address bar tells you why before you go, and the error message shows the same reason.
- New: background tabs stay awake longer on paid plans before they go to sleep to save memory.
- New: when a site fails to load, Limitless now tells us which site and what went wrong (never the page or who you are), so we can fix the ones that break most. You can turn this off in Settings.

## 1.4.3

- New: you can install Limitless as an app (look for "Install Limitless" in the menu) so it opens in its own window.
- New: the shield in the address bar now has a one-click "Ad block on this site" switch and shows how many ads and trackers it blocked this week and about how much time that saved.
- Behind the scenes: groundwork for our own search results page, hiding cookie popups, smarter sleeping of background tabs by plan, and automatic problem reports. All are switched off until they pass our tests.

## 1.4.2

- New: when a site will not load inside Limitless, the message now has a "Report this site" button, so we hear about broken sites without you writing anything.
- Behind the scenes: groundwork for retrying a site through a different connection when it asks you to prove you are a person, and for routing more page parts through Limitless. Both are switched off until they pass our tests.

## 1.4.1

- Sites that load very large scripts stutter less while they load: that work is now split into small pieces so the page keeps responding.
- Behind the scenes: a test set for pages that try to load things around Limitless, and groundwork for routing more of them through it. Switched off until it passes our tests.

## 1.4.0

- New: if your account has been restricted by The Lighthouse, GLL Safety, you now see a clear screen with the reason, how long it lasts and a link to appeal, instead of a plain refusal.
- Behind the scenes: the Limitless sign-in service now answers to The Lighthouse, so GLL staff can look up a member, restrict an account and pause new sign-ins.

## 1.3.5

- Videos with several quality options now start at a size that fits the player, and at 480p on devices with 4 GB of memory or less, so they start sooner and use less data.
- Sites with big scripts stutter less while they load: two more slow steps now pause to let the page respond.
- The device speed test (limitless://bench) no longer marks a page as timed out when the site moved to another address after loading, and a real timeout now says which step it got stuck on.
- Behind the scenes: groundwork for moving page loading off the main screen thread, so pages stutter less while they load. It stays switched off until it passes our tests.

## 1.3.4

- Clearer: when a site asks you to prove you are a person and that check cannot run inside Limitless, you now get a plain message saying so, with a button to open the site outside Limitless.

## 1.3.3

- Behind the scenes: groundwork for faster first visits on paid plans, and clearer messages when a site asks you to prove you are a person. Both stay switched off until they pass our tests.

## 1.3.2

- Faster: on plans with faster images, pictures now come at the size your screen shows them instead of full size, so pages with lots of photos load quicker and use less data.
- Faster: when ChromeOS closes Limitless in the background to save memory, coming back now shows your last page right away while it refreshes.
- Faster: Limitless keeps more of the sites you visit on your device, and keeps the parts that make a site start up the longest, so return visits are quicker, even the next day.

## 1.3.1

- Fixed: searching (DuckDuckGo, Bing and others) often showed "This site is not answering", mostly after your Chromebook had been asleep or idle. Limitless now notices a connection that went stale and reconnects, and a page that does not answer in time gets one more try before you see an error.
- Fixed: the "DuckDuckGo Lite (fastest)" search option showed DuckDuckGo's "unusual traffic" page. It now uses DuckDuckGo's plain HTML results, which are just as light.
- New: if a page took more than 5 seconds to show, the Limitless menu offers "Tell us this page was slow". It sends the site's name and how long that load took, only when you press Send.

## 1.3.0

- Paid plans: big sites like Steam, Discord and Kahoot open faster the first time. Their large script files are now prepared once on our server and shared, instead of every Chromebook doing the same work.
- Your device's saved copies of prepared scripts are cleared once with this update, so the first visit to a busy site after updating may take a moment longer.

## 1.2.14

- Paid plans with Faster images: pictures you have already loaded now come straight from your browser's cache instead of being fetched again.
- Connections stay up after a tab sits idle for a while, so coming back to a page no longer has to reconnect first.
- The first visit to common school sites starts quicker, because our relay already knows where they are.

## 1.2.13

- Paid plans load pages in a quick burst: the first part of every page (24 MB on Cardinal, 48 MB on Prime, 96 MB on Executive) now arrives at full speed, and the steady speed after that is higher too (Cardinal 20 Mbit/s, Prime 40 Mbit/s).
- Faster images is now on by default for Cardinal plans and above. You can turn it off in Settings.
- Faster images now fetches many pictures at once instead of six at a time, and logo-style pictures no longer switch it off for a while.
- Schools where many members share one internet connection no longer hit a connection limit on our relay.
- The free plan's speed limit lets the first megabyte of a page through at once.

## 1.2.12

- New for Cardinal plans and above: Faster images, in Settings. It loads pictures through the Limitless image server so they arrive smaller and sooner. It is off until you turn it on.
- Big sites with heavy scripts, like Kahoot, freeze less while they load: our own preparation work now runs in small pieces instead of one long block.
- Computers with more than 4 cores now use more of them to prepare pages.
- Websites can no longer install their own background helpers inside Limitless, which keeps sites from interfering with how Limitless runs.

## 1.2.11

- Sites with lots of background pictures in their design, like Discord, now show the page first and fill those pictures in right after, instead of waiting for every one of them. Discord opens in about half the time on a Chromebook.
- Your data used today now updates right away instead of up to 30 seconds late.

## 1.2.10

- Pages that load the same script more than once now reuse it instead of preparing it again, so busy sites start a little faster.
- Speed reports from members now include a breakdown (page, scripts, and slow moments), so we can see where time goes on real devices.

## 1.2.9

- Pages with big scripts start faster: Limitless now prepares site scripts much more quickly, which helps most on slower devices and heavy sites.

## 1.2.8

- New Lite view: one tap shows a page as plain text and pictures, with nothing from the site running. Use the Lite view button next to the address bar or the menu.
- If a page is still loading after a few seconds, Limitless offers to open it in Lite view.

## 1.2.7

- A new search choice, "DuckDuckGo Lite (fastest)", gives plain, quick results on slow devices.
- Page text shows right away while fancy fonts finish loading, instead of staying blank.
- Videos, maps and other embeds lower down a page wait until you scroll near them, so the top of the page loads first.
- Hovering a link on the same site starts loading it early, so the click feels faster.

## 1.2.6

- The Plans page now shows prices and what each plan includes. Plans are not on sale yet.
- Big scripts on a page are read faster, so heavy sites start sooner.
- Paid plans now use up to six parallel connections per page (other plans stay at four), so pages with many files load faster.

## 1.2.5

- Behind-the-scenes groundwork for keeping all page traffic inside Limitless. Nothing changes for you yet: the new protections ship switched off.

## 1.2.2

- YouTube is not available in Limitless on any plan. Opening it shows a short note instead, and YouTube videos and pictures inside other sites are blocked too.
- Google sign-in pages now show a plain explanation instead of a broken page: Google blocks sign-in through any service in the middle, on purpose. Search, Maps and shared Docs links still work signed out, and an "Open outside Limitless" button opens the sign-in in a normal tab. This includes "Sign in with Google" buttons on other sites.

## 1.2.1

- The owner admin member menu is tabbed with quick actions, grant presets and a danger zone.
- Users and Invites rows use the same chips as the member list.

## 1.2.0

- Heavy sites stop freezing the tab: Steam no longer shows the "Page unresponsive" dialog, and Kahoot, Discord and Spotify load far faster on a Chromebook.
- Pages use much less memory: styles and fonts are no longer copied into the page as huge text blocks, and only one font file per face is fetched.
- Ad and tracker blocking no longer drops a site's own files on the first page.
- The block list is now prepared in small steps, so the page stays responsive right after it loads.
- On devices with 4 GB of memory or less, the app keeps smaller caches so there is more room for the page.
- Pages that load code on demand (Steam's lazy chunks) now fetch it through Limitless instead of loading it from the site directly.
- Page files that matter first (styles, scripts, fonts) are no longer stuck behind a long line of images.
- A site that answers with an empty error page, or a bot check page, now shows a plain card instead of a blank tab.
- A script the page asks for again during one load is no longer downloaded again.
- Sites that open a sign-in window (for example "Sign in with Google" buttons on other sites) now get a working second window that can talk back to the page. Google's own login can still refuse an embedded browser.

## 1.1.0

- Everyone except the Director goes through the welcome again and picks a new number. Old certificates now show as replaced; a new one comes after the welcome. Your plan and usage stay.
- New look for every plan theme, with a new Crimson and platinum theme for Prime. Executive themes use a richer gold.
- Member cards are new: a foil card on the start page and the Membership page, and a card that turns over when a new plan is granted.
- Free plan: the fifth tab opens the Plans page, and the app keeps pages to about 3 Mbit/s.
- Plan limits changed: Cardinal 12 GB a week at up to 15 Mbit/s with 100 MB files; Prime 100 GB a month at up to 30 Mbit/s with 1 GB files; Executive 200 GB a month, then 3 Mbit/s, with 2 GB files.
- Certificates use the real Limitless fonts and come with a letter from the Director.
- Free plan: the start page shows a thin bar with your time left today, "Day finished" now appears on the start page itself (search is paused until midnight), and the 15 minute warning is a small note in the corner. Plan notices now take their look from your theme and show a day count.
- When a plan is ended by the Director, a notice shows what was paid and any refund the gate recorded.
- The "Human Check" card now appears only for real bot-check pages, not for login or error pages that mention a captcha.
- Requests through our relay now look like your own browser's (same browser name, language and header order), which clears some sites that blocked or challenged them.
- The Plans page has a new layout: three plans side by side, a comparison table, what each step adds, and the steps for asking. Your request shows how far it has got.
- The page shown when a site cannot be reached now says which part failed (you, the relay or the site) and names the site and the wait.
- The welcome page now takes the colour of your plan, and the last step shows your card or certificate.

## 1.0.2

- Settings > Connection: our relay no longer shows as unreachable in the relay list when it is working.

## 1.0.1

- Everyone goes through the welcome ceremony and chooses their own member number, including members who used Limitless before 1.0.
- Themes: after an update, the new themes now change colors on the first load (the browser kept last version's theme file until a reload).

## 1.0.0

- Membership: every GLL ID account can now sign in and gets the free Ordinal plan, which browses through public relays as before. Our own relay comes with the paid plans.
- Your plan can limit video quality (480p Ordinal, 720p Cardinal, 1080p Prime, no limit Executive). On YouTube the player is held to that size, and on other sites the largest version at or below it is picked. A short note says so once per session.
- Only one video plays at a time: when you leave a tab its video and audio pause, and muted autoplay videos that are not on screen wait until you scroll to them. A video you started yourself keeps playing while you scroll.
- When you have used 90 % of this week's or month's allowance, Data saver turns on by itself, once per period, with a calm note. If you turn it off, it stays off until the next period.
- The menu shows how much of your allowance (and your download allowance) you have used, as a small bar. Ordinal has none.
- Membership page: "Where your data went" lists the sites that used the most data this week. The list stays on this device and is never sent to us. A Clear button empties it.
- Executive members get a Load Now button on the Plans page: for a minute your page loads go first on our relay. Signed-in members also send a small, anonymous page load time sample (about 1 in 5 loads, never the site, never with Data saver) so we can see how fast pages are
- New Plans page (About, Plans): the three plans with typical limits, your own plan and usage, your receipts, a 24 hour trial button and a short form to ask for a plan. Nothing is charged in the app and no card details are ever asked for. A note appears 14 and 3 days before a plan ends, and the first time your allowance sends you to public relays. Paid plans are not open yet: until they are, the page says so and the trial and request buttons stay off.
- New Downloads panel in the menu: a queue with progress, pause and resume, retry and cancel. Files over your plan's size limit, or over 2 GB, are refused before they start.
- The welcome ceremony is the designed one: invitation, choosing your number, signing the Charter, the number reveal, your member card or certificate, and a short tour.
- Five new themes for paid plans: Ink blue and Silver (Cardinal), Garnet (Prime), Gilt and Onyx (Executive). Vault now belongs to the paid plans too.
- A theme your plan does not include shows a small seal and a short note. If a plan ends, Limitless moves you back to the last free theme you used.
- The toolbar is quieter: Back, Forward, Reload, the address bar (with the bookmark star and the ad blocker shield inside it), Extensions and one Limitless menu. New tab, History, Theme, Fullscreen, Membership, Report a problem, Settings and Developer mode are in the menu.
- Developer mode (in the menu) shows the logs, inspector and metrics buttons. It is off by default.
- Report a problem is now in the menu.
- The address bar shows the whole address with the site's main domain in strong type and the rest quieter. Click it to see and edit the plain address.
- Settings now has six groups: General, Appearance, Privacy and data, Connection, Membership and About. Settings opens on General. Nothing was removed, controls only moved.
- The Membership page shows your name first, then your number, your plan, its limits and your certificate. When your plan is about to end, a note appears 14 days and 3 days before.
- The splash greets you by name, with your number small beneath it. The start page has a member card, and notices from the Director appear as a small engraved bulletin that you can dismiss.
- When a page cannot load, you now get a calm card with one plain sentence, Try again, Report a problem and the technical details folded away. When a site asks for a human check, a plain card says so.
- Free plans show their limits: Ordinal members have 4 open tabs and about 4 hours a day. A note appears when about 15 minutes are left.
- The old interactive tour is gone. A short tour after the welcome replaces it.
- Tabs can sit on the left (Settings, Appearance, Tab layout). The rail folds to icons on a narrow window or with the button at its top.
- Pages use less data. Pictures are requested as AVIF or WebP where the site offers them. Pictures far below the screen are no longer fetched before you scroll to them. Hints that make a browser fetch pages you may never open (prefetch, prerender, and speculation rules) are ignored. Compressed responses were already on and stay on.
- The ad and tracker blocklist is bigger: HaGeZi Multi Normal replaces Light, so more trackers are blocked. It downloads once, after your first page, and is then kept on your device.
- Downloads of files over 20 MB are split into parallel parts, as many as your plan allows (Ordinal 1, Cardinal 2, Prime 4, Executive 8), when the site supports it. Pause, resume, retry and cancel work as before.
- Downloads use their own connection to our relay, count separately from browsing, and wait while a page is loading, so a download does not slow your browsing. If your monthly download allowance is used up, the Downloads panel says so.
- New in Settings, Connection: send downloads over 200 MB through public relays to save your allowance. It is off by default. Public relays are run by other people and can see which sites you connect to.

## 0.3.0

- Limitless now browses through public relays, run by other operators, until Limitless 1.0 brings its own relay. They can see connection metadata, such as which sites you connect to, but not what is inside secure (https) connections. You see a short note about this the first time you open Limitless, and Settings, Connection shows "Public relays (until 1.0)".
- If every public relay stops answering, a small note says so, links to the status page and keeps trying by itself.
- Limitless now checks your access before it connects to anything. If you are signed out you go to the sign-in page, and if you are offline you see "Cannot reach Limitless" instead of a half working page.
- The list of public relays was cleaned up: six that no longer work with Limitless were removed.
- Remembering pages for the next visit and warming up favourite sites are switched off for now. They come back in a later release.
- Ad and tracker blocking now uses a maintained list of about 90,000 domains and checks them much faster. A site is blocked when its address, or the main domain above it, is on the list. Similar-looking names and links that only mention a blocked name are not blocked. Your own filters and the per-site exceptions work as before.
- Updated the built-in network library (libcurl.js 0.7.5): newer curl and HTTP/2 code and a refreshed certificate list, including the fix for compromised certificate authorities.
- A slow or failing script on a page is no longer loaded straight from the site, outside the relay, which could expose your own connection. The page now shows without it and the script is added through Limitless when it arrives.
- Pages that look for their own script (cookie banners on several news and learning sites) now find it, so those banners no longer break. Pictures that a site forbids us to keep are no longer downloaded twice, and big pages hand out their picture slots faster.
- Fixed answers from the page's helper code being ignored in the new page runtime (replies to page requests, streams and cookies could be lost).
- Admin panel: confirming the owner password now works when the Terms of Service need accepting again (a tick box appears), and when something goes wrong the dialog says why (wrong password, too many tries, GLL ID not reachable).
- Limitless now opens much faster, especially the second time: the big parts of the app are separate files that your browser keeps, so a repeat visit has a lot less to download and read.
- Pages now appear as soon as their text, styles and scripts are ready. Images keep loading after the page is shown, so one slow picture no longer holds the whole page back.
- The page you were on stays visible and usable while the next one loads. A thin progress bar under the address bar shows how far the load has come, instead of covering the page.
- Pictures far down a page now load only when you scroll close to them, which saves time and data.
- New Data saver setting (Settings, Connection): asks sites for lighter pages, loads pictures only near the screen, and stops videos from starting by themselves. It is off by default.
- Sites you visit again open faster: Limitless now remembers the prepared scripts of a site between visits (only when the Resource Cache setting is on).
- Back and Forward are now instant for the last few pages in each tab: they come straight from memory, with the scroll position where you left it.
- Tabs you have not used for a while now go to sleep to save memory (Settings, Tab Caching: choose Never, 10, 30 or 60 minutes). They wake in a moment, at the same spot. Tabs playing sound or video, or holding text you typed, never sleep.
- The main app code is now its own file that your browser keeps between visits, so Limitless starts faster on a repeat open and each update only has to fetch what changed.
- Pages with many fonts and images in their styles are prepared faster, without stalling the page.
- A page that cannot reach one of its sites (a dead tracker or ad address, a wrong name) no longer resets your connection to the relay, so the rest of the page keeps loading.
- Error pages for a mistyped or missing site now appear at once with the right reason, instead of after several automatic retries.
- A form you send is never sent twice by the automatic retry.
- A request that never gets an answer is now stopped after a while, so it no longer holds up the pictures and scripts behind it.
- Long pages no longer lose pictures when many are waiting to load.
- Pictures and files reach the page without being converted to text first, which saves work on slower computers.
- The log panel no longer slows loading while it is closed.
- Opening the app and new connections is a little quicker: the server remembers a successful sign-in check for a few seconds instead of asking again for every file.

## 0.2.3

- The legal page now points to the full Gamble Limited legal documents on HALL.

## 0.2.2

- Fixed: Close in the admin panel now only closes the panel and takes you back to the page you were on, instead of replacing the tab with the start page.

## 0.2.1

- Fixed: after the update, pages could fail with "libcurl not ready" while an older Limitless tab was still open. Limitless now starts without its cache in that case instead of waiting.
- Fixed: the admin panel now has a Close button and goes away when you press Home.

## 0.2.0

- Faster page loads: the speed limit used to apply to each connection, which slowed everything down. It is now one fair limit per account, shared across all of your connections.
- Faster browsing: up to 24 requests run at the same time (at most 6 to any one site), instead of 10. You can change this in Settings > Connection.
- Faster connections: Limitless now opens up to four connections to its own relay instead of one, so one slow download no longer holds up the others. You can change the number in Settings > Connection.
- Repeat visits are quicker: Limitless keeps a cache of page files on your device (up to 200 MB). It follows each site's own rules, never keeps pages a site marks as private, and checks with the site before reusing a file that has expired. You can turn it off or clear it in Settings.
- Big scripts on a page are now prepared in the background, so busy pages stay responsive while they load.
- New, optional: use several third-party relays at once (Settings > Connection). It is off by default and only works if you have allowed third-party relays. Those relays are run by other operators and can see which sites you visit. Spread mode can sign you out of sites or trigger bot checks.
- Admin panel for the owner, inside Limitless Browser (Admin panel in Settings > About). Approve and revoke people, see who is using how much, set limits for one person, cut someone off, pause new sign-ins, switch on maintenance mode, and check that everything is running. Only the owner sees it.

## 0.1.0 (unreleased)

- New Limitless look, with eight themes, each in light and dark (Vault is dark only). Pick a theme, light or dark, and a mark in Settings > Appearance, or from the Theme button in the toolbar.
- New start page.
- Sign in with GLL ID. Limitless Browser is invite only: only approved people can use it.
- Our own relay for connections, instead of public ones.
- Removed the Discord client, the new-tab widgets, the AI assistant and translate.
- Faster loading: pages are sent compressed, and fonts and icons are hosted with the app.
- A notice appears when a new version is available, with a What's new page that lists the changes.
