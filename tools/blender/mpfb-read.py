# R5.8, the bases tuned by hand: reads an MPFB human Jan has shaped in Blender (its macros and every target slider
# not at 0) back into tools/blender/bases.json as the body's recipe, keeping its builds and underclothes, so
# tools/blender/mpfb-base.py makes the game's base from it. Live through the Blender MCP (the human is in the open
# file): ARGS = ['male', 'mpfb_manhua_male', '<repo>/tools/blender']; exec(open(...).read()). Or in Blender's text
# editor with ARGS set at the top.
import bpy, importlib, json, os

kind, name, here = ARGS
MP = 'bl_ext.user_default.mpfb'
TS = importlib.import_module(MP + '.services.targetservice').TargetService
bm = bpy.data.objects[name]
macro = TS.get_macro_info_dict_from_basemesh(bm)
macro = {k: (round(v, 3) if not isinstance(v, dict) else {r: round(x, 3) for r, x in v.items()})
         for k, v in macro.items()}
targets = {k.name: round(k.value, 3) for k in bm.data.shape_keys.key_blocks[1:]
           if not k.name.startswith('$md') and abs(k.value) > 1e-3}
path = os.path.join(here, 'bases.json')
data = json.load(open(path, encoding='utf8'))
data[kind]['macro'] = macro
data[kind]['targets'] = targets
json.dump(data, open(path, 'w', encoding='utf8'), indent=2)
print(f'{kind}: {len(targets)} targets from {name} into {path}')
