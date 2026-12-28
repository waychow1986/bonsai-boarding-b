// “现在”与“今天”：按苗圃时区取日历日。配置了测试时钟令牌时（只在测试环境），
// 请求头 X-Test-Clock-Token 与 X-Test-Now 可以按请求指定“现在”（编码计划 7.3）。

import { timingSafeEqual, createHash } from 'node:crypto';
import { todayIn } from '../domain/dates.mjs';
import { HttpError } from './http.mjs';

const ISO_WITH_ZONE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/;

const digest = (s) => createHash('sha256').update(String(s)).digest();

export function createClock({ timeZone, testClockToken, realNow = () => new Date() }) {
  const enabled = Boolean(testClockToken);
  const expected = enabled ? digest(testClockToken) : null;

  return function resolve(req) {
    let now = realNow();
    if (enabled) {
      const token = req.headers['x-test-clock-token'];
      const at = req.headers['x-test-now'];
      if (token !== undefined || at !== undefined) {
        if (token === undefined || !timingSafeEqual(digest(token), expected)) {
          throw new HttpError(403, 'TEST_CLOCK_FORBIDDEN', '测试时钟令牌不对');
        }
        if (at !== undefined) {
          const t = new Date(at);
          if (!ISO_WITH_ZONE.test(at) || Number.isNaN(t.getTime())) {
            throw new HttpError(400, 'VALIDATION_FAILED', 'X-Test-Now 不是带时区的 ISO 8601 时刻', {
              problems: [{ field: 'X-Test-Now', message: 'X-Test-Now 不是带时区的 ISO 8601 时刻' }],
            });
          }
          now = t;
        }
      }
    }
    return { now, today: todayIn(timeZone, now) };
  };
}
