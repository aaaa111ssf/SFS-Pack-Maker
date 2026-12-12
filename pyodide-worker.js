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
bundle, tracks = build_pack(data, Path('/vendor/template.pack'))
bundle_before = len(bundle)

if compressed:
    try:
        import UnityPy
        pack_file = next(f for f in UnityPy.load(bundle).files.values() if hasattr(f, 'files'))
        packed = pack_file.save(packer='lzma')
        if packed and len(packed) < bundle_before:
            bundle = packed
    except Exception:
        pass  # 压不动就用原来的 lz4 包

payload = bundle
if envelope:
    # 新版游戏认的是 JSON 包，里面按平台放 base64 的 bundle
    encoded = base64.b64encode(bundle).decode('ascii')
    payload = json.dumps({
        'MacBuild': encoded,
        'WindowsBuild': encoded,
        'AndroidBuild': encoded,
        'IOS_Build': encoded,
        'CodeAssembly': None,
    }, separators=(',', ':')).encode('utf-8')

Path('/out.pack').write_bytes(payload)
json.dumps({'tracks': tracks, 'before': bundle_before, 'bundle': len(bundle),
            'file': len(payload), 'envelope': bool(envelope), 'compressed': len(bundle) < bundle_before})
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
    py.globals.set('envelope', message.envelope !== false);
    const info = py.runPython(EXPORT_PY);
    const bytes = py.FS.readFile('/out.pack');
    post({ type: 'result', id, ok: true, bytes: bytes.buffer, info }, [bytes.buffer]);
  } catch (error) {
    post({ type: 'result', id, ok: false, message: tidyError(error) });
  }
};

start().catch((error) => post({ type: 'fatal', message: tidyError(error) }));
