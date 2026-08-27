import assert from 'node:assert/strict';
import test from 'node:test';
import { parseHuawei } from '../apps/api/dist/huawei-parser.js';

test('解析华为睡眠摘要关键指标', () => {
  const result = parseHuawei('睡眠得分 80分 深睡 2小时28分钟 浅睡 5小时2分钟 快速眼动 1小时31分钟 清醒次数 4次 浅睡比例 56% 夜间睡眠 9小时1分钟 深睡比例 27% 快速眼动比例 17% 深睡连续性 77分 呼吸质量 98分 平均心率 50次/分钟 平均心率变异性（HRV）83毫秒 平均血氧饱和度 98% 平均呼吸率 16次/分钟');
  assert.equal(result.sleep.score, 80);
  assert.equal(result.sleep.deepMin, 148);
  assert.equal(result.sleep.durationMin, 541);
  assert.equal(result.sleep.hrv, 83);
  assert.equal(result.sleep.spo2, 98);
});

test('解析活动和压力指标并处理千位分隔符', () => {
  const result = parseHuawei('活动记录 活动热量 190千卡 锻炼时长 21分钟 活动小时数 17小时 步数 5,093步 距离 5.84公里 爬楼 3.0米 压力均值 30');
  assert.equal(result.daytime.activityCalories, 190);
  assert.equal(result.daytime.exerciseMinutes, 21);
  assert.equal(result.daytime.steps, 5093);
  assert.equal(result.daytime.distanceKm, 5.84);
  assert.equal(result.daytime.stressAverage, 30);
});
