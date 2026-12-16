#!/usr/bin/env python3
"""重建 vendor.zip：把 sfs_export 里最新的导出代码打进现有 vendor 包。

用法（在项目根目录）：
    python tools/rebuild-vendor.py
    python tools/rebuild-vendor.py --export-dir D:/zm/sfsparteditor/sfs_export

做的事：
1. 读出 vendor.zip 现有内容（UnityPy、native_assets 素材、tpk_ar 都保留）
2. 用 sfs_export 目录里的 .py 和 template.pack 覆盖同名条目
3. 缺 tpk_ar 时从 tools/tpk_ar 补上
4. 重新压缩写回 vendor.zip
"""
from __future__ import annotations

import argparse
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SKIP_DIRS = {"__pycache__", "bin", "build"}
# 这些是开发期脚本，不进浏览器包
SKIP_NAMES = ("extract_", "build_", "requirements")


def gather_export(export_dir: Path) -> dict[str, Path]:
    """收集要打进 vendor 的导出器文件"""
    wanted: dict[str, Path] = {}
    for item in export_dir.iterdir():
        if item.is_file() and item.suffix in {".py", ".pack", ".json"} \
                and not item.name.startswith(SKIP_NAMES):
            wanted[item.name] = item
    assets = export_dir / "native_assets"
    if assets.exists() and not assets.is_dir():
        raise SystemExit(f"素材路径不是目录：{assets}")
    if assets.is_dir():
        for item in assets.rglob("*"):
            if item.is_file():
                wanted[f"native_assets/{item.relative_to(assets).as_posix()}"] = item
    return wanted


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--vendor", default=str(ROOT / "vendor.zip"))
    parser.add_argument("--export-dir", default=str(ROOT.parent / "sfsparteditor" / "sfs_export"))
    parser.add_argument("--tpk", default=str(ROOT / "tools" / "tpk_ar"))
    args = parser.parse_args()

    vendor = Path(args.vendor)
    export_dir = Path(args.export_dir)
    if not vendor.exists():
        raise SystemExit(f"找不到 {vendor}")
    if not export_dir.is_dir():
        raise SystemExit(f"找不到导出器目录 {export_dir}")

    update = gather_export(export_dir)
    if not update:
        raise SystemExit("导出器目录里没有可打包的文件")

    keep: dict[str, bytes] = {}
    with zipfile.ZipFile(vendor) as source:
        for info in source.infolist():
            if info.is_dir() or "__pycache__" in info.filename:
                continue
            # 只覆盖本次提供的文件；源目录可能没有网页专用的平台模板和素材。
            if info.filename in update or info.filename.startswith(SKIP_NAMES):
                continue
            keep[info.filename] = source.read(info.filename)

    # 补 tpk_ar（UnityPy 的 TypeTree 依赖，缺了会 import 失败）
    if not any(name.startswith("tpk_ar/") for name in keep):
        tpk = Path(args.tpk)
        if not tpk.is_dir() or not (tpk / "__init__.py").is_file():
            raise SystemExit(f"缺 tpk_ar：{tpk}")
        for item in tpk.rglob("*.py"):
            keep[f"tpk_ar/{item.relative_to(tpk).as_posix()}"] = item.read_bytes()

    for name, path in update.items():
        keep[name] = path.read_bytes()

    # 同目录临时文件保证最后一步原子替换；失败时保留原包并清理临时文件。
    with tempfile.NamedTemporaryFile(dir=vendor.parent, prefix=vendor.name + ".",
                                     suffix=".tmp", delete=False) as temporary:
        tmp = Path(temporary.name)
    try:
        with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as target:
            for name in sorted(keep):
                target.writestr(name, keep[name])
        tmp.replace(vendor)
    finally:
        tmp.unlink(missing_ok=True)

    size = vendor.stat().st_size / 1024 / 1024
    print(f"已写入 {vendor}（{len(keep)} 个文件，{size:.2f} MB）")
    print("提醒：浏览器有缓存，改完要在页面上强制刷新（Ctrl+F5）才生效")


if __name__ == "__main__":
    main()
