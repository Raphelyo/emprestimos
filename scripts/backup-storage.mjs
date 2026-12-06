#!/usr/bin/env node
// Copia todos os arquivos do armazenamento de garantias (bucket "garantias")
// para uma pasta local. Usado pelo robô de backup do GitHub.
//
// Variáveis de ambiente:
//   SUPABASE_URL         ex.: https://xxxx.supabase.co
//   SUPABASE_SECRET_KEY  chave secreta (sb_secret_...) ou a antiga service_role
//   OUT_DIR              pasta de destino (padrão: backup/garantias)
//   BUCKET               padrão: garantias
//
// Sem dependências: usa o fetch do Node 20+.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const url = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const key = process.env.SUPABASE_SECRET_KEY || '';
const outDir = process.env.OUT_DIR || 'backup/garantias';
const bucket = process.env.BUCKET || 'garantias';

if (!url || !key) {
  console.error('Faltam SUPABASE_URL e/ou SUPABASE_SECRET_KEY.');
  process.exit(1);
}

// Chaves novas (sb_secret_...) vão só no cabeçalho apikey; a antiga service_role (JWT) também no Authorization.
const headers = { apikey: key };
if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;

async function list(prefix) {
  const out = [];
  const PAGE = 1000;
  for (let offset = 0; ; offset += PAGE) {
    const res = await fetch(`${url}/storage/v1/object/list/${bucket}`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefix, limit: PAGE, offset, sortBy: { column: 'name', order: 'asc' } }),
    });
    if (!res.ok) throw new Error(`Falha ao listar "${prefix}": HTTP ${res.status} ${await res.text()}`);
    const items = await res.json();
    out.push(...items);
    if (items.length < PAGE) break;
  }
  return out;
}

/** Lista recursiva: itens sem "id" são pastas. */
async function walk(prefix, files) {
  for (const item of await list(prefix)) {
    const path = prefix ? `${prefix}/${item.name}` : item.name;
    if (item.id === null || item.id === undefined) await walk(path, files);
    else files.push({ path, size: item.metadata?.size ?? 0 });
  }
  return files;
}

const encodePath = (p) => p.split('/').map(encodeURIComponent).join('/');

async function main() {
  const files = await walk('', []);
  console.log(`${files.length} arquivo(s) encontrado(s) no bucket "${bucket}".`);
  let bytes = 0;
  let failed = 0;
  for (const f of files) {
    const res = await fetch(`${url}/storage/v1/object/authenticated/${bucket}/${encodePath(f.path)}`, { headers });
    if (!res.ok) {
      failed++;
      console.warn(`Não foi possível baixar ${f.path}: HTTP ${res.status}`);
      continue;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    const dest = join(outDir, ...f.path.split('/'));
    await mkdir(dirname(dest), { recursive: true });
    await writeFile(dest, buf);
    bytes += buf.length;
  }
  await mkdir(outDir, { recursive: true });
  await writeFile(join(outDir, '_lista.json'), JSON.stringify(files, null, 2));
  console.log(`Copiados ${files.length - failed} arquivo(s), ${(bytes / 1024 / 1024).toFixed(1)} MB.`);
  if (failed) {
    console.error(`${failed} arquivo(s) falharam.`);
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
