# Indy Dice Stats

Indy Dice Stats tracks standard numeric dice rolls in Foundry VTT chat across game systems. Compare players, explore how often each face comes up and follow streaks over time. D&D 4e, D&D 5e and Pathfinder 2e have enhanced support for identifying what each roll was for.

[User guide and compatibility check](https://github.com/jwrpalmer99/indy-dice-stats/blob/main/docs/user-guide.md) · [Foundry package](https://foundryvtt.com/packages/indy-dice-stats)

<img width="911" height="862" alt="compare_stats" src="https://github.com/user-attachments/assets/c6aed73d-6fb9-4c80-99cd-fa4ce3a78987" />
</br>
<img width="764" height="615" alt="trend_compare" src="https://github.com/user-attachments/assets/9ba7b138-54a6-4313-a657-b5612c64b519" />
</br>
<img width="188" height="134" alt="monitor2" src="https://github.com/user-attachments/assets/852a1bfc-e49e-4295-8711-5774b6272a90" />
<img width="154" height="176" alt="monitor_attack" src="https://github.com/user-attachments/assets/7c8ff360-2633-490b-a762-6e8bce573b1a" />

## Highlights

- Tracks roll distributions by player, action type, die type, and session/date.
- Trend view over time for the selected die (click the Distribution title).
- Streaks heatmap view (click the Distribution title to cycle views).
- Recognises system-specific roll categories in D&D 4e, D&D 5e and Pathfinder 2e. Also supports Midi-QOL workflows in 5e.
- Translation-ready UI and settings via `lang/en.json`.
- Live "Latest Roll" monitor (optional, with d20-only and privacy-aware display).
- Floating monitor window (scene control telescope icon), auto-resizes to show long rolls.
- GM-only tools for reset, visibility, and fake data generation.
- Compare selected players side-by-side.
- Filters for action type, die type, session, and save/check detail.
- Uses Foundry Application V2 UI with light/dark mode aware styling.
- Change and size the fonts used to suit your game/screen.
- Sockets ensure everyone is kept up to date as rolls happen.
- Generate fake roll data in module settings so you can try it out!

## Compatibility

Use Foundry VTT v13 or v14. Midi-QOL is optional.

| Game system | What to expect |
| --- | --- |
| D&D 4e | Roll categories and separate death saves when the system identifies them in chat. |
| D&D 5e | Standard rolls, skill and save details, and optional Midi-QOL workflow tracking. |
| Pathfinder 2e | Roll categories and check details when the system supplies them. |
| Other systems | Standard numeric chat rolls should count towards player, die and session statistics. Unrecognised actions appear under **Other**. |

Support depends on the data sent to chat. A card that only displays a total, or dice that use symbols instead of numbers, may not provide usable results. We tested simulated d6, d20 and d100 rolls without system-specific data. Individual systems outside the three listed above remain unverified in live play.

## Installation

1. Download or clone this repo.
2. Copy the `indy-dice-stats` folder into your Foundry data path:
   `Data/modules/indy-dice-stats`
3. Enable the module in your world.

## Usage

- Open the dashboard from **Game Settings -> Module Settings -> Indy Dice Stats -> Open Dice Dashboard**.
- Or use the **Scene Controls** button (chart icon) to open the dashboard quickly.
- Use the **Scene Controls** eye icon to toggle the floating monitor window (double-click it to open the main dashboard).
- Use the filters to narrow stats by player, action, die, session, and save/check detail.
- Click the Distribution chart title to cycle Distribution, Trend, and Streaks views.
- In Trend view, use the Candles toggle to show min/max and quartiles.
- In Streaks view, use the Min/Max toggle to switch streak type.
- Select a player to enable the compare list and add additional players to compare.

## Settings

- **Enable dice tracking** (World)
  - Toggle whether rolls are recorded.
- **Record Self Rolls** (World)
  - Record self-only rolls in stats.
- **Record Private GM Rolls** (World)
  - Record GM private rolls (gmroll) in stats.
- **Record Blind GM Rolls** (World)
  - Record GM blind rolls (blindroll) in stats.
- **Blind Roll Batch Size** (World)
  - With blind recording enabled, leave this at **1** for immediate statistics or choose **2–20**. At **3**, the first two blind messages from each player wait until their third. A message with several dice or roll types counts once. Public rolls and private GM rolls do not advance the batch.
  - The active GM can see the individual result in the monitor. Players see only the released statistics. Each roll keeps its original date. Streaks follow the order in which batches and public rolls enter the statistics.
  - Reducing the size releases complete batches. Set it to **1** to release everything. Turning off blind recording pauses partial batches. Resetting a player or all statistics also clears the corresponding pending rolls.
  - The active GM saves pending batches in a separate world setting. A replacement GM or reopened world can resume even after chat is cleared. Rolls missed while no GM was connected can only be recovered if the messages are still available in Foundry chat when the GM returns.
  - Batching prevents accidental spoilers in the dashboard and monitor. Foundry world settings are accessible to clients, so this is not a security boundary against someone inspecting raw data.
- **Allow Players to See GM Stats** (World)
  - Include/exclude GM stats from non-GM views and All Players.
- **Show Actor Names to Players** (World)
  - Show the actor name beneath the user in the Latest Roll monitor for non-GM users.
- **Roll Processing Delay (ms)** (World)
  - Delay processing chat and Midi-QOL rolls to allow other workflows to finish. When Dice So Nice is active, processing waits for its completion hook instead of this delay.
- **Show Latest Roll** (Client)
  - Show the "Latest Roll" area in the dashboard title and floating monitor.
- **Only Monitor d20** (Client)
  - Only update the latest roll display when a roll includes a d20. Off by default, so d100 and other dice are shown.
- **Debug Midi-QOL Roll Capture** (Client)
  - Log Midi-QOL roll capture details to the console.

- **Reset Dice Stats** (GM-only menu)
  - Clear all stats or a specific player.

- **Player Visibility** (GM-only menu)
  - Hide selected players from the dashboard.

- **Generate Fake Data** (GM-only menu)
  - Adds 12 sessions of sample rolls (30-90 per session) for a chosen player without clearing existing stats.

## Data Model Notes

- Stats are stored in world settings and aggregated for quick filtering.
- Session filtering uses `YYYY-MM-DD` date buckets, with a "Today" shortcut.
- When 'All Players' is selected, hidden players are excluded from totals.
- Hidden player stats are still recorded; they are just not counted or shown.

## Roadmap Ideas

- Export stats to CSV/JSON
- Per-scene or per-campaign segmentation

## License

MIT - see `LICENSE`.
