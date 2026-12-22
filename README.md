# Whether

One calm app for weather, clock, calendar, and tasks. It is built for phones and computers.

## Framework

**React 19 + TypeScript + Vite**, as a responsive web app that installs on a phone or computer and works offline. A Capacitor wrapper turns the same code into an Android and iOS phone app.

- One code base runs in any modern browser, on phone or desktop, and inside the phone app.
- React keeps each part in its own folder, so calendar, clock, tasks, and weather can change without breaking each other.
- Vite gives a fast local preview and a small production build.
- The app installs as a web app and keeps its files on the device for offline use.
- The phone app schedules enabled alarms, running timers, and task reminders as native local notifications, so they can alert when the app is closed.

## Folder layout

```text
.
├── android/                 Capacitor phone project for Android (icons, manifest, Gradle files)
├── ios/                     Capacitor phone project for iOS (icons, Info.plist, Xcode project)
├── public/                  Static files (app icon, web manifest, home screen icons)
├── src/
│   ├── app/                 App routes, navigation, and the shared page frame
│   │   ├── App.tsx
│   │   ├── AppShell.tsx
│   │   ├── navigation.ts
│   │   └── shell.css
│   ├── components/          Small shared UI parts (brand mark, page header, preferences)
│   ├── features/
│   │   ├── today/           Home screen (time, weather, today's events and tasks, next alarm or timer, links to spaces)
│   │   ├── calendar/        Calendar feature, Google sync, and ICS/CalDAV links
│   │   ├── tasks/           Tasks feature (saved tasks, lists, repeats, reminders, calendar link)
│   │   ├── clock/           Clock feature (local clock, alarms, timers, stopwatch, world clocks, meeting planner)
│   │   ├── weather/         Weather feature (Open-Meteo places, current conditions, forecast, weather notices)
│   │   └── links/           Shared links between events, alarms, tasks, and timers
│   ├── lib/                 Shared helpers (time formatting, live clock hook, preferences, notifications, native alerts, install prompt)
│   ├── styles/              Design tokens and base styles
│   └── main.tsx             App entry
├── capacitor.config.ts      Phone wrapper settings (app id, name, web folder, alert icon)
├── index.html
├── package.json
├── sites/                   Calendar proxy worker, Google sign-in routes, and offline service worker build plugin
├── tsconfig.json
└── vite.config.ts
```

Each feature owns its page and styles. Shared code does not import feature internals.

## Tabs

The app has five tabs: **Today, Calendar, Tasks, Clock, and Weather**.

## Today

The Today tab is the home screen. It shows the local time with a day-progress ring, the weather for your default place with a card for each other saved place, today's events, today's tasks, and the next alarm or timer. It also has links to the four spaces. Weather cards use live data when online and the last saved forecast when offline. Linked events show a small link icon.

## Google Calendar sync

The Calendar connects to the primary calendar of the signed-in Google account.

- Sign in from the calendar page with **Connect Google Calendar**. The app asks Google for the `calendar.events` permission. Sign-in runs on the app's server part with the OAuth authorization code flow. The browser does not load Google Identity Services and never holds a Google token.
- The server keeps the Google refresh token in an encrypted cookie that only goes to `/api/google` (`HttpOnly`, `SameSite=Lax`, `Secure` on https). The browser holds only an opaque session cookie, `whether_google_session`, which lasts up to 180 days and is renewed when the access token is refreshed. The server adds and renews the Google access token, so the app stays signed in without an hourly sign-in.
- Google Calendar calls go through the server route `/api/google/calendar/...`, which adds the current access token and passes Google's answer back.
- App events are saved on the device first, then sent to Google in the background. New, changed, and deleted app events are sent again when the connection returns.
- Google events from 30 days back to 180 days ahead are cached on the device. Changes to these events go to Google first. If Google cannot be reached, the event stays as it was and the form shows the error.
- Repeating Google events show one date at a time. Changing or deleting one date changes only that date in Google.
- All-day and multi-day events sync too. Each event keeps its start date and end date. Google stores the end date of an all-day event as the day after the last day.
- Each event keeps up to five reminders, which is Google's limit.
- Sync runs at start, every minute while the tab is open, when the connection returns, and when the tab becomes visible again. **Sync now** runs it at any time.
- When sync fails or the device is offline, saved events stay visible. The sync bar shows what happened and when the last sync finished.
- You need to sign in again only when the sign-in ends: after **Sign out**, after you remove access in your Google Account, after you clear site data in the browser, or after 6 months without use. The bar then asks you to sign in again, and saved events stay.
- **Sign out** removes the saved sign-in on the server, revokes the Google grant, and removes cached Google events from the device; app events stay. If you sign in with a different Google account, cached Google events from the old account are dropped, and app events are sent to the new account.
- A Google Cloud OAuth app in **Testing** mode lets only added test users sign in, and their grants and refresh tokens expire after 7 days. Use **Personal**, **Internal**, or **Published** for a lasting sign-in.

Setup in Google Cloud and in the app:

1. Pick or create a Google Cloud project, enable the **Google Calendar API**, and fill in the **OAuth consent screen**.
2. Pick the user type: **Personal** (only your own Google Account; you must pick this while you create a new project, and you cannot switch to it later), **Internal** (Google Workspace accounts in your organization), or **External**, then choose **Publish app** (any Google Account; Google may show an unverified-app warning). Do not keep the app in **Testing** for daily use.
3. Create an OAuth client of type **Web application**, and add these **Authorized redirect URIs**:
   - `https://whether-8iersz-preview.freebuff.site/api/google/callback` (the deployed site; the address must match the site you open)
   - `http://localhost:3000/api/google/callback` (local dev server)
   You do not need **Authorized JavaScript origins**.
4. Save these project secrets before building or deploying:
   - `VITE_GOOGLE_CLIENT_ID`: the OAuth client ID (public; not a secret).
   - `GOOGLE_CLIENT_SECRET`: the OAuth client secret.
   - `GOOGLE_SESSION_SECRET`: a random string of 32 or more characters that encrypts the sign-in cookies. Use a different value for each deployment. If you change it, all users must sign in again.
5. For local dev, put `GOOGLE_CLIENT_SECRET` and `GOOGLE_SESSION_SECRET` in `.env.local` (ignored by git), then restart `npm run dev`. Vite serves the same `/api/google/...` routes in development.

## Other calendars (ICS and CalDAV)

Add read-only calendars from other apps and show them next to app events and Google events.

- On the Calendar page, choose **Add calendar**. Pick **ICS link** or **CalDAV address**, paste the link, and pick a color. The name is optional; if it is blank, the web address is used.
- Each calendar has a checkbox to show or hide it in all views, a color, a refresh button, and an edit form. **Remove** deletes the link and its saved events from this device only.
- Links must be public or use a share token. The app cannot sign in to a calendar server, so links that need a user name, password, or OAuth do not work. For Google Calendar, use the secret address in iCal format.
- `webcal://` links are changed to `https://`. ICS files can be read directly. For CalDAV, the app sends a `calendar-query` `REPORT` request and reads the events in the answer.
- The ICS reader handles all-day events, multi-day events, timed events in UTC, IANA time zones, or local time, cancelled entries, moved or cancelled single dates, and repeat rules (daily, weekly, monthly, yearly, intervals, counts, until dates, weekdays, month days, months, and positions). Repeating entries show dates from 30 days back to one year ahead.
- ICS links and cached events are saved in separate browser storage keys from app and Google events. Google sync never reads or sends them. If a refresh fails, saved events stay on screen and the calendar row shows the error.
- Calendars refresh when they are added, when the page opens if they are stale, every 15 minutes, when the connection returns, when the tab becomes visible, and when you press **Refresh** or **Refresh all**.
- Links load through the app's `/api/calendar-proxy` route so browser cross-origin limits do not block them. The route works on the deployed site and the Vite dev server. It allows only `GET` and `REPORT`, needs the app's `X-Whether-Proxy` header, blocks local and private network addresses, follows at most four checked redirects, and limits time (20 seconds) and size (8 MB). A host without this route tries a direct browser request, which many calendar servers block.
- Events from other calendars open in a read-only view with their calendar name, color, time, location, and notes. To change or delete them, use the calendar app they came from.

## Tasks and reminders

The Tasks page keeps a saved task list for each device. The Today page shows **Tasks for today** above the space cards.

- **Task fields:** Each task has a title, optional notes, a due date and time, a priority (Low, Medium, or High), a list, an optional repeat, and an optional reminder. Pick a list from Personal, Work, Home, or Errands, or type a new list name. Filter the page by list.
- **Add, edit, and complete:** Choose **New task** to add one, choose a task title or the pencil to edit it, and choose the circle to mark it done. Done tasks move to the **Done** group. Open tasks are grouped as **Overdue**, **Today**, and **Upcoming**.
- **Delete and undo:** Choose the bin on a task or **Delete task** in the edit form. A toast shows **Undo** for 10 seconds. Choose **Undo** to put the task back.
- **Repeat:** A task can repeat every day, on weekdays, every week, or every month. When you mark a repeating task done, it stays in **Done** and the next task is created with the next due date. Monthly repeats keep the day of the month; if the month is short, the task moves to the last day of that month. If a repeat is overdue, the next task is on the next future date.
- **Reminders:** A task with a reminder on sends an alert at its due time while Whether is open in a tab. An in-app banner shows **Mark done** and **Dismiss**. If the browser allows notifications, a system notification also appears. Use **Enable notifications** on the Tasks page to ask the browser or phone. Browsers block notifications when permission is denied or not supported; the in-app banner still shows. In the phone app, an open task with a reminder on also sends a phone notification at the due time, even when Whether is closed. A reminder that is more than 15 minutes late does not alert. Changing the due date, due time, or reminder setting lets the reminder alert again.
- **Today:** **Tasks for today** lists up to four open tasks due today, sorted by time and priority. Mark a task done there, or open the Tasks page to see the rest.
- **Show on calendar:** Use the calendar button on a task card to show the task as a calendar event, or choose it again to remove the event. A linked task shows **On calendar**. Changes to the task update the event, and changes to the event update the task. When a repeating task is marked done, the next task stays linked and the event moves to the next due date. If the linked event is deleted, the task stays and shows a small note you can dismiss. Deleting the task, or marking a one-time task done, deletes its linked event. A due time of 23:59 cannot be shown on the calendar; use 23:58 or earlier. See [Linked alarms, tasks, events, and timers](#linked-alarms-tasks-events-and-timers).
- **Saving:** Tasks are saved on the device under `whether.tasks.v1` with up to 200 tasks. Bad data shows a message, and no change is kept when a save fails (storage blocked or full). Tasks also load offline, and reminders run offline while the app is open.

## Alarms, timers, and stopwatch

The Clock page has a **Time tools** card with three tabs: **Alarms**, **Timers**, and **Stopwatch**. The tools run from the shared app frame, so a ringing alarm or finished timer shows its alert on any page.

**In a browser or installed web app, alarms and timers alert only while Whether is running.** A web page stops when you close it, so the app cannot alert you after it is closed. When you put the app in the background, the browser may pause it; alerts then ring when you open it again (a missed alarm within 15 minutes, a finished timer within 24 hours). While the app still runs in the background and notifications are allowed, it shows a system notification, but the phone browser may delay or hold back alerts. Alerts after the app is closed need push messages from a server, which this app does not have. **In the phone app**, enabled alarms, running timers, and task reminders use phone notifications, so they can alert when the app is closed. The stopwatch keeps time but has no alert. See [Phone app](#phone-app-android-and-ios) below.

- **Ringing alert:** When an alarm or timer is due, a pop-up shows **Stop alarm** or **Stop timer**, plus **Snooze 5 min** for alarms or **Add 1 minute** for timers. The app plays a beep pattern with the Web Audio API. Sound stops after 60 seconds or when you stop it; the pop-up stays until you act. If two alerts are due together, the next one waits and shows a note.
- **Sound and browser notifications:** Browsers need one tap or key press on the page before sound can play. Use **Enable notifications** on the Alarms or Timers tab to let the browser show a system notification when the app is in the background; in the phone app, this asks the phone for notification permission. In an installed web app, the offline worker shows this notification, which also works on Android and iPhone home-screen apps. The notification makes its own sound when the ring tone cannot play. A tap on the notification brings the open app to the front, or opens the Clock page. If the browser or phone blocks or does not support notifications, the note says so. Alerts still show inside the app while it is open.
- **Alarms:** Choose **Add alarm**, pick a local time and an optional name, and pick **Once**, **Every day**, **Weekdays**, **Weekends**, or single days. Save up to 20 alarms. Use the switch to turn one on or off, or the pencil to change or delete it. A one-time alarm turns off after it rings. A repeating alarm moves to its next chosen day. **Snooze 5 min** rings again 5 minutes later, also for a one-time alarm.
- **Show on calendar:** Use the calendar button on an alarm card to show the alarm as a calendar event, or choose it again to remove the event. A linked alarm shows **On calendar**. The event copies the alarm time and repeat days, and changes on either side update the other. If the linked event is deleted, the alarm stays and shows a small note you can dismiss. Deleting the alarm deletes its event. A 23:59 alarm cannot be shown on the calendar; set it to 23:58 or earlier. See [Linked alarms, tasks, events, and timers](#linked-alarms-tasks-events-and-timers).
- **Missed alarms:** If a due alarm was missed while the tab was closed, it rings when you return only when it is no more than 15 minutes late. A one-time alarm then turns off; a repeating alarm moves to its next day. Older missed alarms do not ring: a one-time alarm turns off and a repeating alarm moves ahead.
- **Timers:** Choose **New timer**, enter a name (optional) and a length from 1 second to 24 hours, or pick a quick length. From the empty list you can also start a 1, 5, 10, or 15 minute timer at once. Run up to 12 timers. Each timer can pause, resume, add 1 minute, reset to its full length, or be deleted. **Start again** runs a finished timer for its full length again. **Add 1 minute** on a finished timer runs it for 60 more seconds. Timers count down while you switch tabs or reload the page. After a reload, a timer that finished in the last 24 hours rings; older ones show **Done**. In the phone app, a running timer also sends a phone notification at its end time, even when Whether is closed.
- **Stopwatch:** Choose **Start** and **Lap** to record split and total times. Laps show newest first, up to 500. **Pause** freezes the time; **Resume** continues from it. **Reset** clears the time and laps. The stopwatch keeps running when you switch tabs or reload the page.
- **Saving:** Alarms, timers, and the stopwatch are saved on this device under `whether.clock.alarms.v1`, `whether.clock.timers.v1`, and `whether.clock.stopwatch.v1`. The app checks saved data on load. Bad data falls back to an empty tool with a message. If a save fails (storage blocked or full), the screen keeps the old state and shows an error. A small dot on a tab shows that a tool is active in another tab.

## Linked alarms, tasks, events, and timers

A calendar event can link to one alarm, task, or timer. Both sides stay in step while the app is open, and the link is saved on the device with them.

- **Link from an alarm or task:** Use the calendar button on the alarm or task card to show it on the calendar. It becomes a calendar event with a small link icon. A repeating alarm copies its exact days. A task copies its title, due date, due time, and repeat. Choose the button again to remove the event.
- **Link from an event:** In the event form, find **Alerts for this event** and choose **Set an alarm**, **Set a reminder**, or **Start a timer**. A new event links when you save it; an existing event links at once. An event keeps one link at a time. A new event in the form can also start with one of these choices already picked.
- **Keeping in step:** Edit either side and the other changes too: title, date, start time, length, repeat, and reminders. A linked timer counts down to the event start (up to 24 hours ahead) and moves when the event time changes. When a repeating task is marked done, the next task keeps the link and the event moves to the next due date.
- **Remove or delete:** Choose **Remove link** in the event form, or the calendar button on an alarm or task card, to unlink them; both items stay. Deleting a linked event keeps the alarm, task, or timer and shows a small note on the alarm or task that you can dismiss. Deleting a linked alarm removes its event. Deleting a linked task, or marking a one-time task done, removes its event. Deleting or finishing a linked timer clears only the link.
- **Limits:** Links work with events saved on this device. Events from Google and from ICS or CalDAV links are read-only for links. A timed event must start by 23:58, so an alarm or task at 23:59 shows a short message instead. An alarm can link only to an event that does not repeat, or repeats daily, weekly, or on weekdays. A timer counts down to the next start of a repeating event and must start within 24 hours. All-day events can link a reminder but need a start time to link an alarm or timer. Editing an event does not turn a linked alarm back on after you switch it off; use the alarm switch for that.

## World clocks

The Clock page shows your local time beside saved cities around the world.

- Choose **Add city** or a quick-add button to save a city. The city list is bundled with the app and has 250 cities across the world. Search by city, country, common country name (such as USA or UK), or time zone.
- Each saved city shows its local time with live seconds, its date, a **Tomorrow** or **Yesterday** tag when its date differs from yours, the time difference from your local time, the IANA time zone name, and the current UTC offset.
- In the city list, choose a city to add it. Choose a saved city again to remove it. On the Clock page, use the remove button on a city card. Use the up and down arrow buttons on a city card to change the order. Up to 24 cities can be saved.
- **Meeting planner:** Below the world clocks, **Plan a meeting** takes a date and time in your local time zone and shows a table with your time and each saved city: local time, time difference, day (with a Tomorrow or Yesterday tag), and whether that time falls in work hours (09:00 to 17:00, Monday to Friday, local time in each place). A summary counts how many places are in work hours. On a narrow screen, scroll the table sideways.
- Cities are updated every second with the browser's built-in time zone data, so daylight saving changes are included. The app makes no network request for world clocks and needs no account or key.
- Saved city ids, in their chosen order, are kept in browser storage under `whether.clock.cities.v1`. If storage is blocked, full, or holds bad data, the page shows a message and keeps the cities already on screen.

## Weather (Open-Meteo)

The Weather page shows current conditions and a forecast for saved places.

- Choose **Add place** to save up to eight places. Search for a city by name; add a country or region after a comma to narrow the list, for example `Paris, France`. Or choose **Use my location** to save your current position as **My location**. On the first launch with no saved places, the app asks for location access once and saves your position as **My location** and the default place, so Today and Weather show the weather where you are right away. If you say no or the position is not available, the app stays quiet, and you can still choose **Use my location** in Add place. The app does not ask again on later launches. The ask is recorded under `whether.weather.locationPrompt.v1`.
- Pick a saved place to view it. The choice stays on the device, so the same place opens next time. Choose **Make … the default** on the Weather page, or **Make default** in the place list, to set the place that opens on Today and when Weather opens. The first saved place starts as the default. Remove the active place with its remove button, or choose a saved place again in the place list to remove it.
- **Weather notices:** Above the hourly forecast, the app lists weather notices for the active place, based on the Open-Meteo forecast: thunderstorms, snow or ice, heavy rain, heat (35°C or hotter), hard freeze (−10°C or colder), and strong wind (50 km/h or more). Each notice has a priority. These are forecast notes, not official weather warnings, and the card says so. The free Open-Meteo API does not provide official alerts.
- Current conditions show the temperature, what it feels like, sky conditions, wind speed and direction, humidity, the chance of rain today, and today's high and low. The hero card changes between light and dark styles for day and night and hints at rain, snow, storm, fog, or cloud.
- The forecast shows the next 24 hours in the place's local time, then seven days with high and low temperatures, rain chance, sunrise, and sunset. Use the place switcher above the card to move between saved places.
- Weather and city search come directly from Open-Meteo in the browser. No account, API key, proxy, or new library is needed. The free Open-Meteo API is for non-commercial use, has call limits, and needs attribution. The forecast card links to Open-Meteo.com as **Weather data by Open-Meteo.com**.
- The next forecast loads when the page opens or the active place changes. **Refresh** fetches it again. It also refreshes every 10 minutes while open, when the connection returns, and when the tab becomes visible if the data is old. If a refresh fails, the last saved forecast stays on screen with a notice and a retry button.
- Saved places, the active place, and the default place are kept under `whether.weather.places.v1`. The last good forecast for each place is cached under `whether.weather.forecast.v1`, so a reload shows weather at once and offline visits can still show the last update. Bad or full storage shows a message, and no change is kept.

## Preferences

Choose **Preferences** in the sidebar, or the sliders button in the top bar on a phone, to set how the app looks, how large its text is, and how it shows temperatures.

- **Temperature:** Celsius (°C) or Fahrenheit (°F). The choice changes the current temperature, feels like, today's high and low, the hourly cards, the 7-day forecast, weather notices, and the Today weather cards. Forecasts stay stored in Celsius and change on screen at once.
- **Appearance:** Light mode or Dark mode. Dark mode changes the whole app: Today, Calendar, Tasks, Clock, Weather, cards, menus, and forms. The saved theme applies before the first paint, so dark mode does not flash light.
- **Text size:** Standard or Large. Large text makes text about 19% bigger on every screen, including dialogs, cards, and tables. The saved size applies before the first paint.
- Changes apply at once and stay on the device under `whether.preferences.v1`. If storage is blocked or full, the dialog shows a message and keeps the current settings. Bad saved data falls back to the defaults: Celsius, Light mode, and Standard text.

## Accessibility

- **Large text:** Choose **Large** under **Text size** in Preferences. Text grows about 19% on every screen, and cards, tables, and forms wrap to fit.
- **Keyboard:** Controls use native buttons, links, inputs, and selects. A **Skip to main content** link is the first stop on each page. Focus outlines show on links, buttons, fields, and panels.
- **Screen readers:** Each page has one main heading and labelled sections. Dialogs open as modal dialogs with a name, and return focus to the button that opened them. Icon-only buttons have labels. Toasts, notes, and errors use live regions, so changes are read aloud. The meeting planner is a table with column and row headers and a caption. Decorative icons are hidden from screen readers.
- **Errors:** Forms and actions explain what went wrong in plain words and keep your data. A failed save never replaces what is already on screen.

## Install and offline use

Whether can be installed as an app on a computer or phone, and it opens without a network connection.

- **Install:** Open **Preferences** and look at the **App** section. When the browser offers an install prompt, choose **Install Whether**. When no button is shown, use the browser menu: choose **Install app** or **Install Whether** on a computer, or **Add to Home Screen** on a phone. The installed app opens in its own window with the Whether icon and starts on Today.
- **Manifest:** `public/manifest.webmanifest` sets the app name, start page (`/today`), colors, and icons. The home screen icons are in `public/icons/`.
- **Phone app files:** The Capacitor wrapper carries the built web files inside the app, so it opens offline and does not use the service worker or the install prompt.
- **Offline files:** Each production build writes `/sw.js`, a service worker made by `sites/pwa.js`. It stores the page shell, built scripts, styles, fonts, icons, and manifest on the device. A version hash changes when any file changes. On activation, the worker removes older caches.
- **What works offline:** After one online visit, reloading or opening any page works without a connection. Saved weather places and the last forecast, calendar events, tasks and their reminders, world clocks, alarms, timers, the stopwatch, and preferences stay available. A slim notice shows when the device is offline.
- **What needs a connection:** New weather data and place searches, Google Calendar sign-in and sync, and refreshing external calendar links need the network. When they fail, the app keeps saved data and shows its usual messages. The service worker never stores responses from `/api/...` routes or other live network requests.
- **Development:** The dev server does not register a service worker, so hot reload keeps working. Test offline support with a production build (`npm run build` and `npm run preview`) or the deployed site. If an update is deployed, reload the app while online to get the new version.

## Phone app (Android and iOS)

The `android/` and `ios/` folders hold a Capacitor 9 wrapper around the same app. It uses app id `com.whether.app` and app name **Whether**, and copies the built `dist/` files into the app. `capacitor.config.ts` holds the wrapper settings, including the Android notification icon. App icons and splash screens use the Whether mark.

**What alerts when the app is closed**

- **Alarms:** Each enabled alarm becomes a phone local notification. A one-time alarm alerts once at its next ring time. A repeating alarm alerts every day, or on each chosen weekday, with one phone entry per chosen day. Disabled alarms have no phone alert. The notification title is `Alarm · HH:MM` and the body is the alarm name.
- **Snooze:** **Snooze 5 min** on a repeating alarm keeps its repeat entries and adds one alert at the snooze time (body `name · Snoozed`). A one-time snooze alert moves to the snooze time. The alert fires even when Whether is closed.
- **Task reminders:** Each open task with **Remind me** on and a future due time gets one local notification at its due date and time. The title is `Task reminder` and the body is `title · Due HH:MM · list`. Done tasks, tasks without a reminder, and tasks that already reminded have no alert. Adding, editing, completing, deleting, or undoing a task updates the phone alerts.
- **Timers:** Each running timer becomes one local notification at its end time. The title is `Timer finished` and the body is the timer name. Paused, reset, and deleted timers have no phone alert. Resuming a timer, adding a minute, or starting a finished timer again moves or adds the alert. The alert fires even when Whether is closed.
- **Keeping in step:** Phone alerts are checked when the app starts, when an alarm, timer, or task changes, when you return to the app, and after you allow notifications. `src/lib/nativeSchedule.ts` holds the pure planning and matching rules. `src/lib/nativeNotifications.ts` talks to `@capacitor/local-notifications`. Unchanged alerts that are already pending stay as they are; removed or changed ones are cancelled, and new ones are scheduled. Each alert carries an `extra` tag (`whether: true`, `kind`, and a change signature) so Whether only changes its own alerts.
- **While Whether is open:** The in-app ring pop-up and sound, or the reminder banner, still show. Phone alerts use `foreground: false`: iOS does not show the phone alert while the app is open, and Android shows it as a normal notification.
- **iPhone limit:** iOS keeps at most 64 pending local notifications. Whether schedules only the 60 soonest alarms, timers, and task reminders on iOS and moves later ones in as earlier alerts pass or are removed. Android has no such cap.
- **Not included:** The stopwatch has no phone alert. It keeps time across closes and continues while Whether is open.

**Permissions and wording**

- **Android:** The manifest asks for `ACCESS_COARSE_LOCATION` and `ACCESS_FINE_LOCATION` for the first-launch location request and **Use my location** in Weather, so the WebView can show Android's location prompt. The manifest asks for `POST_NOTIFICATIONS`, `SCHEDULE_EXACT_ALARM`, `USE_EXACT_ALARM`, and `RECEIVE_BOOT_COMPLETED`; the local notifications plugin declares them too. `USE_EXACT_ALARM` keeps alarm, timer, and reminder times exact on Android 13 and newer, and the plugin's boot receiver restores pending alerts after a phone restart. The status bar icon is the white bell in `android/app/src/main/res/drawable/ic_stat_whether.xml`. **Enable notifications** on the Alarms, Timers, or Tasks page (or the first schedule) asks for notification permission on Android 13 and newer.
- **iOS:** `Info.plist` includes `NSLocationWhenInUseUsageDescription` for the first-launch location request and **Use my location**. **Enable notifications** on the Alarms, Timers, or Tasks page (or the first schedule) asks for notification permission. The iOS project uses Swift Package Manager, so there is no `pod install` step.
- **If notifications are blocked:** The notes on the Alarms, Timers, and Tasks pages say that notifications are blocked and point to phone settings. Allow notifications for Whether in phone settings, then return to the app. The note and pending alerts refresh when you return. In-app alerts still work while the app is open.
- **Wording:** Inside the wrapper, the clock notes, task notes, and task form say "even when Whether is closed". The browser clock notes say the app cannot alert after it is closed. The location hints and blocked message mention the phone or the browser.

**Data and limits**

- **Separate saved data:** The phone app has its own on-device storage, separate from the browser. Tasks, alarms, calendars, places, cities, and preferences saved in a browser do not move to the phone app by themselves.
- **Google Calendar:** Google sync is not set up in the phone wrapper yet. The wrapper loads the app from local files, so it cannot reach the `/api/google/...` server routes. Google sync works in a phone browser and the installed web app. Phone app sync needs a system-browser sign-in step and a server address setting, and is not built yet.
- **Offline:** The built web files, saved data, and phone alert scheduling work without a network connection inside the wrapper. Weather, place search, Google sync, and external calendar refresh still need a connection.

**Build and run**

```bash
npm install
npm run cap:android    # builds the web app, syncs, and opens the Android project in Android Studio
npm run cap:ios        # builds the web app, syncs, and opens the iOS project in Xcode (macOS only)
npm run cap:sync       # only builds the web app and syncs, without opening an editor
```

- **Android:** Use Android Studio with Android SDK 37 (the project uses `compileSdkVersion 37` and `minSdkVersion 26`). Choose a device or emulator and press **Run**. For a debug APK from a terminal, run `npm run cap:sync` and then `cd android && ./gradlew assembleDebug` (on Windows, `gradlew.bat assembleDebug`). The APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`.
- **iOS:** Use a Mac with Xcode. Choose a signing team, pick a device or simulator, and press **Run**. The project targets iOS 16 or newer.
- **After a web change:** Run `npm run cap:sync` again, then run the app from Android Studio or Xcode. App icons, the splash screen, the Android manifest, and `Info.plist` live in `android/` and `ios/`.
- **Build without a computer:** Push the code to GitHub. The workflow `.github/workflows/android-debug.yml` builds the debug APK on GitHub's servers. When it finishes, open the `android-debug` release on the phone (`https://github.com/Fluffybob123/Whether-Clock-Calendar-/releases/tag/android-debug`), download `app-debug.apk`, and open it on the phone. Allow installs from the browser or the Files app when asked. The APK is a debug test build, not for the Play Store. Each new build replaces the APK in the same release. The workflow needs the web app built and copied into the Android project first, which it does with `npm run cap:sync`.
- **Checked here:** The schedule rules and phone flows for alarms, timers, and task reminders were tested with a simulated phone bridge in the browser, and the first-launch location request was tested in the browser with a simulated position and a simulated refusal. `npm run typecheck`, `npm run build`, and `npx cap sync` pass. This workspace has no Android SDK, JDK, or Xcode, so the native projects were not compiled into an APK or IPA here, and phone alerts and the Android and iOS location prompts were not tested on a real phone. The APK built by GitHub Actions includes the manifest permissions.

## Run

```bash
npm install
npm run dev
```

Checks:

```bash
npm run typecheck
npm run build
```

## Progress

- **Step 1 (done):** base app, live local time, and the Today screen. The app now has five tabs.
- **Step 2 (done):** calendar events with title, start and end dates, all-day and multi-day events, repeat, reminders, and notes; day, week, month, and list views; events saved in browser storage on the device.
- **Step 3 (done):** Google sign-in, two-way sync with the primary Google Calendar, background sync, sync-error handling, and saved events kept as the fallback.
- **Step 4 (done):** other calendars from ICS and CalDAV links, shown with app and Google events. Each has a color, show/hide, refresh, and a read-only event view. Links and cached events stay on the device and are never sent to Google.
- **Step 5 (done):** world clocks. Save cities, see their live times, dates, time zones, UTC offsets, and time differences from your local time. Move cities earlier or later to change their order. A meeting planner compares your time with each saved city in a table with local times, days, time differences, and work hours. Cities stay on the device and update every second.
- **Step 6 (done):** Open-Meteo weather. Save up to eight places by city search or current location, switch between them, mark one as the default, and see current conditions, forecast-based weather notices, the next 24 hours, and a 7-day forecast. Forecasts show cached data first and keep the last update if a refresh fails.
- **Preferences (done):** temperature units (Celsius or Fahrenheit) and Light or Dark mode, chosen from the Preferences menu and saved on the device.
- **Step 7 (done):** alarms, timers, and a stopwatch in the Clock space. Alarms ring once or on chosen days and have a 5-minute snooze. Timers pause, resume, reset, and add a minute. The stopwatch records laps. All three stay on the device, show alerts on any page, and ring while Whether is open, with background notifications where the browser allows them. A closed browser app cannot alert without push messages from a server.
- **Step 8 (done):** installable web app with offline support. A web app manifest, home screen icons, and an install control in Preferences. A service worker saves the app shell and built files, serves any page offline, and clears old caches. A notice shows when the device is offline.
- **Step 9 (done):** saved tasks with a title, notes, due date and time, priority, list, repeat, and optional reminder. Add, edit, delete, mark done, and undo a delete. Repeating tasks create the next task when marked done. Reminders alert in the app and by browser notification while the app is open. **Tasks for today** shows on the Today screen. Tasks stay on the device and work offline.
- **Step 10 (done):** phone wrapper with Capacitor for Android and iOS. Enabled alarms, running timers, and task reminders are scheduled as native local notifications, so they can alert when the app is closed. Phone alerts stay in step with saved alarms, timers, and tasks, snoozed alarms keep their repeat and add a snooze alert, and iPhone keeps the 60 soonest alerts. The wrapper has its own icons, splash screen, and Android notification icon. The native projects were not compiled or tested on a device in this workspace.
- **Step 9 (links, done):** alarms and tasks have a calendar button to show on the calendar, and events can link an alarm, a reminder, or a timer from the event form. Linked pairs stay in step for title, date, time, repeat, and reminders, including the next task from a repeating task. Deleting a linked event keeps the alarm or task with a small note. Linked timers count down to the event start. Linked events show a small link icon.
- **Step 10 (Today, done):** the Today home screen shows local weather for the default place with saved place cards, today's events, today's tasks, and the next alarm or timer, next to the local time and day progress.
- **Step 11 (finish, done):** large text setting, screen reader labels, live regions, and dialog focus handling across the app, plus clear error messages that keep your data.
- **First-launch location (done):** on the first launch with no saved places, the app asks once for the device location and saves it as **My location** and the default place. A refusal or failed lookup is silent, and the app does not ask again. The Android manifest and iOS `Info.plist` carry the location permission entries.
- **Google sign-in (done):** Google Calendar sign-in runs on the server with the OAuth authorization code flow. The Google refresh token stays in an encrypted `HttpOnly` cookie, and the server renews the access token, so the app stays signed in without an hourly sign-in. Calendar calls go through the server route `/api/google/...`. The browser no longer loads Google Identity Services. The flow was checked with a stubbed Google server and mocked browser routes; real Google sign-in needs the redirect URIs, secrets, and user type above.
- **Next:** add the Google Cloud redirect URI and secrets above, then deploy the new build so the live site uses server sign-in. Then build and test the phone app on a device with Android Studio or Xcode (see Phone app).
