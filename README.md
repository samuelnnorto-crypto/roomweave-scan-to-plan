# Roomweave · LiDAR scan to editable floor plan

[**Open the editor**](https://samuelnnorto-crypto.github.io/roomweave-scan-to-plan/) · [38-second walkthrough](https://samuelnnorto-crypto.github.io/roomweave-scan-to-plan/media/Roomweave-Walkthrough.mp4) · [Two-page case study](https://samuelnnorto-crypto.github.io/roomweave-scan-to-plan/media/Roomweave-EN.pdf) · [Sample DXF](https://samuelnnorto-crypto.github.io/roomweave-scan-to-plan/plans/heritage/heritage.dxf) · [中文版](#中文说明)

Roomweave turns a single-storey OBJ or PLY mesh into a first draft for CAD. Compare the fitted walls with the scan, move a face, split or merge rooms and export closed polylines on separate `walls` and `rooms` layers, with text on `labels`. The browser processes files locally. It can also reopen a saved project and export a PNG.

![An iPhone LiDAR scan beside the editable two-room draft in Roomweave](media/Roomweave-Preview.png)

*Phone geometry adapted from [D. Hagmann, ARDIG (2022)](https://doi.org/10.5281/zenodo.6665294), CC BY 4.0. The preview shows sampled, aligned and traced geometry.*

### Try a small edit

1. Open the editor to the historic interior. The Python draft has two rooms totalling 42.60 m². That area is an estimate from the scan.
2. Rotate the scan on the left and drag the green handle on the plan. Watch the area change. Undo the move or save the edited project.
3. Export a DXF in metres. For a harder case, select Apartment C and compare the split corridor with the [reviewed drawing](reviewed/apartment-c/apartment-c-reviewed.png).

### How much review does it need?

| Public scan | Draft rooms | IFC rooms | Reference boundary within 5 cm, draft | After guided edits |
| --- | ---: | ---: | ---: | ---: |
| [Apartment C](plans/apartment-c/) | 8 | 7 | 53.4% | [60.9%](reviewed/apartment-c/) |
| [Apartment D](plans/apartment-d/) | 9 | 11 | 52.2% | [66.7%](reviewed/apartment-d/) |

Each apartment uses one rigid alignment. The percentage counts reference boundary samples within 5 cm of their matched room outline. Unmatched rooms count as misses. The operator used the reference plans to guide edits. Both studies were seen during development, so these are retrospective checks. [Seven exported DXFs](checks/cad-audit.json) passed checks for closed geometry, units and non-overlapping interiors. Verify dimensions on site before using a drawing for construction.

Built independently with Codex assistance. The five examples use public and synthetic geometry. [Sources, adaptations and licences](ATTRIBUTION.md)

## Run and reproduce

Use Python 3.12 in an isolated environment. The following commands are for PowerShell in the repository root. On macOS or Linux use `python3.12 -m venv .venv` and `.venv/bin/python` for subsequent commands.

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-tested.txt
.\.venv\Scripts\python.exe -m roomweave examples\courtyard.ply --out results
.\.venv\Scripts\python.exe unpack_phone.py
.\.venv\Scripts\python.exe -m roomweave examples\textured_output.obj --up y --units m --exterior 0.20 --out iphone
.\.venv\Scripts\python.exe build_examples.py --out demo
.\.venv\Scripts\python.exe verify.py demo --save verification.json
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
.\.venv\Scripts\python.exe stress.py
```

`requirements-tested.txt` includes the fixture-generation dependency. The normal CLI needs only `requirements.txt`. The build regenerates the five automatic projects and a self-contained `demo/index.html` with inline CSS, fonts, code and previews. All five meshes are supplied in `examples`. Open the HTML locally. The included `index.html` is a prebuilt copy. Use `python build_web.py demo` to repackage interface edits without rerunning reconstruction. The sample builder reads the compressed phone OBJ in memory. Only the standalone OBJ example needs `unpack_phone.py`. See [reviewed](reviewed/) for assisted edits, [media](media/) for the walkthrough and case study, and [checks](checks/) for recorded results.

## Geometry pipeline

- `roomweave/mesh.py` reads OBJ coordinates and face indices without following material links. PLY is read as geometry. The default sample budget is 345,000 triangle-area-weighted points. The up axis is chosen from slab support. A fourfold vote of vertical normals estimates the horizontal frame. A projected-density search refines noisy orientations.
- `draft.py` builds directional occupancy at nine heights on a 35 mm grid. It bridges short gaps, rejects outdoor space, and combines a high wall slice with broader support. Narrow structures, glass and open boundaries remain difficult.
- `fit.py` simplifies raster rings, fits aligned planes to actual samples and merges planes within 26 mm. It tags low-coverage faces and provisional partitions. A face flag indicates where to inspect the fit. `material.py` sweeps integer millimetre coordinates to create non-overlapping wall strips around closed rooms. The exterior setting is independent of measured interior face separations.
- `files.py` emits PNG, DXF, geometry JSON and a reopenable project with a quantised preview. The drawing uses a local XY origin at the interior bounds. The project stores the axis, yaw, origin and input scale. Positive Y input is mapped to (X, -Z, Y) before aligning the floor.
- `src` contains the standalone browser implementation. A Web Worker performs local parsing and fitting. Its surface sampler, raster kernels and boundary simplification are independent of SciPy. Fresh imports can differ from Python examples. Browser edits apply to the actual room polygons and rebuild the CAD footprint. The browser requires no external service.
- `verify.py` does not run during reconstruction. It uses known transforms for generated meshes. For the apartment studies it aligns rooms to public IFC footprints using one rigid transform per floor, then computes one-to-one intersection-over-union matches and boundary distances. These data were inspected during development. The included [results](checks/verification.json) describe both automatic and operator-corrected studies. Rerunning `verify.py` scores only automatic results.

## Inputs and limits

Level capture, one floor per file, mostly perpendicular walls, metric scale after input conversion, triangulated geometry preferred. Use `--units m|cm|mm|ft`, `--up auto|x|y|z`, `--gap 1.22`, `--exterior 0.20` or `--grid 0.035` as needed. The CLI reads geometry only, up to 100 MiB. Avoid huge meshes, unusual PLY element layouts or non-convex n-gons. There are no USDZ semantics, door/window blocks, equipment detection or project-specific CAD template guarantees. Field verification is still required.

The preset iPhone OBJ references an external texture library. No texture is required or loaded. For raw public data provenance, `prepare_benchmark.py` accepts the two original scans ZIPs and both IFC references from [the cited apartment dataset](https://doi.org/10.5281/zenodo.24345251). The optional regeneration step needs `ifcopenshell==0.8.5` in addition to the tested dependencies. `python prepare_benchmark.py path_to_originals --out derived` recreates the two merged meshes and planar reference files. The four originals are unnecessary for normal operation.

### Integration

`roomweave.reconstruct(path, data=mesh_bytes, up="auto", scale=1.0)` returns a document and the sampled cloud. `roomweave.files.export_bundle(document, cloud, output_folder)` writes local outputs. Use a separate output folder for each job. For a future upload service, run parsing inside an isolated worker with resource limits, validate actual files, limit retention and protect access to results. This package starts no public service and transmits no scan data.

---

# 中文说明

[**在线编辑器**](https://samuelnnorto-crypto.github.io/roomweave-scan-to-plan/) · [38 秒英文演示](https://samuelnnorto-crypto.github.io/roomweave-scan-to-plan/media/Roomweave-Walkthrough.mp4) · [两页英文案例](https://samuelnnorto-crypto.github.io/roomweave-scan-to-plan/media/Roomweave-EN.pdf) · [下载样例 DXF](https://samuelnnorto-crypto.github.io/roomweave-scan-to-plan/plans/heritage/heritage.dxf)

Roomweave 把单层建筑的 OBJ 或 PLY 网格转成可编辑的平面图初稿。你可以对照扫描移动墙面、拆分或合并房间，再导出以米为单位的 DXF。墙体和房间轮廓分别放在 `walls` 和 `rooms` 图层，文字放在 `labels` 图层。浏览器在本机处理文件，也能保存并重新打开工程，或导出 PNG。

### 试着改一面墙

1. 打开演示，点右上角切换语言。默认的历史建筑室内样例来自 iPhone 扫描，Python 初稿拟合出两间房，净面积估算合计 42.60 平方米。
2. 旋转左侧扫描，在右侧拖动绿色墙面手柄，观察面积变化，再撤销或保存工程。
3. 导出 DXF。切换到公寓 C，还能将被分开的走廊与[人工修正图](reviewed/apartment-c/apartment-c-reviewed.png)对照。

### 哪些地方需要复核

| 公开扫描 | 初稿房间数 | IFC 参考房间数 | 初稿距参考边界 5 cm 内的采样点比例 | 参考图辅助修正后 |
| --- | ---: | ---: | ---: | ---: |
| [公寓 C](plans/apartment-c/) | 8 | 7 | 53.4% | [60.9%](reviewed/apartment-c/) |
| [公寓 D](plans/apartment-d/) | 9 | 11 | 52.2% | [66.7%](reviewed/apartment-d/) |

[七份 DXF](checks/cad-audit.json) 均通过单位、闭合性和内部重叠检查。用于施工前仍需现场复核尺寸。作品由 Codex 辅助开发和测试，五组数据来自公开扫描与合成样例。详见[来源、改动和许可](ATTRIBUTION.md)。

## 如何运行

不写代码时，直接双击 `index.html`。需要复算时，解压后在当前目录打开 PowerShell，执行英文部分的命令。用 Python 3.12 和 `requirements-tested.txt` 可以重建测试环境。普通转换仅需 `requirements.txt`。`build_examples.py` 用五个网格重新生成自动图纸和离线页面。`verify.py` 单独核对生成的边界，不参与拟合。`stress.py` 对两种合成布局进行 16 组扰动测试。手机 OBJ 已无损压缩。批量重建时会在内存中解压，单独导入手机样例前先用 `unpack_phone.py` 解压并校验。演示材料在 [media](media/)，人工修正版本在 [reviewed](reviewed/)，检查结果在 [checks](checks/)。

## 工作原理和边界

网格先按三角形面积抽样，判别竖直轴并校正平面朝向。在九个高度带提取两组垂直墙面，结合高处切片和全高度证据，追踪封闭区域，再回到原始采样点拟合墙面。导出时按毫米坐标生成不重叠的闭合墙体矩形。默认三角面采样 345,000 次，栅格 35 mm，最大连接断口 1.22 m，外墙厚度 0.20 m。实际扫描有方向错误时可指定 `--up y` 或 `--up z`。

浏览器单独实现本地计算，和 Python 的随机采样、栅格与轮廓简化过程有差异。重新导入原网格与打开已计算工程的结果可能略有不同。建议每次导出工程保留具体版本。分层、斜墙、玻璃和大面积遮挡均需额外处理。目前不包含 USDZ、门窗图块、设施识别和特定客户的图框与导出规范。

随包附带的公寓参考轮廓来自 IFC。两套公寓在开发中已经看过，属于回顾性测试。自动识别前仅使用合并后的 PLY，不读取参考图。各户先用一次整体刚体变换对齐，在房间交并比至少 50% 的条件下逐一匹配。统计参考边界上距对应轮廓不超过 5 cm 的采样点比例，未匹配计入未命中。详细结果见[逐房结果](checks/verification.json)。人工修正利用参考图，不能作为自动识别成绩。
