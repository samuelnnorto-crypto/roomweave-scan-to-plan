# Data and credits

Keep the relevant credits with any shared scan, derived plan, image, video or project. No buyer files or account data are used.

## Phone scan

Dominik Hagmann, ARDIG (2022). [Historic building's interior (iPhone LiDAR scan)](https://doi.org/10.5281/zenodo.6665294). Zenodo, version 1.0.0, [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/).

The supplied `textured_output.obj` (stored with lossless gzip compression) is the original metric geometry, captured with an iPhone 13 Pro. Texture images and materials are omitted. Software that expects a material library may report it missing. Roomweave reads only vertices and faces. Changes in the presentation include area-weighted resampling, axis alignment, clipping, height colouring, wall fitting, simplified room geometry and CAD conversion.

## Headset scans and reference models

Alejandro Fernández Copóns, Juan Carlos Navares Vázquez, Pedro Arias and Jesus Balado Frias (2026). [HoloLens 2 apartment dataset for Scan-to-BIM](https://doi.org/10.5281/zenodo.24345251). GeoTECH, Universidade de Vigo, SUM4Re, Zenodo. [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/).

Room OBJ meshes were combined into one geometry-only PLY per apartment without names, tags or wall classifications. Source scans had already been separated by room by the authors. The open IFC space geometry was projected to 2D, simplified by 5 mm and used for evaluation and explicitly marked manual corrections. Derived drawings and illustrations use fitted orthogonal faces. The data providers have not endorsed these results.

## Generated examples and software

Courtyard and Gallery are generated layouts with deterministic perturbations. Roomweave is an independent prototype made with Codex assistance. It was developed separately from the public data providers. It is not a commissioned project or a survey product.

DM Sans and IBM Plex Mono use the SIL Open Font License 1.1. The offline HTML embeds the font licences. The licence files are also included under `src/assets` and `roomweave/fonts`. The Python pipeline uses NumPy, SciPy, Shapely, Pillow, plyfile and ezdxf. Trimesh generates test meshes. The optional IFC preparation utility uses IfcOpenShell.

# 数据来源与致谢

转发公开扫描文件、衍生图纸、图片、短片或工程时，请保留相应作者、来源、许可与改动说明。未使用客户私有文件或账户信息。

手机扫描来自 Dominik Hagmann 和 ARDIG 的[历史建筑室内数据](https://doi.org/10.5281/zenodo.6665294)，采集设备为 iPhone 13 Pro。用 gzip 无损压缩保留原始 OBJ 几何，省略材质文件和纹理。演示进行了采样、朝向校正、高度着色、墙面拟合、简化和 CAD 转换。

两套公寓来自 Fernández Copóns 等人的 [HoloLens 2 数据集](https://doi.org/10.5281/zenodo.24345251)。原作者按房间提供网格，本项目将每套网格合并成一个 PLY，去掉房间名、标签和墙面标注。参考 IFC 仅用于评估和明确注明的人工修正。两项公开数据均采用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。原作者未为本项目提供背书。

庭院公寓和长廊公寓是程序合成的控制样例。本项目由 Codex 辅助开发和测试。字体许可随包附带。
