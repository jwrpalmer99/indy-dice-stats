# Indy Dice Stats user guide

## Will it work with my system?

Indy Dice Stats reads individual dice from Foundry chat. If your system sends standard numeric rolls, you should be able to compare players, see how often each face comes up and track streaks by session.

The module can count a roll even when it cannot tell what the roll was for. For example, a roll of **2, 4, 4** on **3d6** adds one 2 and two 4s to the d6 chart. If the action is unclear, look under **Other**.

## Check your system in two rolls

These rolls will appear in chat and count towards your stats. Use a test world if you want to keep your campaign history clean.

1. Have the GM enable **Indy Dice Stats** and **Enable dice tracking** in the module settings.
2. Open **Game Settings → Module Settings → Indy Dice Stats → Open Dice Dashboard**. Choose your player, **All Actions**, **All Time** and **d6**. Note the current count. If d6 is missing, it should appear after your first d6 roll.
3. Send `/roll 3d6` as a public roll in chat. Once any dice animation finishes, check that the d6 count went up by three.
4. Roll a public skill check or attack from your character sheet. Select the die you just rolled and look under **All Actions**. Then check the matching action category and **Other**.

If both rolls count, your system is providing usable dice. If only the chat command counts, the sheet may use a custom card that omits individual results. A visible total alone is insufficient. Symbolic dice may also be missing or counted incorrectly.

## What extra details are available?

- **D&D 4e** can separate death saves from ordinary saves when the system marks them in chat.
- **D&D 5e** separates death saves from ordinary saves. Concentration saves count as saving throws. Skills, tools and initiative have their own categories. Use the Save/Check filter to narrow down a skill or ability. Spell attacks, damage and healing count under the action rolled, while a standalone spell formula counts under Spell. Hit Dice, hit point rolls and recharge rolls appear under Other. Midi-QOL cards can contain several actions.
- **Pathfinder 2e** can identify roll categories and check details supplied by the system.
- **Other systems** may supply recognisable labels such as Attack. Category and skill filters depend on the individual system and have not been verified across all systems.

The updated 5e categories apply to newly recorded rolls. Earlier totals and blind rolls already waiting in a batch keep their original categories.

## Find a missing roll

- Start with **All Actions** and **All Time**. Check that you selected the correct player and die.
- If the dashboard counts the roll but the floating monitor skips it, check **Only Monitor d20**.
- For private rolls, ask the GM which roll types are recorded. With **Blind Roll Batch Size** set to 3, a player's blind rolls enter the statistics together after their third blind message. A single message containing three dice still counts as one message.

[Full settings reference](https://github.com/jwrpalmer99/indy-dice-stats#settings) · [Report a compatibility issue](https://github.com/jwrpalmer99/indy-dice-stats/issues)
