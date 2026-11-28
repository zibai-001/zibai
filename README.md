# RIVER V2

单人皮划艇漂流。默认河流种子为 `0427`，首段样板覆盖 0–300 米。浅滩与砾石河床从上游进入，约 149 米处越过峡谷跌水。使用 `?seed=0427&entry=falls` 可在跌水上游下水。种子、画质与环境音在主菜单设置。

## 运行

在含 `index.html` 的目录启动静态 HTTP 服务。

```sh
python3 -m http.server 8000
```

浏览器访问 `http://localhost:8000`。需要 WebGL 2。运行库、WASM、模型、贴图和录音随工程提供。无需构建与运行时外部 CDN。

## 操作

- **划桨**　按住 A、D 或方向键左右。空格、W、向上或同时按左右会交替划桨。皮划艇使用同一根双头桨。
- **移动端**　横屏时两侧触区留出中央观察区。长按触区持续划桨，同时按两侧交替划桨。拖动视野转镜头。
- **视角与暂停**　V 切换第一、第三人称。Esc 暂停或离开摄影，F 回到航道。暂停时也可回到主菜单。
- **天气**　右上角切换晴天、阴天、雨天、雾天和黄昏。
- **摄影**　P 或相机按钮，冻结艇体。自由相机使用 WASD 和 Q/E，滑杆或滚轮调整焦距。H 隐藏界面，Enter 或按钮保存 PNG。

## 工程

| 文件 | 内容 |
|---|---|
| [AUDIT.md](AUDIT.md) | V1 源码审计、15 项问题与具体改法。 |
| [ART_DIRECTION.md](ART_DIRECTION.md) | 300 米样板标准与可复拍的镜位设计。 |
| [QA_REPORT.md](QA_REPORT.md) | 软件渲染、真实操作与独立物理测试结果。 |
| [credits/ASSETS.md](credits/ASSETS.md) | 模型、纹理、全景、字体和引擎许可。 |
| [credits/AUDIO-CREDITS.md](credits/AUDIO-CREDITS.md) | 八类现场录音的来源与许可。 |

原木筏 GLB 保存在 V1 Git 历史、独立备份和源包中。V2 加载 `kayak.glb`。主要着色器和 Three.js、Rapier 版本均保留 WebGL 2 静态工作流。
