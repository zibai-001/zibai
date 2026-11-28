# RIVER 素材与许可

模型、贴图、照片和录音采用本地文件。封面摄影与游戏实时场景分别制作。

## 实时场景

| 交付文件 | 作品、作者与处理 | 许可及来源 |
|---|---|---|
| `forest_ground_04_*.webp` | Forest Ground 04。Rob Tuytel 摄影和处理，Rico Cilliers 调整。WebP 色图、法线及粗糙度。 | CC0 1.0。https://polyhaven.com/a/forest_ground_04 |
| `aerial_rocks_02_*.webp` | Aerial Rocks 02。Rob Tuytel。河床 PBR，重采样并转 WebP。 | CC0 1.0。https://polyhaven.com/a/aerial_rocks_02 |
| `rock_moss_set_01.glb` | Rock Moss Set 01。Kless Gyzen。六块扫描岩石重设原点、减面并用 Meshopt 压缩。 | CC0 1.0。https://polyhaven.com/a/rock_moss_set_01 |
| `fern_02.glb` | Fern 02。Rob Tuytel 扫描，Rico Cilliers 建模。四株蕨类调整透明遮罩，用 Draco 压缩。 | CC0 1.0。https://polyhaven.com/a/fern_02 |
| `fir_tree_01.glb`、`fir_tree_01-*.webp` | Fir Tree 01。Rob Tuytel 摄影，Rico Cilliers 建模。近景减面树干与分层树冠，远景用 Blender 渲染的双方向树图。 | CC0 1.0。https://polyhaven.com/a/fir_tree_01 |
| `pine_tree_01.glb`、`pine_tree_01-*.webp` | Pine Tree 01。Rob Tuytel 摄影，Rico Cilliers 建模。近景减面网格及分层树冠，远景双方向树图。 | CC0 1.0。https://polyhaven.com/a/pine_tree_01 |
| `fir_sapling-*.webp` | Fir Sapling。Rob Tuytel 摄影，Rico Cilliers 建模。Blender 离线渲染的双方向树图。 | CC0 1.0。https://polyhaven.com/a/fir_sapling |
| `jacaranda_tree-*.webp` | Jacaranda Tree。Rico Cilliers 制作，Rob Tuytel 指导。Blender 离线渲染的双方向树图。 | CC0 1.0。https://polyhaven.com/a/jacaranda_tree |
| `alps.webp` | Alps Field。Andreas Mischok。拍摄的等距柱状全景，降至 2560 px 并转为 WebP。 | CC0 1.0。https://polyhaven.com/a/alps_field |
| `shudu_lake.webp` | Shudu Lake。Alex Radosnov。属都湖实拍全景，降采样并转为 WebP。 | CC0 1.0。https://polyhaven.com/a/shudu_lake |
| `raft.glb` 的松木、树皮、织物 | ambientCG 的 Wood051、Bark014、Fabric030，作者 Lennart Demes。重采样、调整反照率、转换法线切线坐标，纹理转换为 KTX2。 | CC0 1.0。https://ambientcg.com/view?id=Wood051 / https://ambientcg.com/view?id=Bark014 / https://ambientcg.com/view?id=Fabric030 / https://docs.ambientcg.com/license/ |
| `raft.glb` 的头部网格 | MakeHuman hm08。Data Collection AB、Joel Palmius、Jonas Hauquier。截取标准人体头部并放置于定制坐姿玩家身上。 | CC0 1.0。https://github.com/makehumancommunity/makehuman/blob/master/makehuman/data/3dobjs/base.obj |
| `raft.glb` 的船体、船桨、人物衣物和动画 | RIVER 定制网格。七根不等长木料、带加工痕迹的断面、横梁绑绳、桨架、舀水叶片、救生背心与独立划桨动作。 | 本项目原创交付。 |
| `cover.webp` | McDonald Creek，冰川国家公园。David Restivo / 美国国家公园管理局。缩放、移除 EXIF、转 WebP。 | NPS 标明 Public domain: Full Granting Rights。https://npgallery.nps.gov/AssetDetail/93cec478-3db6-4512-850f-ceac2c5516d9 |

[Poly Haven 许可](https://polyhaven.com/license) · [CC0 1.0 法律文本](https://creativecommons.org/publicdomain/zero/1.0/legalcode)

## 字体与运行库

| 项目 | 作者 | 许可证及来源 |
|---|---|---|
| Barlow Condensed | Jeremy Tribby 和 Barlow Project Authors | SIL Open Font License 1.1。https://github.com/jpt/barlow |
| Three.js r170、GLTFLoader、DRACOLoader、KTX2Loader | Ricardo Cabello（mrdoob）与 Three.js contributors | MIT。https://github.com/mrdoob/three.js/tree/r170 |
| Rapier 3D 0.17.3 | Dimforge、Sébastien Crozet 及贡献者 | Apache-2.0。https://github.com/dimforge/rapier.js |
| Meshoptimizer 1.1.1 decoder | Arseny Kapoulkine 及贡献者 | MIT。https://github.com/zeux/meshoptimizer |
| Draco decoder | Google 及贡献者 | Apache-2.0，随附第三方声明。https://github.com/google/draco |
| Basis Universal transcoder | Binomial LLC 及贡献者 | Apache-2.0。https://github.com/BinomialLLC/basis_universal |
| ktx-parse | Don McCurdy 及贡献者 | MIT。https://github.com/donmccurdy/KTX-Parse |
| ZSTD 辅助解码 | Don McCurdy 与 Marcel Joachim Kloubert | MIT。https://github.com/donmccurdy/zstddec |

八类环境与动作音频的逐文件许可见 [录音清单](AUDIO-CREDITS.md)。

## V2 追加资产

| 使用文件 | 作品与作者 | 许可、来源和改动 |
|---|---|---|
| `kayak.glb` 人物 | MakeHuman 完整 hm08 网格、官方 default 骨架和权重。Data Collection AB、Joel Palmius、Jonas Hauquier | CC0 1.0。骨骼与权重文件内均标注 CC0。保留连续身体、手指和头颈拓扑，收起运行时不用的脸部骨骼，以肩、肘、腕与手指骨驱动。https://github.com/makehumancommunity/makehuman/tree/master/makehuman/data/rigs |
| `kayak.glb` 船、桨、PFD、头盔 | RIVER 原创专用几何与材质。皮划艇长 2.64 米，最宽约 0.68 米，双头桨约 2.25 米。 | 本项目原创交付。表面磨损明度图由规则纹理和少量随机磨痕绘制。织物采样自 ambientCG Fabric030，Lennart Demes，CC0 1.0。https://ambientcg.com/view?id=Fabric030 |
| `dry_river_pebbles_*.webp` | Dry River Pebbles，Amal Kumar | CC0 1.0。采集原始色图、法线、粗糙度和 AO，转高质量 WebP。https://polyhaven.com/a/dry_river_pebbles |
| `rock_face_03_*.webp` | Rock Face 03，Dario Barresi 摄影，Rico Cilliers 处理 | CC0 1.0。采集原始色图、法线、粗糙度和 AO，转高质量 WebP。https://polyhaven.com/a/rock_face_03 |
| `log-bark.webp` | Bark014，Lennart Demes | CC0 1.0。缩放至 768 px 并转 WebP。https://ambientcg.com/view?id=Bark014 |
| `needle-sprays.webp`、`*-sprays.json` | Fir Tree 01 / Pine Tree 01，Rob Tuytel 摄影，Rico Cilliers 建模 | CC0 1.0。保留完整树干网格，以原始三维枝叶坐标提取分布并使用原针叶图集裁切。树冠近、中景使用真实三维分布的枝叶簇，远坡仍使用旧图影。https://polyhaven.com/a/fir_tree_01 / https://polyhaven.com/a/pine_tree_01 |
| `valley-sky.webp` | Alps Field，Andreas Mischok | CC0 1.0。保留原天际线上方，淡化地平线下方的草地。https://polyhaven.com/a/alps_field |
| `wildlife.js` | RIVER 手绘截面建模的溪流鱼 | 本项目原创交付。单独的身体、尾部及鳍面几何，顶点随泳姿变形。 |
