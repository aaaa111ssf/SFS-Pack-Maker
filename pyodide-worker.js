// 后台线程跑 Pyodide，导出时界面不卡
importScripts('./pyodide/pyodide.js');

let py = null;
let ready = null;
const post = (msg, transfer) => self.postMessage(msg, transfer || []);
const progress = (text, ratio) => post({ type: 'progress', text, ratio });

// 导出脚本：把 JSON 喂给 build_pack，产出 .pack
// compressed=true 时把 lz4 的包体重压成 lzma（体积约小一半，画质不变）
const EXPORT_PY = `
import json, base64, copy
from pathlib import Path
from export_assembly import build_pack

data = json.loads(Path('/input.json').read_text(encoding='utf-8'))
platforms = json.loads(platforms_json)
portable_warnings = []

# 尾焰 shader 是从 Android donor 复制的，其它平台要换成自己编译的版本，否则粉红
_shader_cache = {}
def _platform_shaders():
    if not _shader_cache:
        raw = Path('/vendor/native_assets/platform-shaders.json')
        if raw.exists():
            _shader_cache.update(json.loads(raw.read_text(encoding='utf-8')))
    return _shader_cache

def patch_flame_shaders(bundle, platform):
    # 安卓 donor 本身就是原生编译，替换会丢火焰变体导致尾焰看不见
    if platform == 'android':
        return bundle
    table = _platform_shaders().get(platform)
    if not table:
        return bundle
    import UnityPy
    env = UnityPy.load(bundle)
    bundle_file = next((f for f in env.files.values() if hasattr(f, 'files')), None)
    if bundle_file is None:
        return bundle
    swapped = False
    for sf in getattr(bundle_file, 'files', {}).values():
        for obj in getattr(sf, 'objects', {}).values():
            if obj.type.name != 'Shader':
                continue
            tree = obj.read_typetree()
            name = str((tree.get('m_ParsedForm') or {}).get('m_Name'))
            source = table.get(name)
            if source is None:
                continue
            # 整棵树换成该平台原版：只换 blob 不够，Windows 的关键字/属性数量都不一样，
            # 解析表和编译产物对不上，Unity 会报 shader is not supported on this GPU
            new = copy.deepcopy(source)
            new.setdefault('m_ParsedForm', {})
            new['m_ParsedForm']['m_Name'] = name
            for key, value in tree.items():
                new.setdefault(key, value)
            obj.save_typetree(new)
            swapped = True
    return bundle_file.save(packer='lz4') if swapped else bundle

# 供体贴图来自安卓包，ETC 压缩贴图在 win/ios/mac 上解不出来（游戏日志会报
# Failed to decompress ... ETC），换成 native_assets 里的未压缩 PNG 重写
def patch_portable_textures(bundle, platform):
    if platform == 'android':
        return bundle
    import UnityPy
    from PIL import Image
    from UnityPy.enums import TextureFormat
    env = UnityPy.load(bundle)
    bundle_file = next((f for f in env.files.values() if hasattr(f, 'files')), None)
    if bundle_file is None:
        return bundle
    cache, changed = {}, False
    for sf in getattr(bundle_file, 'files', {}).values():
        for obj in getattr(sf, 'objects', {}).values():
            if obj.type.name != 'Texture2D':
                continue
            tree = obj.read_typetree()
            name = str(tree.get('m_Name') or '')
            try:
                fmt = TextureFormat(int(tree.get('m_TextureFormat') or 0)).name
            except Exception as error:
                portable_warnings.append(f"{platform}:{name or getattr(obj, 'path_id', 'unknown')}: texture format unreadable ({error})")
                continue
            # 安卓认 ETC/ASTC，苹果认 PVRTC/ASTC，其余平台只认未压缩或 BC
            if fmt.startswith('ETC') or fmt.startswith('EAC'):
                bad = True
            elif fmt.startswith('PVRTC') or fmt.startswith('ASTC'):
                bad = platform != 'ios'
            else:
                bad = False
            if not bad:
                continue
            if not name:
                portable_warnings.append(f"{platform}:{getattr(obj, 'path_id', 'unknown')}: compressed texture has no name")
                continue
            path = Path('/vendor/native_assets') / (name + '.png')
            if not path.exists():
                portable_warnings.append(f"{platform}:{name}: no PNG fallback")
                continue
            if name not in cache:
                try:
                    img = Image.open(path).convert('RGBA')
                    # 浏览器里没有 ETC 解码器，直接用原生 PNG 覆盖成未压缩 RGBA32；
                    # Unity 纹理按行倒着存，转过去再取字节
                    cache[name] = (img.size, img.transpose(Image.Transpose.FLIP_TOP_BOTTOM).tobytes())
                except Exception as error:
                    portable_warnings.append(f"{platform}:{name}: cannot read PNG fallback ({error})")
                    continue
            size, raw = cache[name]
            if (tree.get('m_Width'), tree.get('m_Height')) != size:
                portable_warnings.append(f"{platform}:{name}: PNG size {size} does not match texture {(tree.get('m_Width'), tree.get('m_Height'))}")
                continue
            tree['m_TextureFormat'] = 4      # 4 = RGBA32
            tree['m_MipCount'] = 1
            tree['m_MipsStripped'] = 0
            tree['image data'] = raw
            tree['m_CompleteImageSize'] = len(raw)
            obj.save_typetree(tree)
            changed = True
    return bundle_file.save(packer='lz4') if changed else bundle
bundle_before, tracks, packed = 0, 0, False
result = {}

# 平台 → 模板 + JSON 键；Android 沿用已验证的模板
TEMPLATES = {
    'android': ('AndroidBuild', '/vendor/template.pack'),
    'win': ('WindowsBuild', '/vendor/native_assets/template-win.pack'),
    'ios': ('IOS_Build', '/vendor/native_assets/template-ios.pack'),
    'mac': ('MacBuild', '/vendor/native_assets/template-mac.pack'),
}
_PLATFORM_ALIAS = {'android': 'android', 'win': 'windows', 'ios': 'ios', 'mac': 'mac'}
for platform in platforms:
    key, template = TEMPLATES[platform]
    bundle, count = build_pack(data, Path(template))
    bundle_before = len(bundle)
    tracks = count
    # 游戏是 6000.1.17f1，模板版本更新时等长改回去
    if b'6000.2.10f1' in bundle:
        bundle = bundle.replace(b'6000.2.10f1', b'6000.1.17f1')
    # 尾焰 shader 换成该平台编译的版本，不然非安卓会变粉红
    bundle = patch_flame_shaders(bundle, _PLATFORM_ALIAS.get(platform, platform))
    # 压缩贴图换成未压缩，非安卓才解得开
    bundle = patch_portable_textures(bundle, _PLATFORM_ALIAS.get(platform, platform))
    if compressed:
        try:
            import UnityPy
            pack_file = next(f for f in UnityPy.load(bundle).files.values() if hasattr(f, 'files'))
            smaller = pack_file.save(packer='lzma')
            if smaller and len(smaller) < bundle_before:
                bundle = smaller
                packed = True
        except Exception:
            pass
    result[key] = base64.b64encode(bundle).decode('ascii')

payload = json.dumps({
    'MacBuild': result.get('MacBuild'),
    'WindowsBuild': result.get('WindowsBuild'),
    'AndroidBuild': result.get('AndroidBuild'),
    'IOS_Build': result.get('IOS_Build'),
    'CodeAssembly': None,
}, separators=(',', ':')).encode('utf-8')

Path('/out.pack').write_bytes(payload)
json.dumps({'before': bundle_before, 'bundle': bundle_before, 'file': len(payload),
            'compressed': packed, 'platforms': platforms, 'portableWarnings': portable_warnings})
`;

async function boot() {
  progress('正在加载 Python 运行时…（首次约 9 MB，之后走缓存）', 0.05);
  py = await loadPyodide({
    indexURL: './pyodide/',
    stdout: () => {},
    stderr: (line) => post({ type: 'log', text: String(line) }),
  });

  progress('正在加载图像与压缩依赖…', 0.45);
  await py.loadPackage(['lz4', 'brotli', 'pillow', 'fsspec', 'attrs', 'lzma']);

  progress('正在准备导出模块…', 0.8);
  const vendor = await (await fetch('./vendor.zip')).arrayBuffer();
  py.FS.writeFile('/vendor.zip', new Uint8Array(vendor));
  py.runPython(`
import sys, zipfile
zipfile.ZipFile('/vendor.zip').extractall('/vendor')
sys.path.insert(0, '/vendor')
`);

  progress('导出引擎就绪', 1);
  post({ type: 'ready' });
}

function start() {
  // 同一时间只装一次
  ready ??= boot().catch((error) => { ready = null; throw error; });
  return ready;
}

// 把 Python 报错压缩成一行，方便界面显示
function tidyError(error) {
  const text = String(error?.message || error || '');
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
  const last = lines.filter((line) => /^[A-Za-z_.]*(Error|Exception|Interrupt)/.test(line)).pop();
  return last || lines.slice(-3).join(' · ') || '导出失败';
}

self.onmessage = async (event) => {
  const message = event.data || {};
  if (message.type !== 'export') return;
  const { id } = message;
  try {
    await start();
    post({ type: 'progress', text: '正在生成零件包…', ratio: 0.9 });
    py.FS.writeFile('/input.json', message.payload);
    py.globals.set('compressed', message.compress !== false);
    const platforms = Array.isArray(message.platforms) && message.platforms.length ? message.platforms : ['android'];
    py.globals.set('platforms_json', JSON.stringify(platforms));
    const info = py.runPython(EXPORT_PY);
    const bytes = py.FS.readFile('/out.pack');
    post({ type: 'result', id, ok: true, bytes: bytes.buffer, info }, [bytes.buffer]);
  } catch (error) {
    post({ type: 'result', id, ok: false, message: tidyError(error) });
  }
};

start().catch((error) => post({ type: 'fatal', message: tidyError(error) }));
