#!/usr/bin/env bash
# Roda o db-user.sql num Postgres de verdade, como um mestre que não é
# superusuário (como o do RDS, só CREATEDB e CREATEROLE), e confere a posse e
# o acesso de cada loja.
#   PGPASSWORD=<senha do superusuário> bash infra/host/test/db-user.test.sh
# PGHOST (127.0.0.1), PGPORT (5432) e PGUSER (fc) têm padrão. Sem psql
# instalado, usa o da imagem postgres:16-alpine. Cria e apaga os próprios
# bancos e papéis, com nomes únicos.
set -euo pipefail

host_dir="$(cd "$(dirname "$0")/.." && pwd)"
: "${PGPASSWORD:?defina PGPASSWORD com a senha do superusuário do Postgres de teste}"
export PGHOST="${PGHOST:-127.0.0.1}" PGPORT="${PGPORT:-5432}"
super_user="${PGUSER:-fc}"
super_password="$PGPASSWORD"
unset PGUSER PGPASSWORD PGDATABASE

id="t$$$RANDOM"
master="fc_${id}_master"
db_a="fc_${id}a"
app_a="fc_${id}a_app"
db_b="fc_${id}b"
app_b="fc_${id}b_app"
# Aspas, barra invertida e os caracteres que a URL codifica.
master_password="mestre 'x\\y#?"
password_b="loja-b 'q\\r#?"
password_1="primeira 'a\\b#?"
password_2="segunda 'c\\d#?"

# q <usuário> <senha> <banco> [opções do psql]: o SQL vem da entrada padrão e
# a senha pelo ambiente. APP_DB_PASSWORD, se definida, vai junto.
q() {
  local user="$1" password="$2" db="$3"
  shift 3
  if command -v psql > /dev/null; then
    PGUSER="$user" PGPASSWORD="$password" PGDATABASE="$db" \
      psql -X -q -v ON_ERROR_STOP=1 "$@"
  else
    PGUSER="$user" PGPASSWORD="$password" PGDATABASE="$db" \
      docker run --rm -i --network host -e PGHOST -e PGPORT -e PGUSER \
      -e PGPASSWORD -e PGDATABASE -e APP_DB_PASSWORD postgres:16-alpine \
      psql -X -q -v ON_ERROR_STOP=1 "$@"
  fi
}

super() {
  q "$super_user" "$super_password" "${1:-postgres}" -tA
}

as_master() {
  q "$master" "$master_password" "${1:-postgres}" -tA
}

# db_user <banco> <usuário> <senha>: como o deploy.sh roda o script.
db_user() {
  APP_DB_PASSWORD="$3" q "$master" "$master_password" postgres \
    -v db="$1" -v app_user="$2" < "$host_dir/db-user.sql"
}

cleanup() {
  super > /dev/null 2>&1 <<SQL || true
DROP DATABASE IF EXISTS "$db_a" WITH (FORCE);
DROP DATABASE IF EXISTS "$db_b" WITH (FORCE);
DROP ROLE IF EXISTS "$app_a";
DROP ROLE IF EXISTS "$app_b";
DROP ROLE IF EXISTS "$master";
SQL
}
trap cleanup EXIT

fail() {
  echo "FALHOU: $*" >&2
  exit 1
}

# expect <esperado> <obtido> <descrição>
expect() {
  [ "$2" = "$1" ] || fail "$3: esperava '$1', veio '$2'"
}

# O mestre do RDS não é superusuário: só cria bancos e papéis.
APP_DB_PASSWORD="$master_password" super <<SQL > /dev/null
\\getenv pw APP_DB_PASSWORD
CREATE ROLE "$master" LOGIN CREATEDB CREATEROLE PASSWORD :'pw';
SQL

# O banco de hoje: criado pelo mestre, com os objetos do Medusa no nome dele.
as_master <<SQL > /dev/null
CREATE DATABASE "$db_a";
SQL
as_master "$db_a" <<'SQL' > /dev/null
CREATE TABLE item (id serial PRIMARY KEY, name text);
CREATE TABLE ident (id int GENERATED ALWAYS AS IDENTITY, x int);
CREATE SEQUENCE counter;
CREATE VIEW item_names AS SELECT name FROM item;
CREATE MATERIALIZED VIEW item_count AS SELECT count(*) AS n FROM item;
CREATE FUNCTION one() RETURNS int LANGUAGE sql AS 'SELECT 1';
CREATE PROCEDURE noop() LANGUAGE sql AS 'SELECT 1';
CREATE TYPE mood AS ENUM ('ok');
CREATE DOMAIN positive AS int CHECK (VALUE > 0);
CREATE TYPE pair AS (a int, b int);
CREATE SCHEMA extra;
CREATE TABLE extra.note (x int);
INSERT INTO item (name) VALUES ('a');
SQL

# Outra loja antes, para ver que a segunda rodada não mexe nela.
db_user "$db_b" "$app_b" "$password_b" || fail "db-user.sql na loja b"
db_user "$db_a" "$app_a" "$password_1" || fail "db-user.sql, primeira rodada"
db_user "$db_a" "$app_a" "$password_2" || fail "db-user.sql, segunda rodada"

expect "$app_a" "$(super <<< "SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname = '$db_a'")" \
  "dono do banco a"
expect "$app_b" "$(super <<< "SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname = '$db_b'")" \
  "dono do banco b"

# Nada do banco da loja ficou no nome do mestre.
left="$(super "$db_a" <<SQL
SELECT string_agg(kind || ' ' || name, ', ') FROM (
  SELECT 'schema' AS kind, nspname::text AS name FROM pg_namespace
    WHERE nspowner = '$master'::regrole
  UNION ALL SELECT 'rel', c.oid::regclass::text FROM pg_class c
    WHERE c.relowner = '$master'::regrole
  UNION ALL SELECT 'proc', p.oid::regprocedure::text FROM pg_proc p
    WHERE p.proowner = '$master'::regrole
  UNION ALL SELECT 'type', t.oid::regtype::text FROM pg_type t
    WHERE t.typowner = '$master'::regrole
) AS o
SQL
)"
expect "" "$left" "objetos que ficaram com o mestre"

owners="$(super "$db_a" <<'SQL'
SELECT string_agg(name || '=' || owner, ' ' ORDER BY name) FROM (
  SELECT c.oid::regclass::text AS name, pg_get_userbyid(c.relowner) AS owner
    FROM pg_class c WHERE c.oid::regclass::text IN
    ('item', 'item_id_seq', 'ident', 'ident_id_seq', 'counter', 'item_names',
     'item_count', 'extra.note')
  UNION ALL SELECT 'one()', pg_get_userbyid(proowner) FROM pg_proc WHERE proname = 'one'
  UNION ALL SELECT 'noop()', pg_get_userbyid(proowner) FROM pg_proc WHERE proname = 'noop'
  UNION ALL SELECT typname, pg_get_userbyid(typowner) FROM pg_type
    WHERE typname IN ('mood', 'positive', 'pair')
  UNION ALL SELECT 'schema extra', pg_get_userbyid(nspowner) FROM pg_namespace
    WHERE nspname = 'extra'
) AS o
SQL
)"
expected=""
for name in counter extra.note ident ident_id_seq item item_count item_id_seq \
  item_names mood noop\(\) one\(\) pair positive 'schema extra'; do
  expected+="${expected:+ }$name=$app_a"
done
expect "$expected" "$owners" "donos dos objetos"

# A loja usa o banco com a senha nova: cria tabela e mexe nas que eram do mestre.
q "$app_a" "$password_2" "$db_a" -tA <<'SQL' > /dev/null || fail "o usuário da loja não usa o próprio banco"
CREATE TABLE novo (x int);
INSERT INTO item (name) VALUES ('b');
INSERT INTO ident (x) VALUES (1);
SELECT nextval('counter');
REFRESH MATERIALIZED VIEW item_count;
ALTER TABLE extra.note ADD COLUMN y int;
DROP TABLE novo;
SQL

# A volta em falha do deploy põe a release anterior, que entra com o mestre:
# ele precisa continuar usando o banco, agora do usuário da loja.
q "$master" "$master_password" "$db_a" -tA <<'SQL' > /dev/null || fail "o mestre não usa mais o banco da loja"
INSERT INTO item (name) VALUES ('volta');
SELECT count(*) FROM item;
SELECT nextval('counter');
SELECT nextval('item_id_seq');
CREATE TABLE do_mestre (x int);
INSERT INTO do_mestre VALUES (1);
SELECT x FROM do_mestre;
DROP TABLE do_mestre;
SQL
expect "1" "$(as_master "$db_a" <<< "SELECT count(*) FROM item WHERE name = 'volta'")" \
  "linha gravada pelo mestre"

if q "$app_a" "$password_1" "$db_a" -tA <<< 'SELECT 1' > /dev/null 2>&1; then
  fail "a senha da primeira rodada ainda vale"
fi
if q "$app_a" "$password_2" "$db_b" -tA <<< 'SELECT 1' > /dev/null 2>&1; then
  fail "o usuário da loja a conecta no banco da loja b"
fi
if q "$app_b" "$password_b" "$db_a" -tA <<< 'SELECT 1' > /dev/null 2>&1; then
  fail "o usuário da loja b conecta no banco da loja a"
fi
expect "f" "$(super <<< "SELECT has_database_privilege('public', '$db_a', 'CONNECT')")" \
  "CONNECT de PUBLIC no banco a"

# Sem a senha no ambiente, o script para antes de mexer no papel.
if q "$master" "$master_password" postgres -v db="$db_a" -v app_user="$app_a" \
  < "$host_dir/db-user.sql" > /dev/null 2>&1; then
  fail "o db-user.sql rodou sem APP_DB_PASSWORD"
fi
q "$app_a" "$password_2" "$db_a" -tA <<< 'SELECT 1' > /dev/null ||
  fail "a rodada sem senha mudou a senha do usuário"

echo "OK: db-user.sql"
