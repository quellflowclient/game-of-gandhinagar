"""Preserve shipped character geometry while reducing decoded phone texture memory."""
import gzip
import io
import json
import struct
from pathlib import Path
from PIL import Image

ROOT=Path(__file__).resolve().parents[1]
for gender in ['male','female']:
    raw=(ROOT/'public/models/humans'/f'{gender}-lite.glb').read_bytes()
    length=struct.unpack_from('<I',raw,12)[0]
    model=json.loads(raw[20:20+length]);binary=raw[28+length:]
    for material in model['materials']:
        for key in ['normalTexture','occlusionTexture']:
            material.pop(key,None)
        pbr=material.get('pbrMetallicRoughness',{})
        pbr.pop('metallicRoughnessTexture',None)
        pbr['metallicFactor']=0
        pbr['roughnessFactor']=.78
    used=set()
    def visit(value,callback):
        if isinstance(value,dict):
            for key,item in value.items():
                if key.endswith('Texture') and isinstance(item,dict) and 'index' in item:callback(item)
                else:visit(item,callback)
        elif isinstance(value,list):
            for item in value:visit(item,callback)
    visit(model['materials'],lambda item:used.add(item['index']))
    texture_map={old:new for new,old in enumerate(sorted(used))}
    model['textures']=[model['textures'][old] for old in sorted(used)]
    visit(model['materials'],lambda item:item.update(index=texture_map[item['index']]))
    for texture in model['textures']:
        if 'source' not in texture:texture['source']=texture.pop('extensions')['EXT_texture_webp']['source']
    model['extensionsUsed']=[ext for ext in model.get('extensionsUsed',[]) if ext!='EXT_texture_webp']
    model['extensionsRequired']=[ext for ext in model.get('extensionsRequired',[]) if ext!='EXT_texture_webp']
    image_ids=sorted({texture['source'] for texture in model['textures']})
    image_map={old:new for new,old in enumerate(image_ids)}
    images=[model['images'][old] for old in image_ids]
    for texture in model['textures']:texture['source']=image_map[texture['source']]
    view_used={a['bufferView'] for a in model['accessors'] if 'bufferView' in a}
    for accessor in model['accessors']:
        if 'sparse' in accessor:
            view_used.update(accessor['sparse'][key]['bufferView'] for key in ['indices','values'])
    replacements={};decoded=0
    for image in images:
        index=image['bufferView'];view=model['bufferViews'][index]
        bitmap=Image.open(io.BytesIO(binary[view.get('byteOffset',0):view.get('byteOffset',0)+view['byteLength']]))
        bitmap.thumbnail((512,512),Image.Resampling.LANCZOS)
        stream=io.BytesIO();bitmap.save(stream,format='PNG',optimize=True)
        replacements[index]=stream.getvalue();view_used.add(index);decoded+=bitmap.width*bitmap.height*4
        image['mimeType']='image/png'
    chunks=[];views=[];view_map={};offset=0
    for old in sorted(view_used):
        view=model['bufferViews'][old];data=replacements.get(old,binary[view.get('byteOffset',0):view.get('byteOffset',0)+view['byteLength']])
        view_map[old]=len(views);views.append({**view,'buffer':0,'byteOffset':offset,'byteLength':len(data)})
        padding=b'\0'*((-len(data))%4);chunks.extend([data,padding]);offset+=len(data)+len(padding)
    for accessor in model['accessors']:
        if 'bufferView' in accessor:accessor['bufferView']=view_map[accessor['bufferView']]
        if 'sparse' in accessor:
            for key in ['indices','values']:
                accessor['sparse'][key]['bufferView']=view_map[accessor['sparse'][key]['bufferView']]
    for image in images:image['bufferView']=view_map[image['bufferView']]
    model['bufferViews']=views;model['images']=images;model['buffers']=[{'byteLength':offset}]
    encoded=json.dumps(model,separators=(',',':')).encode();encoded+=b' '*((-len(encoded))%4)
    data=b''.join(chunks);result=struct.pack('<4sII',b'glTF',2,28+len(encoded)+len(data))+struct.pack('<I4s',len(encoded),b'JSON')+encoded+struct.pack('<I4s',len(data),b'BIN\0')+data
    target=ROOT/'public/models/humans'/f'{gender}-mobile.glb'
    target.write_bytes(result);Path(str(target)+'.gz').write_bytes(gzip.compress(result,compresslevel=9,mtime=0))
    print(f'{target.name}: {len(result):,} bytes; decoded color textures {decoded/1048576:.1f} MiB')

icon=Image.open(ROOT/'public/art/bro-icon.png').convert('RGBA')
for size in [192,512]:icon.resize((size,size),Image.Resampling.LANCZOS).save(ROOT/f'public/art/bro-icon-{size}.png')
