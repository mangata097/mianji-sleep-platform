type AnyMap = Record<string, unknown>;

function numberAfter(text: string, labels: string[], suffix = ''): number | undefined {
  for (const label of labels) {
    const pattern = new RegExp(`${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[:：]?\\s*([\\d,]+(?:\\.\\d+)?)\\s*${suffix}`);
    const found = text.match(pattern);
    if (found) return Number(found[1].replace(/,/g, ''));
  }
}

function durationAfter(text: string, label: string): number | undefined {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const hours = text.match(new RegExp(`${escaped}\\s*[:：]?\\s*(\\d+)\\s*小[时時]\\s*(\\d+)\\s*分`));
  if (hours) return Number(hours[1]) * 60 + Number(hours[2]);
  const minutes = text.match(new RegExp(`${escaped}\\s*[:：]?\\s*(\\d+)\\s*分`));
  return minutes ? Number(minutes[1]) : undefined;
}

function ratioAfter(text: string, label: string): number | undefined {
  return numberAfter(text, [label], '%');
}

function setIf(target: AnyMap, key: string, value: unknown) {
  if (value !== undefined && value !== null && value !== '') target[key] = value;
}

export function inferHuaweiKind(text: string) {
  if (/睡眠比例|深睡|快速眼动|呼吸质量/.test(text)) return 'sleep';
  if (/活动记录|活动热量|锻炼时长|步数/.test(text)) return 'activity';
  if (/心率变异性|HRV/.test(text)) return 'hrv';
  if (/心率范围|静息心率|心脏健康/.test(text)) return 'heart';
  if (/压力均值|情绪健康/.test(text)) return 'stress';
  return 'other';
}

export function parseHuawei(text: string) {
  const normalized = text.replace(/\s+/g, ' ').replace(/[，]/g, ',');
  const sleep: AnyMap = {};
  const daytime: AnyMap = {};

  setIf(sleep, 'score', numberAfter(normalized, ['睡眠得分', '睡眠评分']));
  if (sleep.score === undefined) {
    const topScore = normalized.match(/(?:^|\s)(\d{2,3})\s*分(?:\s|$)/);
    if (topScore && Number(topScore[1]) <= 100) sleep.score = Number(topScore[1]);
  }
  setIf(sleep, 'percentile', numberAfter(normalized, ['超过了'], '%'));
  setIf(sleep, 'deepMin', durationAfter(normalized, '深睡'));
  setIf(sleep, 'lightMin', durationAfter(normalized, '浅睡'));
  setIf(sleep, 'remMin', durationAfter(normalized, '快速眼动'));
  setIf(sleep, 'durationMin', durationAfter(normalized, '夜间睡眠'));
  setIf(sleep, 'deepRatio', ratioAfter(normalized, '深睡比例'));
  setIf(sleep, 'lightRatio', ratioAfter(normalized, '浅睡比例'));
  setIf(sleep, 'remRatio', ratioAfter(normalized, '快速眼动比例'));
  setIf(sleep, 'awakeCount', numberAfter(normalized, ['清醒次数'], '次'));
  setIf(sleep, 'deepContinuity', numberAfter(normalized, ['深睡连续性'], '分'));
  setIf(sleep, 'breathingQuality', numberAfter(normalized, ['呼吸质量'], '分'));
  setIf(sleep, 'averageHeartRate', numberAfter(normalized, ['平均心率'], '次/分钟'));
  setIf(sleep, 'restingHeartRate', numberAfter(normalized, ['静息心率'], '次/分钟'));
  setIf(sleep, 'hrv', numberAfter(normalized, ['平均心率变异性（HRV）', '平均心率变异性(HRV)', 'HRV'], '毫秒'));
  setIf(sleep, 'spo2', numberAfter(normalized, ['平均血氧饱和度'], '%'));
  setIf(sleep, 'respiratoryRate', numberAfter(normalized, ['平均呼吸率'], '次/分钟'));
  setIf(sleep, 'stressAverage', numberAfter(normalized, ['压力均值']));

  setIf(daytime, 'activityCalories', numberAfter(normalized, ['活动热量'], '(?:千卡|kcal)'));
  setIf(daytime, 'exerciseMinutes', numberAfter(normalized, ['锻炼时长'], '分钟'));
  setIf(daytime, 'activeHours', numberAfter(normalized, ['活动小时数'], '小时'));
  setIf(daytime, 'steps', numberAfter(normalized, ['步数'], '步'));
  setIf(daytime, 'distanceKm', numberAfter(normalized, ['距离'], '公里'));
  setIf(daytime, 'climbMeters', numberAfter(normalized, ['爬楼'], '米'));
  setIf(daytime, 'stressAverage', numberAfter(normalized, ['压力均值']));

  const start = normalized.match(/入睡\s*(\d{1,2}:\d{2})/);
  const end = normalized.match(/醒来\s*(\d{1,2}:\d{2})/);
  if (start) sleep.startTime = start[1];
  if (end) sleep.endTime = end[1];
  return { sleep, daytime, kind: inferHuaweiKind(normalized) };
}
