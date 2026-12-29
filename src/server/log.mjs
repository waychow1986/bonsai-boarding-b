// 单行 JSON 日志（编码计划 9.2）。不写口令、令牌、Cookie、请求体、单号、苗圃、姓名（SP-003）。

let sink = (line) => process.stdout.write(`${line}\n`);

export function setLogSink(fn) {
  const prev = sink;
  sink = fn;
  return prev;
}

function write(level, msg, fields = {}) {
  sink(JSON.stringify({ time: new Date().toISOString(), level, msg, ...fields }));
}

export const log = {
  info: (msg, fields) => write('info', msg, fields),
  warn: (msg, fields) => write('warn', msg, fields),
  error: (msg, fields) => write('error', msg, fields),
};

// 只取错误的类别与错误码，不取消息（消息里可能带客户内容）
export function errorFields(err) {
  return { errorName: err?.name ?? 'Error', ...(typeof err?.code === 'string' ? { errorCode: err.code } : {}) };
}
