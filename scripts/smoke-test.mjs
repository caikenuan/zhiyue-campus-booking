#!/usr/bin/env node
/**
 * 智约云端冒烟测试（只读）
 *
 * 默认对公网健康检查做 200 次、10 并发请求，并顺带检查管理端首页是否返回 200。
 * 只使用 Node 18+ 自带的 fetch，不依赖任何第三方包，不调用会修改数据的接口，不输出密钥。
 *
 * 用法：
 *   node scripts/smoke-test.mjs
 *   node scripts/smoke-test.mjs --url http://8.163.120.126/api/health --count 200 --concurrency 10
 *   node scripts/smoke-test.mjs --front http://8.163.120.126/
 */

import { performance } from 'node:perf_hooks';

const DEFAULT_HEALTH_URL = 'http://8.163.120.126/api/health';
const DEFAULT_FRONT_URL = 'http://8.163.120.126/';
const DEFAULT_COUNT = 200;
const DEFAULT_CONCURRENCY = 10;
const DEFAULT_TIMEOUT_MS = 10_000;

function usage() {
  console.log(`用法：node scripts/smoke-test.mjs [选项]

选项：
  --url <地址>          健康检查地址，默认 ${DEFAULT_HEALTH_URL}
  --count <次数>        健康检查请求次数，默认 ${DEFAULT_COUNT}
  --concurrency <并发>  并发请求数，默认 ${DEFAULT_CONCURRENCY}
  --front <地址>        管理端首页地址，默认 ${DEFAULT_FRONT_URL}
  --timeout <毫秒>      单次请求超时，默认 ${DEFAULT_TIMEOUT_MS}
  --help                显示本帮助`);
}

function parseArgs(argv) {
  const options = {
    healthUrl: DEFAULT_HEALTH_URL,
    frontUrl: DEFAULT_FRONT_URL,
    count: DEFAULT_COUNT,
    concurrency: DEFAULT_CONCURRENCY,
    timeoutMs: DEFAULT_TIMEOUT_MS,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      usage();
      process.exit(0);
    }
    const next = argv[i + 1];
    if (!next || next.startsWith('--')) {
      throw new Error(`参数 ${arg} 缺少取值`);
    }
    if (arg === '--url') options.healthUrl = next;
    else if (arg === '--front') options.frontUrl = next;
    else if (arg === '--count') options.count = Number(next);
    else if (arg === '--concurrency') options.concurrency = Number(next);
    else if (arg === '--timeout') options.timeoutMs = Number(next);
    else throw new Error(`未知参数：${arg}`);
    i += 1;
  }
  if (!Number.isInteger(options.count) || options.count < 1) {
    throw new Error('--count 必须是大于 0 的整数');
  }
  if (!Number.isInteger(options.concurrency) || options.concurrency < 1) {
    throw new Error('--concurrency 必须是大于 0 的整数');
  }
  if (!Number.isFinite(options.timeoutMs) || options.timeoutMs <= 0) {
    throw new Error('--timeout 必须是大于 0 的毫秒数');
  }
  options.concurrency = Math.min(options.concurrency, options.count);
  return options;
}

function round(value, digits = 1) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function median(sorted) {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** 最近秩法（nearest-rank）计算 P95。 */
function percentile(sorted, p) {
  const index = Math.max(0, Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index];
}

async function checkHealthOnce(url, timeoutMs) {
  const started = performance.now();
  let ok = false;
  let status = 0;
  let error = '';
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    status = response.status;
    const text = await response.text();
    let bodyOk = false;
    try {
      bodyOk = JSON.parse(text)?.ok === true;
    } catch {
      bodyOk = false;
    }
    ok = status === 200 && bodyOk;
    if (!ok) error = status === 200 ? '响应 ok 不为 true' : `HTTP ${status}`;
  } catch (caught) {
    error = caught?.name === 'TimeoutError'
      ? `超时（>${timeoutMs}ms）`
      : (caught?.cause?.code || caught?.message || String(caught));
  }
  return { ok, status, elapsedMs: performance.now() - started, error };
}

async function checkFrontOnce(url, timeoutMs) {
  const started = performance.now();
  try {
    const response = await fetch(url, {
      method: 'GET',
      signal: AbortSignal.timeout(timeoutMs),
    });
    await response.arrayBuffer();
    return {
      ok: response.status === 200,
      status: response.status,
      elapsedMs: performance.now() - started,
      error: response.status === 200 ? '' : `HTTP ${response.status}`,
    };
  } catch (caught) {
    return {
      ok: false,
      status: 0,
      elapsedMs: performance.now() - started,
      error: caught?.name === 'TimeoutError'
        ? `超时（>${timeoutMs}ms）`
        : (caught?.cause?.code || caught?.message || String(caught)),
    };
  }
}

async function runHealthChecks(url, count, concurrency, timeoutMs) {
  const results = new Array(count);
  let next = 0;
  async function worker() {
    while (true) {
      const index = next;
      next += 1;
      if (index >= count) return;
      results[index] = await checkHealthOnce(url, timeoutMs);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, count) }, () => worker()),
  );
  return results;
}

async function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`[参数错误] ${error.message}`);
    usage();
    process.exit(2);
  }

  const startedAt = new Date();
  console.log('智约云端冒烟测试（只读）');
  console.log(`运行时间：${startedAt.toISOString()}（北京时间 ${startedAt.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}）`);
  console.log(`健康检查地址：${options.healthUrl}`);
  console.log(`请求次数：${options.count}，并发：${options.concurrency}，单次超时：${options.timeoutMs}ms`);

  const results = await runHealthChecks(
    options.healthUrl,
    options.count,
    options.concurrency,
    options.timeoutMs,
  );
  const successes = results.filter((item) => item.ok);
  const failures = results.filter((item) => !item.ok);
  const latencies = results.map((item) => item.elapsedMs).sort((a, b) => a - b);
  const successRate = (successes.length / results.length) * 100;
  const average = latencies.reduce((sum, value) => sum + value, 0) / latencies.length;

  console.log(`成功次数：${successes.length}/${results.length}`);
  console.log(`成功率：${successRate.toFixed(2)}%`);
  console.log(`中位耗时：${round(median(latencies))} ms`);
  console.log(`平均耗时：${round(average)} ms`);
  console.log(`P95 耗时：${round(percentile(latencies, 95))} ms（最近秩法）`);
  if (failures.length > 0) {
    const samples = failures.slice(0, 5).map((item) => item.error || `HTTP ${item.status}`);
    console.log(`失败样例（最多 5 条）：${samples.join('；')}`);
  }

  let front = null;
  if (options.frontUrl) {
    front = await checkFrontOnce(options.frontUrl, options.timeoutMs);
    console.log(
      `管理端首页：${options.frontUrl} -> ${front.status === 0 ? front.error : `HTTP ${front.status}`}`
      + `（${round(front.elapsedMs)} ms）${front.ok ? '通过' : '失败'}`,
    );
  }

  const passed = failures.length === 0 && (!front || front.ok);
  console.log(`结果：${passed ? '通过' : '失败'}`);
  process.exit(passed ? 0 : 1);
}

main().catch((error) => {
  console.error(`[执行失败] ${error?.stack || error}`);
  process.exit(1);
});
