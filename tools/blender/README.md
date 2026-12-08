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

Next: the other builds as shape keys (muscle, weight, bust, hips).

## Garments on the base bodies: the white dress (2026-12-05)

Garments are separate meshes on the body's own skeleton, rigged here by script; no generator's auto-rig. The first
is Jan's: a white dress with flared sleeves and a grey sash, made in Tripo from four ghost-mannequin views (no body
inside), in `art/source/3d/garments/white-dress/` (gitignored, with the views as `view-1..4.png`). Tripo split it
into seven parts, each a closed shell about 1 cm thick (an outer and an inner face): skirt, two sleeves, bodice, two
sash layers and a neckline strip. Its mannequin was slimmer than basebody-f (hips, seat, bust).

```
blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/garment-fit.py -- "art/source/3d/garments/white-dress/white dress 3d model.glb" art/source/3d/garments/white-dress/white-dress-fit.blend Skirt,SleeveR,SleeveL,Bodice,SashA,SashB,Trim
blender -b art/source/3d/garments/white-dress/white-dress-fit.blend -P tools/blender/garment-rig.py -- art/source/3d/garments/white-dress/white-dress.blend WhiteDress "Sash=0.30,0.31,0.36"
blender -b art/source/3d/garments/white-dress/white-dress.blend -P tools/blender/base-clip.py -- public/fig3d/clips.glb Walk_Loop art/source/3d/garments/white-dress/white-dress-walk.blend straight
blender -b art/source/3d/garments/white-dress/white-dress.blend -P tools/blender/garment-export.py -- art/source/3d/garments/white-dress/white-dress-export.glb
python tools/fig3d-vrm.py art/source/3d/garments/white-dress/white-dress-export.glb public/fig3d/white-dress.vrm white-dress
```

- **Fit** (`garment-fit.py`): the body posed into the garment (the `straight` posture, each arm aimed down its
  sleeve), the garment scaled to the body's shoulders, then pushed off the skin by cylinders about the spine and the
  arms (each height and angle: skin's outermost against cloth's innermost, grown and smoothed, so the cloth bridges
  the cleavage and the seat and keeps its folds), then the last millimetres along a smoothed body's normals. Tried
  and dropped: pushing along the nearest skin's normal (pulls cloth into the clefts), along the cloth's normals
  (Tripo's shells face both ways), a cloth sim with the body growing from a slim shape key (pulled the parts apart).
- **Rig** (`garment-rig.py`): the body's weights from the nearest skin, the trunk's for the trunk's parts and the
  arm's for each sleeve; the flare of a sleeve hangs from the upper arm (85 %), so it keeps hanging when the walk
  raises the forearm (on the forearm it swung up flat and crushed); a skirt blends from the hips into both thighs,
  each vertex leaning to its nearer leg, a little calf below the knee. Brought back to the T-pose rest by the
  inverse of each vertex's blend, as base-import.py made the body's rest.
- **Export** (`garment-export.py` + `fig3d-vrm.py`): the skeleton and the garment, no body, as a VRM 0 whose mesh
  keeps its name and whose materials are `<Name>_<Part>_CLOTH` (MToon from the donor's cloth), for R5.8's wardrobe
  to pick by fragments and bind to the wearer's bones of the same names. 826 KB.
- **Checked**: `Stand` (straight) clean. `Walk_Loop`: sleeves and bodice clean; the skirt can't both stay whole and
  cover the legs with weights alone at this walk's stride: leaning each panel hard to its leg keeps the front
  covered but the back leg comes through at the heel kick; leaning softly lets the front thigh through. The shipped
  answer (VRoid's) is skirt bone chains with spring bones and colliders on the legs; the game runs `vrm.update(dt)`.

## The bell-sleeve dress draft (2026-12-06)

From Jan's blueprint (four views: gathered floor-length skirt, dark corset band, square-necked bodice, open over-layer
with a stand collar and keyhole trim, bell sleeves hanging to the knee). `garment-draft-bell-dress.py` builds it on
basebody-f at rest (T-pose, as VRoid models garments) from her own shape, as rings of quads in separate meshes
(Overlay with collar and trim, Bodice, Corset, Skirt, SleeveL/R), for Jan to tidy by hand; then rigging with
spring-bone chains for the bells and skirt. Draft and pictures (T-pose, and arms down on quick carried weights):
`art/source/3d/garments/bell-dress/`.

    blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/garment-draft-bell-dress.py -- \
      art/source/3d/garments/bell-dress/bell-dress-draft.blend art/source/3d/garments/bell-dress

Measures are named at the top of the script (neckline, corset, keyhole widths, hem, folds, bell length).

Iterated against the blueprint (2026-12-06): the script now also writes `checks/` (body painted red, seven views per
pose, collar and shoulder close-ups) and prints `EXPOSED <pose>`: body vertices that should be covered whose
outward normal meets no cloth. What it took: the skirt falls in a straight line from a gather under the corset (the
outer hull of its profile, so it doesn't hug the hips); the corset is shorter (1.09-1.195); the overlay's margin is
offset along the surface where the body narrows going up, so it rides over the shoulder tops instead of skimming
them; the overlay's cross-sections take the arm roots (the armhole wall); the sleeve head takes the clavicle's
skin, tucks under the overlay, and past the head the overlay goes under the sleeve (shingled seam); the collar
tapers into the trim over its last 7 cm; the keyhole edge is tested at each point's own height. The arms-down
pictures ride on quick preview weights (overlay from the skin incl. arm roots near the shoulders, trunk-only below
1.20 and further than 15 cm from the shoulder joint); the real rig gets its own.
Left: four body vertices count as exposed, all under the skirt (crotch, back of the ankles), seen only from below;
the corset's top flares with her ribcage, a little more than the blueprint's.

Fitted to the blueprint by overlay (2026-12-06, after Jan: "overlay your current silhouette over the reference"):
`garment-overlay.py` lays the draft's flat silhouette over each blueprint view (red ours only, blue blueprint only)
and prints IoU. From 0.46-0.48 to front 0.96, side 0.90, back 0.96: the preview's arms hang like the mannequin's
(ARMS_OUT, ~18 degrees, not Tripo's 28), the skirt flares late (FLARE_P) to a smaller hem, the bell opens from
above the elbow (T_FLARE, BELL_P) to a nearly level rim (BELL_EVEN). What the side view still shows is her body:
deeper bust and hips than the mannequin.

Inside the outline too (2026-12-06, Jan: "things within the outline can run away"): the draft also renders
`checks/draft-parts-<view>.png` (cloth white, trim red, corset blue, on green), and `garment-overlay.py` now writes
`overlay-parts.png` (our part edges drawn on the blueprint; magenta dark on ours only, green dark on the blueprint
only), `overlay-blend.png` (ours half see-through over the blueprint) and prints a dark-parts IoU, the dark bands
straight down the middle and the widths every 5% of the height, in cm. Only small holes in the blueprint's mask are
filled now: filling all of them had counted the backdrop between sleeve and body as dress, which flattered the
outline scores (they are front 0.92, side 0.90, back 0.90 with that fixed).
Fixed from those checks: the corset lowered to 1.05-1.168 (28-40 cm below the collar top, as the blueprint) and made
a straight band; the neckline bar lowered to 16 cm (NECKLINE 1.285); the collar white with trim only along its top.
Dark-parts IoU front 0.35 to 0.48, back 0.41 to 0.51. Not fixed: the blueprint shows backdrop between each sleeve and
the body from armpit to hip; ours hangs against her side. A smaller rim on the bell's long side changed nothing, and
the upper arm angled out further (27 degrees) dropped the front outline to 0.74, so both were reverted.

Base-body silhouettes for blueprints (2026-12-06): the bell dress's blueprint was drawn on a slimmer mannequin
(narrower hips, broader shoulders), so part of its fit was impossible on her; Jan regenerates blueprints on her
figure. `base-silhouettes.py` renders the underlays (flat, flat with labelled landmark lines, and shaded like a
dress form with the lines), arms posed like the mannequin, front,
side and back at 1024x1536 on grey, and writes landmarks.json: her neck, shoulder, bust, underbust, waist, hips,
knee and ankle heights, with widths and depths, measured where the trunk's edges cross each height.
  blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/base-silhouettes.py -- art/source/3d/garments/silhouettes-f
The male's (2026-12-06, for Jan's men's blueprints), his pictures labelled chest for bust and without underbust (his
landmarks.json keeps the same keys): shoulders 1.44 m, chest 1.37, waist 1.20, hips 0.94.
  blender -b art/source/3d/base/male/basebody-m.blend -P tools/blender/base-silhouettes.py -- art/source/3d/garments/silhouettes-m
The lessons from the dress are in the project skill `.claude/skills/garment-modelling/SKILL.md`.

Blueprint check (2026-12-06): `blueprint-body-check.py` lays her silhouette over a new blueprint before any cloth
(red = body outside the dress). The black-and-gold robe passed: only head, neck and upper chest above its
off-shoulder neckline show.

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
## The bell-sleeve dress refit (2026-12-06, blueprint v2, rigged and exported)

Jan's bell dress refitted to the new basebody-f (Tripo, T-pose, saved 2026-12-06 14:30) and a new blueprint the image
model drew on her own underlays, so it shares their camera (ortho 1.95 m, 1024x1536, centred at z 0.84, arms 18/16/14
degrees out). Before/after: `art/source/3d/garments/bell-dress/before-after.png`; the old draft's pictures are in
`v1-old-blueprint/`.

    blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/garment-draft-bell-dress.py -- \
      art/source/3d/garments/bell-dress/bell-dress-draft.blend art/source/3d/garments/bell-dress
    python -I tools/blender/garment-overlay.py art/source/3d/garments/bell-dress
    blender -b art/source/3d/garments/bell-dress/bell-dress-draft.blend -P tools/blender/garment-rig-bell-dress.py -- \
      art/source/3d/garments/bell-dress/bell-dress.blend BellDress
    blender -b art/source/3d/garments/bell-dress/bell-dress.blend -P tools/blender/base-clip.py -- public/fig3d/clips.glb \
      Walk_Loop art/source/3d/garments/bell-dress/bell-dress-walk.blend straight
    blender -b art/source/3d/garments/bell-dress/bell-dress-walk.blend -P tools/blender/garment-spring-check-bell-dress.py -- \
      art/source/3d/garments/bell-dress/checks walk
    blender -b art/source/3d/garments/bell-dress/bell-dress.blend -P tools/blender/garment-export.py -- \
      art/source/3d/garments/bell-dress/bell-dress-export.glb
    python tools/fig3d-vrm.py art/source/3d/garments/bell-dress/bell-dress-export.glb \
      art/source/3d/garments/bell-dress/bell-dress.vrm bell-dress

- **Draft** (`garment-draft-bell-dress.py`): heights from `landmarks.json` (the band from the underbust to as far
  again past her waist; the chest bar at bust + 31 % of the way to the shoulder); the opening's trim lines measured
  off the blueprint's front, in its rows. New parts: a closed stand collar, a bodice up to the collar (the new
  blueprint has no bare neckline). Above the bust the front spans collar to bust in a straight line (the profile's
  outer hull), as the blueprint's side view.
- **Sleeves built with the arms posed** like the blueprint, then carried back to the T-pose rest by the inverse of each
  vertex's blend of bone turns (weights from the posed arm's skin; posed again they land within 0.00 mm). The bell is
  a flounce sewn on at mid-forearm: each column falls at 18 degrees out from straight down for its own length (39 cm
  outside, 58 cm at its long point, inside and behind), kept off the forearm's sleeve and the hand's skin, and pushed
  sideways off the skirt (pushed straight out from the skirt's middle it wrapped round her hips). The sleeve head
  reaches over the top of the shoulder and tucks under the overlay (the tuck tests the overlay's facing against the
  probing ray: with the arm down, the arm's line can't tell the shoulder's top from the armhole wall).
- **Posed clearance**: the overlay, bodice and collar are pushed off her posed skin in the blueprint's pose and in the
  game's stand (base-clip.py's Stand), then carried back; her shoulder's skin follows the arm and rises through a
  trunk-weighted layer otherwise. The overlay follows the arm only out from the shoulder joint.
- **Checks** (`garment-overlay.py`, the same camera, pixel for pixel): outline IoU front 0.946, side 0.937, back
  0.934; dark parts front 0.69 (the band and bar within 2-5 mm), back 0.60, side 0.37. `EXPOSED` arms down 9 (five
  under the skirt, four on top of the shoulders), T-pose 11.
  Left, explained: her elbows stand out past the blueprint's sleeve (+1-2 cm a side at z 1.08-1.18); the bells' rim
  within 2 cm but for 3-4 cm just above the long point; the blueprint draws the collar's foot as a funnel and its
  trim standing 3 cm off her upper chest (side view, and the side's low dark-part score); a thin strip at the hem
  where the blueprint looks down on it.
- **Rig** (`garment-rig-bell-dress.py`): the draft's weights kept; the skirt 8 chains of 4 from just under the band,
  each bell 3 chains of 3 from the flounce's seam (Jan: "medium"); joined into one mesh, `BellDress`, materials
  `BellDress_{Cloth,Trim,Corset}_CLOTH`. Colliders in two sets: the skirt's chains keep off spheres on the hips,
  thighs and shins as big as the skirt's clearance round each leg (never smaller than the leg); the bells keep off her
  arms and hands (fists) and off spheres reaching just past the skirt. Settings: skirt stiffness 0.75, gravity 0.15,
  drag 0.4, hit 4 cm; bells 0.6, 0.25, 0.35, 3 cm.
- **Spring check** (`garment-spring-check-bell-dress.py`): plays the springs as three-vrm does (VRM 0, bones unturned at rest)
  over a baked clip (drops the clip's keys on the chains first: base-clip.py keys every bone) and renders red-skin
  frames: `springs-stand-walk.png`. Stand: 12 exposed (under the skirt). Walk_Loop: 68-169, the trailing ankle under
  the back hem and fists leading out of the bells on the forward swing. Chains from her hips' line, or leg-sized
  colliders, let her thigh straight through the skirt; 12 chains did no better than 8 once the chains hung from the
  waist.
- **Export**: `garment-export.py` now writes `<glb>.springs.json` (chains, settings, colliders in glTF's terms);
  `fig3d-vrm.py` turns it into `secondaryAnimation`, one collider group per bone and set, each spring group keeping
  off its own sets (the hair branch's springs.json, without sets, still works). `bell-dress.vrm`: 933 KB, 54 humanoid
  bones, 50 spring joints, 35 colliders; three-vrm loads and steps it.

Then to Jan's original reference (2026-12-06, "It sucks. Fix it. The front should be open"; the blueprint had
covered the reference's open front by accident; the reference picture is Jan's, not in the repo): no collar; the
over-robe's lapels go round the back of the neck, just up it, and sweep wide round the outside of the bust down to
the band (`W`, half-widths at her landmarks); the strapless bodice stops at its dark top edge across the lower bust
(`NECKLINE`), cleavage bare above it. Jan then: "her bust is popping out. It should be only the top half of the bust
showing": the edge moved to just over the bust's fullest line (bust + 12 % of the way to the shoulder), and the bodice
wraps further round the bust's sides (to 97 % of the body's width, not 85 %), well under the lapels. Lapels keep the
blueprint's dark trim (Jan). The sleeves are sewn on 2 cm past the
shoulder joint (`SLEEVE_TOP`, halfway down the shoulder), the over-robe covering the shoulder's top; the bell keeps
its long drape, its opening at the forearm. With no collar to stay joined to, the overlay's shoulders follow her
skin's own weights, and it is pushed off her skin at rest too (her trapezius bumped up through its flat top rows
once the collar's foot no longer hid them). The checks skip skin inside the opening (`arm['open_front']`, at rest).
The blueprint's scores no longer apply to the neckline (outline front 0.944, side 0.932, back 0.932). EXPOSED arms down
38: 20 under the bust and 7 under the skirt are rays running down inside the dress and out of the hem, 11 on the
shoulders. `refit2-vs-reference.png` sets the draft beside the reference. VRM rebuilt: 768 KB, same chains.

Tried in the game (2026-12-06, Jan: "test it on the duel"), on a scratch copy of main, not committed: the wardrobe
binds a piece's meshes but not its spring bones, so the test wears `basebody-f-bell-dress.vrm` (`garment-export.py
... body`: her body and the dress in one file, springs and all) as each fighter's body, with
`vrm.springBoneManager.reset()` after `rotateVRM0` (the black-gold-robe hand-over's line) and the springs stepped in
1/60 s. In the gallery (`?rt&fig3d&clip=Idle_Loop`) the game's idle bends her elbows and stands her feet wide, which
the Blender checks never did: the bells stood out like wings (stiffness 0.6 over gravity 0.25, and leg spheres sized
to the skirt moving out with the stance). Now the bells are soft (stiffness 0.2, gravity 0.6) and keep off her arms,
fists and hips only. Left open: in that wide idle the skirt parts round her legs (the black-gold robe's too).

The running clips (Jan's rule: Sprint_Loop, then Jog_Fwd_Loop, before Walk_Loop and Stand): unslit, the lifted knee
split the front between two chains and the trailing leg left by the back (`springs-sprint.png`, `springs-jog.png`). No
set of chains and colliders closes a floor-length skirt round a stride of over a metre. Jan chose slits: side slits
didn't help (the knee goes through the front, not the sides), so the skirt is cut at the front and the back from her
hips' line (`SLIT_TOP`, `SLITS`) to the hem, closed at rest (the vertical edges split, each panel keeping its own
copy). Below the hips the skirt is a left and a right half, each riding its own leg: the rig turns the chains so each
slit falls midway between two, and below a slit's top the cloth either side of it follows only its own side's chain
(the 'grid' vertex attribute keeps every vertex's place in the grid for the rig). Running, the legs now come out
through the slits (`springs-slits-*.png`); walking, a knee sometimes presses through beside the front slit; standing
the slits stay closed. The gown-wearer's gliding run (Jan liked it) is noted for R5.10 in the hand-over.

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
normals, the move spread over the cloth's edges), copies her skin weights (`garment-rig.py`'s rules, with each vertex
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

## Robe 1 (2026-12-06): Jan's own Marvelous Designer dress, brought in and rigged

Jan draped this dress by hand in Marvelous Designer 2026 on basebody-f at rest (the T-pose), and exported it as CLO's
OBJ (millimetres, Y up, one material per pattern group, MD's avatar along as an unnamed material). It's Jan's
design, kept as draped: a short bodice (the midriff bare), wide straight sleeves with cream cuff bands, a pleated
underskirt with its waistband, and a wrap overskirt open at the front. Colours are Jan's call ("cool, purples"):
a violet bodice, lavender sleeves, lilac cuffs and underskirt, a deep indigo wrap. Rest pose = draping pose, so
there's no unposing.

    blender -b art/source/3d/base/female/basebody-f.blend -P tools/blender/garment-md-import.py -- \
      art/source/3d/garments/md/robe1-try.obj art/source/3d/garments/robe1/robe1-import.blend \
      art/source/3d/garments/robe1/checks [art/source/3d/garments/md/basebody-f-avatar-tpose.obj]
    blender -b art/source/3d/garments/robe1/robe1-import.blend -P tools/blender/garment-md-rig.py -- \
      art/source/3d/garments/robe1/robe1.blend Robe1 uslit=270:0.80,90:0.75 wslit=90:0.70 utop=1.02:0.86
    blender -b art/source/3d/garments/robe1/robe1.blend -P tools/blender/base-clip.py -- \
      public/fig3d/clips.glb Sprint_Loop art/source/3d/garments/robe1/robe1-Sprint_Loop.blend
    blender -b art/source/3d/garments/robe1/robe1-Sprint_Loop.blend -P tools/blender/garment-spring-check.py -- \
      art/source/3d/garments/robe1 sprint 0,4,8,12
    blender -b art/source/3d/garments/robe1/robe1.blend -P tools/blender/garment-export.py -- \
      art/source/3d/garments/robe1/robe1-export.glb            (add `body` for basebody-f wearing it)
    py -3 -I tools/fig3d-vrm.py art/source/3d/garments/robe1/robe1-export.glb \
      public/fig3d/robe1.vrm robe1     (VRM 1.0, no donor)

- **`garment-md-import.py`**: imports the OBJ with the axes `garment-avatar.py` exported the avatar with (scale 0.001,
  forward -Z, up Y), so it lands where it was draped, and splits it into one object per material. For each piece it
  prints the vertices inside the skin and the cloth's median gap to it, against the current body (and against MD's
  avatar OBJ, if given). It saves, then renders red-skin views (`import-{front,left,back,right}.png`). A piece lying on
  the skin (median gap under 1 mm) is MD's avatar: hidden. robe1: nothing inside today's body, so Jan had already
  draped it on the 14:30 sculpt (the old avatar OBJs are 7 mm off it in the median and 86 mm at most).
- **`garment-md-rig.py`**: `garment-springs.py` for any mesh. MD's triangles have no rows and columns, so everything
  goes by position: angle round the hips or the arm, and each face's side of the body. `parts=` names each MD
  material's role (Bodice, Sleeve, Underskirt, Wrap; `+Cuff` for its small islands). Steps:
  - *Budget*: collapse decimation, the same share for every piece (`tris=8000`): 28,274 to 8,159 tris.
  - *Slits*: a vertical half-plane at an angle round the hips, from the hem up, bisected into the mesh and split.
    Vertices within 4 mm of the plane are snapped onto it first, or the cut leaves slivers that get both legs' weights.
  - *Bodice*: the trunk and arm roots. *Sleeves*: the same arm's skin. Within 2-6 cm of the bodice they take the
    bodice's weights, so the armhole seam never opens. The loose cloth (over 5 cm off the arm) hangs on 6 chains of
    4 round the arm. *Cuffs*: the nearest sleeve vertex.
  - *Underskirt*: no springs (Jan): skinned like a hakama. The trunk above `utop` z0, legs below z1, each half on its
    own thigh. Below the knee, 85 % on the shin (`ushin`). Slits at the centre front (to 0.80) and back (to 0.75).
  - *Wrap*: 7 chains a side under the waistband, none across the front opening or the back slit (to 0.70). The
    cloth's angular coverage is found by rays from the hips' axis. A side's cloth is clamped into its own half before
    picking its two chains: unclamped, cloth just past the back centre wrapped round to the chain at the far front and
    the hem shredded. Half the cloth is on its own leg (`legshare`). **Where it lies within 1.5 + 4 cm of the
    underskirt it takes the underskirt's weights** (`layer=`), the outer layer following the one under it, or the
    underskirt came through at the seat.
  - *Colliders*: as `garment-springs.py`. The leg spheres are as big as the wrap's clearance at rest allows.
  - Springs: wrap 2.0 / 0.05 / 0.4 / 0.04; sleeves 0.5 / 0.5 / 0.5 / 0.03 (soft, so the T-pose-built sleeves hang when
    the arms come down; untuned, waiting for Jan's run clip).
- Checks (raw clips; pictures in `checks/`, `robe1-result.png`): **Idle_Loop** and **Walk_Loop** clean (a few cm² at the
  hip, the trailing calf through the back slit walking). **Sprint_Loop** and **Jog_Fwd_Loop**: legs stay covered, but
  each underskirt half turns rigidly with its thigh and stands out like a board, and the wrap folds over it. Two tries
  (more shin; a 55 % leg share, which let the whole leg out of the front slit) didn't fix it. Shipped games use helper
  bones that follow the thigh part way, which needs VRM 1.0's node constraints; Jan chose to keep it on the legs until
  then. The `through` counts at a run (~100-270) mostly count skin under the stiff panels' far side, not bare skin:
  read the pictures.
- In three-vrm 3.6.1 (Node): `robe1.vrm` (364 KB, 5 MToon materials `Robe1_{Bodice,Sleeve,Cuff,Underskirt,Wrap}_CLOTH`)
  and `basebody-f-robe1.vrm` (958 KB) parse. 132 spring joints, 39 colliders, 120 steps with a raised thigh, no NaN.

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
