// R5.6, the figure in 3D (plan.md): the spike in a fight. A see-through three.js canvas laid over the fight's own,
// under the same camera (orthographic, tilted back from straight down by the view's tilt): each fighter a VRM
// standing where the scene draws its feet, turned by its facing, moved by the library's clips by how fast it goes.
// A spike's shortcuts, all owed if R5.6 is built on: the figures are over everything the scene draws (rock nearer
// the eye doesn't hide them, effects don't cover them), every fighter is the same model, and strikes, casts, dashes
// and hits have no motion of their own yet.
import type { VRM, VRMSpringBoneManager } from '@pixiv/three-vrm';
import {
  AlwaysStencilFunc,
  type AnimationAction,
  AnimationMixer,
  Group,
  LoopOnce,
  Euler,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshDepthMaterial,
  NotEqualStencilFunc,
  NoToneMapping,
  type Object3D,
  OrthographicCamera,
  Quaternion,
  ReplaceStencilOp,
  Scene,
  type Skeleton,
  type SkinnedMesh,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { RtFight } from '../../../core/realtime/fight.ts';
import { loadClips, retarget } from './clips.ts';
import type { SwordLead } from '../floatSword.ts';
import { findHair, type Hair, moveHair } from './hair.ts';
import { relight, sunlight } from './lit.ts';
import { dress, type Look, setRamps } from './look.ts';
import { applyShape, type Shape } from './shape.ts';
import { flashFigure, shadeFigure } from './shade.ts';
import { wash } from './wash.ts';
import {
  BODIES,
  carrySprings,
  fit,
  hidersOf,
  hideUnder,
  Models,
  offFor,
  pieceById,
  PIECES,
  shapeKeys,
  wear,
} from './wardrobe.ts';
import { FigurePaint, PAINT } from './paint.ts';

/**
 * A pose over a clip (Jan, on the first rush: "its just tilting the model and not really positioning it properly"):
 * `pitch`, how far the whole figure tips forward about its feet (radians, a little); `bend`, how far it folds
 * forward through the spine and chest with the head held up to look ahead (the lean of a runner, made in the body);
 * `trail`, how far the arms are swept back behind it (1 whole; under 0 they are held out ahead); `sink`, metres it
 * drops toward the ground; `hinge`, how far the trunk leans forward from the hips, the back kept straight and the
 * legs left under it (a runner's lean: the feet stay under the weight, so it does not look about to fall).
 */
interface Pose {
  pitch: number;
  hinge?: number;
  /** How far the figure is slanted into its way: metres forward for each metre up, the feet where they were (Jan,
   *  drawing a slash: "i think the trick of the lean is to transform it like this /... Where the body stretches
   *  towards that direction"). */
  slant?: number;
  bend: number;
  trail: number;
  sink: number;
}
/**
 * A sword swing in the body (Jan: "figure out the step/lean per swing. Make sure it floes properly and isnt just
 * arbitrary"). Nothing here is keyed to a clock: the floating sword leads (floatSword.ts SwordLead) and the body
 * reads it, so they cannot come apart. `turn`: the trunk turns toward where the blade is round the body, this
 * share of the blade's angle and no more than `most` (radians), so it coils to the side a cut is drawn back to and
 * turns through with the sweep; the head turns back `look` of that, kept on the aim. The weight goes onto the front
 * foot by how far the blade is in front (nothing with it out to the side, all with it dead ahead): the trunk folds
 * `bend`, the figure tips `pitch` and drops `sink` metres, and the legs open into a step, the stepping foot's
 * thigh forward `thigh` and its knee bent `knee`, the other leg trailing `rear` with its knee soft `soft`. The
 * foot that steps is the one on the side the blade came from, so a string's cuts, one from each side, walk
 * forward foot by foot as the rules step the fighter in. `ease` is how fast the body follows (a second): slower
 * than the blade, so the weight arrives behind the edge and a string reads as one flow.
 */
const SWING = {
  turn: 0.42,
  most: 0.75,
  look: 0.8,
  bend: 0.26,
  pitch: 0.07,
  sink: 0.1,
  thigh: 0.6,
  knee: 0.75,
  rear: 0.35,
  soft: 0.2,
  ease: 16,
  redraw: 0.03,
  /** The pace (m/s) from which a swing takes no step: the legs are the stride's. */
  still: 1.4,
  /** Whether a swing takes its step at all (Jan: "just keep it off for now"; the trunk still turns with the blade). */
  steps: false as boolean,
};
/**
 * The gaits (Jan: "can you make the run lower to the ground? So there are three different animations? walking,
 * running and dash? Maybe we can add something in between"): the clip, the least speed it plays from (m/s, at a
 * reach of 1), the speed it was made at, and its pose. A walk upright, a jog as a run starts, the run bent low, and
 * near a run's built-up top speed (RT_BODY.runTop) the rush, folded right over with the arms trailing.
 * R5.17: the run and the rush are clips made in Blender (tools/blender/anim-rush.py, public/fig3d/moves.glb), the
 * lean, the drop and the arms streamed back all in them, so no pose is laid over them here (Jan: "it should be
 * completely blender now instead of code"). Their pace is the speed a planted foot goes back in the clip (9.0 and
 * 10.0 m/s on the 1.62 m body, measured by anim-rush.py) at the figure's size (FIG_SIZE), so the feet don't slide.
 */
const GAITS: readonly ({ clip: string; from: number; pace: number } & Pose)[] = [
  { clip: 'Idle_Loop', from: 0, pace: 0, pitch: 0, bend: 0, trail: 0, sink: 0 },
  { clip: 'Walk_Loop', from: 0.25, pace: 1.5, pitch: 0, bend: 0, trail: 0, sink: 0 },
  // (Jan's picture of the lean, a swordsman at full tilt: the trunk thrown forward in one straight line, the head
  // up and the arms streaming behind. Pitched whole about its feet that far, 0.85 at the rush, "he looks like hes
  // about to tip over": the weight was a metre ahead of the feet. So on the ground the figure tips only a little
  // and the trunk leans from the hips, straight-backed, over legs that stay under it)
  // (and much of the lean is the slant: the whole figure sheared into its way, which stretches it forward without
  // lifting the feet or folding the back)
  { clip: 'Jog_Fwd_Loop', from: 2.6, pace: 3.8, pitch: 0.05, hinge: 0.04, slant: 0.08, bend: 0.03, trail: 0, sink: 0.03 },
  { clip: 'Run_Loop', from: 5.4, pace: 8.0, pitch: 0, bend: 0, trail: 0, sink: 0 },
  { clip: 'Rush_Loop', from: 6.9, pace: 7.2, pitch: 0, bend: 0, trail: 0, sink: 0 },
];
/**
 * Backing away (Jan: "there should be backpedalling on the gruond, slow, and a little faster. We dont need a strafe
 * cuz if its not backpedalling then its moving forward"): a figure moving against its facing (it faces its aim as it
 * strikes, figureBody.ts HEADING) plays the walk backward, and from `fast` m/s the jog backward, leaning a little back.
 * `from` is how far against its facing the way must be (the cosine).
 */
const BACK = {
  from: -0.25,
  // (Jan: "When backpedalling on the ground, make him lean backwards more", and "smaller steps too cuz it just
  // looks like running backwards": the walk played backward and quick, for short steps, up to 5 m/s, and both
  // leaning well back)
  fast: 5,
  slow: { clip: 'Walk_Loop', pace: 1.3, pitch: -0.12, slant: -0.16, bend: -0.06, trail: -0.15, sink: 0.03 },
  quick: { clip: 'Jog_Fwd_Loop', pace: 3.4, pitch: -0.16, slant: -0.24, bend: -0.1, trail: -0.25, sink: 0.05 },
};
/**
 * Off the ground, over the library's hang (Jump_Loop). A dash dives along its way. Flight (Jan: "thats a good idle
 * fly, but there should be backwards fly, and, forwards fly... Arms a little backwards when going forward and vice
 * versa"): still, it hangs as the clip has it; going forward it tips and folds into its way with the arms swept
 * back, going backward it tips back with the arms out ahead, each by its speed against `full` m/s.
 */
const AIR = {
  clip: 'Jump_Loop',
  dash: { pitch: 0.65, slant: 0.3, bend: 0.08, trail: 1, sink: 0 },
  full: 7,
  fore: { pitch: 0.55, slant: 0.3, bend: 0.06, trail: 0.9, sink: 0 },
  back: { pitch: -0.32, slant: -0.15, bend: -0.05, trail: -0.75, sink: 0 },
};
/**
 * R5.10.7's flight, the glide (Jan: "Make it actually feel like gliding instead of just hovering"): in the air the
 * figure leans into how its way is changing, as a rider or a bird does. It banks into a turn by the push toward the
 * turn's middle, atan(push ÷ g) (the airplane's bank), and tips forward thrusting and back braking (the flare),
 * both eased over `ease` seconds so a change of keys never flips it, and no further than `most` radians.
 */
const GLIDE = { g: 9.8, bank: 1, tip: 0.6, most: 0.6, ease: 0.15, smooth: 0.08 };
/** R5.10.13, a qinggong jump's pose by how fast it rises (metres a second for the whole of it): forward and legs
 *  trailing going up, upright and legs under it coming down. */
const QG_POSE = { vz: 9, pitch: 0.22, trail: 0.45 };
/**
 * The sword-finger (剑指): index and middle out together, ring and little curled into the palm, the thumb folded
 * over them. Posed on the cultivator in Blender (R5.8): each bone's turn about the model's z (the curl) or y (the
 * thumb's fold), degrees, for the right hand of a VRM 0 model, whose arm lies along +x; mirrored for VRM 1.
 */
const FINGERS: readonly [FingerBone, 'y' | 'z', number][] = [
  ['rightIndexProximal', 'z', 0],
  ['rightIndexIntermediate', 'z', 0],
  ['rightIndexDistal', 'z', 0],
  ['rightMiddleProximal', 'z', 0],
  ['rightMiddleIntermediate', 'z', 0],
  ['rightMiddleDistal', 'z', 0],
  ['rightRingProximal', 'z', -85],
  ['rightRingIntermediate', 'z', -95],
  ['rightRingDistal', 'z', -60],
  ['rightLittleProximal', 'z', -85],
  ['rightLittleIntermediate', 'z', -95],
  ['rightLittleDistal', 'z', -60],
  ['rightThumbMetacarpal', 'y', 35],
  ['rightThumbProximal', 'y', 35],
  ['rightThumbDistal', 'y', 30],
];
type FingerBone =
  | `right${'Index' | 'Middle' | 'Ring' | 'Little'}${'Proximal' | 'Intermediate' | 'Distal'}`
  | `rightThumb${'Metacarpal' | 'Proximal' | 'Distal'}`;
const POSED = [
  'hips',
  'spine',
  'chest',
  'upperChest',
  'neck',
  'head',
  'leftUpperArm',
  'rightUpperArm',
  'rightLowerArm',
  'rightHand',
  'leftLowerArm',
  'leftUpperLeg',
  'rightUpperLeg',
  'leftLowerLeg',
  'rightLowerLeg',
  ...FINGERS.map((f) => f[0]),
] as const;
const Y_AXIS = new Vector3(0, 1, 0);
/** The share of a forward lean the neck and the head each turn back by, to keep the eyes ahead. */
const HEAD_UP = 0.3;
const REST: Pose = { pitch: 0, hinge: 0, slant: 0, bend: 0, trail: 0, sink: 0 };
const SLANT = new Matrix4();
/**
 * The clips of a stride, which share one beat (Jan: casting or swinging on the move "resets the steps which comes
 * out weird", and "the backpedalling, its not working"): going from one to another, or from forward to backward,
 * used to start the new clip from its first frame, and a pace near a gait's edge flipped between two many times a
 * second, each flip a restart. Now a figure keeps one place in its stride (`Fig.phase`) that every stride clip is
 * shown at, so a change of gait or of direction carries the step on; the clips fade over `fade` seconds, and a gait
 * once taken is kept until the pace is `keep` of the way back under its edge.
 */
/**
 * A steadier run (Jan: "its running is too wobbly"): the library's jog and sprint roll the hips, counter-turn the
 * trunk and sway the hips from side to side with every step, which from above, on a leaning body, reads as the
 * whole figure wobbling. Of what the clip gives, the hips keep `hips` of their turn, the three joints of the trunk
 * `trunk` each, the head `head`, and the hips `sway` of their way sideways; the legs and arms are the clip's whole.
 * By how much of the pose is the jog's (the walk and the rest are left as they are; the run and the rush have it baked
 * into their clips, R5.17).
 */
const STEADY = { hips: 0.45, trunk: 0.4, head: 0.5, sway: 0.3 };
const STILL = new Quaternion();
/**
 * R5.10.8: one skeleton for the meshes that share a skin. three's glTF loader gives every primitive a skeleton of its
 * own, so a garment of eleven parts had eleven, each brought up to date and sent to the GPU every frame: 146 for a
 * skirmish's sixteen figures, of 46 different. Meshes on the same bones with the same rest pose now share one.
 */
function shareSkeletons(root: Object3D) {
  const byBones = new Map<string, Skeleton>();
  root.traverse((o) => {
    const m = o as SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    const key = m.skeleton.bones.map((b) => b.id).join(',');
    const s = byBones.get(key);
    if (!s) byBones.set(key, m.skeleton);
    else if (s !== m.skeleton && s.boneInverses.every((b, i) => b.equals(m.skeleton.boneInverses[i]!))) {
      m.skeleton.dispose();
      m.skeleton = s;
    }
  });
}

function steady(fig: Fig) {
  const run = fig.mix.get('Jog_Fwd_Loop') ?? 0;
  if (run < 0.01) return;
  const b = fig.bones;
  b.hips?.quaternion.slerp(STILL, (1 - STEADY.hips) * run);
  for (const name of ['spine', 'chest', 'upperChest'] as const)
    b[name]?.quaternion.slerp(STILL, (1 - STEADY.trunk) * run);
  for (const name of ['neck', 'head'] as const) b[name]?.quaternion.slerp(STILL, (1 - STEADY.head) * run);
  if (b.hips) b.hips.position.x = fig.hipX + (b.hips.position.x - fig.hipX) * (1 - (1 - STEADY.sway) * run);
}
const STRIDE = { clips: new Set(['Walk_Loop', 'Jog_Fwd_Loop', 'Run_Loop', 'Rush_Loop']), fade: 0.07, keep: 0.86 };
/**
 * The hand that casts (Jan: "can you make his hand swing? when casting spells?"): the sword swings by itself, and
 * casting anything else the right arm starts `wind` radians out to the right and
 * sweeps onto the aim as the windup runs, then drops. `least` and `most` are how far across the body and round
 * behind it the arm can point; it comes up at `up` a second, falls at `down`, follows at `ease`.
 */
const HAND = { wind: 1.2, least: -0.7, most: 2.3, up: 16, down: 5, ease: 20, redraw: 0.05, lift: 0.12 };
/**
 * R5.8, the hand that commands the sword (Jan: "a commanding hand but more commanding and less swinging look", and
 * "a cut from left to right, the arm obviously does that in that way"): through each cut the right arm, straight,
 * points the sword-finger (FINGERS) and draws the cut's line in the air, from where it starts to where it ends:
 * `across` radians either side of the aim for a cut across (half the blade's own arc, so the hand leads and the
 * blade follows past it), from `high` to `low` (radians up from level) for a chop down and back for one up; drawn
 * back to `drawn` of the way up while a thrust forms, then straight out. It snaps there at `ease` a second, faster
 * than the blade, and holds where the stroke ended until the hand drops.
 */
const STROKE = { across: 0.6, high: 0.95, low: -0.35, drawn: 0.55, ease: 26 };
/** The spine's share of a bend each, the head's lift against it, and where a trailing arm points. */
const BEND = { spine: 0.4, chest: 0.35, upper: 0.25, neck: -0.35, head: -0.3 };
// (no arm is ever drawn longer: the stretch went with R5.17, Jan: "then dont bother, maybe just a slight lean")
const ARM = { down: 1.45, level: 1.35, clip: 0.15, least: 0.35, ahead: 0.95 };
const X_AXIS = new Vector3(1, 0, 0);
const Z_AXIS = new Vector3(0, 0, 1);
const qA = new Quaternion();
const qB = new Quaternion();
/** The figure's size against its fighter's (Jan: "decrease the size of the character by like 20%"). */
export const FIG_SIZE = 0.8;
/**
 * The shadow a figure throws (Jan: "the shadow should be an actual shadow"): its own shape laid on the ground, a
 * metre of its height falling `x` east and `z` south (the scene's SUN), in one tone.
 */
const SHADOW = { x: 0.4, z: 0.55, opacity: 0.34 };

/**
 * The shadow is thrown by the figure as it stands, not as it is shown (Jan: "i dont want the shadow to follow the
 * lean ... It should be like the character is not tilted"): without a glide's bank and tip. The flight's own pose (lying forward as it flies) stays in it. In the 3D world
 * the sun's shadow map draws each figure through `shadowDepth`, its points moved by `fig.shadowUp` (where they are
 * shown to where they would be, upright); on the tiles, the shadow's pass is drawn from the upright figure.
 */
const UP = { euler: new Euler(0, 0, 0, 'YXZ'), q: new Quaternion(), a: new Matrix4(), b: new Matrix4() };

function shadowDepth(up: { value: Matrix4 }) {
  const m = new MeshDepthMaterial();
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uShadowUp = up;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform mat4 uShadowUp;')
      .replace(
        '#include <project_vertex>',
        /* glsl */ `vec4 mvPosition = viewMatrix * ( uShadowUp * ( modelMatrix * vec4( transformed, 1.0 ) ) );
        gl_Position = projectionMatrix * mvPosition;`,
      );
  };
  m.customProgramCacheKey = () => 'fig-shadow-up';
  return m;
}

/**
 * A figure's light in a fight, matched to how the scene draws everything else (Jan, on the first lit take in a duel:
 * "it sticks out like a sore thumb"): the sun weaker and the sky stronger than on the stage, so the figure is lit
 * as flatly as the boulders are; its shadow the scene's own (black at about a third, nearly hard); the shadow map's
 * side in texels, fitted round the figures.
 */
const FIGHT_LIGHT = { sun: 1.7, sky: 1.7, soft: 1.5, res: 1024 };

/**
 * The figure's look in a fight. Jan, on the lit take over the canyon: "its still too 3d and the mismatch is jarring
 * ... I think the shaders made it worse". So the fight's own look is drawn, not lit: MToon in two flat tones with a
 * clean edge between them (a cel, as a painted figure is shaded), a cool shade not far from the light, an ink line,
 * no gloss, no rim, no shadow falling across the figure itself; only its shadow on the ground is real. &fig=lit
 * brings the lit take back.
 */
const DRAWN = new URLSearchParams(location.search).get('fig') !== 'lit';
/**
 * The last try before the figure in 3D is dropped (Jan: "I think its the model. Its too 3d"), what the games that
 * hide a 3D figure in a 2D picture do. Dead Cells renders its 3D characters small, with no anti-aliasing: here the
 * drawn figure is one texel to GRAIN CSS px, hard-edged, scaled up unsmoothed, so its edge steps as the terrain's
 * does (&grain=1 turns it off). Guilty Gear Xrd holds each pose with no in-betweens: here the pose and the turn
 * change POSES times a second while the place stays smooth (&poses=60 for every frame).
 */
const Q3 = new URLSearchParams(location.search);
const GRAIN = DRAWN ? Math.max(1, Number(Q3.get('grain')) || 2.5) : 1;
const POSES = DRAWN ? Math.max(1, Number(Q3.get('poses')) || 12) : 240;

/**
 * The figure's resolution, locked (Jan: "the 3d rig looks really good at lower res", "try locking the resolution of
 * the 3d figure? maybe add a slider"): a standing figure is drawn `px` texels tall whatever the zoom or the window,
 * as a sprite has one size, and scaled to the screen unsmoothed. The slider in the fight's corner sets it (&figpx=
 * where it starts; 0 leaves it to GRAIN, one texel to that many CSS px). `tall` is the metres that counts as a
 * figure's height.
 */
export const FIG_RES = {
  // (Jan, 2026-12-05, on his own base bodies: "increase the resolution", from 56 to 112; 2026-12-06, with hair on
  // them: "increase the res even more", to 224)
  px: Q3.has('figpx') ? Number(Q3.get('figpx')) : 224,
  tall: 1.8,
  min: 16,
  max: 1024, // (Jan: "increase the slider way more")
};

/** How fast a figure comes round to its facing (a second). */
const TURN = 45;
/**
 * A figure's tile: metres of the figure across it (room for a dive, a trailing arm and the shadow), how far down it
 * the feet are, the milliseconds a frame has for drawing figures again (one costs about 2.7 ms: a duel never
 * reaches it, and in a crowd the poses come less often instead of the frame running long), and the turn (radians)
 * that draws one again at once.
 */
const TILES = { across: 4.6, above: 0.62, ms: 6, turn: 0.12 };

const CEL = {
  toony: 0.92,
  shift: -0.2,
  shade: [0.7, 0.74, 0.8] as const,
  line: 0.5,
  lineMin: 0.0008,
  sun: 2.2,
  sky: 1.1,
};
/**
 * R5.8, the figure painted (paint.ts): lit as the canyon is painted, a softer turn into a warm shade, no ink line
 * (nothing in the painting is outlined); the paint filter breaks it into strokes after.
 */
const PAINTED = { ...CEL, toony: 0.6, shift: -0.1, shade: [0.66, 0.54, 0.47] as const, line: 0, sun: 2.4, sky: 1.0 };
const LOOK = PAINT.on ? PAINTED : CEL;

interface Fig {
  /** The share of its pose's pitch that is a glide's tip (eased as the pose is), left out of its shadow. */
  tipIn: number;
  /** Its inner turn as it would stand without the bank and tip (its shadow's; shadowDepth). */
  upInner: Matrix4;
  /** Where its points are shown to where its shadow takes them (the 3D world's shadow map; shadowDepth). */
  shadowUp: { value: Matrix4 };
  /** Where it stands, and inside that its turn to its facing. */
  spot: Group;
  inner: Group;
  vrm: VRM;
  mixer: AnimationMixer;
  acts: Map<string, AnimationAction>;
  now: string;
  /** Each clip's share of the pose now, its place in the stride (0 to 1), the pace its gait began at, and whether
   *  it is going backward (STRIDE). */
  mix: Map<string, number>;
  phase: number;
  gait: number;
  backing: boolean;
  /** In the air: its velocity last frame, how hard it is speeding, slowing and turning (m/s², eased), and the bank and
   *  lean that come of it (GLIDE). */
  was: { vx: number; vy: number } | null;
  ax: number;
  ay: number;
  bank: number;
  tip: number;
  /** The facing drawn, eased toward the fighter's. */
  turn: number | null;
  /** Its pose over its clip, eased toward the gait's (Pose), and the bones it is made in. */
  pose: Pose;
  bones: Partial<Record<(typeof POSED)[number], Object3D>>;
  /** Each posed bone as the clip last left it, before the pose was laid over it. */
  clipped: Partial<Record<(typeof POSED)[number], Quaternion>>;
  /** The hips' place sideways standing, and as the clip last left it (STEADY). */
  hipX: number;
  hipClip: number | null;
  /** -1 where the model's bones face the other way round (a VRM 0 model, turned about by rotateVRM0), else 1. */
  flip: number;
  /** The spring bones of the pieces it wears (wardrobe.ts carrySprings), stepped with its own. */
  springs: VRMSpringBoneManager[];
  /** Its own colours and what it has on (look.ts), or null as the model was painted. */
  look: Look | null;
  /** Its long hair's chains and how they are turned (hair.ts). */
  hair: Hair;
  /** Seconds since its pose last changed (the pose is held between). */
  held: number;
  /** Seconds since its spring bones were last stepped (FAR_SPRING). */
  springHeld: number;
  /** Whether its tiles show it as the view is now, and the turn they were drawn at. */
  fresh: boolean;
  turned: number;
  /** A swing in the body (SWING): the trunk's turn (radians, toward its right), the weight forward (0 to 1), the
   *  foot stepping (1 right, -1 left), and both as they were last drawn. */
  twist: number;
  step: number;
  foot: number;
  drawnTwist: number;
  drawnStep: number;
  /** The commanding hand (HAND): how far the arm is raised (0 to 1), where it points off the facing (radians,
   *  toward the right), and both as last drawn. */
  hand: number;
  point: number;
  drawnHand: number;
  drawnPoint: number;
  /** How far the commanding arm is lifted from level (radians; STROKE), and as last drawn. */
  lift: number;
  drawnLift: number;
}

/**
 * The pose over the clip, in the bones (after the clip has set them, before the VRM takes them up): the bend shared
 * down the spine with the neck and head lifted against it, and the upper arms swung from where the clip has them
 * toward hanging swept back (or out ahead), by how far they trail.
 */
function bendBody(fig: Fig) {
  const { trail } = fig.pose;
  const bend = fig.pose.bend + SWING.bend * fig.step;
  const b = fig.bones;
  // leaning forward, the head is held up to look where it goes: the neck and head turn back by a share of the pitch
  const hinge = fig.pose.hinge ?? 0;
  const forward = fig.pose.pitch + hinge;
  if (forward > 0.05)
    for (const name of ['neck', 'head'] as const) {
      const bone = b[name];
      if (!bone) continue;
      qA.setFromAxisAngle(X_AXIS, -fig.flip * forward * HEAD_UP);
      bone.quaternion.premultiply(qA);
    }
  // the lean from the hips: the whole trunk forward on the lowest joint of the spine, the back straight
  if (Math.abs(hinge) > 0.005 && b.spine) {
    qA.setFromAxisAngle(X_AXIS, fig.flip * hinge);
    b.spine.quaternion.premultiply(qA);
  }
  // a swing: the trunk turned toward the blade (a turn to the figure's right is a turn back about y), the head
  // turned back onto the aim, and the legs opened into the step
  if (Math.abs(fig.twist) > 0.005) {
    for (const name of ['spine', 'chest', 'upperChest'] as const) {
      const bone = b[name];
      if (!bone) continue;
      qA.setFromAxisAngle(Y_AXIS, -fig.twist / 3);
      bone.quaternion.premultiply(qA);
    }
    for (const name of ['neck', 'head'] as const) {
      const bone = b[name];
      if (!bone) continue;
      qA.setFromAxisAngle(Y_AXIS, (fig.twist * SWING.look) / 2);
      bone.quaternion.premultiply(qA);
    }
  }
  if (fig.step > 0.01) {
    const right = fig.foot > 0;
    const legs = [
      [right ? b.rightUpperLeg : b.leftUpperLeg, -SWING.thigh],
      [right ? b.rightLowerLeg : b.leftLowerLeg, SWING.knee],
      [right ? b.leftUpperLeg : b.rightUpperLeg, SWING.rear],
      [right ? b.leftLowerLeg : b.rightLowerLeg, SWING.soft],
    ] as const;
    for (const [bone, by] of legs) {
      if (!bone) continue;
      qA.setFromAxisAngle(X_AXIS, fig.flip * by * fig.step);
      bone.quaternion.premultiply(qA);
    }
  }
  if (Math.abs(bend) > 0.005)
    for (const name of ['spine', 'chest', 'upperChest', 'neck', 'head'] as const) {
      const bone = b[name];
      if (!bone) continue;
      qA.setFromAxisAngle(X_AXIS, fig.flip * bend * BEND[name === 'upperChest' ? 'upper' : name]);
      bone.quaternion.premultiply(qA);
    }
  const w = Math.min(1, Math.abs(trail));
  if (w >= 0.01) {
    // (at rest an arm points straight out to its side: down by a turn about z, then back or ahead by one about x)
    // (the sweep back is measured from the trunk, and the trunk leans: with a fixed sweep a leaning runner's arms
    // pointed at the sky. Jan, drawing them level behind the back: "i meant further back, not further up". So the
    // sweep is what is left of `level`, a little under level in the world, once the lean is taken off: the tip,
    // the hip lean, and the `clip` radians the sprint leans by itself)
    const swing = trail > 0 ? Math.max(ARM.least, ARM.level - ARM.clip - Math.max(0, forward)) : -ARM.ahead;
    for (const side of [1, -1] as const) {
      const bone = side === 1 ? b.leftUpperArm : b.rightUpperArm;
      if (!bone) continue;
      qA.setFromAxisAngle(X_AXIS, fig.flip * swing);
      qB.setFromAxisAngle(Z_AXIS, -side * fig.flip * ARM.down);
      bone.quaternion.slerp(qA.multiply(qB), w);
      // (and the elbow opened, so the arm streams back whole. Jan: "when leaning forward when running, the arms
      // should be extended backwards, not folded")
      if (trail > 0) (side === 1 ? b.leftLowerArm : b.rightLowerArm)?.quaternion.slerp(qB.identity(), w * 0.9);
    }
  }
  // the commanding hand: the right arm, which rests straight out to the right, turned about y to point (a quarter
  // turn brings it dead ahead), less the turn the trunk already made, and the elbow straightened
  if (fig.hand > 0.01 && b.rightUpperArm) {
    const off = Math.max(HAND.least, Math.min(HAND.most, fig.point));
    qA.setFromAxisAngle(Y_AXIS, Math.PI / 2 - off + fig.twist);
    // (lifted a little, and let down by however far the trunk leans, so it does not point into the ground)
    qB.setFromAxisAngle(Z_AXIS, -fig.flip * (fig.lift + forward * 0.6));
    b.rightUpperArm.quaternion.slerp(qA.multiply(qB), fig.hand);
    b.rightLowerArm?.quaternion.slerp(qB.identity(), fig.hand * 0.85);
    b.rightHand?.quaternion.slerp(qB.identity(), fig.hand);
    // and the sword-finger (a VRM 1 model faces the other way: its turns about z are turned over)
    for (const [name, axis, deg] of FINGERS) {
      const bone = b[name];
      if (!bone) continue;
      qA.setFromAxisAngle(axis === 'z' ? Z_AXIS : Y_AXIS, ((axis === 'z' ? -fig.flip : 1) * deg * Math.PI) / 180);
      bone.quaternion.slerp(qA, fig.hand);
    }
  }
}

/**
 * How the figures' tiles lie on the canvas, for the scene to draw them from: `cols` × `rows` square tiles, fighter
 * i's body in tile 2i and its shadow in 2i + 1 (counted along the rows from the top left); a tile is `across` of
 * the figure's metres wide, its feet in the middle and `above` of the way down; a metre off the ground slides its
 * shadow `sun` metres east and south; `size` is a figure's metre in its fighter's; `shown`, whose tiles are drawn;
 * `changed`, whether any tile was drawn again this frame.
 */
export interface FigureTiles {
  cols: number;
  rows: number;
  across: number;
  above: number;
  sun: { x: number; z: number };
  size: number;
  shown: boolean[];
  changed: boolean;
  /** The tiles are painted (paint.ts) and are shown smoothed, not stepped. */
  smooth: boolean;
}

export interface SpotSource {
  tiltDeg: number;
  figureSpot(i: number): { x: number; y: number; ppm: number; alpha: number; drop: number } | null;
  figureFacing(i: number): number | null;
  /** How fighter i's floating sword leads its body (floatSword.ts SwordLead), or null with none at work. */
  figureSwing?(i: number): SwordLead | null;
  /** The fighter the player is (-1 none): its figure is drawn again first. */
  focus: number;
  /** R5.10, live: where fighter i's figure stands in the world (metres: x, y on the ground, z its height), its size
   *  (a fighter's metre in the world's), and how it shows. */
  figurePlace?(i: number): { x: number; y: number; z: number; scale: number; alpha: number; flash?: number } | null;
}

/**
 * R5.10: the scene's layers a figure is drawn on again, faint, where rock hides it (world3d/world.ts GHOST and
 * GHOST_FOE): yours and your allies' on the first, the foes' on the second (R5.10.34, Jan: every fighter, not only yours).
 */
const GHOST_LAYER = 2;
const GHOST_FOE_LAYER = 3;
/** The stencil value a figure marks its pixels with in the 3D world, so the ghost skips them (world3d/world.ts FIGURE_STENCIL). */
const FIGURE_STENCIL = 1;
/** A person to draw: its shape (shape.ts) and its look (look.ts); either null leaves the model as it is. */
export interface Person {
  shape: Shape | null;
  look: Look | null;
  /** R5.8, the wardrobe (wardrobe.ts): the model file its body is, and the pieces it wears from other files. */
  body?: string;
  wear?: readonly string[];
}

/** What a figure is when its person names nothing (you, by default): Jan's female base in the black-and-gold robe,
 *  her hair up in the high ponytail. */
export const DEFAULT: Look = { robe: null, hair: null, off: [], body: 'female', wear: ['black-gold-robe', 'hair1'] };
const WEAR = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('wear')?.split(',') ?? null;

/** The spring bones are stepped at most this long a step (a pose can be a twelfth of a second after the last: a
 *  skirt stepped that coarsely at a run flew through the legs), and set back to rest after a longer gap. */
const SPRING_STEP = 1 / 60;
const SPRING_GAP = 0.25;
/**
 * R5.10.8: in the 3D scene a figure is posed every frame, and a slow frame took a step per 60th of it: a 150 ms frame
 * stepped every garment's springs nine times (16 figures' springs cost ~10 ms a step), which made the next frame slower
 * still. There, at most two steps a frame of at most a 30th each, the way physics engines cap their substeps: at 30 fps
 * or better nothing changes, below it the steps grow, and below 15 fps the cloth lets the rest of the time go.
 */
const LIVE_SPRING = { steps: 2, most: 1 / 30 };
/**
 * 2026-12-11, zoomed out (Jan: zoomed out "is mostly how i intend players to play"): a figure drawn at under `ppm`
 * pixels a metre (about 25 px tall; the duel's default view draws one at about 27 px a metre) has its spring bones,
 * the figures' dearest work (~10 ms a step for 16), stepped `rate` times a second rather than every frame: at that
 * size a coat's swing is a pixel or two. Its pose and place still move every frame. Your own figure always steps
 * every frame. `&lod=0` turns it off, to compare.
 */
const FAR_SPRING = {
  ppm: 18,
  rate: 20,
  on: typeof location === 'undefined' || new URLSearchParams(location.search).get('lod') !== '0',
};

/**
 * 2026-12-11, close-up fights: anyone else's figure, however near, has its spring bones stepped `rate` times a second,
 * one step of a 30th each (the coarsest LIVE_SPRING already allows below 30 fps), half the figures on one frame and half
 * on the next. The springs were the figures' dearest work (~10 ms a step for 16); this halves it at 60 fps. Your own
 * figure steps every frame as before. `&lod=0` (or `&springs=60`, this alone) turns it off, to compare.
 */
const NEAR_SPRING = {
  rate: 30,
  on:
    typeof location === 'undefined' ||
    (new URLSearchParams(location.search).get('lod') !== '0' && new URLSearchParams(location.search).get('springs') !== '60'),
};

/**
 * The air a figure runs through, blowing on its pieces' spring bones from in front of it, so a coat's panels and the
 * backs of skirts and robes stream out behind it (Jan, on the bodysuit coat at a run: up to about level with her
 * hips, "its still very conservative"). Its springs hang from its hips and feel only how its body moves under them
 * (centre), never how fast it goes, so without this a coat only swung with the legs. Shipped engines do the same:
 * the character's velocity fed in as a wind against it (Houdini Vellum's reference-frame velocity, Flax's spring
 * bone external force). Only clothes' springs (a hair piece's own lift is hair.ts's). `lift`: the force along the
 * figure's back at full speed, as a share of each joint's own stiffness and gravity, so every garment streams out at
 * the same slope whatever its springs (0.52 on the bodysuit coat's 1.0 and 0.15: 0.6, Jan's lines, checked on the
 * run and the rush with garment-spring-check.py's `lift=`); full at `full` strides a second (as the hair's lift:
 * hair.ts), all of it in the air or a dash.
 */
export const COAT_WIND = { lift: 0.52, full: 6 };
/**
 * In flight the legs don't swing the cloth, so it hung stiff in the wind (Jan: "the flight should make the back of
 * robes/coats or whatever flutter just like running on ground. But less bouncy"): the wind there comes in slow gusts,
 * its share of full speed moved `amp` up and down by two waves of `rates` a second (out of step, so it never repeats
 * plainly), and never below `least` while it is up (hovering still, a light stir).
 */
export const FLIGHT_FLUTTER = { amp: 0.3, rates: [1.3, 2.9] as const, least: 0.15 };
const WIND_UP = new Vector3();
const BLOW = new WeakMap<object, { dir: Vector3; power: number }>();
/** The spring bones that are clothes' (not hair's), for blow(). */
const CLOTH_SPRINGS = new WeakSet<VRMSpringBoneManager>();
const WIND_BACK = new Vector3();
const PUSH = new Vector3();

/** Sets the wind on a figure's clothes' spring bones: `share` of full speed, from in front of it. */
function blow(fig: Fig, share: number) {
  fig.inner.updateWorldMatrix(true, false);
  WIND_BACK.set(0, 0, -fig.flip).transformDirection(fig.inner.matrixWorld);
  // (level, whatever the figure's tilt: flying, it tips forward a third of a right angle, and its back pointed up)
  WIND_UP.set(0, 1, 0).transformDirection(fig.spot.matrixWorld);
  WIND_BACK.addScaledVector(WIND_UP, -WIND_BACK.dot(WIND_UP));
  if (WIND_BACK.lengthSq() > 1e-8) WIND_BACK.normalize();
  for (const m of fig.springs) {
    if (!CLOTH_SPRINGS.has(m)) continue;
    for (const j of m.joints) {
      let g = BLOW.get(j);
      if (!g) BLOW.set(j, (g = { dir: j.settings.gravityDir.clone(), power: j.settings.gravityPower }));
      const wind = COAT_WIND.lift * (j.settings.stiffness + g.power) * share;
      PUSH.copy(g.dir).multiplyScalar(g.power).addScaledVector(WIND_BACK, wind);
      const p = PUSH.length();
      j.settings.gravityPower = p;
      if (p > 1e-6) j.settings.gravityDir.copy(PUSH).divideScalar(p);
    }
  }
}

export class Fig3dLayer {
  readonly canvas: HTMLCanvasElement;
  private renderer!: WebGLRenderer;
  private scene = new Scene();
  /**
   * R5.10: the fight's 3D scene's group the figures stand in (world3d/world.ts), when they are drawn live there: each
   * figure posed every frame and placed where its fighter is, lit by the scene's sun and hidden by its rock, with
   * no canvas or tiles of its own. Null: the tiles, as R5.6 made them.
   */
  private readonly live: Group | null;
  private cam = new OrthographicCamera(-1, 1, 1, -1, 1, 20000);
  private figs: (Fig | null)[] = [];
  /** The models, read once and shared between figures, with the materials a look recolours (wardrobe.ts, look.ts). */
  private readonly models = new Models(`${import.meta.env.BASE_URL}fig3d/`, (vrm) => {
    // (R5.10.7: the drawn figure shaded by the canyon's rules, in the look L picks: shade.ts)
    if (DRAWN) {
      wash(vrm, LOOK);
      shadeFigure(vrm);
    } else relight(vrm);
  });
  private dead = false;
  /** Which load() is the latest: a figure from an older one (O and H re-dress everyone at once) is thrown away. */
  private loading = 0;
  /** How many of the first load's figures are in, of how many (the fight waits for them all: FightScreen's loading). */
  figuresIn = 0;
  figuresOf = -1;

  private control: HTMLElement | null = null;
  private readonly paint = PAINT.on ? new FigurePaint() : null;
  private readonly host: HTMLElement;
  /** The shadow's pass: everything laid on the ground (its height squashed away, slid along the sun), in one tone. */
  private readonly flat = new Matrix4().set(1, SHADOW.x, 0, 0, 0, 0.001, 0, 0, 0, SHADOW.z, 1, 0, 0, 0, 0, 1);
  private readonly shade = new MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: SHADOW.opacity,
    depthTest: false,
    depthWrite: false,
    stencilWrite: true,
    stencilRef: 1,
    stencilFunc: NotEqualStencilFunc,
    stencilZPass: ReplaceStencilOp,
  });
  /** The tiles now: how many across and down, a tile's side in texels, and the view they were drawn for. */
  private cols = 0;
  private rows = 0;
  private tile = 0;
  private tilt = -1;
  /** Whose turn it is to be drawn again first, and whether any tile was since the scene last asked. */
  private next = 0;
  private changed = false;

  /** `tone` is the ground's colour (the light that bounces up off it). */
  constructor(host: HTMLElement, tone?: number, live: Group | null = null) {
    this.live = live;
    this.host = host;
    if (live) {
      this.canvas = document.createElement('canvas');
      return;
    }
    this.renderer = new WebGLRenderer({
      // (edges smoothed unless the figure is drawn small and stepped, as Dead Cells does: FIG_RES.px 0)
      antialias: GRAIN === 1 || FIG_RES.px > 0,
      alpha: true,
      stencil: true,
      premultipliedAlpha: true,
      // (the scene reads this canvas as a texture after it is drawn: figurePicture.ts)
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(1);
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.setClearColor(0x000000, 0);
    this.canvas = this.renderer.domElement;
    // (the canvas is not on the page: the scene draws the figures from it, in its own order, under its fog and
    // behind its rock)
    this.host = host;
    if (DRAWN) {
      // the figure's slider, in the fight's corner: its resolution
      const box = document.createElement('div');
      Object.assign(box.style, {
        position: 'absolute',
        right: '12px',
        top: '70px',
        font: '11px ui-monospace, monospace',
        color: '#e8dcc0',
        textShadow: '0 1px 2px #000',
        display: 'grid',
        gap: '2px',
        justifyItems: 'end',
        pointerEvents: 'auto',
        zIndex: '5',
      });
      // (a drag on a slider is not a strike, and its arrow keys are not the fight's)
      for (const ev of ['mousedown', 'keydown', 'wheel'] as const)
        box.addEventListener(ev, (e) => e.stopPropagation());
      const row = (
        min: number,
        max: number,
        step: number,
        value: number,
        say: (v: number) => string,
        set: (v: number) => void,
      ) => {
        const label = document.createElement('label');
        Object.assign(label.style, { display: 'flex', gap: '6px', alignItems: 'center' });
        const text = document.createElement('span');
        const range = document.createElement('input');
        range.type = 'range';
        range.min = String(min);
        range.max = String(max);
        range.step = String(step);
        range.value = String(value);
        range.style.width = '120px';
        text.textContent = say(value);
        range.oninput = () => {
          set(Number(range.value));
          text.textContent = say(Number(range.value));
        };
        range.onchange = () => range.blur();
        // (a click that moves nothing lets go too, or the slider keeps the keys and the fight's O, H and J do nothing)
        range.onpointerup = () => range.blur();
        label.append(text, range);
        box.appendChild(label);
      };
      row(FIG_RES.min, FIG_RES.max, 4, FIG_RES.px || FIG_RES.max, (v) => `3D figure ${v} px tall`, (v) => (FIG_RES.px = v));
      host.appendChild(box);
      this.control = box;
    }
    // the light, matched to the fight's own picture (FIGHT_LIGHT): its sun, a flatter fall of light, the ground's
    // colour in the bounce (the scene's units are a figure's metres, one figure at its middle at a time)
    const light = sunlight(this.renderer, this.scene, {
      reach: 4,
      res: FIGHT_LIGHT.res,
      normalBias: 1,
      sunPower: DRAWN ? LOOK.sun : FIGHT_LIGHT.sun,
      skyPower: DRAWN ? LOOK.sky : FIGHT_LIGHT.sky,
      soft: FIGHT_LIGHT.soft,
      bounce: tone,
    });
    light.aim(0, 0, 0, 4);
    if (PAINT.on) {
      light.sun.color.set(PAINT.sun);
      light.sky.color.set(PAINT.sky);
    }
    if (DRAWN) this.renderer.toneMapping = NoToneMapping;
    this.scene.matrixAutoUpdate = false;
    this.scene.matrixWorldAutoUpdate = false;
    // (a figure's shadow is its own shape laid on the ground, in draw(); no shadow map)
    this.renderer.shadowMap.enabled = false;
  }

  /**
   * Loads a figure for each fighter (one after another; a fighter shows once its own is in), shaped and dressed as
   * its person says (shape.ts, look.ts: the fighters' own, rolled from who they are; null leaves the model as it is).
   * The model is fetched once, its pictures decoded once, and its meshes and materials shared: a figure keeps only
   * its own bones, and its colours are set as it is drawn.
   */
  /** Starts fetching every body and wardrobe piece, so O, H and J switch without waiting on the network. */
  prefetchWardrobe() {
    this.models.prefetch([...Object.values(BODIES).map((b) => b.file), ...PIECES.map((p) => p.file)]);
  }

  async load(people: readonly (Person | null)[]) {
    const gen = ++this.loading;
    if (this.figuresOf < 0) this.figuresOf = people.length;
    // (the loading screen counts this load's figures while the first hasn't finished: a switch pressed under it
    // replaces the first load, and its count starts again)
    const first = this.figuresIn < this.figuresOf;
    if (first) this.figuresIn = 0;
    const stale = () => this.dead || gen !== this.loading;
    const src = await loadClips();
    for (let i = 0; i < people.length && !stale(); i++) {
      const person = people[i] ?? null;
      // its body: a base of the wardrobe's that its look names (wearing what the look says), or a model file it names
      const look = person?.look?.body ? person.look : person?.body ? (person.look ?? null) : { ...DEFAULT, ...person?.look };
      const base = person?.body ? null : BODIES[look?.body ?? 'female'];
      // (&wear=<piece,...> dresses every base of that body in those pieces instead: a dev check of a new garment)
      const asked = WEAR?.filter((id) => pieceById(id)?.bodies?.includes(look?.body ?? 'female') ?? true);
      const worn = person?.wear ?? (base ? (asked?.length ? asked : (look?.wear ?? [])) : []);
      const vrm = await this.models.parse(person?.body ?? base!.file);
      if (stale()) return;
      const springs: VRMSpringBoneManager[] = [];
      // (what it takes off, before what it puts on: a piece from another file may share a taken-off one's name)
      dress(vrm.scene, base && look ? { ...look, off: offFor(base, worn) } : look);
      // what it wears from other files, each read as a copy of its own and given up to this body
      const own: Mesh[] = [];
      vrm.scene.traverse((o) => {
        if ((o as Mesh).isMesh) own.push(o as Mesh);
      });
      const tight: Mesh[] = [];
      for (const id of worn) {
        const piece = pieceById(id);
        if (!piece) continue;
        const donor = await this.models.parse(piece.file);
        const put = wear(vrm, donor, piece);
        const sprung = put.length ? carrySprings(vrm, donor) : null;
        if (sprung) springs.push(sprung);
        if (sprung && piece.slot !== 'hair') CLOTH_SPRINGS.add(sprung);
        // (on a base, fitted to its skin and given its builds)
        if (base) fit(vrm, put, `${piece.id}|${base.file}`, this.models.fits);
        tight.push(...hidersOf(piece, put));
        if (stale()) return;
      }
      // (the skin under its tight pieces left out, as games do: a coarse garment's flat faces cut through somewhere)
      if (base && tight.length) {
        const ids = worn.filter((id) => pieceById(id)?.hides).sort();
        hideUnder(vrm, own, tight, `${base.file}|${ids.join(',')}`, this.models.fits);
      }
      // its spring bones (its own and its pieces') feel only how its body moves under its root, not how far it runs or
      // turns between poses: in the world's space a skirt drawn twelve times a second on a figure that sprints and
      // wheels about was flung up over her hips, where the big leg colliders held it
      const root = vrm.scene.getObjectByName('Root') ?? vrm.humanoid.getRawBoneNode('hips');
      if (root) for (const m of [vrm.springBoneManager, ...springs]) for (const j of m?.joints ?? []) j.center = root;
      if (person?.shape) applyShape(vrm, person.shape);
      if (person?.look?.build) shapeKeys(vrm, person.look.build);
      const shadowUp = { value: new Matrix4() };
      const depth = shadowDepth(shadowUp);
      shareSkeletons(vrm.scene);
      vrm.scene.traverse((o) => {
        o.frustumCulled = false;
        if ((o as Mesh).isMesh) o.customDepthMaterial = depth;
        if (DRAWN && (o as Mesh).isMesh) {
          o.castShadow = true;
          o.receiveShadow = false;
        }
        // (in the 3D world, a figure marks its pixels, so your own ghost shows only through rock, never through its
        // own clothes: world3d/world.ts GHOST_MATERIAL)
        if (this.live && (o as Mesh).isMesh)
          for (const m of [(o as Mesh).material].flat()) {
            m.stencilWrite = true;
            m.stencilRef = FIGURE_STENCIL;
            m.stencilFunc = AlwaysStencilFunc;
            m.stencilZPass = ReplaceStencilOp;
          }
      });
      const spot = new Group();
      const inner = new Group();
      inner.add(vrm.scene);
      spot.add(inner);
      spot.visible = false;
      // (struck, it flashes white: the scene's figurePlace says how much, shade.ts flashFigure)
      flashFigure(vrm.scene, () => (spot.userData.flash as number | undefined) ?? 0);
      // (a figure it had already, from an earlier load: its new clothes replace it here)
      if (first) this.figuresIn = i + 1;
      const was = this.figs[i];
      if (was) (this.live ?? this.scene).remove(was.spot);
      (this.live ?? this.scene).add(spot);
      const mixer = new AnimationMixer(vrm.scene);
      const acts = new Map<string, AnimationAction>();
      for (const name of new Set([...GAITS.map((g) => g.clip), AIR.clip, 'Death01'])) {
        const clip = retarget(src, name, vrm);
        if (clip) acts.set(name, mixer.clipAction(clip));
      }
      const death = acts.get('Death01');
      if (death) {
        death.setLoop(LoopOnce, 1);
        death.clampWhenFinished = true;
      }
      for (const [name, act] of acts) act.play().setEffectiveWeight(name === 'Idle_Loop' ? 1 : 0);
      const bones: Fig['bones'] = {};
      for (const b of POSED) bones[b] = vrm.humanoid.getNormalizedBoneNode(b) ?? undefined;
      this.figs[i] = { tipIn: 0, upInner: new Matrix4(), shadowUp, spot, inner, vrm, mixer, acts, now: 'Idle_Loop', mix: new Map([['Idle_Loop', 1]]), phase: 0, gait: 0, backing: false, was: null, ax: 0, ay: 0, bank: 0, tip: 0, turn: null, held: 1 + i / 7, springHeld: 0, fresh: false, turned: 0, pose: { ...REST }, twist: 0, step: 0, foot: 1, drawnTwist: 0, drawnStep: 0, hand: 0, point: 0, drawnHand: 0, drawnPoint: 0, lift: HAND.lift, drawnLift: HAND.lift, bones, clipped: {}, hipX: bones.hips?.position.x ?? 0, hipClip: null, flip: vrm.meta.metaVersion === '0' ? -1 : 1, springs, look, hair: findHair(vrm) };
    }
  }

  /**
   * Each frame, after the scene's own step. The figures are sprites made as they are needed (Jan: "we need to do some
   * tests to see how itll do with more cultivators"; sixteen drawn whole, twice, every frame cost 26 ms): each has a
   * tile of the canvas for its body and one for its shadow, drawn again only when its pose is due (POSES a second)
   * or it has turned, for at most TILES.ms a frame, yours first and the rest in turn; the scene draws the tiles where the
   * fighters are. A tile is a fixed size in texels, so the figure's resolution is locked by what it is. Returns
   * how the tiles lie, or null with nothing to show.
   */
  frame(dt: number, fight: RtFight, view: SpotSource): FigureTiles | null {
    const t = (Math.max(0, view.tiltDeg) * Math.PI) / 180;
    const n = fight.fighters.length;
    const cols = Math.max(2, Math.ceil(Math.sqrt(n * 2)));
    const rows = Math.ceil((n * 2) / cols);
    const px = FIG_RES.px > 0 ? FIG_RES.px : 96;
    const T = Math.max(24, Math.min(Math.round((px * TILES.across) / FIG_RES.tall), Math.floor(4096 / cols)));
    if (this.live) {
      // (nothing to size: the figures are drawn in the scene)
    } else if (cols !== this.cols || rows !== this.rows || T !== this.tile) {
      this.cols = cols;
      this.rows = rows;
      this.tile = T;
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(cols * T, rows * T, false);
      for (const fig of this.figs) if (fig) fig.fresh = false;
    }
    if (t !== this.tilt) {
      this.tilt = t;
      for (const fig of this.figs) if (fig) fig.fresh = false;
    }
    const cam = this.cam;
    cam.left = -TILES.across / 2;
    cam.right = TILES.across / 2;
    cam.top = TILES.across * TILES.above;
    cam.bottom = -TILES.across * (1 - TILES.above);
    cam.position.set(0, Math.cos(t) * 200, Math.sin(t) * 200);
    cam.up.set(0, Math.sin(t), -Math.cos(t));
    cam.lookAt(0, 0, 0);
    cam.updateProjectionMatrix();
    const W = this.host.clientWidth;
    const H = this.host.clientHeight;
    const shown: boolean[] = [];
    let any = false;
    const until = performance.now() + TILES.ms;
    let drew = 0;
    // (your own first, then the rest in turn from where the last frame stopped)
    const first = this.next;
    const mine = view.focus >= 0 && view.focus < n ? view.focus : -1;
    for (let q = mine >= 0 ? -1 : 0; q < n; q++) {
      const f = fight.fighters[q < 0 ? mine : (first + q) % n]!;
      if (q >= 0 && f.index === mine) continue;
      const fig = this.figs[f.index];
      if (!fig) continue;
      const at = view.figureSpot(f.index);
      // (one off the screen is not drawn, nor moved: it takes up where it was when it comes back on)
      const m = at ? at.ppm * FIG_SIZE * TILES.across : 0;
      const on = !!at && at.alpha > 0.02 && at.x > -m && at.x < W + m && at.y > -m && at.y - at.drop < H + m;
      if (!on) {
        if (this.live && fig) fig.spot.visible = false;
        continue;
      }
      // the facing: the fight's angle runs from east toward south; the model faces south at rest
      const faced = view.figureFacing(f.index) ?? f.facing;
      const want = Math.PI / 2 - faced;
      if (fig.turn === null) fig.turn = want;
      let d = (want - fig.turn) % (Math.PI * 2);
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      // (Jan: "make the direction changing when moving of the 3d rig snappier": it comes round in about a twentieth
      // of a second, and a turn is drawn at once where a pose waits its time)
      fig.turn += d * (1 - Math.exp(-TURN * dt));
      fig.held += dt;
      const speed = Math.hypot(f.vx, f.vy);
      // (feet grow with √reach, and the gaits' speeds with them)
      const stride = Math.sqrt(f.reach);
      // (R5.10.13: a short drop walked off keeps the run's pose; qinggong, leaps, falls and flight take the air's)
      const up = !!f.dash || (f.air && !(f.stepOff && f.fallFrom - f.z < 2 * f.reach));
      // how far along its facing it goes: 1 straight ahead, -1 straight back
      const along = speed > 0.3 ? (f.vx * Math.cos(faced) + f.vy * Math.sin(faced)) / speed : 1;
      let name: string;
      let pace = 0;
      let to: Pose = REST;
      let rate = 1;
      if (!f.alive) name = 'Death01';
      else if (f.dash) {
        name = AIR.clip;
        to = AIR.dash;
        // (a leap's arc, Mountain Leap's: leaning in rising and legs under it coming down, as qinggong: QG_POSE)
        if (f.dash.lift > 0) {
          const rise = Math.max(-1, Math.min(1, f.vz / QG_POSE.vz));
          to = { ...AIR.dash, pitch: AIR.dash.pitch + QG_POSE.pitch * rise, trail: AIR.dash.trail + QG_POSE.trail * rise };
        }
      } else if (up) {
        name = AIR.clip;
        // (the push: how its velocity changes, eased, in metres a second squared; GLIDE)
        if (fig.was && dt > 0) {
          const s = 1 - Math.exp(-dt / GLIDE.smooth);
          fig.ax += ((f.vx - fig.was.vx) / dt - fig.ax) * s;
          fig.ay += ((f.vy - fig.was.vy) / dt - fig.ay) * s;
        }
        // (as the figure faces: its right is a quarter turn on from its facing, the fight's y running south)
        const right = fig.ax * -Math.sin(faced) + fig.ay * Math.cos(faced);
        const ahead = fig.ax * Math.cos(faced) + fig.ay * Math.sin(faced);
        const lim = (v: number) => Math.max(-GLIDE.most, Math.min(GLIDE.most, v));
        const e = 1 - Math.exp(-dt / GLIDE.ease);
        fig.bank += (lim(Math.atan(right / GLIDE.g) * GLIDE.bank) - fig.bank) * e;
        fig.tip += (lim(Math.atan(ahead / GLIDE.g) * GLIDE.tip) - fig.tip) * e;
        const k = Math.min(1, speed / (AIR.full * stride));
        const way = along >= 0 ? AIR.fore : AIR.back;
        const by = k * Math.min(1, Math.abs(along) * 1.5);
        // (R5.10.13, qinggong: rising it leans into the jump with its legs trailing; falling it straightens and brings
        // them under it for the landing, QG_POSE)
        const rise = f.hop ? Math.max(-1, Math.min(1, f.vz / QG_POSE.vz)) : 0;
        to = {
          pitch: way.pitch * by + fig.tip + QG_POSE.pitch * rise,
          hinge: 0,
          slant: way.slant * by,
          bend: way.bend * by,
          trail: way.trail * by + QG_POSE.trail * rise,
          sink: 0,
        };
      } else if (along < (fig.backing ? BACK.from * 0.2 : BACK.from) && speed > 0.3) {
        const g =
          speed >= BACK.fast * stride * (fig.now === BACK.quick.clip ? STRIDE.keep : 1) ? BACK.quick : BACK.slow;
        name = g.clip;
        pace = g.pace;
        to = g;
        rate = -1;
      } else {
        let gait = GAITS[0]!;
        for (const g of GAITS)
          if (speed >= g.from * stride * (!fig.backing && fig.gait >= g.from ? STRIDE.keep : 1)) gait = g;
        fig.gait = gait.from;
        name = gait.clip;
        pace = gait.pace;
        to = gait;
      }
      fig.backing = rate < 0;
      fig.was = up && !f.dash ? { vx: f.vx, vy: f.vy } : null;
      if (!fig.was) {
        fig.ax = fig.ay = 0;
        fig.bank *= Math.exp(-dt / GLIDE.ease);
        fig.tip *= Math.exp(-dt / GLIDE.ease);
      }
      const ease = 1 - Math.exp(-10 * dt);
      const ps = fig.pose;
      ps.pitch += (to.pitch - ps.pitch) * ease;
      fig.tipIn += ((up && !f.dash ? fig.tip : 0) - fig.tipIn) * ease;
      ps.hinge = (ps.hinge ?? 0) + ((to.hinge ?? 0) - (ps.hinge ?? 0)) * ease;
      ps.slant = (ps.slant ?? 0) + ((to.slant ?? 0) - (ps.slant ?? 0)) * ease;
      ps.bend += (to.bend - ps.bend) * ease;
      ps.trail += (to.trail - ps.trail) * ease;
      ps.sink += (to.sink - ps.sink) * ease;
      // a swing in the body, led by the sword (SWING); none in the air, in a dash or once fallen
      const lead = f.alive && !up ? (view.figureSwing?.(f.index) ?? null) : null;
      const twistTo = lead
        ? Math.max(-SWING.most, Math.min(SWING.most, lead.off * SWING.turn)) * lead.work
        : 0;
      // (the step is taken standing: on the move the legs are the stride's, which a swing must not cut short. Jan:
      // "Maybe its fine actually as long as it doesnt cut the stepping motion short and resets it")
      const still = Math.max(0, 1 - speed / SWING.still);
      const stepTo = lead && SWING.steps ? lead.work * Math.max(0, Math.cos(lead.off)) * still : 0;
      const follow = 1 - Math.exp(-SWING.ease * dt);
      fig.twist += (twistTo - fig.twist) * follow;
      fig.step += (stepTo - fig.step) * follow;
      // (the stepping foot changes only with the weight off it, so a leg never jumps)
      if (lead && fig.step < 0.15) fig.foot = lead.foot;
      // the commanding hand (HAND): through a cast, and through a sword's cut, which it draws (STROKE)
      const blade = f.alive ? (view.figureSwing?.(f.index) ?? null) : null;
      const stroke = f.alive ? (blade?.stroke ?? null) : null;
      let handTo = 0;
      // (between a cut's windup and its sweep, and after it, the hand holds where it was)
      let liftTo = fig.lift;
      let handRate: number = HAND.ease;
      if (stroke) {
        handTo = stroke.kind === 'thrust' && !stroke.cutting ? STROKE.drawn : 1;
        let aim = stroke.aim - faced;
        aim = Math.atan2(Math.sin(aim), Math.cos(aim));
        const pointTo = stroke.kind === 'across' ? aim + stroke.side * STROKE.across * (stroke.cutting ? 1 : -1) : aim;
        liftTo = HAND.lift;
        if (stroke.kind === 'down') liftTo = stroke.cutting ? STROKE.low : STROKE.high;
        if (stroke.kind === 'up') liftTo = stroke.cutting ? STROKE.high : STROKE.low;
        handRate = STROKE.ease;
        // (the arm comes up already at the stroke's start, not swung there from its side)
        if (fig.hand < 0.05) {
          fig.point = pointTo;
          fig.lift = liftTo;
        }
        fig.point += (pointTo - fig.point) * (1 - Math.exp(-handRate * dt));
      } else if (f.alive && f.cast && !(blade && blade.work > 0.05)) {
        liftTo = HAND.lift;
        handTo = 1;
        let aim = Math.atan2(f.cast.aimY - f.y, f.cast.aimX - f.x) - faced;
        aim = Math.atan2(Math.sin(aim), Math.cos(aim));
        const left = f.cast.windup > 0 ? Math.max(0, 1 - f.cast.t / f.cast.windup) : 0;
        // (it starts out at the wind as the arm comes up, not swung there from wherever it last pointed)
        if (fig.hand < 0.05) fig.point = aim + HAND.wind;
        fig.point += (aim + HAND.wind * left - fig.point) * (1 - Math.exp(-HAND.ease * dt));
      }
      fig.hand += (handTo - fig.hand) * (1 - Math.exp(-(handTo > fig.hand ? HAND.up : HAND.down) * dt));
      fig.lift += (liftTo - fig.lift) * (1 - Math.exp(-handRate * dt));
      if (name !== fig.now && fig.acts.has(name)) {
        if (name === 'Death01') fig.acts.get(name)!.reset();
        fig.now = name;
      }
      const blend = 1 - Math.exp(-dt / STRIDE.fade);
      for (const [n, a] of fig.acts) {
        const was = fig.mix.get(n) ?? 0;
        const w = was + ((n === fig.now ? 1 : 0) - was) * blend;
        fig.mix.set(n, w);
        a.setEffectiveWeight(w < 0.002 ? 0 : w);
      }
      const act = fig.acts.get(fig.now);
      if (act && f.alive && pace > 0) {
        const legs = (act.getClip().userData as { legs?: number }).legs ?? 1;
        const beat = rate * Math.min(rate < 0 ? 2.2 : 1.6, Math.max(0.6, speed / (pace * legs * stride)));
        fig.phase = (((fig.phase + (dt * beat) / act.getClip().duration) % 1) + 1) % 1;
      }
      // (a swing is over in a few poses' time: the figure is drawn again as its body moves with one)
      const due =
        !fig.fresh ||
        fig.held >= 1 / POSES ||
        Math.abs(fig.turn - fig.turned) > TILES.turn ||
        Math.abs(fig.twist - fig.drawnTwist) > SWING.redraw ||
        Math.abs(fig.step - fig.drawnStep) > SWING.redraw ||
        Math.abs(fig.hand - fig.drawnHand) > HAND.redraw ||
        (fig.hand > 0.1 && Math.abs(fig.point - fig.drawnPoint) > HAND.redraw * 2) ||
        (fig.hand > 0.1 && Math.abs(fig.lift - fig.drawnLift) > HAND.redraw * 2);
      if (this.live || (due && (drew === 0 || performance.now() < until))) {
        drew++;
        if (f.index !== mine) this.next = (f.index + 1) % n;
        fig.inner.rotation.order = 'YXZ';
        // (the bank about its own forward: a positive turn about its z lays its head over to its right)
        fig.inner.rotation.set(ps.pitch + SWING.pitch * fig.step, fig.turn, fig.bank * fig.flip);
        fig.inner.position.y = -ps.sink - SWING.sink * fig.step;
        // (the slant: sheared in its own frame, before it is turned to its facing, forward a share of the height)
        fig.inner.matrixAutoUpdate = false;
        fig.inner.updateMatrix();
        if (Math.abs(ps.slant ?? 0) > 0.003)
          fig.inner.matrix.multiply(SLANT.set(1, 0, 0, 0, 0, 1, 0, 0, 0, ps.slant ?? 0, 1, 0, 0, 0, 0, 1));
        // (its shadow's: the same, without the bank and the tip)
        UP.euler.set(fig.inner.rotation.x - fig.tipIn, fig.turn, 0, 'YXZ');
        fig.upInner.makeRotationFromEuler(UP.euler).setPosition(fig.inner.position);
        if (Math.abs(ps.slant ?? 0) > 0.003) fig.upInner.multiply(SLANT);
        fig.inner.matrixWorldNeedsUpdate = true;
        // every clip of the stride is shown at the figure's one place in it
        for (const [n, a] of fig.acts)
          if (STRIDE.clips.has(n)) {
            a.timeScale = 0;
            a.time = fig.phase * a.getClip().duration;
          }
        fig.drawnTwist = fig.twist;
        fig.drawnStep = fig.step;
        fig.drawnHand = fig.hand;
        fig.drawnPoint = fig.point;
        fig.drawnLift = fig.lift;
        // The pose is laid over what the clip set, and must not pile up (Jan: "the spine pivots around the body and
        // makes a circle, passing through the legs"): the mixer writes a bone only when its value changes, so on a
        // clip that holds a bone still (the hang in the air, most of all) each draw bent it again from where the
        // last left it. The bones are put back as the clip had them before it plays, and kept so after.
        for (const name of POSED) {
          const bone = fig.bones[name];
          const was = fig.clipped[name];
          if (bone && was) bone.quaternion.copy(was);
        }
        if (fig.bones.hips && fig.hipClip !== null) fig.bones.hips.position.x = fig.hipClip;
        fig.mixer.update(fig.held);
        for (const name of POSED) {
          const bone = fig.bones[name];
          if (bone) (fig.clipped[name] ??= new Quaternion()).copy(bone.quaternion);
        }
        if (fig.bones.hips) fig.hipClip = fig.bones.hips.position.x;
        if (f.alive) {
          steady(fig);
          bendBody(fig);
        }
        moveHair(fig.hair, speed, stride, up, fig.turn ?? 0, fig.held);
        {
          const run = Math.min(1, speed / (COAT_WIND.full * Math.max(stride, 1e-3)));
          // (a dash is all wind; flight, its speed's share in slow gusts; on the ground, its speed's share)
          const t = performance.now() / 1000 + f.index * 1.7;
          const [r1, r2] = FLIGHT_FLUTTER.rates;
          const gust = 1 + FLIGHT_FLUTTER.amp * (0.6 * Math.sin(t * r1 * 2 * Math.PI) + 0.4 * Math.sin(t * r2 * 2 * Math.PI));
          blow(fig, !f.alive ? 0 : f.dash ? 1 : f.air ? Math.max(FLIGHT_FLUTTER.least, run) * gust : run);
        }
        // the spring bones (its own and its pieces'): stepped finely, or set at rest where it now stands when it is
        // first drawn or after a long gap (else they swing from where it last was, or from the model's origin)
        // (small on the screen, FAR_SPRING: the springs wait, and step over all the time since)
        fig.springHeld += fig.held;
        // (anyone else's, near or far, NEAR_SPRING: a 30th of a second a step, one step at a time)
        const other = this.live && FAR_SPRING.on && f.index !== mine;
        const small = other && !!at && at.ppm < FAR_SPRING.ppm;
        const rate = small ? FAR_SPRING.rate : other && NEAR_SPRING.on ? NEAR_SPRING.rate : Infinity;
        if (!fig.fresh || fig.springHeld > SPRING_GAP) {
          fig.vrm.update(0);
          fig.spot.updateMatrixWorld(true);
          fig.vrm.springBoneManager?.reset();
          for (const m of fig.springs) m.reset();
          // (half of them a frame on: the others' steps fall on alternate frames, not all on one)
          fig.springHeld = other && f.index % 2 ? SPRING_STEP : 0;
        } else if (fig.springHeld < 1 / rate - 1e-4) {
          // (the rest of the VRM's own update, which the springs' step carries: its look-at and expressions)
          fig.vrm.humanoid?.update();
        } else if (rate < Infinity) {
          // (one step over the time since, at most a 30th: LIVE_SPRING's own cap)
          const step = Math.min(fig.springHeld, LIVE_SPRING.most);
          fig.springHeld = 0;
          fig.vrm.update(step);
          for (const m of fig.springs) m.update(step);
        } else {
          const held = fig.springHeld;
          fig.springHeld = 0;
          let steps = Math.max(1, Math.ceil(held / SPRING_STEP - 1e-6));
          let step = held / steps;
          if (this.live && steps > LIVE_SPRING.steps) {
            steps = LIVE_SPRING.steps;
            step = Math.min(LIVE_SPRING.most, held / steps);
          }
          for (let k = 0; k < steps; k++) {
            fig.vrm.update(step);
            for (const m of fig.springs) m.update(step);
          }
        }
        fig.held = 0;
        fig.turned = fig.turn;
        if (this.live) this.place(fig, f.index, view, mine >= 0 && f.side !== fight.fighters[mine]!.side);
        else this.draw(fig, f.index);
        fig.fresh = true;
        this.changed = true;
      }
      if (fig.fresh) {
        shown[f.index] = true;
        any = true;
      }
    }
    if (!any) return null;
    const changed = this.changed;
    this.changed = false;
    return { cols, rows, across: TILES.across, above: TILES.above, sun: SHADOW, size: FIG_SIZE, shown, changed, smooth: !!this.paint };
  }

  /**
   * R5.10: figure i stood in the scene where its fighter is (the view's figurePlace), at its size, seen through rock as a
   * faint shape, in the colour of its side (`foe`: against you).
   */
  private place(fig: Fig, i: number, view: SpotSource, foe: boolean) {
    const at = view.figurePlace?.(i);
    if (!at || at.alpha <= 0.02) {
      fig.spot.visible = false;
      return;
    }
    fig.spot.visible = true;
    fig.spot.userData.flash = at.flash ?? 0;
    fig.spot.position.set(at.x, at.z, at.y);
    fig.spot.scale.setScalar(at.scale * FIG_SIZE);
    // its shadow's move: parent · spot · (inner, upright) · inner⁻¹ · spot⁻¹ · parent⁻¹
    fig.spot.updateMatrix();
    const parent = fig.spot.parent!.matrixWorld;
    const up = fig.shadowUp.value.copy(parent);
    up.multiply(UP.a.compose(fig.spot.position, UP.q.identity(), fig.spot.scale)).multiply(fig.upInner);
    up.multiply(UP.a.copy(fig.inner.matrix).invert()).multiply(UP.b.copy(fig.spot.matrix).invert());
    up.multiply(UP.a.copy(parent).invert());
    const ghost = foe ? GHOST_FOE_LAYER : GHOST_LAYER;
    if (ghost !== fig.spot.userData.ghost) {
      fig.spot.userData.ghost = ghost;
      fig.spot.traverse((o) => {
        o.layers.disable(GHOST_LAYER);
        o.layers.disable(GHOST_FOE_LAYER);
        o.layers.enable(ghost);
      });
    }
  }

  /** Figure i's two tiles, drawn again: its body, and its shadow (its shape laid on the ground along the sun). */
  private draw(fig: Fig, i: number) {
    const r = this.renderer;
    const sc = this.scene;
    const T = this.tile;
    fig.spot.visible = true;
    setRamps(this.models.ramps, fig.look);
    r.autoClear = false;
    r.setScissorTest(true);
    for (const shadow of [false, true]) {
      const k = i * 2 + (shadow ? 1 : 0);
      const x = (k % this.cols) * T;
      const y = (this.rows - 1 - Math.floor(k / this.cols)) * T;
      r.setViewport(x, y, T, T);
      r.setScissor(x, y, T, T);
      r.clear();
      // (only this figure's own bones are placed again, not every figure's: the scene does not update itself)
      if (shadow) sc.matrixWorld.copy(this.flat);
      else sc.matrixWorld.identity();
      // (the shadow's from the figure upright: shadowDepth)
      if (shadow) {
        UP.b.copy(fig.inner.matrix);
        fig.inner.matrix.copy(fig.upInner);
      }
      sc.overrideMaterial = shadow ? this.shade : null;
      fig.spot.updateMatrixWorld(true);
      if (this.paint && !shadow) this.paint.draw(r, sc, this.cam, x, y, T);
      else r.render(sc, this.cam);
      if (shadow) fig.inner.matrix.copy(UP.b);
    }
    sc.overrideMaterial = null;
    sc.matrixWorld.identity();
    // (and its bones put back where they stand: left laid flat by the shadow's pass, the cloth's springs met their
    // colliders squashed onto the ground at the next step and flung the robes up off the legs; Jan: "the clothes in
    // the other terrains are broken")
    fig.spot.updateMatrixWorld(true);
    r.setScissorTest(false);
    fig.spot.visible = false;
  }

  /**
   * R5.10.8: every figure drawn once by `render`, wherever it stands, under the loading screen. A figure's first draw
   * readies its shaders and textures (on Windows' D3D backend some are built only as they are first drawn), which took
   * a frame of half a second; without this, the last figure in, and any off the screen, met it in the fight.
   */
  warm(render: () => void) {
    if (!this.live) return;
    const was = this.figs.map((f) => f?.spot.visible ?? false);
    for (const f of this.figs) if (f) f.spot.visible = true;
    render();
    this.figs.forEach((f, i) => {
      if (f) f.spot.visible = was[i]!;
    });
  }

  destroy() {
    this.dead = true;
    this.control?.remove();
    for (const fig of this.figs) if (fig) this.live?.remove(fig.spot);
    this.paint?.dispose();
    this.renderer?.dispose();
  }
}

export { KID, shapeOf } from './shape.ts';
export { lookOf, OUTFITS_M, shiftLook } from './look.ts';
export { BODIES } from './wardrobe.ts';
export { FIG_SHADE, setFigLook } from './shade.ts';
export { PIECES } from './wardrobe.ts';
