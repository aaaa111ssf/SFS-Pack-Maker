// 后台线程跑 Pyodide，导出时界面不卡
importScripts('./pyodide/pyodide.js');

let py = null;
let ready = null;
const post = (msg, transfer) => self.postMessage(msg, transfer || []);
const progress = (text, ratio) => post({ type: 'progress', text, ratio });

// 导出脚本：把 JSON 喂给 build_pack，产出 .pack
// compressed=true 时把 lz4 的包体重压成 lzma（体积约小一半，画质不变）
const EXPORT_PY = `
import json, base64
from pathlib import Path
from export_assembly import build_pack

data = json.loads(Path('/input.json').read_text(encoding='utf-8'))
platforms = json.loads(platforms_json)
bundle_before, tracks, packed = 0, 0, False
result = {}

# 平台 → 模板 + JSON 键；Android 沿用已验证的模板
TEMPLATES = {
    'android': ('AndroidBuild', '/vendor/template.pack'),
    'win': ('WindowsBuild', '/vendor/native_assets/template-win.pack'),
    'ios': ('IOS_Build', '/vendor/native_assets/template-ios.pack'),
    'mac': ('MacBuild', '/vendor/native_assets/template-mac.pack'),
}
for platform in platforms:
    key, template = TEMPLATES[platform]
    bundle, count = build_pack(data, Path(template))
    bundle_before = len(bundle)
    tracks = count
    # 游戏是 6000.1.17f1，模板版本更新时等长改回去
    if b'6000.2.10f1' in bundle:
        bundle = bundle.replace(b'6000.2.10f1', b'6000.1.17f1')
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
            'compressed': packed, 'platforms': platforms})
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
