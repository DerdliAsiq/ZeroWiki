#!/bin/sh
# Yerel geliştirme ve test için kullanıcıya ait Postgres kümesi (.pg/), yalnız 127.0.0.1:5433.
# Parolasız (trust) çalışır: yalnız geliştirme içindir. Durdurmak için: sh scripts/db-local.sh stop
set -e
cd "$(dirname "$0")/.."
[ "$1" = stop ] && exec pg_ctl -D .pg/data stop
[ -d .pg/data ] || initdb -D .pg/data -U postgres --auth=trust --encoding=UTF8 --locale=C.UTF-8 >/dev/null
pg_ctl -D .pg/data status >/dev/null || pg_ctl -D .pg/data -l .pg/log -o "-p 5433 -h 127.0.0.1 -k ''" -w start
for db in zerowiki_dev zerowiki_test; do
  psql -h 127.0.0.1 -p 5433 -U postgres -tAc "SELECT 1 FROM pg_database WHERE datname='$db'" | grep -q 1 ||
    createdb -h 127.0.0.1 -p 5433 -U postgres "$db"
done
