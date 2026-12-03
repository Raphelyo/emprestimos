#!/usr/bin/env node
/**
 * Gera supabase/setup_completo.sql juntando todas as migrations, em ordem.
 *
 * Cada migration roda UMA vez: o arquivo registra o que já foi aplicado na
 * mesma tabela usada pela Supabase CLI (supabase_migrations.schema_migrations).
 * Assim dá para colar o arquivo inteiro de novo no SQL Editor depois de uma
 * atualização — só as partes novas são executadas — e o GitHub Action
 * "Publicar no Supabase" (supabase db push) também enxerga o que já foi feito.
 *
 * Uso: node scripts/gerar-setup-sql.mjs   (ou: npm run setup-sql)
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'supabase', 'migrations');
const files = readdirSync(dir).filter((f) => /^\d+_.+\.sql$/.test(f)).sort();

let out = `-- =====================================================================
-- CONTROLE DE EMPRÉSTIMOS — INSTALAÇÃO COMPLETA DO BANCO (Supabase)
-- =====================================================================
-- Como usar: Supabase > SQL Editor > New query > cole TODO este arquivo
-- e clique em "Run". Deve terminar com "Success. No rows returned".
--
-- Pode ser executado de novo depois de uma atualização do sistema: cada
-- parte (migration) só é aplicada uma vez.
--
-- ARQUIVO GERADO AUTOMATICAMENTE por scripts/gerar-setup-sql.mjs a partir
-- de supabase/migrations/. Não edite à mão.
-- =====================================================================

create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (
  version    text not null primary key,
  statements text[],
  name       text
);
`;

for (const f of files) {
  const [, version, name] = /^(\d+)_(.+)\.sql$/.exec(f);
  const sql = readFileSync(join(dir, f), 'utf8').trimEnd();
  const tag = `$mig_${version}$`;
  if (sql.includes(tag)) throw new Error(`${f} contém ${tag}`);
  out += `
-- ---------------------------------------------------------------------
-- ${f}
-- ---------------------------------------------------------------------
do $run$
begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '${version}') then
    raise notice 'Já aplicada: ${f}';
    return;
  end if;
  execute ${tag}
${sql}
${tag};
  insert into supabase_migrations.schema_migrations (version, name) values ('${version}', '${name}');
  raise notice 'Aplicada: ${f}';
end
$run$;
`;
}

const target = join(root, 'supabase', 'setup_completo.sql');
writeFileSync(target, out);
console.log(`Gerado ${target} com ${files.length} migrations.`);
