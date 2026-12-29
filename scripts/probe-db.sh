#!/usr/bin/env bash
# 依赖 db（PostgreSQL）的探测脚本：由平台在隔离环境中执行。
# 只用 bash 与 node 内置模块（隔离环境没有仓库、没有 npm 包、没有 psql）。
# 读取 AIDH_DEP_DB_ADDRESS（主机:端口）、AIDH_DEP_DB_DATABASE、AIDH_DEP_DB_USER、
# AIDH_DEP_DB_PASSWORD、AIDH_DEP_DB_SSLMODE（disable / require），
# 把结果写入 $AIDH_PROBE_RESULT。不输出口令。本依赖没有声明约束，results 为空数组。
set -euo pipefail
: "${AIDH_PROBE_RESULT:?AIDH_PROBE_RESULT 未设置}"

timeout 25 node - <<'JS' || node -e 'require("fs").writeFileSync(process.env.AIDH_PROBE_RESULT, JSON.stringify({reachable:false,authenticated:false,results:[]}))'
'use strict';
const net = require('node:net');
const tls = require('node:tls');
const crypto = require('node:crypto');
const fs = require('node:fs');

const out = (reachable, authenticated, note) => {
  fs.writeFileSync(process.env.AIDH_PROBE_RESULT, JSON.stringify({ reachable, authenticated, results: [] }));
  if (note) console.log(note);
  process.exit(0);
};

const address = process.env.AIDH_DEP_DB_ADDRESS || '';
const cut = address.lastIndexOf(':');
const host = cut > 0 ? address.slice(0, cut) : address;
const port = Number(cut > 0 ? address.slice(cut + 1) : 5432);
const user = process.env.AIDH_DEP_DB_USER || '';
const database = process.env.AIDH_DEP_DB_DATABASE || '';
const password = process.env.AIDH_DEP_DB_PASSWORD || '';
const sslmode = (process.env.AIDH_DEP_DB_SSLMODE || 'disable').toLowerCase();

function msg(type, body) {
  const head = Buffer.alloc(type ? 5 : 4);
  if (type) { head.write(type, 0); head.writeInt32BE(body.length + 4, 1); } else head.writeInt32BE(body.length + 4, 0);
  return Buffer.concat([head, body]);
}
const cstr = (s) => Buffer.from(s + '\0', 'utf8');

function scramFinal(clientFirstBare, serverFirst, pwd) {
  const attrs = Object.fromEntries(serverFirst.split(',').map((kv) => [kv[0], kv.slice(2)]));
  const salted = crypto.pbkdf2Sync(pwd.normalize('NFKC'), Buffer.from(attrs.s, 'base64'), Number(attrs.i), 32, 'sha256');
  const clientKey = crypto.createHmac('sha256', salted).update('Client Key').digest();
  const storedKey = crypto.createHash('sha256').update(clientKey).digest();
  const withoutProof = `c=biws,r=${attrs.r}`;
  const authMessage = `${clientFirstBare},${serverFirst},${withoutProof}`;
  const signature = crypto.createHmac('sha256', storedKey).update(authMessage).digest();
  const proof = Buffer.from(clientKey.map((b, i) => b ^ signature[i]));
  return `${withoutProof},p=${proof.toString('base64')}`;
}
if (process.env.PROBE_SELFTEST) { module.exports = { scramFinal }; globalThis.scramFinal = scramFinal; }

function run(sock) {
  let buf = Buffer.alloc(0);
  let clientFirstBare = '';
  let authed = false;
  const send = (b) => sock.write(b);
  send(msg(null, Buffer.concat([Buffer.from([0, 3, 0, 0]), cstr('user'), cstr(user), cstr('database'), cstr(database), Buffer.from([0])])));
  sock.on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 5) {
      const type = String.fromCharCode(buf[0]);
      const len = buf.readInt32BE(1);
      if (buf.length < len + 1) return;
      const body = buf.subarray(5, len + 1);
      buf = buf.subarray(len + 1);
      if (type === 'R') {
        const code = body.readInt32BE(0);
        if (code === 0) authed = true;
        else if (code === 3) send(msg('p', cstr(password)));
        else if (code === 5) {
          const inner = crypto.createHash('md5').update(password + user).digest('hex');
          send(msg('p', cstr('md5' + crypto.createHash('md5').update(inner).update(body.subarray(4, 8)).digest('hex'))));
        } else if (code === 10) {
          const mechs = body.subarray(4).toString('utf8').split('\0');
          if (!mechs.includes('SCRAM-SHA-256')) out(true, false, 'server offers no SCRAM-SHA-256');
          clientFirstBare = `n=,r=${crypto.randomBytes(18).toString('base64')}`;
          const first = Buffer.from(`n,,${clientFirstBare}`, 'utf8');
          const lenBuf = Buffer.alloc(4); lenBuf.writeInt32BE(first.length, 0);
          send(msg('p', Buffer.concat([cstr('SCRAM-SHA-256'), lenBuf, first])));
        } else if (code === 11) {
          send(msg('p', Buffer.from(scramFinal(clientFirstBare, body.subarray(4).toString('utf8'), password), 'utf8')));
        } else if (code === 12) { /* SASL final, wait for AuthenticationOk */ }
        else out(true, false, `unsupported auth method ${code}`);
      } else if (type === 'E') {
        const fields = {};
        for (const part of body.toString('utf8').split('\0')) if (part) fields[part[0]] = part.slice(1);
        out(true, false, `server error SQLSTATE ${fields.C || '?'}`);
      } else if (type === 'Z') {
        if (!authed) out(true, false, 'ready without authentication');
        if (sock.queried) { send(msg('X', Buffer.alloc(0))); out(true, true, 'SELECT 1 ok'); }
        sock.queried = true;
        send(msg('Q', cstr('SELECT 1')));
      }
    }
  });
  sock.on('error', (e) => out(true, false, `socket error ${e.code || ''}`));
  sock.on('close', () => out(true, false, 'connection closed'));
}

if (!process.env.PROBE_SELFTEST) {
  if (!host || !port) out(false, false, 'AIDH_DEP_DB_ADDRESS missing');
  const raw = net.connect({ host, port });
  raw.setTimeout(15000, () => out(false, false, 'timeout'));
  raw.once('error', (e) => out(false, false, `connect error ${e.code || ''}`));
  raw.once('connect', () => {
    raw.removeAllListeners('error');
    if (sslmode === 'disable') return run(raw);
    raw.write(Buffer.from([0, 0, 0, 8, 4, 210, 22, 47]));
    raw.once('data', (d) => {
      if (d[0] !== 83) out(true, false, 'server refused TLS');
      run(tls.connect({ socket: raw, servername: net.isIP(host) ? undefined : host }));
    });
  });
}
JS
