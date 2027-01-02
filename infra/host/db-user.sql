-- Dá a uma loja o próprio usuário de banco, dono só do banco dela. Roda como o
-- mestre do RDS (CREATEDB e CREATEROLE, sem ser superusuário), pelo deploy.sh:
--   APP_DB_PASSWORD=<senha> psql -v db=<banco> -v app_user=<usuário> < db-user.sql
-- A senha vem do ambiente (\getenv), nunca da linha de comando. Pode rodar de
-- novo: troca a senha (rotação) e passa ao usuário o que o mestre ainda tiver.
-- Não usa REASSIGN OWNED: ele trocaria o dono dos bancos das outras lojas.
\set ON_ERROR_STOP 1
-- Sem LINE nem CONTEXT nos erros: eles repetiriam o comando com a senha.
\set VERBOSITY terse
SET client_min_messages = warning;

\getenv app_password APP_DB_PASSWORD
\if :{?db}
\else
  DO $$ BEGIN RAISE EXCEPTION 'db-user.sql: falta -v db=<banco>'; END $$;
\endif
\if :{?app_user}
\else
  DO $$ BEGIN RAISE EXCEPTION 'db-user.sql: falta -v app_user=<usuário>'; END $$;
\endif
\if :{?app_password}
\else
  DO $$ BEGIN RAISE EXCEPTION 'db-user.sql: falta APP_DB_PASSWORD no ambiente'; END $$;
\endif

SELECT NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'app_user') AS create_role
\gset
\if :create_role
  CREATE ROLE :"app_user" LOGIN PASSWORD :'app_password';
\else
  ALTER ROLE :"app_user" WITH LOGIN PASSWORD :'app_password';
\endif
\unset app_password

-- No RDS o mestre só passa a posse para um papel do qual é membro. Como
-- membro, ele também continua entrando no banco depois do REVOKE abaixo.
GRANT :"app_user" TO CURRENT_USER;

SELECT NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'db') AS create_db
\gset
\if :create_db
  CREATE DATABASE :"db" OWNER :"app_user";
\else
  ALTER DATABASE :"db" OWNER TO :"app_user";
\endif
REVOKE CONNECT ON DATABASE :"db" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"db" TO :"app_user";

\connect :"db"
SET client_min_messages = warning;
SET facile.app_user = :'app_user';
-- O backend da release no ar continua usando as tabelas: uma trava presa faz o
-- deploy falhar (e voltar) em vez de esperar até o fim do SSM.
SET lock_timeout = '60s';

-- Só o que é do mestre e está no banco da loja. Os schemas vão antes: o novo
-- dono de uma tabela precisa poder criar no schema dela.
DO $$
DECLARE
  app text := current_setting('facile.app_user');
  master oid := (SELECT oid FROM pg_roles WHERE rolname = current_user);
  obj record;
BEGIN
  FOR obj IN
    SELECT n.nspname FROM pg_namespace n
    WHERE n.nspowner = master
      AND n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
  LOOP
    EXECUTE format('ALTER SCHEMA %I OWNER TO %I', obj.nspname, app);
  END LOOP;

  -- O ALTER TABLE leva junto os índices e as sequências ligadas às colunas.
  FOR obj IN
    SELECT c.oid::regclass AS name,
      CASE c.relkind WHEN 'v' THEN 'VIEW' WHEN 'm' THEN 'MATERIALIZED VIEW'
        WHEN 'f' THEN 'FOREIGN TABLE' ELSE 'TABLE' END AS kind
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relowner = master AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
      AND n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
      AND NOT EXISTS (SELECT 1 FROM pg_depend d
        WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.deptype = 'e')
  LOOP
    EXECUTE format('ALTER %s %s OWNER TO %I', obj.kind, obj.name, app);
  END LOOP;

  -- Sequências soltas; as ligadas a uma coluna já mudaram com a tabela.
  FOR obj IN
    SELECT c.oid::regclass AS name
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relowner = master AND c.relkind = 'S'
      AND n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
      AND NOT EXISTS (SELECT 1 FROM pg_depend d
        WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid
          AND d.deptype IN ('a', 'i', 'e'))
  LOOP
    EXECUTE format('ALTER SEQUENCE %s OWNER TO %I', obj.name, app);
  END LOOP;

  FOR obj IN
    SELECT p.oid::regprocedure AS name,
      CASE p.prokind WHEN 'p' THEN 'PROCEDURE' WHEN 'a' THEN 'AGGREGATE'
        ELSE 'FUNCTION' END AS kind
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE p.proowner = master
      AND n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
      AND NOT EXISTS (SELECT 1 FROM pg_depend d
        WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e')
  LOOP
    EXECUTE format('ALTER %s %s OWNER TO %I', obj.kind, obj.name, app);
  END LOOP;

  -- Enum, domínio, range e composto avulso. Os tipos de linha das tabelas e
  -- os de array acompanham o dono do objeto de origem.
  FOR obj IN
    SELECT t.oid::regtype AS name, CASE t.typtype WHEN 'd' THEN 'DOMAIN' ELSE 'TYPE' END AS kind
    FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typowner = master AND t.typtype IN ('e', 'd', 'r', 'c')
      AND (t.typtype <> 'c'
        OR (SELECT c.relkind FROM pg_class c WHERE c.oid = t.typrelid) = 'c')
      AND n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
      AND NOT EXISTS (SELECT 1 FROM pg_depend d
        WHERE d.classid = 'pg_type'::regclass AND d.objid = t.oid AND d.deptype = 'e')
  LOOP
    EXECUTE format('ALTER %s %s OWNER TO %I', obj.kind, obj.name, app);
  END LOOP;
END
$$;
