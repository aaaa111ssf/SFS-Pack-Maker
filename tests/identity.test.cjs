const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { test } = require('node:test');
const { createHash } = require('node:crypto');
const { join } = require('node:path');

const repo = join(__dirname, '..');
const python = String.raw`
import ast, hashlib, json, subprocess, sys, zipfile
from types import SimpleNamespace
archive = sys.argv[1]
with zipfile.ZipFile(archive) as current:
    source = current.read('export_assembly.py').decode('utf-8')
    changed = {name for name in current.namelist()}
original_bytes = subprocess.check_output(['git', 'show', 'HEAD:vendor.zip'], cwd=__import__('os').path.dirname(archive))
import io
with zipfile.ZipFile(io.BytesIO(original_bytes)) as original, zipfile.ZipFile(archive) as current:
    changed = {name for name in set(original.namelist()) | set(current.namelist())
               if name not in original.namelist() or name not in current.namelist()
               or original.read(name) != current.read(name)}
module = ast.parse(source)
function = next(node for node in module.body if isinstance(node, ast.FunctionDef) and node.name == 'build_pack')
namespace = {
    'record': lambda value, _label: value,
    'InvalidProject': type('InvalidProject', (Exception,), {}),
    'ASSEMBLY_FORMAT': 'sfs-assembly-parts-v1',
    'name': lambda value, _label: value,
    'number': lambda value, _label, **_kwargs: value,
    'normalize_part': lambda row, _ppu: SimpleNamespace(id=row['id'], art=SimpleNamespace(tracks=[])),
    'sha256': hashlib.sha256,
    'AssemblyPack': type('AssemblyPack', (), {
        '__init__': lambda self, _template: setattr(self, 'meta', {}),
        'build_assemblies': lambda self, _title, _assemblies, export_id: export_id,
    }),
    'verify': lambda *_args: None,
}
exec(compile(ast.Module(body=[function], type_ignores=[]), '<export_assembly.py>', 'exec'), namespace)
build_pack = namespace['build_pack']
base = {'format': 'sfs-assembly-parts-v1', 'name': 'SpaceX', 'pixelsPerMeter': 1, 'parts': [{'id': 'assembly-1'}]}
ids = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222']
output = [build_pack({**base, 'projectId': ids[0]}, None)[0],
          build_pack({**base, 'projectId': ids[0]}, None)[0],
          build_pack({**base, 'projectId': ids[1]}, None)[0],
          build_pack(base, None)[0],
          build_pack({**base, 'projectId': '   '}, None)[0]]
print(json.dumps({'changed': sorted(changed), 'ids': output}))
`;

function runExporter() {
  return JSON.parse(execFileSync('python', ['-c', python, join(repo, 'vendor.zip')], {
    cwd: repo, encoding: 'utf8',
  }));
}

function digest(value) {
  return createHash('sha256').update(value).digest('hex').slice(0, 16);
}

test('vendor exporter derives resource IDs from projectId and preserves legacy names', () => {
  const result = runExporter();
  const [sameProjectA, sameProjectB, differentProject, legacy, blankLegacy] = result.ids;
  assert.equal(sameProjectA, digest('11111111-1111-4111-8111-111111111111'));
  assert.equal(sameProjectB, sameProjectA);
  assert.notEqual(differentProject, sameProjectA);
  assert.equal(differentProject, digest('22222222-2222-4222-8222-222222222222'));
  assert.equal(legacy, digest('SpaceX'));
  assert.equal(blankLegacy, legacy);
});

test('identity patch changes no other vendor archive entries', () => {
  // 当前允许改动的导出器文件：身份、供油、隔热罩与深度补丁
  assert.deepEqual(runExporter().changed, ['engine_module.py', 'export_assembly.py', 'sfs_bundle.py']);
});
