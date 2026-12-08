# Blender scripts (R5.6, the figure in 3D)

Run headless, never by hand in the app: `blender -b --factory-startup -P tools/blender/<script>.py`.

- `clips.py` cuts the clips a figure uses out of Quaternius's Universal Animation Library (CC0) into
  `public/fig3d/clips.glb` (the skeleton and 21 clips, 1.3 MB, committed).

The sources are not committed. They go in `art/source/3d/`:

- `ual/Universal Animation Library[Standard]/` : the free Standard tier from quaternius.com, unzipped.
- `ubc/Universal Base Characters[Standard]/` : the same, the base bodies (not used yet).
- `vroid/cultivator.vrm` : Jan's VRoid cultivator, exported from VRoid Hub (16 MB). The game reads a slimmed copy
  at `public/fig3d/cultivator.vrm` (4.2 MB, ignored by git), made by `tools/fig3d-slim.py` (R5.8, needs Pillow):
  `python tools/fig3d-slim.py art/source/3d/vroid/cultivator.vrm public/fig3d/cultivator.vrm` (pictures to 1024
  texels a side, the face's expressions dropped; `--keep-face` keeps them).
- `vroid/male.vrm`, `vroid/female.vrm` : Jan's two bases (VRoid Studio, 2026-12-05), whole bodies in VRoid's
  plain underclothes, exported with the body kept under the clothes. They become the game's
  `public/fig3d/male.vrm` and `female.vrm` (ignored by git) in two steps: `tools/fig3d-builds.py` adds the builds as
  shape keys (male: muscle, weight; female: muscle, weight, bust, hips; needs numpy), writing
  `vroid/<body>-built.vrm`, and `tools/fig3d-slim.py` slims that, keeping the body's shape keys:
  `python tools/fig3d-builds.py art/source/3d/vroid/male.vrm art/source/3d/vroid/male-built.vrm male`, then
  `python tools/fig3d-slim.py art/source/3d/vroid/male-built.vrm public/fig3d/male.vrm`.
- `vroid/command.blend` : the cultivator posed for R5.8's commanding hand: the sword-finger, and the actions
  `Command` (raise, point, hold) and `Strokes` (the four directions and the thrust), which the game's numbers
  (`FINGERS` and `STROKE` in `src/ui/realtime/fig3d/layer.ts`) were read from.

## Garments from Marvelous Designer (R5.8)

Jan sews outfits in Marvelous Designer from a reference sheet (a GPT turnaround: front, side and back, orthographic,
A-pose, the layers shown apart; `art/source/3d/garments/robe-01-reference.webp`), on the bases as avatars:
`art/source/3d/garments/avatars/female-apose.obj` and `male-apose.obj` (the skin and face, arms let down 42°, in cm,
y up). Each layer is exported as its own object (OBJ or FBX, thin, in cm, the avatar left out) with one material
per colour region (the body cloth, the trim, a panel). Back in Blender each layer is bound to the base's armature in
the same pose, the skin's weights carried over, and exported as a wardrobe piece; the game follows the bones from the
pose a piece was made in, so the A-pose needs no undoing. (R5.8 tried building garments by script and dropped it
as stiff tubes; scripted drafts came back on 2026-12-06 and made the bell dress, pink robe and black-and-gold robe,
while Marvelous Designer was dropped that morning and used again that evening for Robe 1, below.)

## Blender live (R5.8)

Blender can also be driven live from Claude Code through the Blender MCP (`blender-mcp`, run by `uvx`; its add-on
installed in Blender 5.3, which starts its server when Blender opens; telemetry off). It is the pose bench: a pose is
set and looked at in the open Blender, and Jan can grab a bone and fix it. Scripts that make a game file still run
headless, as above, so they replay the same.

## The sewing add-on (R5.8)

`tools/blender/sewing_addon/` is a Blender add-on for making garments the way Marvelous Designer does: flat panels
on a pattern board, edges paired as seams, each panel given a place round the avatar, then joined and draped as
Blender cloth that the seams pull shut. It is built on `sew.py` (its cloth presets, collider, pose and finish) and
loads it from the repo, reloading it when it changes.

Install it once by linking the folder into Blender's add-ons (no admin needed; edits in the repo show up on the next
Blender start), then tick **Sewing (cultivation game)** in Preferences > Add-ons:

```powershell
New-Item -ItemType Junction -Path "$env:APPDATA\Blender Foundation\Blender\5.3\scripts\addons\sewing_addon" -Target "$PWD\tools\blender\sewing_addon"
```

(Installed as a copy instead, from a zip of the folder, it needs the path to `sew.py` set in its preferences.)

The scene is set up as for `sew.py`: the base imported from its `.vrm` (copied to `.glb`, Blender's glTF importer),
the armature named `Base` and a mesh `Skin` with the skin alone (VRoid's underclothes deleted by material). Then, in
the sidebar (N), tab **Sewing**:

1. **Pose arms** lets the arms down into the A-pose (42°).
2. **Pattern board**: Rectangle, Trapezoid or T adds a flat panel beside the avatar, sized by the fields (seen face
   on in Front view, numpad 1). Shape it with Blender's own tools: move, add and subdivide its outline in Edit
   Mode. **Resolution** is the distance between the cloth's points; panels are filled to it when draped, or now
   with **Remesh** (to see it, or to pin points inside).
3. **Arrange**: each panel's **Place** (front, back, a side, a sleeve; "On the board" leaves it out), **Top at** (neck,
   shoulders, chest, waist, hips, then **Raise**), **Gap** from the skin, **Shift** round the body, **Radius** to wrap
   round a circle instead. Body panels wrap round the body row by row, keeping their size; sleeves wrap round the
   arm, the shoulder at the panel's inner end, their top and bottom edges meeting under the arm.
4. **Seams**: select the panels, Tab into Edit Mode with them together, select one run of outline edges on each (or
   two on one panel), **Sew**. Runs are sewn top to top (left to right for runs lying across); **Flip** in the list
   turns the second round. Seams are drawn in colour with their numbers, and follow a panel through Remesh.
5. **Pin**: select points in Edit Mode, **Pin** (the `pin` group): they stay where they were placed. An edge between
   two pinned corners is pinned all along (a waistband: pin the top edge).
6. **Drape**: pick the cloth (`sew.py`'s presets: silk, robe, stiff), frames, quality, sewing force. **Place** only
   builds the garment round the body; **Drape** builds it and lets it fall. The cloth keeps the flat pattern's
   size (its rest lengths come from the shape key `flat`). Self collision is off by default (panels can overlap
   while the seams pull them shut).
7. **Freeze** keeps the garment as it hangs at the current frame (scrub to pick one) and drops the sewing edges; a
   garment draped next falls over the frozen ones. Name each layer in **Garment** first.
8. **Export piece** calls `export_piece(obj)` from `sew.py` once it exists (rigging and the game export).

Headless test: `blender -b --factory-startup --python tools/blender/sewing_test.py -- art/source/3d/vroid/female.vrm
<out dir>` drapes a two-panel skirt (front and back sewn at the sides, the waist pinned) and prints PASS.

## Our own base body (2026-12-05, after R5.8's VRoid and MPFB bases were parked)

Jan models the base bodies himself in Blender, by hand, Claude answering questions and doing setup through the
Blender MCP. The female comes first; clothes wait until a body is rigged. The files are in the main checkout,
gitignored:

- `art/source/3d/base/female.blend`: the working file. Collection **Body** is ours. **Reference (never exported)**
  holds `Concept front` (the female manhua concept from `art/body-concepts/manhua-rework/comparison-v3.png`, cropped
  to `base/ref/female-front.png`, scaled so the figure stands 1.62 m with its feet on the floor, seen only in the
  orthographic views) and Wulong's Arcana body beside it at x = 1 m, scaled to the same height.
- **Arcana is for learning only.** Its VRM says commercial use Disallow, Redistribution_Prohibited and violent use
  Disallow, so neither it nor anything cut from it goes in the game. It's there to compare proportions and to study
  the body chapter of Wulong's video ("[Blender] 3D Character Modeling [Timelapse] [Arcana]", YouTube
  D4R8_UsavtE; the unedited recording is duXdjShJlD4). Its extracted body has no arms, only the hands.

Jan started the female by hand (2AM's "How to Make Beautiful 3D Bodies Like a Pro", YouTube NO7a5AUef7U, the
pelvis begun in `female.blend`) and then switched the same day to generating the bodies with AI: "paying for it
would be much better and more efficient not only for my time but for my money and effort". The hand-made start
stays in the file.

## Bodies from AI, garments sewn (2026-12-05)

Jan's calls: **two base bodies**, a male and a female, generated by AI, and **garments kept separate**, sewn on
them with the sewing add-on (`tools/blender/sewing_addon/` on `experimental/r5-8-figure`), each its own mesh on the
body's skeleton with the body's weights carried over. The bodies carry the builds as shape keys (muscle, weight,
bust, hips, proportions), as R5.8's `tools/fig3d-builds.py` did for VRoid's, and a garment takes the body's keys
within reach. Good enough to read at the fight's camera (a figure is about 50 px tall) is the bar; the portraits
are paintings and carry the detail.

1. **Turnaround (GPT, built-in image_gen).** `art/body-concepts/manhua-rework/turnaround-<female|male>-prompt.txt`,
   with `comparison-v3.png` attached: front, left, back and right of the concept's mannequin, A-pose at 45°, a gap
   between the arms and the body and between the thighs, flat light, no shadows. Saved as `turnaround-<body>.png`
   beside its prompt, then each view cut out on its own for the generator.
2. **3D (multi-view image to 3D).** A bake-off first: the same views through Tripo, Meshy and Hunyuan 3D (Hy3D
   3.6, 20 free generations a day on Tencent's site; it can't run locally on Jan's GTX 1650 with 4 GB), each on its
   free tier as a private test, judged on the arms and legs coming out clean, the shape against the concept, and the
   mesh. The winner makes the bodies for real on terms that allow a commercial game: Tripo's and Meshy's free tiers
   make a model public under non-commercial or attribution terms, so a paid month; Hunyuan's output terms to be
   read on its site first. The model goes in `art/source/3d/base/<body>/` (gitignored) as `basebody-f.glb` (or `-m`), with an FBX beside it
   as a backup; the turnaround it was made from is kept in `art/body-concepts/manhua-proportions/`. The Blender MCP
   can also call Tripo itself with Jan's key, set in the add-on's **Preferences** (Edit > Preferences > Add-ons >
   MCP for Blender), never the sidebar's scene field, which saves the key into the `.blend`.
3. **Rig.** Jan may have the generator rig it (Tripo and Meshy both auto-rig); its bones are then mapped onto the
   game's humanoid in the export. Otherwise by script in Blender: one skeleton for every body, its main bones named as VRoid names them
   (`J_Bip_C_Hips`, `J_Bip_L_UpperArm`, ...) so `src/ui/realtime/fig3d/clips.ts` and the wardrobe take it
   unchanged; fitted to the body, weighted automatically and fixed at the shoulders and hips; checked by playing
   one of `public/fig3d/clips.glb`'s clips in Blender. Tripo's own auto-rig is the fallback.
4. **Builds** as shape keys, then the VRM export (`tools/fig3d-vrm.py` on `experimental/r5-8-base-figure`, or the
   free VRM Add-on) for the game. R5.10 owns the game side.

**What the game needs** (from `src/content/enemies.ts` and `beasts.ts`, 2026-12-05): the two bodies; outfits for
the player's cultivator and the foes' tiers (rogue, small sect, great sect, sacred land, chosen of heaven), from the
six sheets in `art/source/3d/garments/designs/`; hair. Later, if R5.10 shows them in 3D: the 11 beasts (cave bat, stone-skin boar,
tide crab, karst python, reef ape, strait shark, Vast Wilds raider beast, ridge wolf, thunder deer, marsh
crocodile, stone ape), each with its own motions; the other races (Sea Clans, Half-bloods, Outer Demons, Ghosts);
props such as the flying sword.

## The female base body, `basebody-f` (2026-12-05)

Generated by Jan in Tripo from `art/body-concepts/manhua-proportions/basebody-f-*.png`, rigged there with its **VRM
1.0 Humanoid** preset: 55 bones with VRoid's names (`J_Bip_C_Hips` ... `J_Bip_L_Little3`, the eyes, a `Root`), so
the wardrobe's bone matching takes it as it is. Exported as GLB (skeleton, no animations) to
`art/source/3d/base/female/basebody-f.glb`, an FBX beside it in `basebody-f-fbx.zip`. As it came: 0.98 m tall,
18,112 triangles, the arms down in its rest pose, the surface a little bumpy under the normals it carries.

- `base-import.py` makes it ready: `blender -b --factory-startup -P tools/blender/base-import.py --
  art/source/3d/base/female/basebody-f.glb art/source/3d/base/female/basebody-f.blend 1.62`. The mesh welded by
  the importer with the export's normals kept (welding by hand drops them and shows the bumps; smoothing the bumps
  out of the shape was tried and doesn't take them away), 1.62 m with the feet on the floor, and the rest pose made
  a T-pose, as VRM rests and the game's clips assume. The T-pose is made **exactly reversible**: each vertex is put
  where the inverse of its blend of bone turns sends it, so the arms put back down give Tripo's body to a thousandth
  of a millimetre, its weights untouched. (Baking the T-pose forward squashed the shoulders, and smoothing the
  weights to hide it rounded them: Jan, "her shoulders are too rounded now", both dropped.) 9,135 vertices.
- `base-clip.py` plays a game clip on it, the way `clips.ts` retargets: `blender -b
  art/source/3d/base/female/basebody-f.blend -P tools/blender/base-clip.py -- public/fig3d/clips.glb Walk_Loop
  art/source/3d/base/female/basebody-f-walk.blend`. Walk_Loop walks clean: knees, hips and shoulders bend without
  collapsing (`basebody-f-walk.png` beside it). A fourth argument lays a posture over the clip: `elegant` (Jan:
  "make it stand more straighter? chest out more") stands her upright, the chest lifted, the shoulders back, the head
  level: `basebody-f-walk-elegant.blend`, on Walk_Formal_Loop. **`straight`** is the posture the
  bodies use (Jan, of elegant: "they are puffing their chests too much ... like literally straighten the posture.
  Not leaning back"): Tripo's rigs lean back (hips to neck 5.5 degrees on the female, 6.3 on the male), so the
  lean is measured on each body and turned forward over the spine, the neck turned back as much so the head is
  held as Tripo made it. `basebody-<f|m>-stand.blend` and `-walk.blend` are made with it. The clip `Stand` is
  standing still (Jan, on Tripo's view of her: "make it stand"): the posture, the arms hanging down at her sides, a little out, the elbows
  soft. Not Tripo's own arms (an A-pose, ~28 degrees out; `base-import.py` keeps their directions on the armature,
  `stand`): Jan, "i dont want their idle pose to be like an A pose". Lower than Tripo's, the shoulders square off
  a little with Tripo's weights; Jan saw it beside the collarbones dropped 6 and 12 degrees and kept it as it is
  ("tbh it looks good"). Drawing the shoulders back pinched the back and was dropped. Tried and dropped for the
  shoulders: the weights smoothed (rounded them), and refitted to a Corrective Smooth target (it moves them ~3 mm). A posture is Blender's only; the game would need the
  same turns in `clips.ts` (R5.10's).

## The male base body, `basebody-m` (2026-12-05)

The same way: Jan's turnaround (`art/body-concepts/manhua-proportions/basebody-m-*.png`), Tripo with the VRM 1.0
Humanoid rig (the same 55 VRoid-named bones), `art/source/3d/base/male/basebody-m.glb`. `base-import.py` at
**1.75 m** (8,806 vertices), then `Stand` and `Walk_Loop` (`basebody-m-stand.blend`, `basebody-m-walk.blend`,
`.png`). Both standing side by side: `art/source/3d/base/basebodies-stand.blend`, `.png`.

## Into the game: the VRMs (2026-12-05; VRM 1.0 since 2026-12-06)

**VRM 1.0 (2026-12-06).** Every body, garment and hairpiece is a VRM 1.0 now (`VRMC_vrm`, `VRMC_springBone`,
`VRMC_materials_mtoon`), and `tools/fig3d-vrm.py` needs no donor: `python tools/fig3d-vrm.py <in.glb> <out.vrm> [title]`
(an old command's donor argument is accepted and ignored). The exporters (`base-export.py`, `garment-export.py`,
`hair-export.py`) no longer turn the model round: it leaves Blender facing its front, which glTF makes +Z, VRM 1.0's
facing; an older -Z export is turned round by `fig3d-vrm.py` itself (found by the left arm lying on -X), so every glb
here still converts. Bones stay unturned at rest (our rule, not VRM 1.0's: the wardrobe's inverse binds, `shape.ts`
and `hair.ts` need it). Each spring chain gets a tail node 7 cm past its last bone (`..._end`): VRM 0 added that tail
by itself, VRM 1.0 only moves up to the last joint listed. springs.json may now give a collider a `tail` (a capsule)
and a spring a `center` bone. `node tools/vrm-parity.mjs <old VRM 0> <new VRM 1.0> ...` checks a rebuilt file against
the one it replaces in three-vrm (vertices, bones, colliders, MToon, and the springs after two seconds of the same
kick); every body, gown and hairstyle matched to float precision, apart from the outline colour of files the old
converter made before its ink-line fix. The map behind the move: the shared notes' `vrm1-migration-map.md`. Jan's VRoid
models (`vroid/*.vrm`, `public/fig3d/cultivator.vrm`, `female.vrm`, `male.vrm`) are retired from the game; `fig3d-builds.py`
and `fig3d-slim.py` were for them.

What follows is the VRM 0 story as it happened. `base-export.py` writes a body as a plain glb at rest, turned to face as VRM 0 and VRoid's models face (glTF -Z: the
game turns a VRM 0 round, so a body exported facing Blender's front stood with its back to the eye, its left and right
swapped, and its arms up on the idle); `tools/fig3d-vrm.py` (from `experimental/r5-8-base-figure`) makes it a VRM 0,
the humanoid map and MToon from one of Jan's VRoid models as the donor:

```
blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/base-export.py -- art/source/3d/base/female/basebody-f-export.glb
python tools/fig3d-vrm.py art/source/3d/base/female/basebody-f-export.glb public/fig3d/basebody-f.vrm basebody-f
```

(the male the same, `-m`, donor `vroid/male.vrm`). 54 humanoid bones each, about 1.2 MB (VRoid's cultivator, slimmed,
was 4.2), gitignored like every `public/fig3d/*.vrm`. Checked in the game with no code changed, by copying one over
this worktree's `public/fig3d/cultivator.vrm` (the one model every fighter loads): R5.6's stage (`?rt&fig3d`) plays
the idle and the walk on it facing the eye, and the duel (`?rt&f3d`) stands her with her floating sword. The game
taking the two bodies by name, and the builds, are R5.10's (`src/ui/realtime/` is theirs).

Next: the builds as shape keys.

## Hair, built by script (2026-12-05)

Jan's calls: the **half-up bun** first (the upper hair gathered to a coiled bun on the crown, held by a long gold pin
with a jade bead; the rest hanging down the back to the hips; two loose locks each side of the face), on the female
first, **built in Blender by Claude** rather than generated in Tripo ("if it looks decent then you can keep doing it.
if not then tripo"), then "Bigger bun". Nothing is sculpted: `hair-build.py` casts every lock onto the head from
inside it, so one style fits any body, and a style is an entry in its `STYLES`.

- **One solid mass, not loose locks.** Tubes laid over a cap (three tries) read as bowl-cut bangs and then as petals,
  and crossed each other in jagged shards. Anime-style game hair is a monolithic mesh with clumps shaped into it
  (CHARM, arXiv 2509.21114; 80.lv's game hair techniques), so the gathered hair is one shell from the hairline to the
  bun's rim, a soft ridge every clump with grooves running into the bun, and the long hair one thick sheet, clumped
  the same way, ending in the clumps' points, the middle longest. Loose ribbons only at the temples. About 7k
  triangles, 3,590 vertices; plain materials by region for now (`HalfUpBun_HAIR`, `_Pin_ACC`, `_Jade_ACC`).
- **Rig.** Everything on `J_Bip_C_Head` but the long hair: five chains of five bones under the head,
  `J_Sec_Hair1` (the middle) to `J_Sec_Hair5`, numbered as VRoid numbers them (outwards, the body's left first). A
  vertex takes the two chains either side of it and the two bones round it, blended at the joints.
- **Hanging.** `base-clip.py` leaves the chains as the head holds them, so the hair swings stiffly with the head; with
  the `straight` posture the head comes ~6 cm forward and the ends went into the hips. `hair-hang.py` settles each
  chain every frame as spring bones would: falling from the head down the back, each joint pushed **backwards** off
  whatever is in front of it (the back, the seat, an arm swung behind) to 36 mm. (Pushing along the nearest normal
  shoved the outer chains sideways off the shoulders and down into the arms.)
- **Checked.** `hair-check.py` tests every hair vertex against the posed body every frame (inside by ray parity:
  Tripo's mesh has faces turned the wrong way round the temples, so the nearest normal alone gave false hits). Stand
  (straight): clear. Walk_Loop (straight): nothing outside the hair pokes through; a few vertices of the long hair's
  hidden inner face graze the shoulder blades by up to ~4 mm on two frames. The hairline meets the skin by design.

```
blender -b art/source/3d/base/female/basebody-f-hair.blend -P tools/blender/hair-build.py -- half-up-bun art/source/3d/base/female/basebody-f-hair.blend
blender -b art/source/3d/base/female/basebody-f-hair.blend -P tools/blender/base-clip.py -- public/fig3d/clips.glb Walk_Loop art/source/3d/base/female/basebody-f-hair-walk.blend straight
blender -b art/source/3d/base/female/basebody-f-hair-walk.blend -P tools/blender/hair-hang.py
blender -b art/source/3d/base/female/basebody-f-hair-walk.blend -P tools/blender/hair-check.py
```

(`basebody-f-hair.blend` starts as a copy of `basebody-f.blend`; the build replaces the hair and its chains each run.)

**Export.** `hair-export.py` writes the hair alone on the body's skeleton (a wardrobe piece) or, with `body`, the
body wearing it, plus `<out>.springs.json`: the chains as spring bones and 19 sphere colliders fitted to the body
(head, neck, back, seat, arms, thighs). `fig3d-vrm.py` now writes those into the VRM 0's `secondaryAnimation` when
the json lies beside the glb (stiffness 0.6, gravity 0.4, drag 0.4: VRoid's hair, softer and heavier to hang).

```
blender -b art/source/3d/base/female/basebody-f-hair.blend -P tools/blender/hair-export.py -- art/source/3d/base/female/hair-half-up-bun-f-export.glb
python tools/fig3d-vrm.py art/source/3d/base/female/hair-half-up-bun-f-export.glb public/fig3d/hair-half-up-bun-f.vrm hair-half-up-bun-f
```

`public/fig3d/hair-half-up-bun-f.vrm` (the piece, 223 KB) and `basebody-f-half-up-bun.vrm` (the body wearing it,
1.3 MB), gitignored like every VRM there.

**Then Tripo (2026-12-05, Jan's call).** Jan, of the scripted bun in the game: "it looks bad". He started a hand-made
one (`art/source/3d/base/female/hair-hand.blend`: curve locks with a lens profile and a taper, his reference beside
her) and then settled it: "for the hair i think ill just get tripo to do it. With how small the characters are on the
screen theres no point trying too hard making it. Its fine if its rigid tbh. Especially for short hair. and for the
long ones, we can add like one or two bones to big chunks and make it move with movement". So: hair is generated in
Tripo, fitted to the head and weighted to `J_Bip_C_Head`, rigid; a long style gets one or two bones on each big
chunk. `hair-check.py`, `hair-hang.py` and `hair-export.py` take any mesh named `Hair` on a base body's skeleton, so
they serve Tripo's hair too; `hair-build.py` and its half-up bun stay as a fallback.

### hair1, Tripo's high ponytail (2026-12-06)

Jan's first Tripo hair (`art/source/3d/base/hair/hair1.glb`, from his Downloads: a high ponytail with long locks at
the face, ~1M triangles, untextured, 1 m tall, facing -Y as the bodies do). On basebody-f:

1. `hair-fit.py`: Decimate to 16k triangles; a search over scale and height for the cap's inside sitting just off
   the scalp; every vertex inside the head pushed out, the push spread so strands bend; a dark scalp layer under it
   (the head's skin above the hairline, 2 mm off) so gaps between Tripo's locks show hair. Rigid on the head.
2. Jan adjusted it by hand in Blender (wider, 1.33 across; his version kept as `basebody-f-hair1-jan.blend`).
3. `hair-clear.py`: the same push-out over the whole body (his wider locks went through the collarbones and the
   shoulders), run twice: ~1,400 vertices inside the body at rest down to a handful.
4. `hair-chunks.py`: two bones on each big hanging chunk (Jan's call): the ponytail and long back hair
   (`J_Sec_Hair1`), the long locks either side of the face (`2` her left, `3` her right). The rest on the head.
5. `hair-hang.py` (chains in front now pushed forward off the chest), `hair-check.py`: Stand clear; Walk_Loop clean
   to look at, the check still counting hidden inner faces of the back hair inside the back on a few frames.
6. `hair-export.py` + `fig3d-vrm.py`: `public/fig3d/hair1-f.vrm` (the piece, 469 KB, material `Hair1_HAIR`) and
   `basebody-f-hair1.vrm` (the body wearing it, 1.6 MB).

```
blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/hair-fit.py -- art/source/3d/base/hair/hair1.glb Hair1 art/source/3d/base/female/basebody-f-hair1.blend 16000
blender -b art/source/3d/base/female/basebody-f-hair1.blend -P tools/blender/hair-clear.py
blender -b art/source/3d/base/female/basebody-f-hair1.blend -P tools/blender/hair-chunks.py
```

Left: the locks at the face pressed flat on the base of the neck read as a thin dark collar; the thinnest strands
broke into bits in the Decimate.
Jan in the duel (2026-12-06): "the hair should stream back by A LOT more. especially the back chunks. also, the bones
for the two lockes in front dont even show so its irrelevant". So `hair-chunks.py` gives bones to the back chunk only
(`1,2,3` as its second argument brings the face locks back), and `fig3d-vrm.py`'s springs are soft: stiffness 0.12,
gravity 0.08, drag 0.12 (from 0.6, 0.4, 0.4), so the hair trails a figure that moves. The fight's figures went to
224 px tall and the slider to 1024 ("increase the res even more", "increase the slider way more").

Then (same day): "maybe give it an inherent bend backwards?", "why does it still look so small and pixelly", "the hair
is pink in the duel". `hair-bend.py` turns the back chunk's bones back (25 then 20 degrees) and bakes that as the
hair's rest, so the springs hold it streamed back (`basebody-f-hair1-unbent.blend` is before). The pink was VRoid's:
`fig3d-vrm.py` copied the donor hair's MToon whole, its pink glow (`_EmissionColor`) and teal line with it; both are
now ours (no glow, an ink line). The pixels were the fight's own: R5.6 draws a figure hard-edged (no anti-aliasing)
and scales it unsmoothed, a Dead Cells look for a small figure; at 224 px and up the figure is drawn anti-aliased and
scaled down smoothly with mipmaps (`figurePicture.ts`, `layer.ts`). How big she stands is `FIG_SIZE` (0.8).

**Hair in two pieces (2026-12-06, Jan's call).** A ponytail's chain starting at its tie (Jan: "The bones should start
from the pony tail") can't be weighted cleanly on Tripo's hair: it comes as one welded mesh, so a hard split of the
tail tore it, and weights faded by distance from the scalp stretched a web between the tail and the head when it bent
(two tries; `hair-chunks.py` keeps the tie root and the faded weights). Games build hair in parts for this reason.
So Jan generates two pieces in Tripo: the scalp and bangs (with the tie) as one, rigid on the head, and the back
part (the ponytail) as another, wholly on its own chain from the tie. The push-out (`hair-clear.py`) is what laid
locks flat on the skin ("why is it doing that sticky shit to the body"); a separate tail hangs off the back on its
own and needs far less of it.

Jan's hair1 in parts (2026-12-06, `art/source/3d/base/hair/hair1-parts.fbx`: Tripo's 17 parts in hair1's own space;
part 1 the scalp, bangs and tie, 8 and 9 the locks at the face, the rest the ponytail):

```
blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/hair-fit.py -- art/source/3d/base/hair/hair1-parts.fbx Hair1 art/source/3d/base/female/basebody-f-hair1p.blend 16000 --fit 0.678,-0.01,0.042,1.02,1.33 --tail 0,2,3,4,5,6,7,10,11,12,13,14,15,16
blender -b art/source/3d/base/female/basebody-f-hair1p.blend -P tools/blender/hair-chunks.py
blender -b art/source/3d/base/female/basebody-f-hair1p.blend -P tools/blender/hair-bend.py -- 25 20
blender -b art/source/3d/base/female/basebody-f-hair1p.blend -P tools/blender/hair-clear.py
```

The push-outs leave a ponytail of its own alone, and the body's clear runs after the bend: run before it, they
flattened the tail's strands that sat inside her back, and the bend carried the flattened bit out as a slab (Jan:
"why is it doing that weird stuff? isnt it a separate mass now?").

The fit is hair1's (the search's, then Jan's widening by hand), the parts being in the same space. The tail swings
whole from the tie, no web. Exported over `public/fig3d/hair1-f.vrm` and `basebody-f-hair1.vrm`.

Trimmed by hand in the live Blender (Jan: "can you completely tear this part off? its not even connected anymore"):
the scalp piece's lowest strands, hanging behind her neck and pressed flat on her upper back by the push-out, cut
off (the scalp part's vertices below 1.46 m and behind the head's middle, and what joins them below 1.48 m; never
the locks at the face, which reach back over the shoulders). `basebody-f-hair1p-before-cut.blend` is before.
Re-running the steps above brings the strands back.

**The hair's motion is the fight's own (2026-12-06).** Jan: "the hair shouldnt be able to flop down. it should only be
able to flop up. and even only to a certain limit", "add an x range of motion as a cone. maybe like 20 degrees left
and 20 degrees right", "it also shouldnt be able to turn". VRM 0 spring bones have no limits, so `hair-export.py` no
longer writes them (`springs` brings them back) and `src/ui/realtime/fig3d/hair.ts` turns any `J_Sec_Hair` chain each
pose: lifted back from its rest (already bent back) with the figure's speed, all of it at a sprint or in the air, up
to 46 degrees and never below rest; swung against a turn, at most 20 degrees either way; never twisted. Numbers in
`HAIR`. Why VRM and not a plain glb: a VRM is a glb with a humanoid bone map (the clips play through it), MToon and
springs on top; only the map is needed now, and the game's loader reads VRM.

### hair2 and hair3 (2026-12-06, Jan's Tripo parts: `art/source/3d/base/hair/hair2-parts.fbx`, `hair3-parts.fbx`)

```
blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/hair-fit.py -- art/source/3d/base/hair/hair2-parts.fbx Hair2 art/source/3d/base/female/basebody-f-hair2.blend 16000 --tail 0 --drop 3 --fit 0.678,0,0.03,0.965
blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/hair-fit.py -- art/source/3d/base/hair/hair3-parts.fbx Hair3 art/source/3d/base/female/basebody-f-hair3.blend 16000 --tail 1,2,3,4
```

then `hair-chunks.py`, `hair-bend.py -- 25 20`, `hair-clear.py` on each. hair2: a scalp with a side-swept fringe and two
side buns (rigid), the long back hair (part 0) on its chain from its top behind the head; part 3 was a flat plate in
front of the face (`--drop`). Its search fit landed at the edge of its range (0.42, the hair sitting small under a
helmet of the scalp layer), so it takes hair1's scale, its top just over the head. hair3: wide wavy side locks fused
into the scalp (part 0), the back layers (1 to 4) on the chain; the search fit holds. Its side locks hang to the
thighs, rigid, and the push-out presses bits of them on her chest: they want to come off the scalp as parts of their
own. A tail's chain now starts at the top of its own parts, a ponytail's tie or the back of the head.

### A new body under finished hair (2026-12-06)

The body-modelling session swapped basebody-f for a new Tripo body (same 55 bones, 1.62 m; the head the same width
and top, the face 6 mm further forward, the head bone 1.3 cm higher; the old body and the hair made on it are in
`art/source/3d/base/female/v1/`). Refitting from the Tripo parts would lose the hand edits (hair1p's trimmed patch), so
`hair-move.py` carries the finished `Hair` mesh, as it is, and its J_Sec_Hair chains (bend and all) onto a copy of the
new body; `hair-clear.py` then pushes it off the new skin. Run again after any reshaping of the body:

```
blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/hair-move.py -- <abs path>/v1/basebody-f-hair2.blend <abs path>/basebody-f-hair2.blend
blender -b art/source/3d/base/female/basebody-f-hair2.blend -P tools/blender/hair-clear.py
```

(the paths absolute: Blender reads a relative one against its own folder), then `hair-export.py` and `fig3d-vrm.py`,
with and without `body`, as above.

### hair3 again (2026-12-06, Jan's re-split: `art/source/3d/base/hair/hair3-parts.glb`)

Four parts now: the long back hair (0), the side locks (1, 3) and the scalp (2). Fitted to the new body (search fit
0.843). The side locks hang free of the scalp but still straight down through her chest (Tripo made them for a flatter
one), and the push-out flattened them onto it. So `hair-swing.py` turns each long rigid lock whole about its top,
forward and out, by the least angle that clears the body (15 and 18 degrees forward, a few out), before
`hair-clear.py`; the locks keep their shape. They stay rigid on the head.

```
blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/hair-fit.py -- art/source/3d/base/hair/hair3-parts.glb Hair3 art/source/3d/base/female/basebody-f-hair3.blend 16000 --tail 0
blender -b art/source/3d/base/female/basebody-f-hair3.blend -P tools/blender/hair-chunks.py
blender -b art/source/3d/base/female/basebody-f-hair3.blend -P tools/blender/hair-bend.py -- 25 20
blender -b art/source/3d/base/female/basebody-f-hair3.blend -P tools/blender/hair-swing.py
blender -b art/source/3d/base/female/basebody-f-hair3.blend -P tools/blender/hair-clear.py
```

(the first split, side locks fused into the scalp, is `basebody-f-hair3-split1.blend` and `v1/`)

## Thicker, and the resolution (2026-12-05)

Jan, at fight size: "shes also too thin tbh". `base-build.py` pushes the skin out along the export's smooth normals
by an amount per bone, blended by the skin weights (`thicker`: thighs 12 mm, upper arms 8, hips 9, the waist and
chest 4 to 6, neck 4; head, hands and feet not at all), as a shape key or baked in. Shown at x1, x1.6 and x2.5,
Jan took x1, baked into the female after `base-import.py`:
`blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/base-build.py -- art/source/3d/base/female/basebody-f.blend thicker 1`,
then her Stand, Walk_Loop and VRM made again. At 56 px a pixel is ~3 cm of her, so even 19 mm hardly shows; the
fight's figure resolution (`FIG_RES.px` in `src/ui/realtime/fig3d/layer.ts`, the "3D figure ... px tall" slider)
went from 56 to 112 at Jan's word ("increase the resolution"). Making her bigger on screen (`FIG_SIZE`) was tried
and left at 0.8: Jan would rather change the arena.

## basebody-f, take two: generated in a T-pose (2026-12-06)

Jan made two more females in Tripo, both in a T-pose (arms 3 to 5 degrees below level; "the A pose was one of the
reasons why it was weird"), `art/source/3d/base/female/basebody-f2.glb` and `basebody-f3.glb`. Through the same
pipeline beside the first: f3's mesh is smooth in itself, with no normal map (its median bend between faces 7.1
degrees against 9.5 and 11; the face 6.4 against 17; 51 bad edges against ~190), where f and f2 are bumpy meshes
smoothed by a baked normal map. f2's face is noisy. The cost is ~19% more triangles (21,597). With the arms down,
f3 creases a little where the armpit meets the chest (weights made for a T-pose); all three walk clean. Jan took
f3: it is now `basebody-f.blend` (`base-import.py` on `basebody-f3.glb`, then `thicker` x1 baked, then Stand,
Walk_Loop and the VRM, 609 KB), the first kept in `female/v1/`. Then Jan sculpts it a little in its T-pose rest
(Sculpt Mode on `Body`, no Dyntopo or remesh, which would throw the weights away); after that, only the steps
downstream of `base-import.py` are run again (it would overwrite the sculpt).

**basebody-m, take two** (the same day): Jan's new male from Tripo, again without the normal-map bake
(`male/basebody-m2.glb`), in an A-pose with the arms ~73 degrees down. Smooth like f3 (median bend 8.0 against 11.8,
the face 8.1 against 17) with a clean manhua face; 10,608 vertices; 399 open edges, almost all on the head (he is in
16 pieces: small shells there, not tears). The neck's two muscles stand out as sharp ridges. It is now
`basebody-m.blend` (`base-import.py` at 1.75 m, no thickening), Stand and Walk_Loop with `straight` (he leaned 5.5
degrees), the VRM 596 KB; the first male kept in `male/v1/`.

**basebody-m, take three** (2026-12-07): take two's T-pose rest bulged: flaps down the sides of the ribcage and a lump
on the right shoulder (seen on the T-pose measure sheet, `art/body-concepts/manhua-rework/tpose-lines-v1/`). Tripo's
mesh was clean with the arms down; the bulges came from `base-import.py`'s inverse-skinning T, where Tripo's weights
tie the chest sides ~45% to the upper arm. Two weight fixes (fading the upper arm off the torso) didn't land; the
usual conversion (`base-tpose-smooth.py`: the arms posed up with Preserve Volume and a Corrective Smooth, applied)
made a clean T but softened the chest with the arms down, with a crease under one pec. So Jan made him again in
Tripo with its **T-pose** option on, as the female was made (`male/basebody-m3.glb`, 11,028 vertices, the arms 3
degrees below level): `base-import.py` at 1.75 m, then Stand and Walk_Loop with `straight`, `base-export.py` and
`fig3d-vrm.py` (616 KB). Clean in the T, standing, walking and on the male's Rush_Loop; a little leaner than take two.
Take two is kept in `male/v2/` (its blend, the smoothed `basebody-m-tfix.blend`, and its VRM). **Generate bases in a
T-pose**: an A-pose base can't give both a clean T rest and its own arms-down shape from Tripo's weights.

Next: the other builds as shape keys (muscle, weight, bust, hips).

## Archived: the white dress and the bell-sleeve dress (2026-12-07)

Set aside by Jan on 2026-12-07, with Robe 1: their sections, scripts and how to bring them back are in
`tools/blender/archive/README.md`. The black-and-gold robe below drew on the bell dress's lessons (`garment_lib.py`
was lifted from its draft).

## The black-and-gold robe (2026-12-06): drafted in the blueprint's pose, painted from it, sprung

Jan's second garment, the first on a blueprint drawn on her own underlays: a black robe with an off-shoulder neckline
under a wide gold band (straight across the back, over the upper arms, two crossed lapels in front), a gold-embroidered
waistband, wide bell sleeves with gold cuffs, a full gathered floor-length skirt open in a real slit down the front from
the thigh (z 0.81, her right of centre; her legs show and step through it: no underskirt, Jan's call), peonies and gold borders. Geometry: band, lapels, waistband,
slit, rolled hem and cuff edges. Texture: the embroidery, peonies, lattice panels and gold lines.

    blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/garment-draft-black-gold-robe.py -- \
      art/source/3d/garments/black-gold-robe/black-gold-robe-draft.blend art/source/3d/garments/black-gold-robe
    py -3 -I tools/blender/garment-compare.py art/source/3d/garments/black-gold-robe front,left,back,right
    blender -b art/source/3d/garments/black-gold-robe/black-gold-robe-draft.blend -P tools/blender/garment-texture.py -- \
      art/source/3d/garments/black-gold-robe art/source/3d/garments/black-gold-robe/black-gold-robe-textured.blend
    blender -b art/source/3d/garments/black-gold-robe/black-gold-robe-textured.blend -P tools/blender/garment-springs-black-gold.py -- \
      art/source/3d/garments/black-gold-robe/black-gold-robe.blend BlackGoldRobe
    blender -b art/source/3d/garments/black-gold-robe/black-gold-robe.blend -P tools/blender/base-clip.py -- \
      public/fig3d/clips.glb Walk_Loop art/source/3d/garments/black-gold-robe/black-gold-robe-Walk_Loop.blend straight
    blender -b art/source/3d/garments/black-gold-robe/black-gold-robe-Walk_Loop.blend -P tools/blender/garment-spring-check.py -- \
      art/source/3d/garments/black-gold-robe walk 0,8,16,24
    blender -b art/source/3d/garments/black-gold-robe/black-gold-robe.blend -P tools/blender/garment-export.py -- \
      art/source/3d/garments/black-gold-robe/black-gold-robe-export.glb            # add `body` for her wearing it
    py -3 -I tools/fig3d-vrm.py art/source/3d/garments/black-gold-robe/black-gold-robe-export.glb \
      public/fig3d/black-gold-robe.vrm black-gold-robe

- **`garment_lib.py`**: the drafts' shared parts, lifted from the bell dress (which keeps its own copy): the body's
  skin as BVH trees by bone, sections and convex hulls, ring smoothing, quad grids with UVs, the blueprint pose and
  camera, weights carried from the skin and `unpose` (back to rest through the inverse of each vertex's blend).
- **`garment-draft-black-gold-robe.py`**: every part built on the body posed as the blueprint (arms 18/16/14 degrees
  out), then weighted from the posed skin and carried back to the T-pose rest; posing the arms down again gives the
  built shape exactly. Bodice: her trunk's hulls (her waist kept), taking the upper arms in above the armpits
  (off the shoulder); waistband a straight band; skirt gathered, falling straight over the hips, flaring to an
  elliptic hem, split down the front where the blueprint's `front-open.png` marks the opening (its centre and width
  row by row; the two front panels lapped 1.2 cm above it, parting over 6 cm); bells as rings round the posed arm line, fitted at the top,
  opening to an elliptic rim slanting down toward the body and back, pushed (smoothly) off the skirt; band and lapels
  laid over everything last, the band first, the lapels over its ends, the surface under them smoothed so they never
  step where parts end. Each bell is split at the front from the elbow down (its grid's seam left open, the edges
  meeting at rest) for the forearm to come out (Jan). Pictures through the blueprint's camera in `checks/` (red skin, look, flat outline and parts).
- **`garment-compare.py`**: the blueprint and our flat renders pixel for pixel (no scaling): outline and solid-gold
  IoU, widths every 40 px in cm with each edge, `compare-{outline,gold,blend}.png`; also writes the blueprint's dress
  masks (small holes filled) for the texture. A `<view>-open.png` beside the blueprint marks openings it paints over
  (the slit's inside, ghost-mannequin style): not dress, and the outline is scored outside them.
  Fit: outline IoU front 0.960, left 0.944, back 0.962, right 0.905 (the GPT views disagree among themselves a little).
- **`garment-texture.py`**: the four views projected onto the posed robe and baked into each part's UVs (one PNG per
  part, ~1 mm a texel on the hem), each texel from the view facing it squarest (facing^8), never where something else
  is in front, never outside the blueprint's mask; the skirt takes gold only from the front view (gold seen from the
  sides is the blueprint's wider sleeves); a clean border tile (one period of the hem's motif, found by autocorrelation)
  laid along the hem and the cuffs, the strip above each cuff kept plain.
- **`garment-springs-black-gold.py`**: 16 skirt chains of 6 bones from the hips (the slit between the first and the last) and 4
  chains of 3 in each bell hung from the upper arm (`J_Sec_<Name>_*`), the bell's slit between its first and last
  chain, the bell below the elbow on them and the upper arm only (never the forearm); the loose cloth weighted onto
  them; 35 collider
  spheres; stored on the armature as `springs`, written by `garment-export.py` as `<glb>.springs.json`, which
  `fig3d-vrm.py` turns into `secondaryAnimation` (the hair branch's reader, with per-group colliders and hit radius).
  Skirt: stiffness 2.0, gravity 0.05, drag 0.4, hit 0.04; bells: 1.0, 0.2, 0.5, 0.03.
- **Running first** (Jan, 2026-12-06: the robe looked good walking, but the legs came out the back running): the
  checks run `Sprint_Loop` and `Jog_Fwd_Loop` before the walk and stand, and print where the legs come through
  (front, back or side, by height). The robe running: 131-376 leg vertices through the sprint's frames (the knee
  through the front panel 0.6-0.9 m up, the kicked heel through the back 0.3-0.4 m up), more in the jog. Tried and
  dropped: part of the skirt following the thighs (`LEG_SHARE` 0.4: worse, the thigh drags the cloth into the leg);
  24 chains (little better at the back, worse in front). Open: a bigger hit radius on the skirt's joints, or VRM 1.0's
  capsule colliders (the whole thigh and shin, not points along them).
  Variants (`garment-springs-black-gold.py ... <out> <Name> legs|colliders`, Jan: "try all of them and let me see each one"), on
  the raw sprint: `legs` (VRoid's way, the skirt weighted to the nearer leg, the springs keeping a third of the hem):
  worse, the knee flings the front far forward and the trailing leg comes out the back (the cloth between the legs
  is split between them); `colliders` (the skirt's joints 7 cm off the legs, a second row of spheres inside each leg):
  about the same as the current robe, a little better from behind. VRMs: `public/fig3d/basebody-f-black-gold-robe-
  {legs,colliders}.vrm`.
- **`garment-spring-check.py`**: VRM 0's spring update run over a clip (three loops to settle), keyed, then the leg
  and hip skin outside the skirt counted (the slit's direction apart) and red-skin pictures. Walk_Loop: 0 vertices through
  at frames 0, 8, 16, 24 (the leg steps out through the slit; the giant foot sphere flings the slit's edge panel out
  in front on the stride); Stand 0. `bend` (on the Stand file): both forearms
  raised forward to level come out through the bells' slits, the bells hanging on.
- **In the game** (the R5.6 gallery, `?rt&fig3d`, her wearing it as `cultivator.vrm`): the springs must be reset
  after `VRMUtils.rotateVRM0` (`vrm.springBoneManager?.reset()` once the model is placed). three-vrm keeps the
  springs' tails from before the 180-degree turn, so every skirt chain starts mirrored across her body and the big
  leg spheres trap it there (the skirt swept to one side). With the reset she stands right; on the game's Walk_Loop
  the skirt swings wide and the slit opens on the stride. The two chains at the slit are their own spring group,
  kept off the hips and thighs only (the foot spheres flung them up in front); the skirt keeps off no arm (the clip
  starting from the T-pose swung the hands' spheres through it). The game's Idle_Loop is a wide stance with the feet
  past the hem: the big spheres tent the hem over each foot and the slit gapes (open: Jan's call).
- Checked in three-vrm 3.6.1 (the game's): `basebody-f-black-gold-robe.vrm` loads, 120 spring joints, textures and
  MToon right, the skirt swings with the legs. The VRMs are 5.4 MB (piece) and 6 MB (her wearing it), mostly the PNGs.

## The black-and-gold robe, Jan's cleanup (2026-12-07): a hand edit carried back and rigged again

Jan widened the front slit and smoothed the robe by hand in Sculpt Mode (Elastic Grab, Smooth), on
`black-gold-robe.blend`, the rigged file, not the textured one it is made from. Only vertices moved (13,995 of 20,354,
2 mm on average, 3.7 cm at most), so the edit was carried back to the parts and the rig run again:

    blender -b <textured before.blend> -P tools/blender/garment-carry-edit.py -- <rigged before.blend> \
      <rigged edited.blend> BlackGoldRobe art/source/3d/garments/black-gold-robe/black-gold-robe-textured.blend
    blender -b .../black-gold-robe-textured.blend -P tools/blender/garment-springs-black-gold.py -- .../black-gold-robe.blend BlackGoldRobe
    blender -b .../black-gold-robe.blend -P tools/blender/garment-moves-clip.py -- \
      art/source/3d/base/anim/rush-f.blend Rush_Loop .../black-gold-robe-Rush_Loop.blend        (and Run_Loop)
    blender -b .../black-gold-robe-Rush_Loop.blend -P tools/blender/garment-spring-check.py -- \
      art/source/3d/garments/black-gold-robe/work rush 0,6,12,18
    (then garment-export.py, with and without `body`, and fig3d-vrm.py, as above)

- **`garment-carry-edit.py`**: the rig joins the parts in order, so each part is one block of the joined mesh's
  vertices; it finds each block by matching the unedited rigged file against the parts and writes the edited
  positions into them. It refuses an edit that changed the vertex count: that mesh is rigged anew instead.
- **`garment-moves-clip.py`**: puts a Blender-made clip (`Rush_Loop`, `Run_Loop` in `anim-rush.py`'s
  `rush-f.blend`) on a garment's file for `garment-spring-check.py`; `base-clip.py` reads only the library's
  `clips.glb`.
- Before and after (blueprint pose, red skin): the slit opens higher and wider; the poke count, noisy but comparable,
  went from 2,377 to 1,978 arms down and 910 to 480 at rest, all of it on the sleeves and bodice. The bells' ragged
  outer edges are still there.
- In motion (the new and the old robe on the same clips): the same to a vertex. `Rush_Loop` and `Run_Loop` 300-440 leg
  vertices through (the trailing shin and foot out the back 0.3-0.6 m up, the knee out the front 0.4-0.8 m) besides
  the leg out through the slit, which is what the slit is for; `Jog_Fwd_Loop` 433; `Idle_Loop` and `Walk_Loop` 0.
  Smoothing and a wider slit leave the run's problem where it was: it is the skirt's rig (R5.20), not its shape.
  Jan: finished for now; the run waits for R5.20's baked skirt bones (no back slit, offered again and declined).
- Her body in the black-and-gold, pink and red gown files is today's `basebody-f.blend` to the vertex and bone
  (checked 2026-12-07: its 12-06 20:05 save changed nothing since the 14:30 one all three were fitted on).
- Both VRMs in three-vrm against the old: materials, bones, colliders and spring joints identical; vertices up to
  3.1 cm (the edit), the springs 1.2 cm apart after a kick. The old VRMs and every file before the edit are in
  `work/backups/`.

Lessons:
- Ask which file a hand edit goes in, and check the timestamps after: Jan was told the textured file and saved the
  rigged one. Either works if only vertices moved.
- A grid-built garment (the scripted drafts) keeps its rig script only while every vertex stays: the rig reads the
  skirt and sleeves as rows and columns by vertex order and UVs. Moving, smoothing and sculpting are safe; adding,
  deleting, merging, remeshing or re-unwrapping are not (rig the result as a new mesh, as Tripo garments are).
- Reading objects from another .blend into a file (`bpy.data.libraries.load`) brings their materials along, and
  removing the objects leaves them saved in the file: the next rig named its materials `..._CLOTH.002`. Purge orphans
  before saving (`garment-carry-edit.py` does). `node tools/vrm-parity.mjs` caught it (`mtoon: 99`, a material
  missing by name).

## The pink robe (2026-12-06): layers, petal sleeves with a lining, a coat riding the skirt's springs

Jan's third garment, on a blueprint drawn on her underlays: a high-waisted ruqun-style ensemble. Inside out: a pink
inner layer under the collar's V, a cream chest wrap edged in raspberry, a grey-teal sash with a raspberry stripe, a
full gathered raspberry skirt to the floor, an open pink coat to the floor with grey-teal fronts and a low stand collar
(the back closed and plain, the sash under the coat: Jan's calls, though the blueprint's back shows otherwise), and
huge petal sleeves with a teal band round the upper arm and a dark plum lining. Geometry: the layers, trims as material
strips, the sash, the lining shell. Texture: the peonies and diamonds, as decals (`garment-decals.py`, below).

    blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/garment-draft-pink-robe.py -- \
      art/source/3d/garments/pink-robe/pink-robe-draft.blend art/source/3d/garments/pink-robe
    py -3 -I tools/blender/garment-compare.py art/source/3d/garments/pink-robe front,left,back
    blender -b art/source/3d/garments/pink-robe/pink-robe-draft.blend -P tools/blender/garment-decals.py -- \
      art/source/3d/garments/pink-robe art/source/3d/garments/pink-robe/pink-robe-textured.blend
    blender -b art/source/3d/garments/pink-robe/pink-robe-textured.blend -P tools/blender/garment-springs.py -- \
      art/source/3d/garments/pink-robe/pink-robe.blend PinkRobe ride=Coat copy=LiningL:SleeveL,LiningR:SleeveR bells=6x4 \
      legroot=1.0 slit=270:0.80,90:0.62 shin=0.6
    blender -b art/source/3d/garments/pink-robe/pink-robe.blend -P tools/blender/base-clip.py -- \
      public/fig3d/clips.glb Walk_Loop art/source/3d/garments/pink-robe/pink-robe-Walk_Loop.blend straight
    blender -b art/source/3d/garments/pink-robe/pink-robe-Walk_Loop.blend -P tools/blender/garment-spring-check.py -- \
      art/source/3d/garments/pink-robe walk 0,4,8,12,16,20,24
    blender -b art/source/3d/garments/pink-robe/pink-robe.blend -P tools/blender/garment-export.py -- \
      art/source/3d/garments/pink-robe/pink-robe-export.glb
    py -3 -I tools/fig3d-vrm.py art/source/3d/garments/pink-robe/pink-robe-export.glb \
      art/source/3d/garments/pink-robe/pink-robe.vrm pink-robe

- **`garment-draft-pink-robe.py`** (on `garment_lib.py`, in the blueprint's pose like the black-and-gold robe): Inner,
  Wrap and Sash are tubes on her trunk's hulls (her waist kept; a margin by height so the inner layer tucks under the
  wrap); the skirt as the black robe's, closed, its front flaring at once under the sash; the coat's radius at each
  height is the hull of her trunk, the layers and the skirt's envelope (its folds' crests, so the coat doesn't copy each
  fold) plus a margin, falling straight from the bust in front, fitted to her waist behind, flaring to its own elliptic
  hem; its axis is the spine's, held fixed below the hips (the spine's centre line wobbles with her thighs and calves
  there and rippled the coat); each row cut open at the front where the blueprint's edge is (`EDGE`, x by height), with
  exact columns across the teal strips so their edges run clean. Sleeves: rings round the posed arm, then a drape line
  from the wrist slanting down and out along the coat's flare (straight down, the coat pushed the bell's inner wall
  through its own axis); the rim's height round the arm from points (`RIM_Z`: an opening out and a little in front
  where the lining shows, lowest out and behind), its outline an ellipse lying along the coat's side, widest at the
  opening; the band's rows at one distance down the arm all round; the lining the same grid 3 mm in, joined by a rim
  row. Measures: outline IoU front 0.911, side 0.927, back 0.918 (the blueprint's front and back disagree about the
  sleeves' top).
- **`garment-compare.py`**: with `blueprint/palette.json` (classes with shade variants, in the draft's flat colours'
  order, plus columns to read down) it prints a per-colour IoU and the colours met down each column, and writes
  `compare-colours.png` (the blueprint classified | ours).
- **`garment_lib.py`**: `smooth_weights` renormalises after dropping small weights and `unpose` divides by the weights'
  sum. Before, weights summing to 0.98 scaled each vertex about the origin (up to 3 cm off when posed again); the
  draft now prints `REPOSED <part>`: posing the rest shape again against the built one, 0.0 mm.
- **`garment-springs.py`** options: `ride=` parts hung on the skirt's chains by their angle round the hips (the coat),
  `copy=` parts taking another's weights vertex for vertex (the linings), `bells=` the sleeves' chains, `big=` the leg
  colliders, `skirt=`/`sleeves=` a group's settings, `legroot=` thigh twins for front and back chains (tried, not used);
  a skirt closed all round gets chains evenly round it. Materials several parts share are named by the material
  (`PinkRobe_Teal_CLOTH`). 144 spring bones, 35 colliders.
- Checked: Stand clean; Walk_Loop 0 leg vertices outside at frames 0-24 every 4 (the front lifts toward the knee in the
  stride, the fists swing out of the sleeves' fronts). VRM 2.2 MB (piece), 2.8 MB (her wearing it), in the garment folder.
- **`garment-decals.py`** (the peonies and diamonds, 2026-12-06): this blueprint can't be projected whole as the
  black robe's was (it draws a raspberry back panel and the sash over the coat, which Jan didn't want, and its folds
  aren't ours), so each motif is cut once from the blueprint, keyed off its ground, and stamped through that view's
  camera where the blueprint shows one, on the part's flat colour: the peony panel projected onto the wrap's front,
  one clean diamond (flat colour, clipped to its diamond so the drawing's fold highlights stay out) stamped at the
  front view's six places on the skirt. Spec in `blueprint/decals.json`; the textured faces get their own material
  (`PinkRobe_Wrap_CLOTH`, `PinkRobe_Skirt_CLOTH`), everything else stays flat. `garment-texture.py`'s rasteriser and
  bleed moved into `garment_lib.py` (`raster`, `bleed`); the black robe's texture runs the same. VRM 2.35 MB.
- **Running (Sprint_Loop, Jog_Fwd_Loop; checked first since 2026-12-06)**. With the walking rig the legs came through
  at every frame (100-790 leg vertices): a rising thigh lands under the chains' joints and the spheres push them
  further under it. Tried: half and then all of the cloth in front and behind on chains hung from the thighs (better,
  but the thigh came through at the centre front and the heel out the back). Kept, Jan's choice: **slits**, as a
  ruqun wrap skirt has (`slit=270:0.80,90:0.62`: the skirt cut at the front and back centre, the coat's back vented),
  each half on chains following its own thigh (`legroot=1.0`), behind the legs below the knee 60 % on the shin
  (`shin=0.6`). Standing the slits are closed; walking the front opens to above the knee; at a run the legs come out
  through the slits, the front panels fling up high at a full sprint and the trailing shin shows under the coat's back
  at one jog frame. Walk and Stand: 0 leg vertices through. 264 spring bones (twins on both thighs), VRM 2.5 MB.
  The forearms come out of the sleeves at a run: left open until Jan's own run clip (arms swept back).
## The pink robe, Jan's cleanup (2026-12-07): the Inner panel dropped, the linings moved with the sleeves

Jan smoothed the pink robe by hand on `pink-robe-textured.blend` (the coat, skirt, sash, wrap and sleeves, up to
4 cm; the armpit flap of the cream `Wrap`, which shows in the T-pose rest, smoothed away) and hid `Inner`, the pink
panel between the collar and the cream band ("it looks ugly": deleted from the file the rig reads, so her upper chest
is bare above the band). The sleeves moved, their plum linings didn't, and the lining showed outside the upper
sleeves: each lining vertex was moved by its sleeve vertex's move (the same grid, vertex for vertex). Then the rig,
as above (`garment-springs.py ... ride=Coat copy=LiningL:SleeveL,LiningR:SleeveR bells=6x4 legroot=1.0
slit=270:0.80,90:0.62 shin=0.6`), the clips (`garment-moves-clip.py` for `Rush_Loop` and `Run_Loop`), the spring
check, both exports and both VRMs into `public/fig3d/`.

- In motion, the new and the old robe on the same clips: within a few vertices either way. `Rush_Loop` 0-319 leg
  vertices through by frame, `Run_Loop` 11-289, `Jog_Fwd_Loop` 585, `Idle_Loop` and `Walk_Loop` 0; the legs through
  the front slit besides. The coat's front panels still fling up at a run and the forearms come out of the sleeves
  (Open problems in the garment skill), unchanged.
- In three-vrm against the old: materials, humanoid bones, colliders and spring settings identical; 726 fewer
  vertices (Inner). `vrm-parity.mjs`'s `bones` covers the humanoid only: the skirt and sleeve chains are placed on the
  cloth and moved up to 2.4 cm with it, and two seconds of springs after a kick put them up to 31 cm apart.
- Old VRMs and every file before the edit: `pink-robe/work/backups/`.

Lessons:
- Two-sided cloth (a sleeve and its lining a few mm inside) is two objects: a hand edit on one leaves the other
  behind and the inside shows through. Move the lining with its sleeve (same grid: add each sleeve vertex's move to its
  lining vertex), or edit both together.
- A garment's part the colour of her skin (the pink robe's cream `Wrap`) reads as her body in the viewport: when
  something looks wrong with the body under a garment, render with the body hidden and with the body alone, tinted,
  before blaming the body.

## The red gown, Jan's cleanup (2026-12-07): exported as it is

Jan cleaned up `red-gown.blend` (the bound gown, `garment-bind.py`'s output: her skin's weights, no spring bones) and
saved it with the Armature hidden. Its vertex count, weights and modifiers were untouched, so it is exported as it is:
`garment-export.py` (with and without `body`) and `fig3d-vrm.py` to `public/fig3d/red-gown.vrm` and
`basebody-f-red-gown.vrm` (552 KB and 1,145 KB, both load in three-vrm). Not in the wardrobe yet. At rest and arms down
three small spots show (the navel, a hip at the back, one side of the chest); in motion its side slits leave the legs
free and the panels follow the legs (its weights are her skin's: the R5.20 audit's leg-weighted skirt).

- `garment-export.py` now unhides what it exports: a hidden armature can't be selected, and `use_selection` silently
  wrote a glb with the mesh alone, no skeleton (`fig3d-vrm.py` then fails on `J_Bip_L_UpperArm`). The same fix was
  on the unmerged `r5-12-garment-bind` (6fccb2d).

## The garment bind (R5.12, 2026-12-06): Chaos Clothing's Blender half

Jan's route for a garment, after Stefan 3D AI's video (Unreal's Chaos Clothing: fit by hand, then the engine skins
and simulates it): the outfit designed on her body, each garment its own Tripo model (in a T-pose, Jan's call, so
its sleeves come straight like hers at rest), **fitted to her by hand** in Blender (Sculpt Mode's Elastic Grab, Edit
Mode), saved in her base file with nothing else added. Then one command and the usual export:
```
blender -b <fitted.blend> -P tools/blender/garment-bind.py -- <garment.blend> <Name> [settings.json]
blender -b <garment.blend> -P tools/blender/garment-export.py -- <garment-export.glb> [body]
python tools/fig3d-vrm.py <garment-export.glb> public/fig3d/<garment>.vrm <garment>
```
`garment-bind.py` (its header has the details): pushes the cloth out where her skin pokes through (smoothed-body
normals, the move spread over the cloth's edges), copies her skin weights (the archived white dress's `garment-rig.py` rules, with each vertex
told trunk or arm by the skin nearest it, or by a part named SleeveL / SleeveR), paints the **swing map** `cloth`
(0 follows the skin, 1 swings freely; pinned where cloth lies on her skin above the hips, freer along the cloth from
there, free at 25 cm, and freer the farther it hangs off her skin, free at 12 cm), builds `<Name>_SIM`, a coarse
copy of about 400 points for the solver, and brings everything back to the T-pose rest. The fitting pose is whatever
pose her armature is saved in, so an arms-down fit works too. Jan touches the map up in Weight Paint (the `cloth`
group); `garment-export.py` reads it again from the group, writes it into the glb as the vertex attribute `_CLOTH`
(which `fig3d-vrm.py` carries into the VRM untouched), and writes the coarse copy beside the glb as `.sim.json`
(points at rest in glTF's terms, triangles, four bones and weights a point, swing, `maxDistanceCm`) for R5.13's
solver. A settings JSON overrides the defaults (`margin`, `anchorGap`, `freeAt`, `offFreeAt`, `simVerts`,
`maxDistanceCm`). In the gallery, `?rt&fig3d&vrm=<file>.vrm&cloth` wears it with plain skinning and tints it by the map.

Tried on robe1 (Blender MCP's four parts, already fitted): 14,470 vertices, 12 s; the top and waistband pinned, the
skirt free from mid-thigh, the bell sleeves free from about halfway down (the off-skin term; along the cloth alone
they stayed pinned, their tops lying on the arm). The same robe shrunk 7 % to poke into her: 1,490 vertices inside
her skin before the push-out, 13 after. The posed check (skin through the cloth at the clips' frames) stays with
`base-clip.py` and `garment-spring-check.py`; the bind pushes out only in the fitting pose, since the solver, not
the skinning, carries a garment through a sprint.

**The red gown, coloured (2026-12-08, overnight).** It came untextured, so it showed grey in the game; Jan has no
reference for it and said a plain red. Its one material (`RedGown_..._CLOTH`, name kept for the wardrobe) set to deep
red, sRGB 150,24,36, stored as linear^(1/2.2) as `garment-colours.py` does (fig3d-vrm.py gamma-corrects base colours),
in `red-gown.blend`, then exported and converted as before; `vrm-parity.mjs` against the old VRM: only the material
differs. The old files are in `red-gown/work/backups/before-red/`.

## Jan's Tripo garments, one at a time (2026-12-07)

The garments still to fit come from Tripo, one generation per layer, the smart mesh (the HD mesh only for its part
split). Each has its own folder, female and male apart (main checkout, gitignored):
`art/source/3d/garments/female/<n>-<name>/` for basebody-f and `art/source/3d/garments/male/<n>-<name>/` for
basebody-m, `<n>` being Tripo's number. A folder holds Tripo's file as it came (`<n>-<name>-tripo.fbx`, the original
left in Downloads) and front and side previews, then the fit, the bind and the export as they are made. The garments
from before this route keep their folders (`black-gold-robe/`, `pink-robe/`, `red-gown/`).

A garment folder's top holds only the keepers: the source (Tripo's model, or the blueprint and textures), the fit or
draft, the finished `.blend`s, the exports and the VRMs. Everything a session makes on the way goes in `work/`
(tidied so on 2026-12-07, Jan): `work/checks/` (red-skin renders), `work/pictures/` (before/after sheets),
`work/motion/` (the garment with a clip loaded, `-Walk_Loop.blend`, `-sprung`), `work/experiments/` (variants and
tries, the red gown's `rg-*` rigs) and `work/backups/` (Blender's `.blend1`). The scripts still write `checks/` and
the clip files at the top; move them into `work/` when a round is done.

What Tripo gives (smart mesh FBX): one untextured mesh scaled to 1 m tall, origin at its feet, so it is sized and
placed on her by hand. First batch: female `45-sleeve-dress` (a short strapless dress with a stand collar, bell sleeves
and long streamers and a train), `50-tattered-coat` (a ragged coat over what looks like Tripo's mannequin, arms ~30
degrees down), `51-bodysuit-coat` (a bodysuit with side coat panels; is the suit the garment or the mannequin?); male
`53-trousers` (the inner layer) and `52-long-robe` over them (arms down, not a T-pose).

A hand fit starts from `garment-tripo-start.py`: her base body and the Tripo FBX in one file, the garment scaled to
her (1.509 for the bodysuit coat: Tripo's 1 m against her arm span), on the floor, centred on the middle of its waist's
edges (its coat tails skewed an average 4 cm sideways and 19 cm forward), and her arms posed down to its sleeves'
slope, measured above 1 m (lower, the coat's flare read as arms pointing up). `51-bodysuit-coat-fit.blend` came out
this way: sleeves 61 degrees from straight down; the suit slimmer than her (Tripo's mannequin), so her chest, belly
and legs show through until it is fitted. Jan's open Blender had unsaved changes, so the file opened in a second
window instead.

**The bodysuit coat, fitted by script** (Jan: "too difficult, you try it"). `garment-shrinkfit.py` on the placed file:
the suit centred front to back on her chest (-5.5 cm: the sleeves sat 7 cm behind her arms), her arms aimed along the
sleeves (54 degrees from straight down), every vertex inside her or within 7 cm pulled to 4 mm off her skin, the
moves smoothed over the cloth (60 rounds) so its relief keeps its shape, then clamped to 4 mm off her real skin; then
`garment-bind.py`. 2,172 vertices inside her at the start, 10 after. The front, sides, arms and legs fit
(`51-bodysuit-coat-fit.blend`, bound as `51-bodysuit-coat.blend`).

What isn't solved: **her seat and the backs of her thighs show through**. Every cloth vertex there is outside her,
but Tripo's smart mesh is coarse and its flat faces cut through the round of her seat (rays from behind: her skin
first on 48 of 77). Two tries: clamping vertices to her real skin (no change), then pushing out the corners of every
face whose middle or edges cut in (`faces=8`: seat covered, but the waist ring flared out in flaps and the ankles
closed over her feet like shoes; kept in `work/experiments/`, off by default). Searched how others do it: Shrinkwrap
(Daz/Diffeomorphic's 5 mm offset) clears poke-through but flattens a garment's contours, and for tight clothing users
and game developers hide the body under it instead (a Mask modifier on the covered skin, or the covered faces
dropped from an export copy), since some faces will always sit partly under the cloth
(https://bitbucket.org/Diffeomorphic/import_daz/wiki/Setup/Visibility/Add%20Shrinkwrap,
https://forum.godotengine.org/t/how-can-i-hide-poly-behind-clothes/30980). Our wardrobe can only take off a body's
pieces by material, and her body is one material, so hiding skin under a piece is new wardrobe work. Also open: the
pointed cuffs splay out like spikes when the arms come down (weighted to the hand and fingers).

**The bodysuit coat, segmented, in the game (2026-12-07).** Jan made Tripo's part split (32 parts:
`51-bodysuit-coat-segmented.glb`; two sleeves, two leggings, a bodice, two coat panels, ~25 ornaments), and asked
for both the refit and hiding her body under it:

    blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/garment-tripo-start.py --       .../51-bodysuit-coat-segmented.glb .../51-bodysuit-coat-fit.blend BodysuitCoat names=tripo_part_0:SleeveL,tripo_part_1:SleeveR
    blender -b .../51-bodysuit-coat-fit.blend -P tools/blender/garment-shrinkfit.py -- .../51-bodysuit-coat-fit.blend BodysuitCoat
    blender -b .../51-bodysuit-coat-fit.blend -P tools/blender/garment-bind.py -- .../51-bodysuit-coat.blend BodysuitCoat       .../51-bodysuit-coat-bind.json                                   ({"tight": 0.02})
    blender -b .../51-bodysuit-coat.blend -P tools/blender/garment-coat-chains.py -- .../51-bodysuit-coat.blend BodysuitCoat
    (then garment-export.py, with and without `body`, and fig3d-vrm.py: public/fig3d/bodysuit-coat.vrm, 678 KB)

- `garment-tripo-start.py` takes a segmented glb: parts kept apart, `names=` renames them (SleeveL/SleeveR for the bind).
- `garment-shrinkfit.py` works over every part; parts under `follow` (400) vertices, the ornaments, aren't pulled but
  take the move of the nearest big part's cloth, so they stay on the suit.
- `garment-bind.py` `tight`: below the hips, cloth within it of her skin keeps the skin's own weights. Without it the
  leggings took the skirt's blend of hips and both thighs and ballooned into wide trousers at a run.
- `garment-coat-chains.py` (Jan: "the coat parts should trail back, not follow the legs"): cloth below the hips more
  than 2.5 cm off her (the coat panels, not the leggings) loses its leg weights and hangs on 10 chains of 5 spring
  bones from her hips, at the coat's own angles (none across the open front); the legs' giant colliders. At a run the
  panels stream out behind her legs (gravity against the forward lean, the legs pushing them); walking and standing
  they hang.
- **Skin hidden under tight pieces** (`wardrobe.ts`: a piece's `hides`, `hideUnder`, `shownTriangles`): after a figure
  is dressed, every body triangle whose three corners have cloth of a tight piece within 2.5 cm, not more than 4 mm
  behind the skin, is left out of that figure's body (its own index over the shared vertices, worked out once a body and
  set of pieces). 13,439 of her 21,597 faces under the bodysuit coat. The Blender checks apply the same rule.
- `&wear=<piece,...>` (layer.ts) dresses every base of that body in those pieces: `?rt&f3d&wear=bodysuit-coat,hair1`.
- Left open then: skin patches on the bent thighs at a run, a real gap at the crotch, the pointed cuffs splaying with
  the arms down, no colour. All settled the same day:

**The bodysuit coat, game ready (2026-12-07).** The whole run, from the placed file:

    blender -b .../work/experiments/51-bodysuit-coat-segmented-placed.blend -P tools/blender/garment-shrinkfit.py --       .../fit0.blend BodysuitCoat over=tripo_part_4,tripo_part_5
    blender -b .../fit0.blend -P tools/blender/garment-colours.py -- .../fit0.blend .../51-bodysuit-coat-colours.json
    blender -b .../fit0.blend -P tools/blender/garment-fill.py -- .../51-bodysuit-coat-fit.blend
    blender -b .../51-bodysuit-coat-fit.blend -P tools/blender/garment-bind.py -- .../51-bodysuit-coat.blend BodysuitCoat       .../51-bodysuit-coat-bind.json                         ({"tight": 0.02, "cuffs": 1})
    blender -b .../51-bodysuit-coat.blend -P tools/blender/garment-coat-chains.py -- .../51-bodysuit-coat.blend BodysuitCoat
    (garment-export.py with and without `body`, fig3d-vrm.py: public/fig3d/bodysuit-coat.vrm, 1.1 MB, 18,721 vertices)

- **The thigh patches were the hiding rule, not the fit**: it measured to the cloth's corners, and Tripo's are up to
  10 cm apart, so skin in the middle of a big face counted as bare. `wardrobe.ts`'s `clothSurface` samples the cloth
  every 1.25 cm over its triangles (146k points, 106 ms once per body and outfit). Two more rules from the checks:
  cloth must lie over the skin along its normal (within 1.2 cm of that line), or the cuff spikes over her hands hid
  her palms and the leggings round her ankles hid her soles; and cloth up to 2.5 cm under the skin still covers it
  (`HIDE.behind`: a coarse face cuts 2.4 cm under the crease behind her knee). 14,043 of her 21,597 triangles hidden.
- **The fit cuts long edges first** (`garment-shrinkfit.py` `edge`, 2.5 cm): an edge of a big part longer than that
  near her skin is cut in two, flat, before the pull, so the cloth can follow her round (her inner thighs had the
  leggings' flat faces 1.5-3.5 cm inside them). 11,385 vertices became 18,333.
- **`over` parts** (the coat panels) are pulled to 12 mm off her, not 4 mm, so they don't fight the leggings over her
  seat; each stays at least 4 mm outside the cloth under it; and their own layers keep their order (the panels' tops
  fold over in a turned-down band: pulled to one height the two layers crumpled into each other and showed as dark
  squares), each vertex at 12 mm plus half its height over the lowest coat cloth within 3 cm, smoothed.
- **`garment-fill.py`**: her skin that can be seen from outside (a ray from 1.2 cm under it, in a 40 degree cone,
  gets out past the cloth) in a box round her crotch, in islands closed in by cloth, copied 3 mm out as a part,
  `Fill`, in the colour of the cloth round it. It covers the crotch, the cleft of her seat between the leggings and a
  gap at the back of the waist (690 faces). The distance rule alone would have hidden the cleft and left a hole.
- **`garment-bind.py` `cuffs`**: a fitted sleeve's cloth past the wrist goes on the forearm, the hand taking up to 60%
  over the first 6 cm, never the fingers; loose cloth before it on the bone it hangs beside, not the upper arm (the
  bell-sleeve rule that swung the spikes out from her elbow). Tripo's cuff covers her whole hand but the thumb, so the
  hand is hidden under it and the thumb shows below the cuff, as modelled.
- **`garment-colours.py`**: flat colours by part from `51-bodysuit-coat-colours.json` (ink suit 40,42,64; white coat
  214,214,228; gold 205,165,85 on the 21 ornament parts), picked to read as a swordswoman's dress over Tripo's grey;
  Jan may change them in that file. Colours are stored as linear^(1/2.2) because `fig3d-vrm.py` gamma-corrects every
  base colour (VRoid's VRM 0 convention) on top of Blender's glTF, which is linear already: plain linear went black.
  The pink robe's flat parts have that bug (its plum is nearly black, its pink a dark red); not changed here.
- Checked: hidden skin on green from four sides (no holes), and the run, rush, jog, idle and walk with the springs
  running (no skin through anywhere but her bare hands, feet and thumbs). The old version is in
  `work/experiments/v1-before-cuffs-fill/`.
- Recoloured to Jan's reference (`reference.webp` beside it: a white bodysuit, gold ornaments, sheer white panels):
  ivory suit 238,234,226, pale silver coat 212,218,230 (opaque: see-through panels would need alpha blending and its
  draw-order troubles), gold as before.

**The running wind (2026-12-07; Jan, on the bodysuit coat at a run: up to about level with her hips, "its still very
conservative").** A figure's springs hang from its hips (layer.ts sets their centre there) and feel only how its body
moves under them, never its speed, so a coat swung with the legs and hardly trailed. `layer.ts`'s `COAT_WIND`/`blow()`
adds a force from in front of the figure to every joint of its clothes' springs (not hair's): `lift` (0.52) times the
joint's own stiffness and gravity, so every garment streams to the same slope, times its share of full speed (full at
6 strides a second, as the hair's lift; all of it in the air or a dash). Shipped engines do the same (the character's
velocity fed in as a wind: Houdini Vellum's reference frame, Flax's spring-bone external force). On the Blender
check, `garment-spring-check.py ... lift=<share>`: 0.52 at the run and the rush, 0.31 at the jog, 0.1 at the walk.
Tried on the bodysuit coat: a force of 2 threw the panels out flat, past Jan's lines; 0.6 (lift 0.52 on its 1.0 and
0.15) slopes them down behind her as he drew.

## The sleeve dress (#45), game ready (2026-12-08, overnight, Jan asleep)

Tripo's one-piece FBX (`45-sleeve-dress-tripo.fbx`, 71 loose parts) on basebody-f: a white strapless mini dress with a
pleated skirt, a dark corset, a stand collar on halter straps, huge bell sleeves that float round the forearms (not
joined to the dress), and teal streamers and a train to the floor. No hands or legs in it; one mannequin part, its
shoulders and upper arms (P08, a smooth tube over her shoulders and upper back ending where the sleeves start), dropped.
Legs bare, as Jan asked. Decisions taken without Jan: no slits; the bells hung from arms 45 degrees down; a dark teal
lining (36,72,86) inside the bells; the collar lowered 4 cm and squashed to 70% for her shorter neck. The whole run
(`work/run45.sh` beside the garment), all headless:

    blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/garment-tripo-start.py -- \
      .../45-sleeve-dress-tripo.fbx .../work/experiments/45-placed.blend SleeveDress loose=1 drop=P08 \
      move=P10:0/0/-0.04/0.7,P48:0/0/-0.04,P49:0/0/-0.04,P57:0/0/-0.04,P58:0/0/-0.04,P09:0/0/0/0.72 \
      names=P00:SleeveL,P01:SleeveR,P02:Bodice,P03:Plate,P04:TrainL,P05:TrainR,P06:Streamers,P07:Skirt,P09:Straps,P10:Collar
    blender -b .../45-placed.blend -P tools/blender/garment-sleeve-hang.py -- .../45-hung.blend angle=45 lining=0.0005 \
      ride=P12,P13,P23,P24,P59,P60,P67
    blender -b .../45-hung.blend -P tools/blender/garment-shrinkfit.py -- .../45-fit0.blend SleeveDress arms=0 \
      loose=SleeveL,SleeveR,SleeveLiningL,SleeveLiningR below=0.97 over=TrainL,TrainR,Streamers \
      flare=Skirt,Collar:J_Bip_C_Neck:0.01 ride=Plate pull=Straps gap=0.006 ridesmooth=20
    blender -b .../45-fit0.blend -P tools/blender/garment-colours.py -- .../45-fit1.blend .../45-sleeve-dress-colours.json
    blender -b .../45-fit1.blend -P tools/blender/garment-fill.py -- .../45-sleeve-dress-fit.blend
    blender -b .../45-sleeve-dress-fit.blend -P tools/blender/garment-bind.py -- .../45-bound.blend SleeveDress \
      .../45-sleeve-dress-bind.json          ({"cuffs": 1, "margin": 0.003, "trunk": ["TrainL", "TrainR", "Streamers"]})
    blender -b .../45-bound.blend -P tools/blender/garment-coat-chains.py -- .../45-chained.blend SleeveDress mats=Teal off=0
    blender -b .../45-chained.blend -P tools/blender/garment-sleeve-chains.py -- .../45-sleeve-dress.blend SleeveDress
    (garment-export.py with and without `body`, fig3d-vrm.py: public/fig3d/sleeve-dress.vrm, 938 KB, 15,039 vertices,
    18 spring chains; `sleeve-dress` in PIECES, hides: true, hidesNot: ['_Collar_'], and in GOWNS)

- **Loose bells hung from lowered arms** (`garment-sleeve-hang.py`, new; the rule from "Loose sleeves: build them with
  the arms down"). Tripo models the bells on a T-pose mannequin, hanging under a level arm; bound like that, lowering
  the arm swings the drape into her body. Each sleeve vertex is taken as hung from the point of the arm's line beside
  it (`t` along the arm, `r` off it); her arms go 45 degrees down and each vertex goes to the same point of the lowered
  line, its offset turned with the arm near it (under 6 cm: the sleeve's top keeps its shape round the arm) and not
  turned past 20 cm (the drape hangs straight down), slerped between. `t` and `r` are kept as point attributes for the
  chains. The bells then hang to her shins, the hands at their openings.
- **Bells on spring chains** (`garment-sleeve-chains.py`, new): 4 chains of 4 a bell, at the bell's spread along the
  arm, from the arm's line out through the cloth, the cloth onto them by where it hung (`_hang_t`, `_hang_r`, removed
  after). First hung from whichever arm bone the root lay on: at the jog the raised forearm threw the bells up over it
  like a sheet, and more gravity and drag (0.6/0.6) changed nothing. All chains on the upper arm (the pink robe's way)
  fixed it: the bells stream back behind the arms. Stiffness 0.5, gravity 0.4, drag 0.5. In three-vrm (Node, 3 s of
  springs) they hang 1-20 degrees off straight down with the arms lowered and about 15 with them level.
- **The lining, one-sided** (`lining=` in the hang, `OneSided` in a colour's name): first a two-sided copy 3 mm inside
  (the pink robe's way); Tripo's coarse, folded bell crossed it at every fold and the lining came through the white in
  dark specks. Now the sleeve's faces are turned to face away from the arm, the lining is a copy facing in, 0.5 mm
  inside, and `tools/fig3d-vrm.py` draws `_CLOTH` materials with `OneSided` in their names one-sided: from outside only
  the white shows, from inside only the lining. (Blender's Workbench ignores a material's backface culling, so the
  spring-check renders still show the specks; the picture sheet's renderer culls those faces itself.)
- **`garment-tripo-start.py`**: `loose=1` splits a one-piece FBX into its loose parts (P00.. biggest first), `drop=`
  deletes the mannequin's, `move=<part>:dx/dy/dz[/sz]` moves and squashes a part. A bodice and corset modelled as one
  piece were first cut apart there: fitted apart, each half was subdivided and pulled on its own and a gap opened along
  the cut under her bust. They stay one part, and `garment-colours.py`'s `below` colours the corset by height.
- **`garment-shrinkfit.py`**, new options (all off by default, so the bodysuit coat's run is unchanged):
  - `flare=<part>[:<bone>[:<gap>]]`: a part widened (or narrowed) about a vertical line, by a scale that varies with
    height and angle round her, instead of pulled. Pulled, the pleated skirt (narrower than her hips) crumpled vertex
    by vertex. One scale a height ballooned it, because her waist is deeper front to back than Tripo's round one. A
    16-angle by 2 cm grid, smoothed and never below a cell's own need, keeps the pleats. Under `below` a hem is only
    widened, never narrowed.
  - The collar is flared about her neck. About the neck joint it scaled 6.6, because the joint sits 3.5 cm behind the
    middle of her neck. About the middle of the Neck bone's skin, measuring only that skin, it fits. Pulled instead,
    its top went onto her chin and face.
  - `loose=` (hung bells: pulled only out of her, not smoothed), `below=` (under 0.97 m only out of her: the skirt's
    hem and the train would have wrapped her thighs), `arms=0` (the hang's arms kept), `ride=`/`pull=` (the raised
    front plate rides instead of being pulled flat; the 251-vertex collar and the straps would fall under the
    400-vertex ornament rule), `ridesmooth=` (a rider's moves smoothed over its edges so it keeps its shape).
  - The chest centring (3.9 cm here) moves every part but the flared and loose ones (and what rides on them): it
    pushed the skirt's back waist into her back, and the bells off her arms.
- **`garment-bind.py` `trunk`**: parts weighted from the trunk's skin even where they hang nearer a hand (the train
  beside the lowered hands). `margin` 3 mm here, so the skirt's top (3 mm off her) stays under the corset (6 mm): both
  pushed out to the default 6 mm would have fought.
- **`garment-coat-chains.py` `mats=`**: only cloth of those materials on chains (the teal train and streamers, 10 chains
  of 5 from the hips to the floor), the white mini skirt left on her hips and thighs. Its springs are now added to any
  already on the armature, as the sleeve chains' are.
- **The collar hides no skin** (`wardrobe.ts` `hidesNot`, `hidersOf`): her chin's underside comes down to 1.43 m at
  the front, within 2.5 cm of any stand collar on her short neck, so the hiding rule hid it and a gap opened between
  collar and jaw. The collar has a material of its own (`Collar`, the same white) and stands 1 cm clear of her neck,
  so it needs to hide nothing.
- Colours (`45-sleeve-dress-colours.json`, by eye from `reference.webp`): ivory white 234,235,240 (bodice, skirt,
  sleeves, collar, straps), corset 38,56,62 under 1.205 m, teal 70,148,160 (train and streamers), mint 172,214,214 (the
  ribbon loops), lining 36,72,86, gold 204,166,88 on the ~58 ornament parts. Not done: the silver embroidery, the
  streamers' lighter inside, the teal trims.
- Checked: rush and run (lift 0.52), then jog (0.31), idle and walk (0.1) with `garment-spring-check.py`; at the run
  and the rush the train and bells stream back to about knee-to-hip height, sloping down. Hidden skin on green
  (`work/pictures/sleeve-dress-sheet.png`, the wardrobe's rule redone in Blender): no holes once the collar hid
  nothing. The VRM loads in the game (`?rt&f3d&wear=sleeve-dress`) and in the gallery.
- Rough: the mini skirt follows her thighs and stretches round a raised knee at the rush, white strips showing; at the
  jog the bells' tops still fan out round the forearm; no cloth collides with other cloth (the bells pass through the
  train, the front streamers through the skirt); the train is long and wide (about 1 m behind her at the run, spread
  0.7 m each side standing); the collar's top edge is ragged.

## The tattered coat (#50), game ready (2026-12-08, overnight, Jan asleep)

Tripo's one-piece FBX (`50-tattered-coat-tripo.fbx`, 68 loose parts) on basebody-f: a torn white coat, open in front,
its upper body, shoulders and upper sleeves one mesh with the wrap over her left breast (P00, `Coat`), a black top over
her right breast and round her neck (P02, `Top`), a corset with straps and a belt, black shorts, a coat skirt (short
and ragged behind, long panels at the front sides), two long side tails, ragged sleeve drapes from the elbow
(`SleeveL`/`SleeveR`), a scarf collar and ~50 buckles and cords. No mannequin parts: the "body-like" top and shorts are
cloth and kept. Boots and bracers out of scope, her legs and feet bare. Decisions taken without Jan: scale from her
torso, not the floor (the tails end at mid-calf); no slits; sleeves hung from arms 45 degrees down; colours by eye
from `reference.webp`. The whole run is `work/run50.sh` beside the garment (motion checks `work/motion50.sh`):

    blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/garment-tripo-start.py -- \
      .../50-tattered-coat-tripo.fbx .../work/experiments/50-placed.blend TatteredCoat 1.17 loose=1 lift=0.34 arms=62 \
      holes=Coat:0.11 names=P00:Coat,P01:Corset,P02:Top,P03:Skirt,P04:SleeveR,P05:SleeveL,P06:TailL,P07:Collar,\
      P08:TailR,P10:Shorts,P11:StrapL,P12:StrapR,P13:Belt
    blender -b .../50-placed.blend -P tools/blender/garment-sleeve-hang.py -- .../50-hung.blend angle=45 turn=Coat \
      ride=P15,P16,P59,P60 shift=0/-0.045/0
    blender -b .../50-hung.blend -P tools/blender/garment-shrinkfit.py -- .../50-fit0.blend TatteredCoat arms=0 centre=0 \
      loose=SleeveL,SleeveR flare=Skirt:J_Bip_C_Hips:0.012,TailL:J_Bip_C_Hips:0.015,TailR:J_Bip_C_Hips:0.015,\
      Collar:J_Bip_C_Neck:0.01 below=0.9 over=Corset pull=Shorts front=1.15,1.40 frontn=1 frontx=0.17 gaps=Top:0.008
    blender -b .../50-fit0.blend -P tools/blender/garment-colours.py -- .../50-fit1.blend .../50-tattered-coat-colours.json
    blender -b .../50-fit1.blend -P tools/blender/garment-fill.py -- .../50-tattered-coat-fit.blend islands=1 dx=0.2 above=0.42
    blender -b .../50-tattered-coat-fit.blend -P tools/blender/garment-bind.py -- .../50-bound.blend TatteredCoat \
      .../50-tattered-coat-bind.json        ({"cuffs": 1, "tight": 0.02, "trunk": [Skirt, TailL, TailR, the straps and cords]})
    blender -b .../50-bound.blend -P tools/blender/garment-coat-chains.py -- .../50-chained.blend TatteredCoat mats=Tails
    blender -b .../50-chained.blend -P tools/blender/garment-sleeve-chains.py -- .../50-tattered-coat.blend TatteredCoat
    (garment-export.py with and without `body`, fig3d-vrm.py: public/fig3d/tattered-coat.vrm, 780 KB, 12,800 vertices,
    18 spring chains; `tattered-coat` in PIECES, hides: true, hidesNot: ['_Sleeve_', '_Tails_'], and in GOWNS)

- **Scale from her torso** (`garment-tripo-start.py` `lift=`, `arms=`): Tripo sizes a model by its own height, here
  collar to hem, so the bodysuit coat's 1.509 made this torso 28% too long (its shorts' crotch 15 cm under hers, its
  waist 13 cm low). Its shoulder, bust, waist and crotch heights against hers fit one line of slope 0.776: scale 1.17,
  raised 0.34 m so its shoulders sit on hers; the hem then lands at 0.34 m, mid-calf, as the reference draws it. The
  sleeves' measured slope read 79 degrees (the drapes under them pull the line down); the sleeve tops slope about 28
  degrees below level, so `arms=62`.
- **Holes in a tight part filled** (`holes=<part>:<m>`): the coat had a 10 cm hole by her left collarbone and two
  small ones; a tear in tight cloth shows skin, or, once the wardrobe hides the skin under the piece, a hole into her.
  Loops under 11 cm are filled; the 13.5 cm neck stays open.
- **Sleeves of one piece with the coat** (`garment-sleeve-hang.py` `turn=`, `shift=`): the hang turns whole sleeve
  parts; here the upper sleeves are the coat's own. `turn=Coat` gives each coat vertex the weights of her skin nearest
  it (none past 10 cm, smoothed 4 rounds over the cloth) and poses it with her arms as skinning would: the sleeve tops
  turn down to 45 degrees, the trunk stays, the shoulder bends between. The sleeves sat 4.5 cm behind her arms (her
  arm skin showed along its whole front): `shift` moves the drapes and the coat's arm share forward first.
- **The top made on a flatter mannequin** (`garment-shrinkfit.py` `front=`): its chest was 10 cm inside her bust, so
  pulled to her nearest skin the cloth landed on her ribs round her breasts and left them bare. Between 1.15 and 1.40
  m, within 17 cm of her middle, cloth in front of her middle (any facing, `frontn=1`: only forward-facing, a hole stayed
  on the side of her breast) goes straight forward onto her front's outer hull: her skin seen from in front, falling
  straight from the fullest point of her bust and easing back onto her skin at 1.15 m, so it bridges under the bust as
  a fitted top does. Skin still pokes through on the side of her left breast in Blender's renders; the wardrobe's
  hiding rule covers it (checked on green).
- **Two layers at one gap fight** (`gaps=Top:0.008`): the black top and the white wrap both pulled to 4 mm showed as
  black specks through white. The top now lies at 8 mm, over the coat and under the 12 mm corset, as in the reference
  (black on her right breast, the white wrap across her left).
- **Fills by island** (`garment-fill.py` `islands=1`, the box widened over her chest): each closed bare island its own
  part in the colour of the nearest big part (her crotch and seat black, under her bust white, at her back waist the
  corset's), not one patch in one colour; ornaments don't count as nearest.
- **What hides no skin**: the drapes (`Sleeve`) and the coat skirt and tails (`Tails`) have colours of their own (the
  same white) so the wardrobe's `hidesNot` can name them: hiding the thighs under the skirt, or the forearms under the
  drapes, would open holes as soon as the springs swing them off her. `garment-coat-chains.py mats=Tails` puts only
  them on chains (10 chains of 5 from the hips, none across the open front; the front panels hang from the side
  chains), the shorts and straps on her skin.
- Colours (`50-tattered-coat-colours.json`): white 228,228,234 (coat, sleeves, tails, scarf), black top 34,34,38,
  shorts 24,23,27, corset and belt 32,30,32, leather straps and cords 44,38,34, silver 178,180,188 on the ~45 buckles,
  rings and brooch. Not done: the teal lining at the neckline, the tan and teal torn strips under the corset, the red
  embroidery on the sleeve, the darker inside of the tails.
- Checked: rush and run (lift 0.52), then jog (0.31), idle and walk (0.1) with `garment-spring-check.py`: at the run
  and the rush the tails stream back to about hip height, sloping down behind her, and hang along her legs between
  strides. Hidden skin on green at rest and in every clip: no holes. The VRM parses and steps in three-vrm (Node).
  Sheet: `work/pictures/tattered-coat-sheet.png`.
- Rough: the sleeve drapes stand out sideways at the run and the jog (their chains rest 45 degrees out once the arm is
  lower than it was hung; the sleeve dress's bells do the same); no cloth collides with other cloth (the drapes pass
  through the tails); the front panels ride the side chains; the coat's chest is smooth, Tripo's wrap folds pulled flat;
  the "skirt" check's counts mean nothing for an open coat over shorts.

## The trousers (#53) and the long robe (#52) over them, game ready on basebody-m (2026-12-08, overnight, Jan asleep)

The men's first clothes, on basebody-m take three (`public/fig3d/basebody-m.vrm` is take three's, 616 KB, 7 Dec):
Tripo's loose white trousers gathered at the ankle (`53-trousers-tripo.fbx`, one closed mesh), and a black changshan
over them (`52-long-robe-tripo.fbx`, 12 loose parts: the body with its sleeves and stand collar `Robe`, the side and
back wrap `Skirt`, the sash with the back panel hanging from it `Sash`, the front panel `Front`, the placket, the two
wide cuffs and five frog buttons). Modelled arms down (about 10 degrees out), not in a T-pose. Bare feet: Tripo made
no slippers. Decisions taken without Jan: no sleeve slits; the robe lined dark red inside its panels; colours by eye
from `reference.webp`; men get two outfits, the trousers alone (bare chest) or the trousers under the robe. The runs
are `work/run53.sh` and `work/run52.sh` beside each garment (`STEP=`/`END=`), the motion checks `52-long-robe/work/motion52.sh`:

    blender -b art/source/3d/base/male/basebody-m.blend -P tools/blender/garment-tripo-start.py -- \
      .../53-trousers-tripo.fbx .../53-placed.blend Trousers 1.06 lift=0.075 arms=10 holes=Trousers:0.05 lids=Trousers:0.03
    blender -b .../53-placed.blend -P tools/blender/garment-shrinkfit.py -- .../53-fit0.blend Trousers centre=0 arms=0 \
      below=1.0 legs=0.3,0.75
    blender -b .../53-fit0.blend -P tools/blender/garment-colours.py -- .../53-trousers-fit.blend .../53-trousers-colours.json
    blender -b .../53-trousers-fit.blend -P tools/blender/garment-bind.py -- .../53-trousers.blend Trousers \
      .../53-trousers-bind.json                                  ({"legs": 1, "trunk": ["Trousers"]})
    blender -b .../53-trousers-fit.blend -P tools/blender/garment-tripo-start.py -- .../52-long-robe-tripo.fbx \
      .../52-placed.blend LongRobe 1.5 loose=1 lift=0.10 arms=10 names=P00:Robe,P01:Skirt,P02:Sash,P03:Front,\
      P05:Placket,P08:SleeveCuffR,P09:SleeveCuffL holes=Front:0.15,Skirt:0.15,Sash:0.1,Robe:0.08
    blender -b .../52-placed.blend -P tools/blender/garment-shrinkfit.py -- .../52-fit0.blend LongRobe chest=1.25,1.42 \
      armfree=1 under=Trousers over=Robe,Skirt,Front,Sash,Placket overorder=1 undergap=0.015 underrounds=8 radial=1.15 \
      radialrounds=8 cutall=Front,Skirt,Sash below=0.95
    blender -b .../52-fit0.blend -P tools/blender/garment-colours.py -- .../52-fit1.blend .../52-long-robe-colours.json
    blender -b .../52-fit1.blend -P tools/blender/garment-fill.py -- .../52-long-robe-fit.blend islands=1 dx=0.2 \
      below=-0.05 above=0.2 skip=Trousers colour=Robe
    blender -b .../52-long-robe-fit.blend -P tools/blender/garment-bind.py -- .../52-bound.blend LongRobe \
      .../52-long-robe-bind.json   ({"cuffs": 1, "trunk": [the panels and their linings], "under": ["Trousers"]})
    blender -b .../52-bound.blend -P tools/blender/garment-coat-chains.py -- .../52-long-robe.blend LongRobe \
      mats=Panel,Lining closed=1 legscale=1.35
    (garment-export.py with and without `body`, fig3d-vrm.py: public/fig3d/trousers.vrm, 393 KB, 6,486 vertices, no
    springs; long-robe.vrm, 1.2 MB, 20,097 vertices, 10 chains of 5; `trousers` (slot bottom, hides) and `long-robe`
    (slot over, hides, hidesNot its sleeves, collar, cuffs, panels and lining) in PIECES, bodies ['male'], and
    look.ts `OUTFITS_M`)

- **His own numbers.** The scripts' defaults are basebody-f's. The robe's collar top to its sash against his neck and
  waist gives 1.5 (raised 0.10 m: the front panel ends at his ankles, the side panels at mid-shin, the cuffs at his
  wrists, as the reference draws); the trousers' waistband to ankle cuff against his waist and ankles gives 1.06
  (raised 0.075 m, so the gathered cuffs sit on the ankle, not the foot). His chest band for the centring is 1.25 to
  1.42 m (`chest=`). His hips' joint is at 1.036 m, his waist at about 1.15.
- **Tripo's lids** (`garment-tripo-start.py lids=`): the trousers came closed, a flat lid across the waist and one under
  each cuff. Pulled onto him, the waist's lid crossed his belly and crumpled the band's top into a ragged frill (keeping the band's
  own folds apart with `over=` made it worse). Deleted, the band lies clean.
- **Legs where his are** (`garment-shrinkfit.py legs=`): the mannequin stood wider; the cuffs sat 6 cm out and 3 cm
  behind his ankles and his feet cut through their fronts. Each trouser leg is moved, by height, onto the middle of
  his leg's skin there, fully under 0.3 m, not at all over 0.75 m; the loose thighs keep the shape Tripo gave them. A
  first try pulled the cuffs tight instead (`tightbelow=`, kept but unused): the gathers crumpled.
- **Loose, not tight**: `below=1.0` pulls only the waistband onto him; the legs are only pushed out of him.
- **Each trouser leg on its own leg** (`garment-bind.py legs`): below the hips the weights of the skin nearest it, of
  the trunk and its own leg only (the side of his middle it is on); the skirt blend of both thighs would balloon them
  across his crotch at a run. Checked on Rush_Loop: they swing with the legs and stretch at the crotch as trousers do.
- **The robe over the trousers** (`under=`, `overorder=`, `radial=`, `cutall=`): the trousers stay as fitted; every robe
  part is `over` (12 mm off him), in the order Robe, Skirt, Front, Sash, Placket, each kept outside the ones before it
  and outside the trousers. Near his skin (5b) every layer the ray from his skin crosses counts, not only the first
  (the back panel lay over the skirt over the trousers' seat and the skirt showed through it). Away from it the
  trousers' folds came through the front panel: by the nearest trouser face's normal (`under`) only part went; along
  the line out from his hips' axis (`radial`) through each panel vertex and a third of the way to each neighbour,
  every under layer crossed, pushed past by 1.5 cm, with the panels' long edges cut first (`cutall`): none left.
- **Sleeves left loose** (`armfree=1`): the sleeves are one mesh with the robe's body; pulled to 12 mm they became tight
  tubes. Cloth nearest his arm's skin is only pushed out of him; the shrinkfit's arm aim set his arms 6-7 degrees out.
- **The lining** (`garment-colours.py lining`): the panels are single sheets; each is turned to face out and a copy
  0.8 mm inside faces in, in dark red (118,20,24), both `OneSided` (culled by fig3d-vrm.py, as the sleeve dress's
  bells). The sash's lining stops at the sash (`[colour, m, top]`). Blender's Workbench ignores the culling, so the
  spring-check renders speckle red; the sheet's renderer culls.
- **What hides no skin** (`garment-colours.py above` and `arms`: faces over a height or nearest an arm in a colour of
  their own): seen on green, the collar's top showed a ring of background round his neck and the sleeve's opening
  looked through to it. The collar (over 1.53 m), the sleeves, the cuffs, the panels and the lining are `hidesNot`.
- **The skin between robe and sash** (`garment-fill.py skip=`, `colour=`): his belly showed in a strip above the sash;
  the fill's islands (box from 1.09 to 1.24 m) patch it, never in the trousers' colour (`skip`), all in the robe's black
  (`colour=Robe`: nearest, some came out gold under the back of the sash).
- **Panels on chains closed at the front** (`garment-coat-chains.py closed=1`): the chains were spread by the panels'
  angles from the front, as for an open coat, so none hung at the front and the front panel would tear down its
  middle between the first and last chain; now 10 chains evenly round from the front centre, the cloth between the
  last and the first blended across them. `legscale=1.35`: in the wide idle the trousers' calves came through the
  back panel past the giant leg spheres; with them 35% bigger none do.
- `garment-layer.py` (new): puts another bound garment of the same base into a file on its armature, so the outfit is
  checked worn together (`52-outfit.blend`).
- Colours (`52-long-robe-colours.json`): black 22,20,24 (robe, sleeves, collar, panels), lining 118,20,24, mustard gold
  178,142,52 (sash, cuffs), trim gold 200,164,78 (placket, frog buttons); trousers white 224,220,228. Not done: the
  gold edging down the panels and round the collar, the gold of the cuffs' inner face.
- Checked, running first, worn together: Rush_Loop and Run_Loop from `rush-m.blend` (the male's own, lift 0.52), then
  Jog_Fwd_Loop (0.31), Idle_Loop and Walk_Loop (0.1). At the run and the rush the panels trail back to about hip
  height, sloping down, the red lining showing under them. Hidden skin on green at rest and in motion: no holes but
  the one below. Sheet: `52-long-robe/work/pictures/male-robe-trousers-sheet.png`.
- Rough: in the wide idle the front panel is carried aside onto one thigh by the chains either side of it; looked at
  straight down a T-posed arm, a ring of background shows inside the sleeve's cuff (no game camera looks there); the
  sash's top and bottom edges and the robe's shoulders are lumpy (Tripo's coarse mesh pulled); the cuffs stand round
  the fists at the rush; the panels pass through each other (no cloth-on-cloth collision); a small hole may open at
  the inner elbow when his arms hang lower than they were fitted (Stand).

## The open robe (#16) over the trousers, game ready on basebody-m (2026-12-08, overnight, Jan asleep)

Tripo's "Male Clothes #16" (`16-open-robe-tripo.fbx`, one mesh, 57 loose parts) on basebody-m take three, worn over
the trousers (#53): a long white outer robe open down the front with wide sleeves to the wrists (`Robe`, one mesh with
its sleeves), a white cross-collar top (`Inner`, front only), a black V under it (`Under`), a black stand collar and its
trim, black bands down the front (`Bands`), a black sash with its band and silver buckle, a pleated black skirt
(`Skirt`), a white middle panel under it (`Panel`), a long black strip and ribbon down the front (`Strip`, `Ribbon`),
two tassels and ~25 silver ornaments. The mannequin's hands, bracers and boots dropped; the boots' shafts came fused to
the middle panel (P01) and are cut off under 0.37 m. Bare feet. Decisions taken without Jan: worn over the trousers
(the reference has boots, not bare legs; the robe alone also loads, `wear=open-robe`); no slits; colours by eye from
`reference.webp`; men's third outfit, `['trousers', 'open-robe']`. The whole run is `work/run16.sh` beside the garment
(`STEP=`/`END=`; needs run53.sh's trousers fit), the motion checks `work/motion16.sh`:

    blender -b .../53-trousers-fit.blend -P tools/blender/garment-tripo-start.py -- .../16-open-robe-tripo.fbx \
      .../16-placed.blend OpenRobe 1.5 loose=1 lift=0.10 arms=10 drop=<hands, bracers, boots> names=P00:Robe,P01:Panel,\
      P02:Skirt,P03:Inner,P07:Under,P08:Bands,P11:Collar,P04:CollarTrim,P14:Sash,P19:SashBand,P29:Strip,P25:Ribbon,\
      P17:TasselR,P18:TasselL cut=Panel:0.37 holes=Robe:0.12,Skirt:0.11,Inner:0.15 slits=Robe:0.07
    blender -b .../16-placed.blend -P tools/blender/garment-shrinkfit.py -- .../16-fit0.blend OpenRobe chest=1.25,1.42 \
      armfree=1 under=Trousers over=Under,Inner,Collar,Panel,Skirt,Strip,Ribbon,Sash,SashBand,Robe,Bands overorder=1 \
      pull=Inner,Under,Bands,Collar,Sash,SashBand,Panel,Strip flare=Collar:J_Bip_C_Neck:0.01 undergap=0.015 \
      underrounds=8 radial=1.15 radialrounds=8 cutall=Skirt,Robe cutsmooth=1 relax=16 relaxsmooth=8 below=0.95
    blender -b .../16-fit0.blend -P tools/blender/garment-colours.py -- .../16-fit1.blend .../16-open-robe-colours.json
    blender -b .../16-fit1.blend -P tools/blender/garment-fill.py -- .../16-open-robe-fit.blend islands=1 dx=0.2 \
      below=-0.05 above=0.2 skip=Trousers colour=Inner
    blender -b .../16-open-robe-fit.blend -P tools/blender/garment-bind.py -- .../16-bound.blend OpenRobe \
      .../16-open-robe-bind.json   ({"cuffs": 1, "trunk": [the skirt, panel, strip, ribbon, tassels],
                                     "trunkmats": ["White", "RobePanel", "RobeCollar"], "under": ["Trousers"]})
    blender -b .../16-bound.blend -P tools/blender/garment-coat-chains.py -- .../16-open-robe.blend OpenRobe \
      mats=Panel closed=1 legscale=1.35
    (garment-export.py with and without `body`, fig3d-vrm.py: public/fig3d/open-robe.vrm, 1.6 MB, 25,827 vertices,
    10 chains of 5; `open-robe` in PIECES, slot over, hides, hidesNot ['_Sleeve_', 'Collar_', 'Panel_'], bodies
    ['male'], and look.ts `OUTFITS_M`)

- **His numbers held**: Tripo made this robe on the same mannequin as the long robe (#52), so the same scale 1.5 and
  lift 0.10 put the sash on his waist, the skirt's hem at his ankles and the robe's hem 18 cm off the floor.
- **The boots fused to a panel** (`garment-tripo-start.py cut=<part>:<z>`): the mannequin's boot shafts and the white
  middle panel were one loose part (joined where the panel's hem met the boot tops), so `drop` would have taken the
  panel; its faces under 0.37 m are deleted, and loose bits under 30 vertices after.
- **The back's slits** (`slits=<part>:<m>`): the robe's back has two 80 cm slits, the open insides of its box pleats,
  which showed his back once the cloth was fitted; loops thinner than 7 cm across (their spread along their second main
  direction) are filled however long, so the sleeves' openings and the front stay open. `holes` filled the underarm
  holes (10 cm) and two small ones in the skirt and top.
- **The robe came out crumpled** (two tries, then a search): pushed vertex by vertex past every layer under it (the
  skirt's pleats over loose trousers, his wider chest and shoulders), each push spread only outward, the robe copied
  every fold under it. Tried: (1) the pushes gathered on a smooth grid round the hips (`radialgrid=1`, kept, off by
  default: smooth but it ballooned the hips, and the skirt's pleats still showed through the robe's edges); (2) the
  cuts made smooth (`cutsmooth=1`: a flat cut leaves the new points on the coarse faces' planes; kept, it helps a
  little). Daz Studio's answer for layered clothes is its smoothing modifier: smoothing iterations alternating with
  collision iterations, each layer colliding with the one under it
  (https://www.daz3d.com/forums/discussion/comment/1259351, https://www.daz3d.com/forums/discussion/comment/4175356).
  `relax=<rounds>` (with `relaxsmooth`) does that: the over parts' moves (from where Tripo had them, so their own
  folds stay) smoothed over the cloth, then each vertex pushed back only as far as it must (off his skin by its gap,
  outside every layer under it along his normal and along the line out from his hips, sampled a third of the way to
  each neighbour), 16 rounds. The robe's body and back are smooth now; its front edges and hem still ripple where the
  skirt's pleats lie under them (see Rough).
- **Sleeves and panels apart** (`garment-colours.py` `arms` `["Sleeve", "joined"]` and `split`; `garment-bind.py`
  `trunkmats`): the robe's long panels hang beside his hands, so the faces there, nearest a hand, were taken for sleeve:
  kept off the chains and on his hands, they tore out in spikes at the rush. Now only arm faces joined to the upper arm
  over arm faces are sleeve; Tripo had also fused each hanging sleeve's corner to the side panel, and that seam (under
  1.3 m, between sleeve and the rest) is cut apart, or the coat chains' two-ring growth took the sleeve's corner onto a
  chain and the arm, coming down to the stand, drew 30 cm blades out of it. Every vertex of the robe's own faces
  (white body, panels, collar) is weighted from his trunk's skin, as `trunk` parts are.
- **On chains, together** (`garment-coat-chains.py mats=Panel closed=1`): the robe's lower panels (`RobePanel`, under
  1.0 m), the skirt, the middle panel, the strip, the ribbon and the tassels hang on one set of 10 chains evenly round
  from the front, so the layers swing as one (the pink robe's rule: a coat rides the skirt's chains) and
  don't pass through each other; the tassels too, or they followed his thigh and jutted out at the rush.
- Colours (`16-open-robe-colours.json`): white 228,228,232 (robe, sleeves, panels, collar band), inner white 236,236,238
  (top, middle panel), black 26,26,30 (skirt, strip, ribbon, bands, V, stand collar, tassels), sash 30,30,34, silver
  184,186,194 (collar trim, buckle, ornaments); the trousers stay white. Not done: the silver embroidery on the
  shoulders and hems, the black edging of the robe's front.
- Checked, running first, worn over the trousers: Rush_Loop and Run_Loop from `rush-m.blend` (lift 0.52), then
  Jog_Fwd_Loop (0.31), Idle_Loop and Walk_Loop (0.1): at the run and the rush the robe, skirt and panels stream back
  together to about hip height, sloping down; standing and walking they hang. Hidden skin on green standing and at the
  rush: no holes (a sliver of background between the stand collar and the back of his neck from the side, as the long
  robe's). Sheet: `16-open-robe/work/pictures/open-robe-sheet.png`.
- Rough: the robe's front edges and hem ripple where the skirt's pleats lie under them, and its back keeps two creases
  where the pleats' slits were filled (Tripo's coarse mesh fitted over three layers; a cloth sim or a hand pass would
  settle it); the wide sleeves stand out as flat flaps behind the arms at the rush; at the jog's raised knee the
  front chain kicks the skirt's front forward; a small black ornament rides down to the skirt's back hem; no
  cloth-on-cloth collision beyond the shared chains; 25,800 vertices, the most of any piece (the cuts over the coarse
  robe and skirt).

## The sheer hanfu (#44) over the trousers, game ready on basebody-m (2026-12-08, overnight, Jan asleep)

Tripo's "Male Clothes #44" (`44-sheer-hanfu-tripo.glb`, its **HD mesh**: 120 MB, 2.5 million vertices in 20 segmented
parts, no UVs) on basebody-m take three, worn over the trousers (#53): a black hanfu, its torso in two halves (`BodyL`,
`BodyR`) under a crossed front (`Cross`), a stand collar with the grey inner collar of the V (`Collar`), a wide sash,
two wide hanging sleeves (`SleeveL`, `SleeveR`: one mesh each, a tube round the arm whose bag hangs on past the hand;
Tripo made no separate fitted sleeve or cuff), a pleated skirt in two overlapping parts (`Skirt`, `SkirtR`), a
front panel (`Front`), a side ribbon (`Ribbon`) and four silver pendant chains (`ChainR`, `ChainL`, `Chain2`, `Chain3`).
Modelled arms down, about 15 degrees out. Dropped: hem debris at the floor (P14, P17, P18), a 2 mm bead (P19) and a
pin hanging behind the right sleeve (P16). Decisions taken without Jan: worn over the trousers (the skirt trails back at
the run and the rush, and bare legs would show; `wear=sheer-hanfu` alone also loads); no slits; the sheer layers drawn
opaque (no alpha blending, which brings draw-order trouble), a shade lighter than the robe; colours by eye from
`reference.webp`; men's fourth outfit, `['trousers', 'sheer-hanfu']`. The whole run is `work/run44.sh` beside the
garment (`STEP=`/`END=`; needs run53.sh's trousers fit), the motion checks `work/motion44.sh`:

    blender -b .../53-trousers-fit.blend -P tools/blender/garment-tripo-start.py -- .../44-sheer-hanfu-tripo.glb \
      .../44-placed.blend SheerHanfu 1.65 drop=<P14,P16,P17,P18,P19> names=<tripo_part_N:Name,...> decimate=14000 \
      decmin=120 arms=14 widen=1.18 move=tripo_part_2:0/-0.04/0,tripo_part_3:0/-0.04/0
    blender -b .../44-placed.blend -P tools/blender/garment-shrinkfit.py -- .../44-fit0.blend SheerHanfu chest=1.25,1.42 \
      armfree=1 under=Trousers over=Collar,BodyL,BodyR,Cross,Skirt,SkirtR,Front,Sash,Ribbon,SleeveL,SleeveR overorder=1 \
      pull=Collar,BodyL,BodyR,Cross,Sash flare=Collar:J_Bip_C_Neck:0.01 undergap=0.015 underrounds=8 radial=1.15 \
      radialrounds=8 loose=SleeveL,SleeveR cutall=none cutsmooth=1 relax=16 relaxsmooth=8 below=0.95 \
      seams=SleeveL:BodyL,SleeveR:BodyR,BodyL:BodyR,BodyL:Cross,BodyR:Cross,BodyL:Collar,BodyR:Collar,Collar:Cross,\
      BodyL:Sash,BodyR:Sash,Cross:Sash
    blender -b .../44-fit0.blend -P tools/blender/garment-colours.py -- .../44-fit1.blend .../44-sheer-hanfu-colours.json
    blender -b .../44-fit1.blend -P tools/blender/garment-fill.py -- .../44-sheer-hanfu-fit.blend islands=1 dx=0.2 \
      below=-0.05 above=0.2 skip=Trousers colour=BodyL
    blender -b .../44-sheer-hanfu-fit.blend -P tools/blender/garment-bind.py -- .../44-bound.blend SheerHanfu \
      .../44-sheer-hanfu-bind.json   ({"cuffs": 1, "trunk": [skirts, front, ribbon, chains], "under": ["Trousers"]})
    blender -b .../44-bound.blend -P tools/blender/garment-coat-chains.py -- .../44-chained.blend SheerHanfu mats=Panel \
      closed=1 legscale=1.35
    blender -b .../44-chained.blend -P tools/blender/garment-sleeve-chains.py -- .../44-sheer-hanfu.blend SheerHanfu \
      measure=Sleeve along=0.4 chains=6 bones=4 stiffness=0.3 gravity=0.6
    (garment-export.py with and without `body`, fig3d-vrm.py: public/fig3d/sheer-hanfu.vrm, 1.4 MB, 23,640 vertices,
    22 spring chains (10 of 5 for the skirt and what hangs with it, 12 of 4 for the sleeves); `sheer-hanfu` in PIECES,
    slot over, hides, hidesNot ['_Sleeve_', '_Collar_', 'Panel_'], bodies ['male'], and look.ts `OUTFITS_M`)

- **Tripo's HD mesh, decimated first** (`garment-tripo-start.py decimate=<vertices>`, `decmin`): every part cut down by
  Blender's Decimate (collapse) to its share of 14,000 vertices by surface area, at least 120 a part (the pendant
  chains), before anything else: 2.5 million vertices became 15,800 in 40 s, the outline and the big folds kept, the
  embroidery's relief mostly gone. The fit's long-edge cuts near his skin bring it to 22,300; cutting every long edge of
  the skirts as well (`cutall`, the open robe's way) took it to 45,000, so they are cut only near him. The HD parts are
  partly thick shells (two surfaces 5-7 mm apart over about half their faces): left as they are, one colour a part.
- **His numbers**: Tripo's height here is collar to floor, so scale 1.65 with no lift puts the sash on his waist (1.07 to
  1.21 m), the hem on the floor and the collar top at 1.62 m (flared about his neck). The mannequin was slim: its chest
  was 20% narrower than his and its sleeves hung 3.5 cm inside and 4 cm behind his arms, so `widen=1.18` (x only,
  about his middle) and the sleeves moved 4 cm forward. Without it his shoulders and upper arms came through and the
  left sleeve was pulled into a tight short sleeve.
- **Sleeves last, and loose**: `overorder` keeps each over part outside the ones before it, so with the sleeves listed
  before the skirts the skirts were pushed out round the hanging sleeves and ballooned at the sides. The sleeves come
  last and are `loose` (only pushed out of him).
- **Seams closed** (`garment-shrinkfit.py seams=<A>:<B>,...`, new): Tripo's parts met edge to edge, and each pulled or
  pushed on its own they parted by 6-25 mm (the back's middle seam, the armholes, the neckline, the sash's edges), his
  skin showing in lines. Each A edge vertex within 5 cm of B goes onto B's nearest point and 3 mm on toward his skin,
  the ring inside it half as far: A's edge tucked under B.
- **The sleeves' bags on chains** (`garment-sleeve-chains.py measure=`, `along=`, new): the sleeve dress's chains need
  `_hang_t`/`_hang_r` from `garment-sleeve-hang.py`, which only runs on T-posed bells; `measure=Sleeve` works them out
  at rest from the Sleeve-coloured faces. First try (the sleeve dress's way, cloth more than `near` off the arm's line
  on chains across the arm): a hanfu sleeve is a wide tube round the whole arm (5-10 cm off its line) whose bag hangs on
  40 cm past the hand, so the tube round his upper arm went on the chains, flapped off his shoulder at the jog and
  showed his arm. `along=0.4` puts only the cloth past 0.4 m along the arm (the end of his forearm) on chains: 6 round
  the sleeve from under it, 4 bones each to its end, all on the upper arm, soft (stiffness 0.3, gravity 0.6, as VRM
  bells are). Standing they hang by his legs; at the run and the rush they stream back behind his arms.
- **One set of chains for what hangs** (`garment-coat-chains.py mats=Panel closed=1`): the skirts, the front panel, the
  ribbon and the pendant chains all have `Panel` colours, so they swing together (the open robe's rule) and none of
  them hides skin.
- **Colours** (`44-sheer-hanfu-colours.json`; `garment-colours.py`'s `below` now also takes a list of `[z, colour]`
  bands, highest first): black 22,22,26 (body, cross front, stand collar over 1.5 m), sash 26,26,30, front panel
  20,20,24, grey inner collar 92,92,100, sleeves and skirt 44,44,52 (the sheer layers, opaque, a shade lighter), the
  skirt paler to the hem (66,66,74 under 0.6 m, 100,100,110 under 0.28 m: Tripo's coarse faces give the bands ragged
  edges, which reads as a fade), ribbon 150,150,160, silver 184,186,194 (pendants). Not done: the silver embroidery on
  the shoulders and down the panels, the silver cuffs, the sash's ornaments, real see-through.
- Checked, running first, worn over the trousers: Rush_Loop and Run_Loop from `rush-m.blend` (lift 0.52), then
  Jog_Fwd_Loop (0.31), Idle_Loop and Walk_Loop (0.1). At the run and the rush the skirt, panel and chains stream back to
  about hip height, sloping down, his white trousers showing in front; the sleeves trail behind his arms. Hidden skin on
  green standing and at the rush: no holes. The VRM parses and its springs step in three-vrm under Node (3 s, arms
  lowered: every joint finite, median 8 degrees off straight down). `garment-spring-check.py`'s "through" counts
  measure the first mesh in the file, here the layered trousers, so they mean nothing for this outfit. Sheet:
  `44-sheer-hanfu/work/pictures/sheer-hanfu-sheet.png`; `work/greenhide.py` renders a sprung file with the wardrobe's
  hiding rule (on green, or a grey "look").
- Rough: the torso is lumpy (the HD mesh's embroidery and folds decimated, then pulled onto a wider chest); a strip of
  skin shows at the front of each armpit once his arms move (the sleeve is weighted on the arm, the body's armhole on
  the trunk, and the seam opens); the skirt's grey bands are ragged; at the jog the sleeve bags bend round the raised
  forearms; the pendant chains are thin bars; no cloth-on-cloth collision beyond the shared chains.

## Garments from Marvelous Designer, back into Blender (`garment-md-import.py`, `garment-md-rig.py`)

Made for Robe 1, Jan's MD dress, archived on 2026-12-07: the scripts' full description and Robe 1's run are in
`tools/blender/archive/README.md`. `garment-md-import.py` brings an MD OBJ in where it was draped and hides MD's
avatar; `garment-md-rig.py` rigs any MD mesh by position (slits, sleeve chains, a wrap layered on an underskirt).

## The animation bench (R5.17, 2026-12-07): clips made in Blender

The figures' motion moves out of `layer.ts` into clips keyed on the J_Bip skeleton both bases share
(`.claude/skills/animation/SKILL.md`). The first: the run and the max-speed rush.

    blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/anim-rush.py -- public/fig3d/clips.glb art/source/3d/base/anim/rush-f.blend
    blender -b art/source/3d/base/anim/rush-f.blend -P tools/blender/anim-strip.py -- Rush_Loop art/source/3d/base/anim/Rush_Loop-f.png
    blender -b art/source/3d/base/anim/rush-f.blend -P tools/blender/moves.py -- public/fig3d/moves.glb

- `anim-rush.py` bakes `Sprint_Loop` (base-clip.py's `bake`, now importable) and lays the rush on as data (`CLIPS`):
  the run's wobble steadied about its own mean (layer.ts's old `STEADY` shares), the hips dropped, the back leaned
  joint by joint to `lean` degrees (spine, chest and upper chest each, so it is one straight line; the pelvis as the
  clip tips it), the neck and head lifted to look ahead, the legs worked back onto the clip's own footfalls by a
  two-bone solve in the plane the clip bent each knee (so the feet keep the clip's ground and pace), the collarbones
  drawn back, and the arms streamed back with some of their swing and the elbows nearly open (aimed from the arm at
  rest: turned the least way from the clip's swing, a forward-swung arm flipped over and the shoulder bulged out in
  front, which Jan caught on the male). It writes `Rush_Loop` (back 50°) and `Run_Loop` (40°, half the arms,
  Jan's pick for the 5.4 m/s run) and keeps each
  as `<clip> (scripted)` for `anim-read.py`. It prints each clip's pace off a planted toe; in the game that times
  FIG_SIZE (0.8) is the gait's `pace`.
- `Sprint_Loop` already leans ~32° hips to neck on its own, its chest ~40 (the old code's pitch, hinge and slant
  were on top of that). Jan's 30° taken from upright stood the chest *up*, and the male read upright with a
  swayback. What reads as a lean is the back past the clip's own and the head kept in line with it: held level
  (the neck bent back against the lean), the head stood upright over the chest and the whole figure read upright
  even at a 60° back. So `neck` 0.9 of the lean and the head keeping `look` 0.55 of it.
- `anim-read.py` reads Jan's hand fixes: he turns bones in `Rush_Loop` on the frames that are wrong (live over the
  MCP, or a saved copy), and it writes each bone's own world turn against `Rush_Loop (scripted)` into the script's
  `FIXES` (only the fixed frames and the zero frames that bound them); the script eases between them round the loop.
  Round trip checked: a 20° arm fix at frame 4 rebuilds to the same hand position, frames 3 and 5 untouched.
- `anim-strip.py` renders a strip from the side and from the game's camera (workbench, any frames, tilt, facing, size).
- `moves.py` exports the armature and every authored action (not `(scripted)`, `(retargeted)` or `Stand`) to
  `public/fig3d/moves.glb` (about 110 KB, 24 fps, committed); `clips.ts` loads it before `clips.glb`.
- Blender 5.3 traps, all handled in `base-clip.py`'s `bake`: `basebody-f.blend` is saved with the body in Edit mode
  (its armature then shows no pose: set Object mode first); the glTF import, with a mesh active, adds its
  bone-shape icosphere into that mesh, and moves what was there into its hidden `glTF_not_exported` collection
  (deselect before, put back after); an action assigned by script plays only through its slot
  (`animation_data.action_slot = action.slots[0]`); and `Quaternion(Vector)` / `Vector(Quaternion)` don't round-trip
  as w, x, y, z (build a mean quaternion by components).
- The scene runs at 24 fps (the library's import), so `Sprint_Loop` is frames 0-16, 0.67 s.
- Jan's passes after the first look (2026-12-07), each a number in `CLIPS`: the planted soles set on the ground
  (`GROUND`; the library's sit 1-3 cm up); the forward reach in the air drawn in (`reach` 0.5, easing out to the
  landing over `REACH_EASE` frames, or the foot jumped 15 cm in one frame), the backswing kept; the hips `forward`
  6 cm; each flight lofted (`loft` 10 cm) and surging into its landing (`surge`); the flights made floaty by
  retiming the source (`float` 2.5: its time slowed by the flight's height squared, most at the top, so the legs
  hang and then drive down fast; planted frames keep their speed, so the pace holds; the rush is now 23 frames);
  the knees drawn in both ways in the air (`knee` 0.35 past 15° forward, `heel` 0.5 past 30° back). The landing
  leg still folds ~62° like a lunge: lowering it means landing closer. Moving the hips far forward to open it
  overstretched the legs (pace fell to 6.8: the feet would slide).
- The leg solve's knee plane comes from the clip's own bend; a leg the clip holds nearly straight (just before it
  lands) gave none, and the knee flipped in across the body on the loop's ends. It is biased forward now.
- The pace measured on each clip: rush 9.0 m/s, run 10.0 (the library's sprint is lopsided, so the run's two feet
  differ); `layer.ts` takes 7.2 and 8.0.
- Checking in the game with the session's browser pane hidden draws nothing; headless Chrome over CDP (Node's own
  WebSocket, no installs) captures the gallery, but runs the duel at ~2 fps, so the duel is Jan's to look at.
