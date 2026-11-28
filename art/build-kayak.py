"""Build the RIVER kayak and skinned paddler from the MakeHuman CC0 base and photographs.
Usage: python build-kayak.py <MakeHuman and fabric input directory> <raw output GLB>
All units are metres. The bow and the paddler face negative Z.
"""
import io
import json
import math
from pathlib import Path
import struct
import sys
from collections import defaultdict

import numpy as np
from PIL import Image, ImageOps

source, output = map(Path, sys.argv[1:3])
gltf = {
    "asset": {"version": "2.0", "generator": "RIVER kayak workshop"},
    "scene": 0, "scenes": [{"nodes": []}], "nodes": [], "meshes": [],
    "materials": [], "accessors": [], "bufferViews": [], "images": [],
    "textures": [], "skins": [],
}
binary = bytearray()
geometry = defaultdict(dict)

def buffer(data, target=None):
    binary.extend(b"\0" * (-len(binary) % 4))
    view = {"buffer": 0, "byteOffset": len(binary), "byteLength": len(data)}
    if target:
        view["target"] = target
    gltf["bufferViews"].append(view)
    binary.extend(data)
    return len(gltf["bufferViews"]) - 1

def accessor(values, component, kind, target=None, bounds=False):
    arr = np.asarray(values, dtype={5126: "<f4", 5123: "<u2", 5125: "<u4"}[component])
    meta = {"bufferView": buffer(arr.tobytes(), target), "componentType": component, "count": len(arr), "type": kind}
    if bounds:
        meta["min"] = arr.min(axis=0).tolist()
        meta["max"] = arr.max(axis=0).tolist()
    gltf["accessors"].append(meta)
    return len(gltf["accessors"]) - 1

def texture(image, title, quality=86):
    out = io.BytesIO()
    image.save(out, format="JPEG", quality=quality)
    gltf["images"].append({"bufferView": buffer(out.getvalue()), "name": title, "mimeType": "image/jpeg"})
    gltf["textures"].append({"source": len(gltf["images"]) - 1})
    return len(gltf["textures"]) - 1

def srgb(color):
    rgb = np.asarray([int(color[i:i+2],16)/255 for i in (0,2,4)])
    return np.where(rgb <= .04045, rgb / 12.92, ((rgb + .055) / 1.055) ** 2.4)

def material(name, color, roughness, base=None, normal=None, metal=0, double=False):
    pbr = {"baseColorFactor": [*srgb(color), 1], "roughnessFactor": roughness, "metallicFactor": metal}
    item = {"name": name, "pbrMetallicRoughness": pbr, "doubleSided": double}
    if base is not None:
        pbr["baseColorTexture"] = {"index": base}
    if normal is not None:
        item["normalTexture"] = {"index": normal, "scale": .38}
    gltf["materials"].append(item)
    return len(gltf["materials"]) - 1

def node(name, translation=(0,0,0), parent=None):
    index = len(gltf["nodes"])
    item = {"name": name, "translation": [float(x) for x in translation]}
    gltf["nodes"].append(item)
    if parent is None:
        gltf["scenes"][0]["nodes"].append(index)
    else:
        gltf["nodes"][parent].setdefault("children", []).append(index)
    return index

def normalized(a):
    return a / max(1e-8, np.linalg.norm(a))

def add_mesh(obj, mat, vertices, tris, uv, color=None, skin=None, normals=None):
    key = geometry[obj].setdefault(mat, {"p": [], "t": [], "uv": [], "c": [], "n": [], "j": [], "w": []})
    p = np.asarray(vertices)
    t = np.asarray(tris)
    if normals is None:
        normals = np.zeros_like(p, dtype=float)
        face = np.cross(p[t[:,1]] - p[t[:,0]], p[t[:,2]] - p[t[:,0]])
        for i in range(3):
            np.add.at(normals, t[:,i], face)
        length = np.maximum(1e-9, np.linalg.norm(normals, axis=1))
        normals /= length[:,None]
    key["t"].extend(t + len(key["p"]))
    key["p"].extend(p)
    key["uv"].extend(uv)
    key["n"].extend(normals)
    key["c"].extend([1.0] * len(p) if color is None else color)
    if skin:
        key["j"].extend(skin[0])
        key["w"].extend(skin[1])

def shell(obj, mat, stations, radii, sides=28, finish=True, exponent=1.0, reference=(1,0,0)):
    stations = np.asarray(stations)
    p, t, uv = [], [], []
    for i, c in enumerate(stations):
        tangent = normalized(stations[min(i+1,len(stations)-1)]-stations[max(i-1,0)])
        side = normalized(reference - tangent * np.dot(reference,tangent))
        up = np.cross(tangent,side)
        for j in range(sides+1):
            angle=2*math.pi*j/sides
            cos,sin=math.cos(angle),math.sin(angle)
            x,y=math.copysign(abs(cos)**exponent,cos),math.copysign(abs(sin)**exponent,sin)
            p.append(c+side*x*radii[i][0]+up*y*radii[i][1])
            uv.append((j/sides,i/(len(stations)-1)))
            if i and j:
                first=(i-1)*(sides+1)+j-1
                b=first+sides+1
                t.extend([(first,first+1,b+1),(first,b+1,b)])
    if finish:
        t.extend((0,i+1,i) for i in range(1,sides-1))
        last=(len(stations)-1)*(sides+1)
        t.extend((last,last+i,last+i+1) for i in range(1,sides-1))
    add_mesh(obj,mat,p,t,uv)

def tube(obj, mat, points, radius, sides=8):
    shell(obj,mat,points,[(radius,radius)]*len(points),sides=sides,reference=(0,1,0))

cloth_source=Image.open(source/"Fabric030-Color.jpg").convert("L")
cloth = texture(ImageOps.autocontrast(cloth_source.resize((384,384))).point(lambda v: 147+v*.36).convert("RGB"),"ambientCG Fabric030 color")
normal_source=Image.open(source/"Fabric030-NormalDX.jpg").convert("RGB").resize((256,256))
red,green,blue=normal_source.split()
cloth_normal=texture(Image.merge("RGB",(red,ImageOps.invert(green),blue)),"ambientCG Fabric030 OpenGL normal")
rng=np.random.default_rng(427)
dist=np.full((512,512),229,np.float64)+rng.normal(0,1.8,(512,512))
for _ in range(96):
    x,y=rng.integers(0,512,2)
    size=rng.integers(3,36)
    for offset in range(size):
        dist[(y+offset)%512,(x+offset//5)%512]-=7+10*np.sin(offset/size*np.pi)
hull_texture=texture(Image.fromarray(np.uint8(np.clip(dist,0,255))).convert("RGB"),"Linear abrasion and fleck variation")
deck=material("Ochre moulded polyethylene","b98b45",.50,hull_texture)
underside=material("Wet hull polyethylene","8b612e",.43,hull_texture)
chine=material("Hull seam","906335",.57,hull_texture)
gasket=material("Neoprene skirt seal","303937",.87,cloth,cloth_normal)
deck_rubber=material("Black deck fittings","282e26",.81)
lift_strap=material("Lift webbing","575449",.85,cloth,cloth_normal)
shell_mat=material("Storm grey ripstop","5f6e69",.89,cloth,cloth_normal)
pants=material("Wetsuit neoprene","3b4847",.91,cloth,cloth_normal)
shoes=material("Wetsuit boots","3d4640",.88,cloth,cloth_normal)
vest=material("Faded brick ripstop","a35d46",.88,cloth,cloth_normal)
vest_side=material("Dark vest edge tape","4c453b",.83,cloth,cloth_normal)
vest_trim=material("Rescue vest stitching","bc9673",.91)
face=material("Face","ad8166",.82)
hand=material("Thin paddling gloves","596963",.91,cloth,cloth_normal)
helmet=material("Graphite helmet","555d57",.58,hull_texture)
vent=material("Recessed hardware","303932",.79)
shaft=material("Fibreglass shaft","343b36",.71,metal=.08)
blade=material("Composite blades","b8754e",.65,hull_texture)

kayak=node("Kayak")
sections=np.array([
    [-1.36,.012,.124,.091],[-1.29,.089,.101,.017],[-1.17,.149,.065,-.042],
    [-1.00,.213,.054,-.101],[-.78,.267,.076,-.142],[-.54,.304,.076,-.160],
    [-.32,.327,.064,-.166],[-.09,.339,.055,-.168],[.14,.335,.053,-.165],
    [.35,.310,.049,-.151],[.56,.269,.046,-.132],[.78,.220,.062,-.098],
    [1.01,.155,.082,-.051],[1.17,.094,.117,.023],[1.28,.018,.142,.112]
])
def shell_section(z):
    return [float(np.interp(z,sections[:,0],sections[:,i])) for i in (1,2,3)]

seat_center=.06
seat_length=.43
rim_half=.237
z=sorted(set(np.linspace(-1.36,1.28,111).tolist()+[seat_center-seat_length,seat_center+seat_length]))
def surface(mat, point, reverse):
    vertices=[];uv=[];tri=[];shade=[]
    side_count=32
    for row,s in enumerate(z):
        for c in range(side_count+1):
            a=c/side_count
            p=point(s,a)
            vertices.append(p)
            uv.append((a*.97,(s+1.36)*.87))
            shade.append(.90+.052*np.sin(s*8.4+a*3.3)+.045*np.cos(s*23+a*1.6))
            if not row or not c:
                continue
            i=row*(side_count+1)+c
            for f in [(i-side_count-2,i-side_count-1,i),(i-side_count-2,i,i-1)]:
                tri.append(f[::-1] if reverse else f)
    add_mesh(kayak,mat,vertices,tri,uv,shade)

def top(sign):
    def point(z,a):
        half, edge, bottom=shell_section(z)
        hole=rim_half*np.sqrt(max(0,1-((z-seat_center)/seat_length)**2))
        x=hole+(half-hole)*a
        arch=np.sqrt(max(0,1-(x/max(.001,half))**2))
        dome=.128-.045*np.sin(abs(z)*1.7)
        return (sign*x,edge+dome*arch,z)
    return point

surface(deck,top(-1),False)
surface(deck,top(1),True)
def bottom(z,a):
    w,y,floor=shell_section(z)
    theta=a*np.pi
    return (-w*np.cos(theta),y-(y-floor)*np.sin(theta)**.69,z)
surface(underside,bottom,False)

def cockpit_ring(radial,height):
    vertices=[];uv=[];tri=[]
    rings=68
    for j in range(rings+1):
        angle=2*np.pi*j/rings
        for k in range(9):
            side=2*np.pi*k/8
            s=seat_center+(seat_length+radial*np.cos(side))*np.sin(angle)
            x=(rim_half+radial*np.cos(side))*np.cos(angle)
            w,y,_=shell_section(s)
            topy=y+(.128-.045*np.sin(abs(s)*1.7))*np.sqrt(max(0,1-(x/w)**2))
            vertices.append((x,topy+height+radial*np.sin(side)*.82,s))
            uv.append((j/rings*3,k/8))
            if j and k:
                d=j*9+k
                tri.extend([(d-10,d,d-9),(d-10,d-1,d)])
    add_mesh(kayak,gasket,vertices,tri,uv)
cockpit_ring(.013,.009)

# Tensioned spray deck extends to the waist and sits below the raised coaming.
p=[];v=[];f=[]
for row in range(7):
    a=row/6
    for j in range(65):
        angle=2*np.pi*j/64
        x=(.112+(rim_half-.112)*a)*np.cos(angle)
        z=(.072+(seat_length-.072)*a)*np.sin(angle)+(.235+(seat_center-.235)*a)
        w,y,_=shell_section(z)
        edge=y+(.128-.045*np.sin(abs(z)*1.7))*np.sqrt(max(0,1-(x/w)**2))
        y=(.205*(1-a)+edge*a)-.024*np.sin(a*np.pi)
        p.append((x,y,z))
        v.append((j/64*2,a))
        if row and j:
            d=row*65+j
            f.extend([(d-66,d-65,d),(d-66,d,d-1)])
add_mesh(kayak,gasket,p,f,v)
for end in [-1,1]:
    q=-1.12 if end<0 else 1.07
    tube(kayak,lift_strap,[(-.068,.184,q),(-.053,.226,q+end*.04),(-.026,.237,q+end*.051),(.03,.234,q+end*.048),(.065,.188,q)],.009)
    for side in [-1,1]:
        tube(kayak,deck_rubber,[(side*.089,.181,q-.015),(side*.081,.193,q),(side*.075,.184,q+.015)],.012)
for side in [-1,1]:
    tube(kayak,chine,[(side*(w-.002),y,z) for z,w,y,g in sections],.003,6)

paddle=node("DoublePaddle")
shell(paddle,shaft,[(-.91,0,0),(-.78,0,0),(-.49,0,0),(.49,0,0),(.78,0,0),(.91,0,0)],[(.012,.012),(.014,.014),(.0145,.0145),(.0145,.0145),(.014,.014),(.012,.012)],18,reference=(0,1,0))
for side in [-1,1]:
    ext=[(0.74,.017,.013),(.80,.035,.021),(.89,.073,.021),(.99,.092,.016),(1.083,.073,.013),(1.119,.043,.010),(1.124,.021,.008)]
    stations=[(side*x,((x-.74)/.39)**2*.017,((x-.74)/.39)**2*.026) for x,y,z in ext]
    shell(paddle,blade,stations,[(y,z) for x,y,z in ext],22,exponent=.68,reference=(0,1,0))

raw=[];texcoords=[];faces=[];group=""
for line in open(source/"base.obj"):
    if line.startswith("v "):
        raw.append([float(x) for x in line.split()[1:4]])
    elif line.startswith("vt "):
        u,v=map(float,line.split()[1:3])
        texcoords.append((u,1-v))
    elif line.startswith("g "):
        group=line.strip()[2:]
    elif group=="body" and line.startswith("f "):
        faces.append([tuple(int(x)-1 for x in corner.split("/")[:2]) for corner in line.split()[1:]])
pos=np.array(raw)*np.array([-0.1,0.1,-0.1])
rig=json.loads((source/"default.mhskel").read_text())
weights=json.loads((source/"default_weights.mhw").read_text())["weights"]
all_bones=rig["bones"]
def retain(name):
    keep=("root","head","spine","neck","pelvis","clavicle","shoulder","upperarm","lowerarm","wrist",
          "upperleg","lowerleg","foot","toe1","metacarpal","finger")
    return name.startswith(keep)
def retained(name):
    while name and not retain(name):
        name=all_bones[name]["parent"]
    return name or "root"

seated=node("PaddlerRig", (0,.168,.21))
bones={}
rest={}
parents={}
def make_joint(name):
    if name not in bones:
        bone=all_bones[name]
        parent=retained(bone["parent"]) if bone["parent"] else None
        parent_node=make_joint(parent) if parent else seated
        position=pos[rig["joints"][bone["head"]]].mean(axis=0)
        bones[name]=node(name,position-(rest[parent] if parent else 0),parent_node)
        rest[name]=position
        parents[name]=parent
    return bones[name]
for name in all_bones:
    if retain(name):
        make_joint(name)
joint_list=list(bones)
inverse=[]
for name in joint_list:
    matrix=np.eye(4)
    matrix[:3,3]=-rest[name]
    inverse.append(matrix.T.flatten())
gltf["skins"].append({
    "name":"Full MakeHuman seated rigger",
    "inverseBindMatrices":accessor(inverse,5126,"MAT4"),
    "joints":list(bones.values()),"skeleton":bones["root"]
})
bone_index={name:index for index,name in enumerate(joint_list)}
weight_map=defaultdict(lambda:defaultdict(float))
for key, entries in weights.items():
    name=retained(key)
    for vertex,value in entries:
        weight_map[vertex][bone_index[name]]+=value

rider=node("PaddlerSuit",parent=seated)
gltf["nodes"][rider]["skin"]=0
material_polygons=defaultdict(list)
for f in faces:
    center=pos[[p for p,u in f]].mean(axis=0)
    x,y,z=center
    if y>.61:
        mat=face
    elif abs(x)>.405 and y>.128:
        mat=hand
    elif y<-.727:
        mat=shoes
    elif y<.127 and abs(x)<.32:
        mat=pants
    else:
        mat=shell_mat
    material_polygons[mat].append(f)

# Smooth normals across UV and material boundaries on the original continuous body.
acc_normals=np.zeros_like(pos)
for f in faces:
    for j in range(1,len(f)-1):
        tri=[f[0][0],f[j][0],f[j+1][0]]
        a,b,c=pos[tri]
        n=np.cross(b-a,c-a)
        for i in tri:
            acc_normals[i]+=n
acc_normals/=np.maximum(np.linalg.norm(acc_normals,axis=1),1e-10)[:,None]
for mat, fs in material_polygons.items():
    mesh_p=[];mesh_uv=[];mesh_t=[];mesh_j=[];mesh_w=[];mesh_n=[];mesh_c=[]
    unique={}
    for f in fs:
        inds=[]
        for v,u in f:
            if (v,u) not in unique:
                unique[v,u]=len(mesh_p)
                mesh_p.append(pos[v])
                mesh_n.append(acc_normals[v])
                pair=sorted(weight_map[v].items(),key=lambda p:-p[1])[:4] or [(0,1.)]
                joints=[i for i,w in pair]+[0]*(4-len(pair))
                factor=sum(w for i,w in pair)
                weight=[w/factor for i,w in pair]+[0.]*(4-len(pair))
                mesh_j.append(joints)
                mesh_w.append(weight)
                p=pos[v]
                u1,v1=texcoords[u]
                mesh_uv.append((u1*(4 if mat in [shell_mat,pants,shoes] else 1),v1*(4 if mat in [shell_mat,pants,shoes] else 1)))
                mesh_c.append(.91+.075*np.cos(p[2]*15+p[0]*3)*np.sin(p[1]*35))
            inds.append(unique[v,u])
        mesh_t.extend((inds[0],inds[i],inds[i+1]) for i in range(1,len(inds)-1))
    add_mesh(rider,mat,mesh_p,mesh_t,mesh_uv,mesh_c,(mesh_j,mesh_w),mesh_n)

# Low-profile rescue vest with sculpted arm openings and a broad dorsal foam panel.
backpack=node("PFD", tuple(-rest["spine02"]),bones["spine02"])
rs=[(.187,.115,.093,.001),(.217,.138,.119,-.007),(.281,.152,.127,-.011),
    (.359,.156,.137,-.014),(.421,.142,.131,-.023),(.469,.132,.114,-.032),
    (.516,.110,.086,-.026)]
for back in [False,True]:
    vv=[];tt=[];uv=[]
    for row,(y,x,z,anchor) in enumerate(rs):
        for col in range(29):
            a=col/28
            q=(a-.5)*np.pi
            s=1 if back else -1
            yy=y
            if row>3:
                yy-=max(0,1-abs(np.sin(q)))**4*(row-3)*.018
                yy-=abs(np.sin(q))**7*(row-3)*.029
            vv.append((np.sin(q)*x,yy,anchor+s*(z*(.32+.71*np.cos(q)))))
            uv.append((a*1.7,yy*6))
            if row and col:
                d=row*29+col
                for ids in [(d-30,d-29,d),(d-30,d,d-1)]:
                    tt.append(ids if back else ids[::-1])
    add_mesh(backpack,vest,vv,tt,uv)
    for c in [0,28]:
        tube(backpack,vest_side,[vv[row*29+c] for row in range(len(rs))],.010,9)
    tube(backpack,vest_side,vv[-29:],.005,7)
    tube(backpack,vest_side,vv[:29],.007,7)
for sign in [-1,1]:
    shell(backpack,vest_side,[(sign*.096,.443,.087),(sign*.102,.506,.038),(sign*.105,.542,-.010),(sign*.107,.506,-.070),(sign*.104,.428,-.119)],[(.023,.008)]*5,10,exponent=.44)
    tube(backpack,vest_trim,[(sign*.112,.458,.082),(sign*.118,.521,.030),(sign*.119,.547,-.010),(sign*.122,.491,-.087)],.0017,6)
for y in [.249,.318]:
    points=[(.143*np.cos(a),y,.118*np.sin(a)-.013) for a in np.linspace(0,2*np.pi,37)]
    tube(backpack,vest_side,points,.011,8)
tube(backpack,vest_side,[(0,.220,-.137),(0,.299,-.156),(0,.39,-.171),(0,.442,-.146)],.007,8)

head=rest["head"]
helmet_node=node("PilotHelmet",tuple(-head),bones["head"])
stations=[];dimensions=[]
for a in np.linspace(0,np.pi*.495,19):
    stations.append((0,.755+.123*np.sin(a),-.054-.014*np.sin(a)))
    dimensions.append((.103*np.cos(a)+.002,.125*np.cos(a)+.002))
shell(helmet_node,helmet,stations,dimensions,42)
shell(helmet_node,vent,[(0,.752,-.049),(0,.760,-.055)],[(.100,.121),(.105,.129)],40)
for sign in [-1,1]:
    tube(helmet_node,vent,[(sign*.084,.774,-.010),(sign*.076,.713,-.040),(sign*.046,.665,-.106),(sign*.017,.656,-.138)],.004)
    for z in [-.125,-.091,-.048]:
        tube(helmet_node,vent,[(sign*.068,.830,z),(sign*.072,.827,z+.017),(sign*.074,.823,z+.036)],.0045,7)
node("Eye", (0,.75-head[1],-.117-head[2]),bones["head"])

for obj, materials in geometry.items():
    primitives=[]
    for mat, data in materials.items():
        attrs={
            "POSITION":accessor(data["p"],5126,"VEC3",34962,True),
            "NORMAL":accessor(data["n"],5126,"VEC3",34962),
            "TEXCOORD_0":accessor(data["uv"],5126,"VEC2",34962),
            "COLOR_0":accessor(np.repeat(np.asarray(data["c"])[:,None],3,axis=1),5126,"VEC3",34962),
        }
        if data["j"]:
            attrs["JOINTS_0"]=accessor(data["j"],5123,"VEC4",34962)
            attrs["WEIGHTS_0"]=accessor(data["w"],5126,"VEC4",34962)
        primitives.append({"attributes":attrs,"material":mat,"indices":accessor(np.asarray(data["t"]).flatten(),5125,"SCALAR",34963)})
    gltf["nodes"][obj]["mesh"]=len(gltf["meshes"])
    gltf["meshes"].append({"name":gltf["nodes"][obj]["name"],"primitives":primitives})

gltf["buffers"]=[{"byteLength":len(binary)}]
description=json.dumps(gltf,separators=(",",":")).encode()
description+=b" "*(-len(description)%4)
binary.extend(b"\0"*(-len(binary)%4))
output.write_bytes(struct.pack("<4sII",b"glTF",2,28+len(description)+len(binary))+
                   struct.pack("<I4s",len(description),b"JSON")+description+
                   struct.pack("<I4s",len(binary),b"BIN\0")+binary)
print(output,output.stat().st_size,len(joint_list),"bones",
      sum(len(v["t"]) for value in geometry.values() for v in value.values()),"triangles")
