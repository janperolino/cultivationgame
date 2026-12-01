# Duel records

Duel records from the real-time dev screen (`?rt`, plan.md R2c): Jan's and friends' duels against the AI, saved from the end screen's **Save record** and dropped here. `npm run sim -- realtime` replays every `.json` in this folder, checks it still plays out as recorded and lists its length, its end and each side's hits, so toughness and the AI's skill can be tuned on human play rather than on the AI against itself.

A record keeps the duel's setup (realms, map, mastery, seed, the foe's skill, the clock and every feel switch), the player's hands step by step and a summary. It replays exactly on the build and browser engine it was made on; a record from an older build, or replayed outside Chrome's maths, can drift, and the sim says so. The launcher's **Load record** plays one back on screen.
