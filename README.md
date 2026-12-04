# Back to the 80s! Executive Showdown — Event Edition

3-team browser trivia show with live first-buzzer lockout, on-screen QR codes, large team-winner animation, synthesized buzzer sounds, YouTube links, host controls, 25 editable questions, 20/30-second discussion, 5-second verbal grace time, and steal rules.

## Recommended event-day experience (after cloud deployment)

1. Open your permanent HTTPS game URL on the host laptop, with `?view=host`.
2. Enter the private HOST_KEY password.
3. Open `?view=screen` in a second browser window for the projector. Click **Enable game-show sounds** *on the big-screen browser* and test speakers once.
4. Display the **SCAN TO JOIN** screen. Three team-specific QR codes are displayed automatically during lobby phase. One captain per team scans their team's QR code and enters the TEAM_PIN. No shared Wi-Fi needed; any working mobile internet is fine.
5. In the host dashboard, verify connected captains: 3 / 3, click Start, present the clue, and click Open Buzzers.
6. First server-received buzzer wins. Projector plays a synth sound and displays a large flashing team name. The winner gets consultation time; the host judges verbal responses and controls steals and scoring.

## Deployment: Render with persistent disk (recommended)

**Cloud hosting is NOT included automatically by downloading this ZIP.** This is a Node.js server, not a static website. It needs a running Node web service.

1. Unzip the archive and create a private GitHub repository containing all these files at the repository root. Do not commit passwords or any `data/game-state.json` generated during local testing.
2. In Render, select **New > Blueprint** and connect that GitHub repository. The supplied `render.yaml` declares one Singapore-region Starter web service and a persistent disk. Review Render's current costs before confirming. A persistent disk can require a paid service.
3. Set `HOST_KEY` to a strong secret and `TEAM_PIN` to an event-only 4–8 digit code as prompted. Ensure `DATA_DIR=/var/data`.
4. Deploy and copy your HTTPS service URL. Do a full rehearsal with three phones using their mobile data, the host laptop and the actual projector/audio system.
5. Test reopening after a restart: scores, team seats and edited questions should persist on the mounted disk. The version stores game state in JSON and supports **only one web-service instance** (no horizontal scale).
6. Keep a local copy of the quiz and the host answer key as an emergency fallback.

The QR cards use `api.qrserver.com` to generate QR images in the browser; this third-party service needs internet and receives the publicly accessible joining URL, **not** team PINs or host passwords. A plain-text join link remains available if QR generation fails. QR links are based on the current domain, so they must be displayed from the online domain, not `localhost`.

## Running locally for testing

- Install Node.js. In this folder run `HOST_KEY='choose-a-strong-password' TEAM_PIN='6428' node server.js`.
- Host page `http://localhost:3000/?view=host`; projector `http://localhost:3000/?view=screen`; team page on same network `http://YOUR-MAC-IP:3000/?view=team`.
- The MAC must be running locally only for local testing; event-day cloud deployment eliminates this step.
- `node test.js` runs the game API tests.

## YouTube, music and images

- In Host > Question Editor, set a question's type to `video` and paste a YouTube watch or share URL. The projected screen presents an embedded player with controls. **The host or projector operator must click Play on the displayed video**; remote playback control from the host dashboard is not yet implemented.
- The host can also paste permitted MP4, MP3 or image HTTPS URLs. Check the rights to use clips and test embedding/ads/restrictions for each video before the event. This archive includes **no commercial copyrighted music or film footage**.
- Browsers need a user click before sound is enabled: click the **Enable game-show sounds** button on the projector page at the beginning. Buzzer sound is synthesized in the browser; no sound file is needed.

## Security and limits

- Keep host key secret; use HTTPS. The game PIN is intended for casual party access, not high-stakes authentication. Every team has one captain and one browser token.
- Internet latency varies by device and carrier, so buzzers are awarded in **server arrival order**, not guaranteed human reaction order.
- The app has an active internet dependency for online realtime play and for QR graphics. Before the event, test venue connectivity.
- The persistent disk keeps data files on the same web server, but this prototype does not provide off-site backup or high-availability failover.

Files: `server.js` HTTP/API and SSE realtime, `public/` UI, `data/questions.json` 25 original questions, `render.yaml` hosting declaration, `test.js` integration tests.
