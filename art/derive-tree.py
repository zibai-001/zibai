"""Extract finite 3D foliage clusters from licensed Poly Haven source geometry."""
import json,sys
from pathlib import Path
import numpy as np
from PIL import Image
root, assets = map(Path,sys.argv[1:3])
fir_texture=root/'fir_tree_01/textures/fir_tree_01_twig_diff_1k.png'
im=Image.open(fir_texture).convert('RGBA')
# Repack three separate photographed sprays from the atlas.
tile=Image.new('RGBA',(768,256))
for i,(x,y,w,h) in enumerate([(54,12,81,85),(218,10,96,108),(98,87,105,166)]):
    scale=im.width/320
    region=im.crop(tuple(round(k*scale) for k in (x,y,x+w,y+h)))
    region.thumbnail((245,245),Image.Resampling.LANCZOS)
    tile.paste(region,(256*i+(256-region.width)//2,256-region.height-3))
tile.save(assets/'needle-sprays.webp',quality=88)
for name in ['fir_tree_01','pine_tree_01']:
    loc=root/name
    data=json.loads((loc/'leaves.gltf').read_text())
    attr=data['accessors'][data['meshes'][0]['primitives'][0]['attributes']['POSITION']]
    view=data['bufferViews'][attr['bufferView']]
    buffer=loc/data['buffers'][view['buffer']]['uri']
    points=np.memmap(buffer,dtype='<f4',mode='r',offset=view.get('byteOffset',0)+attr.get('byteOffset',0),
                     shape=(attr['count'],3))[::3].copy()
    points=points[np.isfinite(points).all(1)]
    cells=np.floor(points/np.array([.66,.43,.66])).astype('i')
    ids,inv,pop=np.unique(cells,axis=0,return_inverse=True,return_counts=True)
    centers=np.c_[*[np.bincount(inv,weights=points[:,axis])/pop for axis in range(3)]]
    choose=np.flatnonzero(pop>=6)
    if len(choose)>590:
        p=np.sqrt(pop[choose].astype(float)); p/=p.sum()
        choose=np.random.default_rng(71).choice(choose,590,replace=False,p=p)
    highest=np.sqrt(np.max(pop))
    records=[[*np.round(centers[i],3),round(.26+.75*np.sqrt(pop[i])/highest,3)] for i in choose]
    (assets/(name+'-sprays.json')).write_text(json.dumps(records,separators=(',',':')))
    print(name,len(records),points.min(0),points.max(0))
