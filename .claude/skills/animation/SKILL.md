---
name: animation
description: Making the figures' animation clips in Blender (the max-speed run, the qinggong glide, any new move) for basebody-f and basebody-m on VRoid's J_Bip skeleton, and getting them into the game. Use when authoring, fixing or checking a clip, moving a pose out of layer.ts into a clip, exporting moves.glb, or choosing which motion suits a garment.
---

# Animation

The figures move by clips made in Blender. **No motion is faked in code** (Jan, 2026-12-07: "it should be completely
blender now instead of code"): the game picks a clip, sets its speed and blends between clips, and that is all.
`layer.ts` still poses the figure in code (`GAITS`, `BACK`, `AIR`, `bendBody`, `steady`) until R5.17 to R5.19 move
each pose into a clip; don't add new poses there.

Planned 2026-12-07 as `plan.md` R5.17 (the max-speed run), R5.18 (the qinggong glide run) and R5.19 (the rest).

## The route, and why

Claude builds each clip **by a headless Blender script**, and Jan **fixes poses by hand in live Blender** over the
Blender MCP; his fixes are read back into the script, so every clip rebuilds from the script and replays the same.
Jan is learning Blender and isn't a rigger, so the route asks no control rig and no new app of him.

What small teams do (looked up 2026-12-07): hand-key in Blender over a control rig (Rigify, or Auto-Rig Pro with its
game export and Remap retargeting); pose in Cascadeur, whose physics help (AutoPhysics) fixes balance, and bring the
clip back to Blender; or start from video mocap (Rokoko Video, DeepMotion, Move.ai, iClone's video mocap) and clean
it up. Retargeting a library (Quaternius's Universal Animation Library, Mixamo) is how most start. Mocap's cleanup
eats most of its savings, and Cascadeur is a second app to learn; a control rig is only worth it once a clip needs IK
feet planted through a long stance. So: **keyed offsets on top of a library clip, or keys from scratch, in FK on the
J_Bip bones**, with video mocap kept as an option for reference (qinggong). Sources:
[StraySpark's 2026 AI mocap comparison](https://www.strayspark.studio/blog/ai-mocap-indie-developers-2026-comparison),
[Xsens on indie mocap's cleanup cost](https://www.xsens.com/resources/best-motion-capture-solutions-for-indie-game-developers-in-2026),
[Cascadeur's indie spotlights](https://cascadeur.com/blog/general/indie-game-spotlight-mutation),
[Blender Studio's DogWalk animations, exported to glTF](https://studio.blender.org/blog/animations-for-dogwalk/),
[MoCap Online on retargeting in Blender 5](https://mocaponline.com/blogs/mocap-news/best-animation-software-game-developers).

## Motions that suit robes

Long robes and full skirts only work with motions that suit them (R5.16's skirt chains follow the thighs, so a
high knee lifts the skirt with it). Anime games give long-dress characters shorter, lighter strides and a flatter
run; wuxia's qinggong is the light step that barely lifts the knees, the body floating between footfalls. So for
anything worn closed over the legs: **knees low, steps short, the hips level, the arms low or trailing**. The
max-speed run's high knees suit slit robes over trousers; the glide (R5.18) is the run for closed robes.

## The pieces

- `public/fig3d/clips.glb`: the library's clips on its own skeleton (`tools/blender/clips.py`), retargeted in the
  game by `src/ui/realtime/fig3d/clips.ts` (`retarget`, the library-to-humanoid `BONES` map).
- `tools/blender/base-clip.py`: plays a library clip on a base body, baked into an action on its J_Bip armature
  (the same retarget, by VRoid's names in `MAP`). Every authored clip that starts from a library clip starts here.
- `tools/blender/anim-<clip>.py` (from R5.17): builds one clip. Its keyed offsets are data at the top of the
  script: per bone, per frame, a turn in degrees about the world's axes (the body faces -Y in Blender; about X,
  under 0 leans back), plus the hips' place.
- `tools/blender/anim-read.py` (from R5.17): reads Jan's hand fixes from the live or saved Blender back into a
  script's data, as the difference from the scripted pose.
- `tools/blender/moves.py` (from R5.17): exports every authored clip with the J_Bip armature to
  `public/fig3d/moves.glb`. `clips.ts` loads it as a second source with a J_Bip-to-humanoid map.

## Making a clip, step by step

1. **The talk**: what it's for, the speed it's made for, which garments it must suit, and a reference (Jan's
   picture, a video, a game). Write down what the code does for that motion today, from `layer.ts`.
2. **The start**: bake the nearest library clip onto basebody-f with `base-clip.py`, or a held pose for a clip
   from scratch. Frame rate 30, the loop's first and last frame the same.
3. **The keys**: the script lays the offsets on, then bakes everything into one action named as the game calls it
   (`Rush_Loop`, `Glide_Loop`). Key only `J_Bip_C_Hips` (turn and place), `C_Spine`, `C_Chest`, `C_UpperChest`,
   `C_Neck`, `C_Head`, and each side's `Shoulder`, `UpperArm`, `LowerArm`, `Hand`, `UpperLeg`, `LowerLeg`, `Foot`,
   `ToeBase` and fingers. Never `J_Sec_*`, hair or skirt bones: they are springs, and R5.16's constraints drive the
   skirt chains off the thighs.
4. **In place**: take the hips' forward travel out (the game moves the figure), keep their bob and sway.
5. **Pace**: measure how fast a planted foot moves backward under the hips; that is the speed the clip is made
   for (`pace` in `GAITS`), so the feet don't slide.
6. **Look**: a frame strip from the side and from the game's camera, on both bases (the male too: same bones,
   other proportions, so check hands meet thighs and feet don't cross).
7. **Jan's pass**: open it in live Blender over the MCP; Jan grabs bones where it's wrong; `anim-read.py` folds the
   fixes into the script. Repeat 6 and 7 until Jan says yes.
8. **Into the game**: `moves.py`, then point the gait at the clip and delete the code that posed it.
9. **Check in the game**: the gallery, `?rt&fig3d&clip=<name>`, then dressed (`&face=80&tilt=80&span=2.2` with a
   garment on), then the duel at the clip's speed. Garments in Jan's order: the clip running first, then walk and
   stand.

## Rules

- A clip never stretches a bone (Jan dropped the longer arms, 2026-12-07). Reach comes from the shoulders and
  straight elbows.
- A clip can't shear the figure the way `layer.ts`'s slant does; a lean is made in the body, the feet kept under the
  weight so it doesn't look about to fall.
- Motion that follows something live (the floating sword, the stick) is a blend of keyed poses by a number, not a
  clip on a clock (R5.19).
- Headless scripts make the game's files; live Blender is the bench for looking and fixing.
