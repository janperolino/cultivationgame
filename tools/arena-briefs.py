# Writes art/arenas/To paint/<Name>/brief.md: concept-art prompts for each arena terrain and built place of the
# Border Wilds (docs/mockups/r5-10-14-arenas.md), with the atlas's own words for the named places.
# `py -3 tools/arena-briefs.py .` from the repo root; edit the entries here and run it again to rewrite every brief.
import os, sys

ROOT = sys.argv[1]
OUT = os.path.join(ROOT, 'art', 'arenas', 'To paint')

STYLE = (
    "STYLE: environment concept art for a stylized 3D xianxia (Chinese cultivation fantasy) action game, as in Chinese "
    "cultivation games and donghua; never medieval European, never sci-fi. Painted with bold, readable forms that a 3D "
    "artist can build from: big masses of rock with large flat planes and crisp edges, strong silhouettes, clean "
    "surfaces, detail only where it matters. Every landform is a grand cultivation version of the real one, exaggerated "
    "and larger than life: the sense of enormous scale is the point. Rock stays natural rock. NO TEXT, NO LETTERS, NO "
    "NUMBERS, NO UI, no frame, no watermark, no labels."
)

VISTA = (
    "THE VIEW: a wide establishing view of this land at its true vast scale, from a height, the way a cultivator on a "
    "flying sword first sees it: the landform filling the view to the horizon, the near ground sharp, the far ground "
    "fading into haze."
)

ARENA = (
    "THE VIEW: the battle arena exactly as the game's camera sees it: from high above, looking steeply down (about 70 "
    "degrees below the horizon, nearly top-down), onto an open fighting ground about 200 metres across that fills the "
    "middle of the image. Two tiny cultivators face each other near its centre, small as ants, to show the scale. Keep "
    "the fighting ground readable: room to move, a few things to take cover behind or leap onto inside it, and the "
    "landform rising round its edges to frame it; at the top of the image, past the arena's far edge, the bigger land "
    "beyond (its tallest forms seen from above, their shadows long)."
)

LIGHT = "The light: bright soft daylight, clear colours, long soft shadows."

RUN = (
    "Run them in **one chat**, the establishing view first, so each arena keeps its look. If one drifts from the "
    "camera, ask in the same chat: \"Same scene, but seen from high above looking steeply down, nearly top-down, the "
    "fighting ground filling the middle.\""
)


def slug(s):
    return ''.join(c.lower() if c.isalnum() else '-' for c in s).strip('-').replace('--', '-')


def brief(name, kind, places, real, look, leave, variants, light=LIGHT):
    d = os.path.join(OUT, name)
    os.makedirs(d, exist_ok=True)
    s = slug(name)
    files = [f'arena-{s}-vista.png'] + [f'arena-{s}-{slug(v[0])}.png' for v in variants]
    lines = [
        f'# {name}, the concept-art brief',
        '',
        f'{kind} of the Border Wilds. {len(files)} ChatGPT runs: the establishing view, then each variant as the fight '
        'sees it. Save each into this folder under its name below and move the folder to `Done/` once all are in. They '
        'are references for building the arena in 3D (layout, landforms, scale), not art the game ships.',
        '',
        *[f'- `{f}`' for f in files],
        '',
        RUN,
        '',
        '## About the place (for every run)',
        '',
        f'**Where it is in the game:** {places}',
        '',
        f'**The real landform, exaggerated:** {real}',
        '',
        f'**Its look:** {look}',
        '',
        f'**Leave out:** {leave}',
        '',
    ]
    about = (
        f"THE PLACE: {name}, {kind.lower()} in the Border Wilds, a land of karst hills under a sea of cloud on a "
        f"continent's southwest coast where beasts outnumber people. {real} {look} Leave out: {leave}"
    )
    lines += [
        f'## 1. The establishing view: `{files[0]}`',
        '',
        '```text',
        f'Create ONE landscape 1536x1024 concept painting: {name}, seen whole.',
        '',
        about,
        '',
        VISTA,
        '',
        light,
        '',
        STYLE,
        '```',
        '',
    ]
    for i, (vname, vdesc, *vlight) in enumerate(variants):
        f = files[i + 1]
        others = ', '.join(o[0].lower() for o in variants if o[0] != vname)
        lines += [
            f'## {i + 2}. {vname}: `{f}`',
            '',
            '```text',
            f'Create ONE landscape 1536x1024 concept painting: a battle arena in {name}, the variant "{vname}". Same '
            'land, palette and style as the establishing view made just before in this chat.',
            '',
            f'THIS VARIANT: {vdesc} Make it unmistakably this variant, unlike the others ({others}).',
            '',
            ARENA,
            '',
            vlight[0] if vlight else light,
            '',
            STYLE,
            '```',
            '',
        ]
    open(os.path.join(d, 'brief.md'), 'w', encoding='utf-8', newline='\n').write('\n'.join(lines))
    return name, len(files)


made = []
W = made.append

# ── Wild terrain ─────────────────────────────────────────────────────────────────────────────────────────────────

W(brief(
    'Canyon', 'Wild terrain',
    'the gorges: Weeping Ravine ("a dark crease in the March\'s hills, green along its wet walls, a thread of water down '
    'its floor"), Blood-Vine Gorge ("stained rust-red down its walls"), Howling Gully ("a dry scar ... its floor still '
    'dark with mud"), Nettle Gully. The arena the game builds first.',
    'Danxia gorges (Zhangye, Mount Langshan) and Zhangjiajie\'s sandstone pillars, made colossal.',
    'Red-orange and ochre sandstone in thick horizontal beds, each a slightly different shade; walls that step up in '
    'great terraces from a wide pale floor, each step a sheer bedded cliff with a ledge on top; tall sandstone pillars '
    'standing on the ledges in groups; a few colossal towers three to five times taller than anything else; scree and '
    'fallen blocks heaped at the foot of every wall; dark green scrub in the cracks.',
    'trees taller than the cliffs, water unless named, buildings, rounded blobby rocks.',
    [
        ('Terraces', 'An open floor about 70 m wide down the middle; on one side three great steps of bedded cliff rise '
         'to the rim, on the other two, each step 10 to 18 m high with a ledge 15 to 20 m deep; here and there a ramp '
         'cuts up a step; groups of pillars on the ledges; scree at every wall\'s foot.'),
        ('Pillar basin', 'No terraces: a wide round basin of long gentle swells, ringed by forests of sandstone pillars '
         'standing shoulder to shoulder like a wall, with four or five colossal towers rising over the ring and groups '
         'of pillars standing out on the basin floor with open ground between them.'),
        ('Weeping Ravine', 'A deeper, darker ravine: its bedded walls seep water all year, every wet ledge thick with '
         'green moss and stinging nettle, dark wet streaks down the rock, a thread of shallow water winding down the '
         'floor between boulders.', 'The light: soft and cool, the floor in shade, the sky a bright strip above.'),
        ('Blood-Vine Gorge', 'Gorge walls stained rust-red down their faces by runoff, hung with dark crimson vines in '
         'great curtains and coils, the floor scattered with old bones and red-stained stones.'),
        ('Narrow slot', 'A slot canyon: the floor only 20 to 30 m wide and winding, the walls very tall and close, '
         'undercut and curved by water, light falling in a bright band from the strip of sky far above.',
         'The light: a bright band of sun down the middle, deep warm shade on both sides.'),
        ('Howling Gully', 'A dry gully cut in an old riverbed: dark cracked mud on its floor, wind-scoured walls carved '
         'into fins and hollows, banks of sand piled against them, dead driftwood.'),
    ]))

W(brief(
    'Karst hills', 'Wild terrain',
    'the Border Wilds\' own country ("karst hill country under a sea of cloud, stone pillars standing out of it by the '
    'hundred thousand"), the Grey Karst Reaches, the Southern Karst.',
    'Guilin and Yangshuo\'s tower karst, the towers hundreds of metres tall.',
    'Steep round-topped tower hills of grey limestone, clad in deep green forest wherever a root can hold, their sides '
    'sheer and fluted with grey rock showing through; flat valley floors between them; cave mouths at their feet; '
    'mist in the valleys.',
    'snow, buildings unless named, smooth rolling hills, red rock.',
    [
        ('River valley', 'A broad slow river winding through the valley between towers (the Li River), its banks of '
         'gravel and bamboo, the arena on the bank and a shallow ford.'),
        ('Towers on paddies', 'A cluster of towers standing straight out of flat rice paddies, the paddies\' banks and '
         'water channels in a patchwork round their feet.'),
        ('Cave-riddled towers', 'Towers hollowed by caves, natural arches and windows straight through them, fallen '
         'cave roofs as rubble, a tower half split open.'),
        ('Dry rubble valley', 'A dry valley choked with boulders fallen from the towers, bare grey limestone, scrub, '
         'no water.'),
    ]))

W(brief(
    'Sinkholes', 'Wild terrain',
    'the Kingdom of Stone Eyes ("pillar karst pocked with round sinkholes, the great ones dark as eyes from above, '
    'with cloud pooling in them at dawn"), Glow-Cap Sinkhole ("a round dark well in the stone forest, faintly green at '
    'its bottom by night"), the Bat Chimney, the Breathing Crack.',
    'Xiaozhai Tiankeng\'s heavenly pits, kilometres across.',
    'Huge round pits with sheer grey limestone walls hundreds of metres deep, streaked dark with water, vines hanging '
    'down them; a jungle or a cloud on the pit floor; cave mouths opening in the walls; karst towers round the rims.',
    'towns and buildings, snow, red rock.',
    [
        ('The floor', 'At the bottom of a great pit: a jungle floor of giant ferns and boulders, the sheer walls rising '
         'all round, a circle of sky far above.', 'The light: green and dim on the floor, a shaft of sun down one wall.'),
        ('The rim', 'On the pit\'s edge: the fighting ground on the rim\'s rock and grass, the sheer drop into the pit '
         'filling one side of the image, the far rim across the void.'),
        ('Ring of small pits', 'A plateau pocked with a ring of smaller sinkholes, each a dark round hole 20 to 50 m '
         'across, the ground between them broken limestone.'),
        ('Glow-Cap', 'The floor of the Glow-Cap Sinkhole at night: thousands of mushrooms glowing soft green across '
         'the floor and up the walls, the only light.', 'The light: night; the glow from the mushrooms below, the '
         'sky deep blue.'),
    ]))

W(brief(
    'Needle peaks', 'Wild terrain',
    'the Ape-Cry Peaks, forbidden ("needle peaks standing out of a sea of cloud, a storm always hanging over one of '
    'them, and lightning walking between the summits"), and the Black Jade Vein under them.',
    'Wulingyuan and Huangshan\'s granite needles, impossibly tall.',
    'Pale granite needles with sheer faces and twisted pines clinging to them, their tops flat or split; a sea of cloud '
    'far below hiding everything else; chains, plank roads and stairs cut in the rock.',
    'a ground floor below (only cloud), buildings beyond a pavilion or two, snow.',
    [
        ('Peak tops over mist', 'The arena is a group of flat-topped needles close together, their tops at different '
         'heights with gaps between them to leap, the cloud sea all round far below.'),
        ('Ridge saddle', 'A narrow saddle of rock between two great peaks, its crest the fighting ground, the drops on '
         'both sides into cloud.'),
        ('Plank roads', 'A sheer cliff face with plank roads pinned to it on iron spikes, a chain stair, ledges and a '
         'small cliff pavilion, the cloud below.'),
        ('Thunder-apes\' summit', 'The thunder-apes\' summit: a scorched broad peak split by lightning, black glassy '
         'rock, shattered pines, a storm overhead.', 'The light: storm light, dark clouds above, lightning lighting the '
         'rock blue-white.'),
    ]))

W(brief(
    'Stone forest', 'Wild terrain',
    'the Soul-Lost Stone Forest, forbidden ("stone pillars by the hundred thousand under a lid of mist that never '
    'lifts, the mist turning slowly at its heart round the python\'s den").',
    'Shilin and Zhangjiajie\'s stone forests, every pillar a peak.',
    'Grey-and-tan pillars of every size packed close, sharp-edged and grooved, from 10 m to hundreds of metres tall; '
    'narrow ways between them; mist hanging among the pillars.',
    'open sky views, buildings, water.',
    [
        ('Dense maze', 'Pillars packed so close the ways between are alleys, the fighting ground a knot of small '
         'clearings joined by them.', 'The light: mist-softened, cool, pale.'),
        ('Glade inside', 'An open glade deep inside the forest, grass and a few trees, the wall of pillars all round.'),
        ('Forest edge', 'The forest\'s edge on open grass: the pillars thinning out onto a meadow, the arena half '
         'among them, half on the grass.'),
        ('Vine-hung', 'Pillars hung with thick vines and hanging moss, roots gripping the rock, green everywhere.'),
    ]))

W(brief(
    'Hills', 'Wild terrain',
    'the March of Pacified Borders ("folded hill country with its counties\' fields in the valleys"): the oak hills, '
    'the Boar Wallows ("brown pocks of mud in the oak hills, ringed by trampled ground"), Wolf Ridge ("a grey spine of '
    'rock in the coastal hills, bare of trees"), Thunder Meadows ("pale meadows ... pocked with dark rings like old '
    'hearths"), the Howling Downs.',
    'Rolling hill country and high meadows, the hills taller and steeper.',
    'Folded green hills with oak woods in the folds, grey rock breaking through on the crests, long grass, a few big '
    'boulders.',
    'cliffs, snow, karst towers in the arena (far off is fine).',
    [
        ('Oak woods', 'A hillside of great old oaks, wide apart, roots and leaf litter, glades between.'),
        ('Mud wallows', 'Brown pocks of mud in a hollow among the oaks, ringed by trampled earth and broken saplings.'),
        ('Bare ridge', 'A grey spine of bare rock along a ridge, broken into slabs and tors, the slopes falling away '
         'on both sides.'),
        ('High meadows', 'Pale high meadows of long grass pocked with dark scorched rings where lightning struck.'),
        ('Terraced farm hills', 'Hills cut into farm terraces, earth banks stepping up the slopes, a few field huts.'),
    ]))

W(brief(
    'Grassland', 'Wild terrain',
    'the Kingdom of Spirit Herders ("open grass to every edge, the herds\' trails worn into it like braided rivers, and '
    'the ranch steadings as pale rings of array-fenced pasture").',
    'River grassland and steppe, the sky huge.',
    'Open grass to every horizon in long waves, herd trails worn into it, lone trees, a river in loops, pale rings of '
    'fenced pasture with faintly glowing array stones.',
    'hills taller than swells, rock, forests.',
    [
        ('Open grass', 'Open grass in long swells, a lone great tree, herd trails crossing.'),
        ('Paddocks', 'Ring paddocks fenced by posts and glowing array stones, a gate, trampled ground inside.'),
        ('River meadow', 'A meadow inside a loop of a slow river, reeds on the banks, a shallow ford.'),
        ('Burnt-off stretch', 'A stretch of grass burnt off: black and grey ash, the fire\'s edge a line of scorched '
         'stems, green beyond.'),
    ]))

W(brief(
    'Bamboo forest', 'Wild terrain',
    'the Mistbamboo Hollows and the Jiao Gorge, forbidden ("a dark cleft winding through bamboo-furred hills, mist '
    'standing in it all day, and in spring a pale flood-line down the river below").',
    'The Shunan bamboo sea, the bamboo colossal.',
    'Bamboo forest on hills, the stems thick as pillars and very tall, pale green and gold, mist in the hollows, a '
    'carpet of fallen leaves.',
    'other trees, buildings, red rock.',
    [
        ('Dense bamboo', 'Bamboo so dense the arena is a set of small clearings cut through it.',
         'The light: green, dim, shafts of sun through the stems.'),
        ('Grove with a stream', 'A grove round a clear stream with stepping stones, the bamboo thinner on its banks.'),
        ('Misty hollows', 'A hollow filled with standing mist, the bamboo stems fading into it.',
         'The light: white mist, soft and flat.'),
        ('River gorge', 'The Jiao Gorge: a river gorge with bamboo on its steep sides, a pale flood-line on the rocks, '
         'the river fast below the arena\'s ledges.'),
    ]))

W(brief(
    'Marsh', 'Wild terrain',
    'the Ghost-Lamp Fens, the Lotus Backwater ("a green eye of lotus beside the river\'s brown bend, cut by thin dark '
    'channels"), the Drowned Shrine ("a roof in the fens\' black water, ringed by ghost-lamps").',
    'Reed deltas and lotus backwaters, the reeds taller than houses.',
    'Flat wet land of tall reeds and dark channels, islands of mud and grass, lotus beds, fog.',
    'hills, rock, dry ground beyond islands.',
    [
        ('Reed channels', 'Islands of grass and mud among tall reed beds, dark channels between them.'),
        ('Lotus backwater', 'A still backwater covered in lotus, great leaves and pink flowers, a few mud banks and a '
         'boardwalk.'),
        ('Ghost-lamp fen', 'A fen in fog with pale lamps on tall poles glowing in the mist, black water, dead trees.',
         'The light: dusk fog, the lamps\' cold glow.'),
        ('Drowned Shrine', 'A shrine half drowned in the fen: its roof and upper floor above black water, broken '
         'stairs, statues to the waist in water, ghost-lamps round it.'),
    ]))

W(brief(
    'Coast', 'Wild terrain',
    'the Field of the Broken Tide ("white salt flats on the coast scattered with the bones of beasts the size of '
    'hills"), the Kelp Flats ("grey flats striped with dark kelp at low tide, gone under at high"), the Crab Shoals '
    '("pale sandbars at the fens\' edge, white with shell"), the Tidewrack Shore.',
    'Tidal flats, salt pans and sea stacks, the tide\'s reach miles wide.',
    'Flat coast under a huge sky, the sea at one edge, wet sand and shell, sea cliffs and stacks along the shore.',
    'forest, buildings unless named.',
    [
        ('Salt flats', 'White salt flats cracked into plates, scattered with the bones of beasts the size of hills: '
         'ribs like arches, skulls like hills.'),
        ('Kelp flats at low tide', 'Grey flats striped with dark kelp, shallow pools, the sea far out.'),
        ('Crab shoals and reefs', 'Pale sandbars white with shell between low reefs of dark rock and tide pools.'),
        ('Sea cliffs and stacks', 'A ledge on top of sea cliffs with sea stacks standing out in the surf, arches, the '
         'waves breaking below.'),
    ]))

W(brief(
    'The Wall', 'A landmark',
    'the Wall of Piled Bones ("a bone-white rampart as tall as cliffs running 9,000 li over the coastal hills, '
    'beast-king skulls the size of hills for its gatehouses and a thread of binding-array light along its top").',
    'The Great Wall, made of rammed earth and the bones of beast kings, as tall as cliffs.',
    'A rampart of pale rammed earth faced with huge bones, towers and forts along it, skull gatehouses, a faint line of '
    'array light along its top; the bonefields in front, the hills behind.',
    'cities, karst towers next to it.',
    [
        ('Wall top', 'On top of the Wall: a walkway wide as a road, battlements of bone, a tower, the drop on both '
         'sides.'),
        ('Bonefield', 'The bonefield in front of the Wall: churned ground, bones of beasts large and huge, old '
         'stakes, the Wall rising like a cliff along the top of the image.'),
        ('Breach', 'A breach: a section of the Wall broken open, a slope of rubble and bone through the gap.'),
        ('Fort on the wall', 'A fort built onto the Wall: courtyards, barracks, a gate in a beast-king skull.'),
    ]))

# ── Built places ─────────────────────────────────────────────────────────────────────────────────────────────────

BUILT = 'never a stock xianxia city; modern things.'

W(brief('Farming village', 'A built place', 'the March\'s hill villages, whose farmers "plow with spears at hand".',
        'A Chinese hill village, the hills grand.',
        'Rammed-earth farmhouses with grey tiled roofs, a threshing floor, a well, terraced fields round it, ox carts.',
        BUILT, [
            ('Street', 'The village street between two rows of houses, the well in the middle.'),
            ('Threshing floor', 'The threshing floor and the terraced fields stepping down from it.'),
            ('Village edge', 'The village thinning into its fields and the road out.'),
        ]))
W(brief('Fishing village', 'A built place', 'along the Tidewrack Shore.', 'A fishing village on a wild coast.',
        'Huts on the shore, drying racks of fish and nets, boats pulled up on the sand, a long jetty.', BUILT, [
            ('Shore', 'The shore among the huts and racks, boats on the sand.'),
            ('Jetty', 'The jetty and its moored boats, the water round it.'),
        ]))
W(brief('Stilt village', 'A built place', 'the Stilt Hut, at the fens\' edge.', 'A stilt village on a marsh.',
        'Houses on tall stilts over water, walkways and bridges between them, ladders, boats below.', BUILT, [
            ('Walkways', 'The walkways between stilt houses over the water.'),
            ('Village square', 'A big platform in the middle of the village where the walkways meet.'),
        ]))
W(brief('Cave village', 'A built place', 'the cave clans of Stone Eyes (the Hu Clan).',
        'Cave dwellings cut into a karst cliff.',
        'Dwellings cut into a grey limestone cliff in rows, terraced yards in front of them, ladders and stairs between '
        'the rows.', BUILT, [
            ('Cliff terraces', 'The yards stepping up the cliff face, ladders between them.'),
            ('Foot of the cliff', 'The cliff\'s foot: fields, a gate, the lowest dwellings.'),
        ]))
W(brief('Herder camp', 'A built place', 'the Spirit Herders\' grassland.', 'A herders\' camp on the steppe.',
        'Round felt tents, ring paddocks fenced with glowing array stones, mounts, the open grass all round.', BUILT, [
            ('Tents', 'The camp among the tents, cook fires, carts.'),
            ('Paddocks', 'The paddocks and their array fences.'),
        ]))
W(brief('Fort and fort town', 'A built place',
        'Pacified Fort, under its pale dome, and the Wall\'s forts.', 'A frontier fort and the town that grew round it.',
        'A palisade and earth walls, watchtowers, a gatehouse, barracks and drill yards, the town\'s roofs outside.',
        BUILT, [
            ('Gate', 'The gatehouse and the ground in front of it.'),
            ('Drill yard', 'The drill yard inside the walls among the barracks.'),
            ('Fort town street', 'The town street outside the walls.'),
        ]))
W(brief('Market town', 'A built place',
        'the Nameless Market ("a deep karst valley between stone pillars, its floor speckled with lamp-lit stalls under '
        'a drifting haze of cookfire and incense, and no wall or array round it").',
        'A free market in a karst valley.',
        'Stalls and awnings packed along the valley floor, an inn, a teahouse, a small temple, lanterns, the pillars '
        'all round.', BUILT, [
            ('Stalls', 'The lanes among the stalls.'),
            ('Teahouse square', 'The square before the teahouse and inn.'),
        ]))
W(brief('Training ground', 'A built place', 'any sect\'s training ground.', 'A sect courtyard on a mountain.',
        'A paved courtyard, plum-blossom stakes on posts of different heights, wooden dummies, weapon racks, a lecture '
        'platform, halls round it.', BUILT, [
            ('Courtyard', 'The courtyard among the halls.'),
            ('Plum-blossom stakes', 'A field of plum-blossom stakes on tall posts, to fight on.'),
        ]))
W(brief('Tournament ring', 'A built place', 'a sect\'s or a city\'s ring.', 'A tournament ring for cultivators.',
        'A great stone platform over water or a drop, stands round it, banners, a judges\' pavilion.', BUILT, [
            ('Ring over water', 'A ring standing over a lake, the stands on the shore.'),
            ('Ring over a drop', 'A ring on a pillar over a chasm, chains to the cliffs.'),
        ]))
W(brief('Temple', 'A built place',
        'the Temple of the Quiet Bell ("burial fields in rows across the hills round a single pale bone tower").',
        'A Buddhist temple in burial country.',
        'Halls, a pale bone bell tower, rows of graves across the hills, steles.', BUILT, [
            ('Temple court', 'The temple court before the bell tower.'),
            ('Burial fields', 'The burial fields in rows across a hillside.'),
        ]))
W(brief('Ruins', 'A built place',
        'the Ruins of the Starfall Sect ("a broken mountain under black pine forest, its pieces scattered across a '
        'hundred and fifty li, a crater at its heart that faintly glows").',
        'A great sect\'s ruins, its mountain broken.',
        'Collapsed halls, overgrown stairs, broken pillars, black pines growing through it all, the mountain split.',
        BUILT, [
            ('Broken halls', 'The ruins of a great hall, its pillars standing, its roof fallen.'),
            ('Overgrown stairs', 'A grand stair up the broken mountain, overgrown.'),
            ('The crater', 'The crater\'s rim, the faint glow inside.'),
        ]))
W(brief('Cities', 'Built places',
        'River-Bend City (three million on a river bend) and Heaven\'s Eye (five million terraced down a pit sixty li '
        'across).',
        'Cities at continental scale.',
        'A sea of roofs; River-Bend\'s quays and streets on a great river; Heaven\'s Eye\'s terraces of houses down the '
        'walls of a vast sinkhole.', BUILT, [
            ('River-Bend rooftops', 'The rooftops of River-Bend City, to fight across: tiled roofs, ridges, '
             'courtyards between.'),
            ('Heaven\'s Eye terraces', 'The terraces of houses down Heaven\'s Eye\'s wall, stairs and bridges between '
             'them, the drop below.'),
        ]))

print('\n'.join(f'{n}: {c}' for n, c in made))
print(sum(c for _, c in made), 'images')
